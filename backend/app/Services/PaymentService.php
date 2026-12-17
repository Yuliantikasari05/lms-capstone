<?php

namespace App\Services;

use App\Exceptions\InstitutionException;
use App\Exceptions\PaymentException;
use App\Models\Course;
use App\Models\Enrollment;
use App\Models\Institution;
use App\Models\Payment;
use App\Models\Role;
use App\Models\Transaction;
use App\Models\User;
use App\Notifications\LearningNotification;
use App\Support\Notifications\NotificationRecipients;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

/**
 * Alur pembayaran satu pintu untuk Siswa (program Lembaga Bimbingan) dan Karyawan (pelatihan/webinar).
 *
 * - checkout() membuat tagihan + token Snap (kursus gratis langsung lunas tanpa gateway).
 *   Tanpa kunci Midtrans, checkout ditolak — tidak ada pelunasan otomatis.
 * - settle() mengaktifkan enrollment, mencatat pendapatan di `transactions`, dan mengirim notifikasi.
 *   Idempoten menurut `order_id`, sehingga webhook yang datang dua kali tidak menggandakan apa pun.
 * - Dana masuk ke platform; bagian lembaga dihitung saat transaksi dan dicairkan terpisah
 *   (InstitutionPayoutService) sesuai jadwal internal yang disepakati.
 */
class PaymentService
{
    public function __construct(
        private readonly MidtransGateway $gateway,
        private readonly InstitutionRevenueService $revenue,
    ) {
    }

    /** Kursus yang boleh dibeli pengguna sesuai perannya. */
    public function assertPurchasable(User $buyer, Course $course): void
    {
        abort_unless($course->status === Course::STATUS_ACTIVE, 404, 'Kelas tidak ditemukan.');

        if ($buyer->hasRole(Role::SISWA)) {
            abort_unless($course->isInstitutionProgram(), 403, 'Siswa hanya dapat membeli program Lembaga Bimbingan.');

            return;
        }

        if ($buyer->hasRole(Role::KARYAWAN)) {
            abort_unless(
                in_array($course->type, [Course::TYPE_TRAINING, Course::TYPE_WEBINAR], true),
                404,
                'Pelatihan tidak ditemukan.',
            );

            return;
        }

        abort(403, 'Pembayaran hanya untuk Siswa dan Karyawan.');
    }

    /**
     * Membuat (atau memakai ulang) tagihan yang belum dibayar untuk satu kursus.
     *
     * @throws ValidationException
     */
    public function checkout(User $buyer, Course $course): Payment
    {
        $this->assertPurchasable($buyer, $course);

        if ($this->isEnrolled($buyer, $course)) {
            throw ValidationException::withMessages(['course' => ['Anda sudah terdaftar pada kelas ini.']]);
        }

        $pending = Payment::query()
            ->where('user_id', $buyer->id)
            ->where('course_id', $course->id)
            ->where('status', Payment::STATUS_PENDING)
            ->latest('id')
            ->first();

        if ($pending !== null) {
            if ($pending->snap_token === null && $this->gateway->isConfigured() && $pending->amount > 0) {
                $this->attachSnapToken($pending, $course, $buyer);
            }

            return $pending->refresh();
        }

        $amount = $course->effectivePrice();

        $payment = new Payment([
            'order_id' => $this->orderId(),
            'amount' => max(0, $amount),
            'status' => Payment::STATUS_PENDING,
            'expires_at' => now()->addDay(),
        ]);
        $payment->user_id = $buyer->id;
        $payment->course_id = $course->id;
        $payment->institution_id = $this->institutionOf($course)?->id;
        $payment->save();

        if ($amount <= 0) {
            return $this->settle($payment, [], 'free');
        }

        if (! $this->gateway->isConfigured()) {
            // Tidak ada mode simulasi: tagihan tidak pernah dilunasi otomatis saat tombol diklik.
            // Tanpa kunci Midtrans, checkout ditolak agar status pembayaran tidak pernah palsu.
            $payment->status = Payment::STATUS_FAILED;
            $payment->failure_reason = 'MIDTRANS_SERVER_KEY belum diatur.';
            $payment->save();

            throw ValidationException::withMessages([
                'payment' => ['Pembayaran belum tersedia: Server Key Midtrans belum diatur di server.'],
            ]);
        }

        $this->attachSnapToken($payment, $course, $buyer);

        return $payment->refresh();
    }

    /** Mengaktifkan akses dan mencatat pendapatan. Aman dipanggil berulang. */
    public function settle(Payment $payment, array $payload = [], ?string $paymentType = null, bool $notify = true): Payment
    {
        [$settled, $transitioned] = DB::transaction(function () use ($payment, $payload, $paymentType) {
            $locked = Payment::query()->lockForUpdate()->find($payment->id);
            if ($locked === null) {
                return [$payment, false];
            }

            if ($locked->isPaid() || $locked->status === Payment::STATUS_REFUNDED) {
                return [$locked, false];
            }

            $locked->status = Payment::STATUS_PAID;
            $locked->paid_at = $locked->paid_at ?? now();
            $locked->payment_type = $locked->payment_type ?? $paymentType;
            $locked->expires_at = null;
            $locked->failure_reason = null;
            if ($payload !== []) {
                $locked->payload = $payload;
            }
            if (filled($payload['transaction_id'] ?? null)) {
                $locked->midtrans_transaction_id = (string) $payload['transaction_id'];
            }
            $locked->save();

            $course = $locked->course;
            if ($course !== null) {
                $this->activateEnrollment($locked, $course);
                $this->recordRevenue($locked, $course);
            }

            return [$locked, true];
        });

        // Webhook Midtrans dapat datang berulang; notifikasi hanya untuk perubahan status yang nyata.
        if ($notify && $transitioned) {
            $this->notify($settled);
        }

        return $settled;
    }

    /** Menyelaraskan status tagihan yang masih menunggu dengan Midtrans. */
    public function sync(Payment $payment): Payment
    {
        if (! $payment->isPending() || ! $this->gateway->isConfigured()) {
            return $payment;
        }

        $payload = $this->gateway->fetchStatus($payment->order_id);
        if ($payload === null) {
            return $payment->refresh();
        }

        return $this->applyGatewayStatus($payment, $payload);
    }

    /**
     * @param  array<string,mixed>  $payload
     *
     * @throws ValidationException
     */
    public function applyGatewayStatus(Payment $payment, array $payload): Payment
    {
        $status = strtolower((string) ($payload['transaction_status'] ?? ''));
        $fraud = strtolower((string) ($payload['fraud_status'] ?? ''));
        $type = isset($payload['payment_type']) ? (string) $payload['payment_type'] : null;

        if ($status === 'settlement' || ($status === 'capture' && $fraud !== 'deny')) {
            return $this->settle($payment, $payload, $type);
        }

        if ($status === 'capture' && $fraud === 'deny') {
            $status = 'failure';
        }

        if (in_array($status, ['expire', 'cancel', 'deny', 'failure'], true)) {
            if ($payment->isPending()) {
                $payment->status = match ($status) {
                    'expire' => Payment::STATUS_EXPIRED,
                    'cancel' => Payment::STATUS_CANCELED,
                    default => Payment::STATUS_FAILED,
                };
                $payment->payment_type = $payment->payment_type ?? $type;
                $payment->payload = $payload;
                $payment->save();
            }

            return $payment->refresh();
        }

        if (in_array($status, ['refund', 'partial_refund'], true)) {
            $payment->status = Payment::STATUS_REFUNDED;
            $payment->payload = $payload;
            $payment->save();

            Transaction::query()->where('reference', $payment->order_id)->first()?->update(['status' => Transaction::STATUS_REFUNDED]);
        }

        return $payment->refresh();
    }

    /** @return array{client_key:string|null,is_production:bool,snap_script_url:string,ready:bool} */
    public function gatewayMeta(): array
    {
        return [
            'client_key' => $this->gateway->clientKey(),
            'is_production' => $this->gateway->isProduction(),
            'snap_script_url' => $this->gateway->snapScriptUrl(),
            'ready' => $this->gateway->isConfigured(),
        ];
    }

    /** Notifikasi Midtrans sah bila tanda tangannya sesuai kunci server. */
    public function gatewaySignatureValid(array $payload): bool
    {
        return $this->gateway->verifySignature($payload);
    }

    public function isEnrolled(User $buyer, Course $course): bool
    {
        return Enrollment::query()
            ->where('course_id', $course->id)
            ->where('user_id', $buyer->id)
            ->where('status', Enrollment::STATUS_ACTIVE)
            ->exists();
    }

    // ------------------------------------------------------------------ pembantu

    private function attachSnapToken(Payment $payment, Course $course, User $buyer): void
    {
        try {
            $snap = $this->gateway->createSnapTransaction($payment, [[
                'id' => (string) $course->id,
                'price' => (int) $payment->amount,
                'quantity' => 1,
                'name' => Str::limit($course->title, 45, ''),
            ]], $buyer);
        } catch (PaymentException $e) {
            $payment->status = Payment::STATUS_FAILED;
            $payment->failure_reason = Str::limit($e->getMessage(), 480, '');
            $payment->save();

            throw ValidationException::withMessages([
                'payment' => ['Gagal membuat transaksi Midtrans: '.$e->getMessage()],
            ]);
        }

        $payment->snap_token = $snap['token'];
        $payment->redirect_url = $snap['redirect_url'];
        $payment->save();
    }

    private function activateEnrollment(Payment $payment, Course $course): void
    {
        $enrollment = Enrollment::query()
            ->where('course_id', $course->id)
            ->where('user_id', $payment->user_id)
            ->first() ?? new Enrollment;

        $enrollment->course_id = $course->id;
        $enrollment->user_id = $payment->user_id;
        $enrollment->status = Enrollment::STATUS_ACTIVE;
        $enrollment->source = Enrollment::SOURCE_PURCHASE;
        $enrollment->enrolled_by = $payment->user_id;
        $enrollment->enrolled_at = $enrollment->enrolled_at ?? now();
        $enrollment->cancelled_at = null;
        $enrollment->save();
    }

    private function recordRevenue(Payment $payment, Course $course): void
    {
        $amount = (int) $payment->amount;
        if ($amount <= 0) {
            return;
        }

        if ($course->isInstitutionProgram()) {
            $institution = $payment->institution_id !== null
                ? Institution::withTrashed()->find($payment->institution_id)
                : $this->institutionOf($course);

            if ($institution !== null) {
                try {
                    $this->revenue->recordSale($institution, $payment->user, $amount, 0, $course, null, $payment->order_id, $payment->paid_at);

                    return;
                } catch (InstitutionException $e) {
                    // Bagi hasil lembaga belum diatur: pendapatan tetap dicatat sebagai milik platform.
                    Log::warning('Bagi hasil lembaga dilewati.', ['order_id' => $payment->order_id, 'message' => $e->getMessage()]);
                }
            }
        }

        Transaction::query()->firstOrCreate(['reference' => $payment->order_id], [
            'gross_amount' => $amount,
            'discount_amount' => 0,
            'net_amount' => $amount,
            'institution_share_percent' => 0,
            'institution_amount' => 0,
            'platform_amount' => $amount,
            'status' => Transaction::STATUS_PAID,
            'paid_at' => $payment->paid_at ?? now(),
            'institution_id' => $payment->institution_id,
            'user_id' => $payment->user_id,
            'course_id' => $course->id,
        ]);
    }

    private function notify(Payment $payment): void
    {
        $payment->loadMissing(['course', 'user']);
        $buyer = $payment->user;
        $course = $payment->course;

        if ($buyer === null || $course === null) {
            return;
        }

        $href = $this->learningPath($course, $buyer);

        $buyer->notify(new LearningNotification(
            LearningNotification::CATEGORY_SYSTEM,
            'Pembayaran berhasil: '.$course->title,
            'Pembayaran '.$payment->amountLabel().' sudah diterima. Materi kelas ini kini terbuka untuk Anda.',
            'LMS',
            'Sistem',
            'Buka kelas',
            $href,
        ));

        $mentor = NotificationRecipients::courseMentor($course, 'courses.view', $buyer);
        if ($mentor !== null) {
            $mentor->notify(new LearningNotification(
                LearningNotification::CATEGORY_ROSTER,
                'Peserta baru di '.$course->title,
                $buyer->name.' membeli kelas ini. Periksa daftar peserta untuk menyapa mereka.',
                $buyer->name,
                'Peserta',
                'Lihat peserta',
                '/mentor/courses/'.$course->id,
            ));
        }

        // Program Lembaga tidak punya Mentor: pemilik program (akun Lembaga) yang diberi tahu.
        $owner = NotificationRecipients::institutionOwner($course, 'courses.view', $buyer);
        if ($owner !== null) {
            $owner->notify(new LearningNotification(
                LearningNotification::CATEGORY_ROSTER,
                'Program terjual: '.$course->title,
                $buyer->name.' membeli program ini ('.$payment->amountLabel().'). Pantau progres belajarnya di daftar siswa.',
                $buyer->name,
                'Siswa',
                'Lihat siswa',
                '/lembaga/students',
            ));
        }
    }

    private function institutionOf(Course $course): ?Institution
    {
        if (! $course->isInstitutionProgram() || $course->created_by === null) {
            return null;
        }

        return Institution::query()->where('user_id', $course->created_by)->first();
    }

    private function learningPath(Course $course, User $buyer): string
    {
        if (! $buyer->hasRole(Role::KARYAWAN)) {
            return '/siswa/materials/'.$course->id;
        }

        return $course->type === Course::TYPE_WEBINAR
            ? '/karyawan/webinars/'.$course->id
            : '/karyawan/trainings/'.$course->id;
    }

    private function orderId(): string
    {
        return 'LMS-'.now()->format('ymd').'-'.Str::upper(Str::random(8));
    }
}

<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Course;
use App\Models\Payment;
use App\Models\Role;
use App\Models\Transaction;
use App\Services\PaymentService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;
use Illuminate\Validation\Rule;

/**
 * Pembayaran Midtrans: checkout oleh Siswa/Karyawan, riwayat milik sendiri, webhook, dan daftar
 * transaksi untuk Admin. Otorisasi dua lapis: middleware izin (Pengaturan > Role & Akses) lalu
 * pemeriksaan kepemilikan role/data di controller. Nilai uang tidak pernah dikirim dari browser.
 */
class PaymentController extends Controller
{
    public function __construct(private readonly PaymentService $payments)
    {
    }

    /** Riwayat pembayaran milik pengguna yang login. */
    public function index(Request $request): JsonResponse
    {
        $user = $request->user();

        $items = Payment::query()
            ->where('user_id', $user->id)
            ->with(['course', 'institution'])
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->limit(100)
            ->get();

        return response()->json([
            'data' => $items->map(fn (Payment $payment) => $this->payload($payment))->values(),
            'meta' => [
                'total' => $items->count(),
                'paid' => $items->where('status', Payment::STATUS_PAID)->count(),
                'pending' => $items->where('status', Payment::STATUS_PENDING)->count(),
                'paid_amount' => (int) $items->where('status', Payment::STATUS_PAID)->sum('amount'),
                'paid_amount_label' => 'Rp '.number_format((int) $items->where('status', Payment::STATUS_PAID)->sum('amount'), 0, ',', '.'),
                'gateway' => $this->payments->gatewayMeta(),
            ],
        ]);
    }

    /** Membuat tagihan + token Snap untuk satu kursus yang boleh dibeli role pengguna. */
    public function checkout(Request $request, Course $course): JsonResponse
    {
        $payment = $this->payments->checkout($request->user(), $course);

        return response()->json([
            'data' => $this->payload($payment),
            'meta' => $this->payments->gatewayMeta(),
            'message' => $payment->isPaid()
                ? 'Pembayaran berhasil. Materi kelas sudah terbuka.'
                : 'Tagihan dibuat. Selesaikan pembayaran untuk membuka materi.',
        ], $payment->isPaid() ? 201 : 200);
    }

    /** Status satu tagihan milik sendiri; `?sync=1` menyelaraskan dengan Midtrans. */
    public function show(Request $request, Payment $payment): JsonResponse
    {
        $this->authorizeOwner($request, $payment);

        if ($request->boolean('sync')) {
            $payment = $this->payments->sync($payment);
        }

        return response()->json(['data' => $this->payload($payment->load(['course', 'institution']))]);
    }

    /** Menyelaraskan status tagihan dengan Midtrans (tanpa menunggu webhook). */
    public function sync(Request $request, Payment $payment): JsonResponse
    {
        $this->authorizeOwner($request, $payment);

        $payment = $this->payments->sync($payment);

        return response()->json([
            'data' => $this->payload($payment->load(['course', 'institution'])),
            'message' => $payment->statusLabel().'.',
        ]);
    }

    /**
     * Webhook Midtrans (tanpa login): tanda tangan diperiksa, status diterapkan idempoten.
     * Midtrans menganggap berhasil bila server membalas 2xx.
     */
    public function notification(Request $request): JsonResponse
    {
        $payload = $request->all();

        if (! $this->payments->gatewaySignatureValid($payload)) {
            Log::warning('Notifikasi Midtrans ditolak: tanda tangan tidak sah.', ['order_id' => $payload['order_id'] ?? null]);

            return response()->json(['message' => 'Tanda tangan tidak sah.'], 403);
        }

        $payment = Payment::query()->where('order_id', (string) $payload['order_id'])->first();
        if ($payment === null) {
            return response()->json(['message' => 'Tagihan tidak dikenal.']);
        }

        $this->payments->applyGatewayStatus($payment, $payload);

        return response()->json(['message' => 'Notifikasi diterima.']);
    }

    /** Daftar seluruh pembayaran platform (Admin). */
    public function adminIndex(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'status' => ['nullable', Rule::in([...Payment::STATUSES, 'all'])],
            'q' => ['nullable', 'string', 'max:100'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $status = $filters['status'] ?? 'all';

        $payments = Payment::query()
            ->with(['user', 'course', 'institution'])
            ->when($status !== 'all', fn (Builder $query) => $query->where('status', $status))
            ->when(filled($filters['q'] ?? null), function (Builder $query) use ($filters) {
                $term = '%'.mb_strtolower((string) $filters['q']).'%';
                $query->where(function (Builder $inner) use ($term) {
                    $inner->whereRaw('lower(order_id) like ?', [$term])
                        ->orWhereHas('user', fn (Builder $user) => $user->whereRaw('lower(name) like ?', [$term]))
                        ->orWhereHas('course', fn (Builder $course) => $course->whereRaw('lower(title) like ?', [$term]));
                });
            })
            ->orderByDesc('created_at')
            ->orderByDesc('id')
            ->paginate($filters['per_page'] ?? 15);

        $paidOrderIds = Payment::query()->paid()->pluck('order_id');
        $gross = (int) Payment::query()->paid()->sum('amount');
        $institutionShare = (int) Transaction::query()->whereIn('reference', $paidOrderIds)->sum('institution_amount');

        return response()->json([
            'data' => collect($payments->items())->map(fn (Payment $payment) => $this->payload($payment))->values(),
            'meta' => [
                'current_page' => $payments->currentPage(),
                'last_page' => $payments->lastPage(),
                'per_page' => $payments->perPage(),
                'total' => $payments->total(),
                'counts' => [
                    'all' => Payment::query()->count(),
                    'paid' => Payment::query()->where('status', Payment::STATUS_PAID)->count(),
                    'pending' => Payment::query()->where('status', Payment::STATUS_PENDING)->count(),
                    'failed' => Payment::query()->whereIn('status', [Payment::STATUS_FAILED, Payment::STATUS_EXPIRED, Payment::STATUS_CANCELED])->count(),
                ],
                'revenue' => [
                    'gross' => $gross,
                    'gross_label' => 'Rp '.number_format($gross, 0, ',', '.'),
                    'institution_amount' => $institutionShare,
                    'institution_label' => 'Rp '.number_format($institutionShare, 0, ',', '.'),
                    'platform_amount' => $gross - $institutionShare,
                    'platform_label' => 'Rp '.number_format($gross - $institutionShare, 0, ',', '.'),
                ],
            ],
        ]);
    }

    // ------------------------------------------------------------------ pembantu

    private function learningPath(Course $course): string
    {
        return match ($course->type) {
            Course::TYPE_WEBINAR => '/karyawan/webinars/'.$course->id,
            Course::TYPE_TRAINING => '/karyawan/trainings/'.$course->id,
            default => '/siswa/materials/'.$course->id,
        };
    }

    private function authorizeOwner(Request $request, Payment $payment): void
    {
        abort_unless($payment->user_id === $request->user()->id, 404, 'Tagihan tidak ditemukan.');
    }

    /** @return array<string,mixed> */
    private function payload(Payment $payment): array
    {
        $course = $payment->course;

        return [
            'id' => $payment->id,
            'order_id' => $payment->order_id,
            'status' => $payment->status,
            'status_label' => $payment->statusLabel(),
            'amount' => (int) $payment->amount,
            'amount_label' => $payment->amountLabel(),
            'payment_type' => $payment->payment_type,
            'snap_token' => $payment->isPending() ? $payment->snap_token : null,
            'redirect_url' => $payment->isPending() ? $payment->redirect_url : null,
            'course' => $course === null ? null : [
                'id' => $course->id,
                'title' => $course->title,
                'type' => $course->type,
                'type_label' => $course->typeLabel(),
            ],
            'institution' => $payment->institution?->name,
            'buyer' => $payment->relationLoaded('user') && $payment->user !== null ? [
                'id' => $payment->user->id,
                'name' => $payment->user->name,
                'email' => $payment->user->email,
                'role' => $payment->user->roles->first()?->name,
            ] : null,
            'paid_at' => $payment->paid_at?->toIso8601String(),
            'created_at' => $payment->created_at?->toIso8601String(),
            'is_pending' => $payment->isPending(),
            'is_paid' => $payment->isPaid(),
            'url' => $course === null ? null : $this->learningPath($course),
        ];
    }
}

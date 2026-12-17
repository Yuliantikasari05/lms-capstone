<?php

namespace Tests\Feature;

use App\Models\Course;
use App\Models\CourseModule;
use App\Models\Enrollment;
use App\Models\Institution;
use App\Models\Material;
use App\Models\Payment;
use App\Models\Role;
use App\Models\Transaction;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Http;
use Tests\TestCase;

/**
 * Modul pembayaran: checkout Snap sungguhan (gateway di-fake), webhook bertanda tangan,
 * penolakan saat kunci Midtrans belum diatur, pembatasan role/kepemilikan, dan ringkasan Admin.
 */
class PaymentApiTest extends TestCase
{
    use RefreshDatabase;

    private User $mentor;

    private User $employee;

    private User $otherEmployee;

    private User $student;

    private Course $training;

    private Course $program;

    private Institution $institution;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedRbac();

        // Bawaan: kunci Midtrans kosong. Checkout harus ditolak, bukan dilunasi otomatis.
        config(['lms.midtrans.server_key' => null, 'lms.midtrans.client_key' => null, 'lms.midtrans.signature_key' => null]);

        $this->mentor = $this->userWithRole(Role::MENTOR);
        $this->employee = $this->userWithRole(Role::KARYAWAN);
        $this->otherEmployee = $this->userWithRole(Role::KARYAWAN);
        $this->student = $this->userWithRole(Role::SISWA);

        $this->training = Course::factory()->training()->active()->mentoredBy($this->mentor)->create([
            'title' => 'Pelatihan Berbayar',
        ]);
        $this->training->price = 150000;
        $this->training->save();
        $this->module($this->training, 'Modul Pelatihan');

        $owner = $this->userWithRole(Role::LEMBAGA, ['name' => 'Prima Edukasi']);
        $this->institution = new Institution(['name' => 'Prima Edukasi', 'revenue_share_percent' => 80]);
        $this->institution->user_id = $owner->id;
        $this->institution->save();

        $this->program = new Course([
            'type' => Course::TYPE_INSTITUTION,
            'title' => 'Program Premium',
            'description' => 'Program tambahan dari lembaga.',
            'status' => Course::STATUS_ACTIVE,
            'category' => 'akademik',
        ]);
        $this->program->price = 250000;
        $this->program->discount_price = null;
        $this->program->created_by = $owner->id;
        $this->program->save();
        $this->module($this->program, 'Modul Program');
    }

    private function module(Course $course, string $title): void
    {
        $module = new CourseModule(['title' => $title, 'position' => 1]);
        $module->course_id = $course->id;
        $module->save();

        $material = new Material([
            'title' => 'Materi '.$title,
            'type' => Material::TYPE_LINK,
            'external_url' => 'https://contoh.test/'.$course->id,
            'position' => 1,
            'xp_points' => 0,
        ]);
        $material->course_module_id = $module->id;
        $material->save();
    }

    private function as(User $user): static
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs($user, 'web');
    }

    /** Aktifkan gateway palsu: Snap mengembalikan token, status pelunasan lewat webhook bertanda tangan. */
    private function configureGateway(): void
    {
        config([
            'lms.midtrans.server_key' => 'SB-Mid-server-uji',
            'lms.midtrans.client_key' => 'SB-Mid-client-uji',
            'lms.midtrans.signature_key' => 'SB-Mid-server-uji',
            'lms.midtrans.is_production' => false,
        ]);

        Http::fake([
            '*api.sandbox.midtrans.com/snap/v1/transactions*' => Http::response([
                'token' => 'snap-uji',
                'redirect_url' => 'https://app.sandbox.midtrans.com/snap/v4/redirection/snap-uji',
            ], 201),
        ]);
    }

    /** Kirim notifikasi pelunasan yang tanda tangannya sah untuk order tersebut. */
    private function settle(string $orderId, int $amount): void
    {
        $gross = number_format($amount, 2, '.', '');

        $this->postJson('/api/v1/payments/notification', [
            'order_id' => $orderId,
            'status_code' => '200',
            'gross_amount' => $gross,
            'transaction_status' => 'settlement',
            'fraud_status' => 'accept',
            'payment_type' => 'qris',
            'transaction_id' => 'trx-'.$orderId,
            'signature_key' => hash('sha512', $orderId.'200'.$gross.'SB-Mid-server-uji'),
        ])->assertOk();
    }

    public function test_karyawan_membeli_pelatihan_lewat_checkout_dan_mendapat_akses(): void
    {
        $this->configureGateway();

        $response = $this->as($this->employee)
            ->postJson("/api/v1/payments/courses/{$this->training->id}")
            ->assertOk()
            ->assertJsonPath('data.status', Payment::STATUS_PENDING)
            ->assertJsonPath('data.amount', 150000)
            ->assertJsonPath('data.snap_token', 'snap-uji')
            ->assertJsonPath('meta.ready', true);

        $orderId = $response->json('data.order_id');

        // Akses baru terbuka setelah Midtrans menyatakan lunas, bukan saat tombol bayar diklik.
        $this->assertDatabaseMissing('enrollments', ['course_id' => $this->training->id, 'user_id' => $this->employee->id, 'status' => Enrollment::STATUS_ACTIVE]);
        $this->settle($orderId, 150000);

        $this->assertDatabaseHas('payments', ['order_id' => $orderId, 'user_id' => $this->employee->id, 'status' => Payment::STATUS_PAID]);
        $this->assertDatabaseHas('enrollments', [
            'course_id' => $this->training->id,
            'user_id' => $this->employee->id,
            'status' => Enrollment::STATUS_ACTIVE,
            'source' => Enrollment::SOURCE_PURCHASE,
        ]);
        $this->assertDatabaseHas('transactions', [
            'reference' => $orderId,
            'net_amount' => 150000,
            'platform_amount' => 150000,
            'institution_amount' => 0,
        ]);

        $this->as($this->employee)
            ->postJson("/api/v1/payments/courses/{$this->training->id}")
            ->assertUnprocessable();
    }

    public function test_checkout_tanpa_kunci_midtrans_ditolak_tanpa_melunasi(): void
    {
        $this->as($this->employee)
            ->postJson("/api/v1/payments/courses/{$this->training->id}")
            ->assertUnprocessable()
            ->assertJsonValidationErrors('payment');

        $this->assertDatabaseMissing('payments', ['user_id' => $this->employee->id, 'status' => Payment::STATUS_PAID]);
        $this->assertDatabaseMissing('enrollments', ['course_id' => $this->training->id, 'user_id' => $this->employee->id, 'status' => Enrollment::STATUS_ACTIVE]);
    }

    public function test_siswa_membeli_program_lembaga_dan_bagi_hasil_dicatat(): void
    {
        $this->configureGateway();

        $response = $this->as($this->student)
            ->postJson("/api/v1/payments/courses/{$this->program->id}")
            ->assertOk()
            ->assertJsonPath('data.status', Payment::STATUS_PENDING);

        $orderId = $response->json('data.order_id');
        $this->settle($orderId, 250000);

        $transaction = Transaction::query()->where('reference', $orderId)->firstOrFail();
        $this->assertSame($this->institution->id, $transaction->institution_id);
        $this->assertSame(80, $transaction->institution_share_percent);
        $this->assertSame(200000, $transaction->institution_amount);
        $this->assertSame(50000, $transaction->platform_amount);

        // Pemilik program (akun Lembaga) diberi tahu ada siswa yang membeli programnya.
        $ownerNotification = $this->institution->user->fresh()->notifications()->sole();
        $this->assertSame('roster', $ownerNotification->data['category']);
        $this->assertSame('Program terjual: Program Premium', $ownerNotification->data['title']);
        $this->assertSame('/lembaga/students', $ownerNotification->data['href']);
    }

    public function test_siswa_tidak_bisa_membeli_pelatihan_karyawan_dan_mentor_tidak_bisa_membeli(): void
    {
        $this->as($this->student)->postJson("/api/v1/payments/courses/{$this->training->id}")->assertForbidden();
        $this->as($this->mentor)->postJson("/api/v1/payments/courses/{$this->program->id}")->assertForbidden();
    }

    public function test_webhook_bertanda_tangan_melunasi_tagihan_dan_idempoten(): void
    {
        config(['lms.midtrans.server_key' => 'SB-Mid-server-uji', 'lms.midtrans.client_key' => 'SB-Mid-client-uji']);

        $payment = new Payment([
            'order_id' => 'LMS-UJI-0001',
            'amount' => 150000,
            'status' => Payment::STATUS_PENDING,
        ]);
        $payment->user_id = $this->employee->id;
        $payment->course_id = $this->training->id;
        $payment->save();

        $payload = [
            'order_id' => 'LMS-UJI-0001',
            'status_code' => '200',
            'gross_amount' => '150000.00',
            'transaction_status' => 'settlement',
            'fraud_status' => 'accept',
            'payment_type' => 'qris',
            'transaction_id' => 'trx-uji-1',
        ];
        $payload['signature_key'] = hash('sha512', 'LMS-UJI-0001'.'200'.'150000.00'.'SB-Mid-server-uji');

        $this->postJson('/api/v1/payments/notification', $payload)->assertOk();
        $this->postJson('/api/v1/payments/notification', $payload)->assertOk();

        $this->assertDatabaseHas('payments', ['order_id' => 'LMS-UJI-0001', 'status' => Payment::STATUS_PAID, 'payment_type' => 'qris']);
        $this->assertDatabaseCount('transactions', 1);
        $this->assertDatabaseHas('enrollments', [
            'course_id' => $this->training->id,
            'user_id' => $this->employee->id,
            'status' => Enrollment::STATUS_ACTIVE,
        ]);
    }

    public function test_webhook_dengan_tanda_tangan_salah_ditolak(): void
    {
        config(['lms.midtrans.server_key' => 'SB-Mid-server-uji', 'lms.midtrans.client_key' => 'SB-Mid-client-uji']);

        $payment = new Payment(['order_id' => 'LMS-UJI-0002', 'amount' => 150000, 'status' => Payment::STATUS_PENDING]);
        $payment->user_id = $this->employee->id;
        $payment->course_id = $this->training->id;
        $payment->save();

        $this->postJson('/api/v1/payments/notification', [
            'order_id' => 'LMS-UJI-0002',
            'status_code' => '200',
            'gross_amount' => '150000.00',
            'transaction_status' => 'settlement',
            'signature_key' => 'palsu',
        ])->assertForbidden();

        $this->assertSame(Payment::STATUS_PENDING, $payment->refresh()->status);
    }

    public function test_riwayat_pembayaran_hanya_milik_sendiri(): void
    {
        $this->configureGateway();

        $response = $this->as($this->employee)->postJson("/api/v1/payments/courses/{$this->training->id}")->assertOk();
        $paymentId = $response->json('data.id');

        $this->as($this->employee)->getJson('/api/v1/payments')->assertOk()->assertJsonCount(1, 'data');
        $this->as($this->otherEmployee)->getJson("/api/v1/payments/{$paymentId}")->assertNotFound();
        $this->as($this->otherEmployee)->getJson('/api/v1/payments')->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_admin_melihat_seluruh_pembayaran_dan_ringkasan_bagi_hasil(): void
    {
        $this->configureGateway();

        $trainingOrder = $this->as($this->employee)->postJson("/api/v1/payments/courses/{$this->training->id}")->assertOk()->json('data.order_id');
        $this->settle($trainingOrder, 150000);

        $programOrder = $this->as($this->student)->postJson("/api/v1/payments/courses/{$this->program->id}")->assertOk()->json('data.order_id');
        $this->settle($programOrder, 250000);

        $admin = $this->userWithRole(Role::ADMIN);

        $this->as($admin)
            ->getJson('/api/v1/admin/payments')
            ->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonPath('meta.counts.paid', 2)
            ->assertJsonPath('meta.revenue.gross', 400000)
            ->assertJsonPath('meta.revenue.institution_amount', 200000)
            ->assertJsonPath('meta.revenue.platform_amount', 200000);

        $this->as($this->employee)->getJson('/api/v1/admin/payments')->assertForbidden();
    }
}

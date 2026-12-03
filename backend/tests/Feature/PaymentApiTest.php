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
use Tests\TestCase;

/**
 * Modul pembayaran: checkout (mode simulasi tanpa kunci Midtrans), webhook bertanda tangan,
 * pembatasan role/kepemilikan, dan ringkasan Admin.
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

        // Mode simulasi: tidak ada kunci Midtrans pada pengujian, jadi checkout langsung lunas.
        config(['lms.midtrans.server_key' => null, 'lms.midtrans.client_key' => null]);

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

    public function test_karyawan_membeli_pelatihan_lewat_checkout_dan_mendapat_akses(): void
    {
        $response = $this->as($this->employee)
            ->postJson("/api/v1/payments/courses/{$this->training->id}")
            ->assertCreated()
            ->assertJsonPath('data.status', Payment::STATUS_PAID)
            ->assertJsonPath('data.amount', 150000)
            ->assertJsonPath('meta.simulated', true);

        $orderId = $response->json('data.order_id');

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

    public function test_siswa_membeli_program_lembaga_dan_bagi_hasil_dicatat(): void
    {
        $response = $this->as($this->student)
            ->postJson("/api/v1/payments/courses/{$this->program->id}")
            ->assertCreated()
            ->assertJsonPath('data.status', Payment::STATUS_PAID);

        $transaction = Transaction::query()->where('reference', $response->json('data.order_id'))->firstOrFail();
        $this->assertSame($this->institution->id, $transaction->institution_id);
        $this->assertSame(80, $transaction->institution_share_percent);
        $this->assertSame(200000, $transaction->institution_amount);
        $this->assertSame(50000, $transaction->platform_amount);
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
        $response = $this->as($this->employee)->postJson("/api/v1/payments/courses/{$this->training->id}")->assertCreated();
        $paymentId = $response->json('data.id');

        $this->as($this->employee)->getJson('/api/v1/payments')->assertOk()->assertJsonCount(1, 'data');
        $this->as($this->otherEmployee)->getJson("/api/v1/payments/{$paymentId}")->assertNotFound();
        $this->as($this->otherEmployee)->getJson('/api/v1/payments')->assertOk()->assertJsonCount(0, 'data');
    }

    public function test_admin_melihat_seluruh_pembayaran_dan_ringkasan_bagi_hasil(): void
    {
        $this->as($this->employee)->postJson("/api/v1/payments/courses/{$this->training->id}")->assertCreated();
        $this->as($this->student)->postJson("/api/v1/payments/courses/{$this->program->id}")->assertCreated();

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

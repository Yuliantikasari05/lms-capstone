<?php

namespace Tests\Feature;

use App\Models\Assignment;
use App\Models\AssignmentSubmission;
use App\Models\Certificate;
use App\Models\ClassSession;
use App\Models\Course;
use App\Models\CourseModule;
use App\Models\Enrollment;
use App\Models\Material;
use App\Models\Role;
use App\Models\SessionAttendance;
use App\Models\User;
use App\Notifications\LearningNotification;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Notification;
use Tests\TestCase;

class CertificateApiTest extends TestCase
{
    use RefreshDatabase;

    private User $mentor;

    private User $employee;

    private User $otherEmployee;

    private User $admin;

    private Course $course;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedRbac();

        $this->mentor = $this->userWithRole(Role::MENTOR, ['name' => 'Rina Kusumawati']);
        $this->employee = $this->userWithRole(Role::KARYAWAN, ['name' => 'Rudi Hartono']);
        $this->otherEmployee = $this->userWithRole(Role::KARYAWAN, ['name' => 'Sari Wulandari']);
        $this->admin = $this->userWithRole(Role::ADMIN, ['name' => 'Admin LMS']);

        $this->course = Course::factory()->training()->active()->mentoredBy($this->mentor)->create([
            'title' => 'Advanced Data Security',
            'description' => 'Keamanan data dan tata kelola informasi',
        ]);
        $this->course->price = 150000;
        $this->course->save();

        Enrollment::factory()->create([
            'course_id' => $this->course->id,
            'user_id' => $this->employee->id,
            'status' => Enrollment::STATUS_ACTIVE,
        ]);
    }

    private function as(User $user): static
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs($user, 'web');
    }

    /** Menyiapkan evaluasi yang sudah dinilai dan kehadiran penuh agar syarat sertifikat terpenuhi. */
    private function makeEligible(): Assignment
    {
        $assignment = new Assignment([
            'title' => 'Evaluasi Akhir',
            'kind' => Assignment::KIND_EXAM,
            'starts_at' => now()->subDays(10),
            'due_at' => now()->subDays(2),
            'max_score' => 100,
            'allow_late' => true,
            'late_penalty' => 0,
            'xp_points' => 0,
            'status' => Assignment::STATUS_APPROVED,
            'is_active' => true,
        ]);
        $assignment->course_id = $this->course->id;
        $assignment->created_by = $this->mentor->id;
        $assignment->save();

        AssignmentSubmission::query()->create([
            'assignment_id' => $assignment->id,
            'user_id' => $this->employee->id,
            'submitted_at' => now()->subDays(5),
            'status' => AssignmentSubmission::STATUS_GRADED,
            'score' => 85,
            'graded_at' => now()->subDays(4),
        ]);

        $session = new ClassSession([
            'title' => 'Sesi Akhir',
            'starts_at' => now()->subDays(20),
            'ends_at' => now()->subDays(20)->addHours(2),
            'mode' => ClassSession::MODE_ONLINE,
            'status' => ClassSession::STATUS_SCHEDULED,
        ]);
        $session->course_id = $this->course->id;
        $session->save();

        SessionAttendance::query()->create([
            'class_session_id' => $session->id,
            'user_id' => $this->employee->id,
            'joined_at' => $session->starts_at,
        ]);

        return $assignment;
    }

    public function test_pengajuan_ditolak_bila_nilai_dan_kehadiran_belum_terpenuhi(): void
    {
        $assignment = new Assignment([
            'title' => 'Evaluasi Belum Dinilai',
            'kind' => Assignment::KIND_TASK,
            'max_score' => 100,
            'status' => Assignment::STATUS_APPROVED,
            'is_active' => true,
        ]);
        $assignment->course_id = $this->course->id;
        $assignment->created_by = $this->mentor->id;
        $assignment->save();

        $this->as($this->employee)
            ->postJson('/api/v1/karyawan/certificates', ['course_id' => $this->course->id])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['certificate']);

        $this->assertDatabaseCount('certificates', 0);
    }

    public function test_pengajuan_ditolak_bila_materi_belum_selesai(): void
    {
        $module = new CourseModule(['title' => 'Modul Wajib', 'position' => 1]);
        $module->course_id = $this->course->id;
        $module->save();

        $material = new Material([
            'title' => 'Materi Wajib',
            'type' => Material::TYPE_VIDEO,
            'external_url' => 'https://contoh.test/materi-wajib',
            'duration_minutes' => 30,
            'xp_points' => 0,
            'position' => 1,
        ]);
        $material->course_module_id = $module->id;
        $material->save();

        $this->makeEligible();

        $this->as($this->employee)
            ->postJson('/api/v1/karyawan/certificates', ['course_id' => $this->course->id])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['certificate']);

        $this->assertDatabaseCount('certificates', 0);
    }

    public function test_pengajuan_memenuhi_syarat_memberi_notifikasi_ke_admin(): void
    {
        Notification::fake();
        $this->makeEligible();

        $this->as($this->employee)
            ->postJson('/api/v1/karyawan/certificates', ['course_id' => $this->course->id])
            ->assertCreated()
            ->assertJsonPath('data.status', Certificate::STATUS_PENDING)
            ->assertJsonPath('data.title', 'Advanced Data Security');

        $this->assertDatabaseHas('certificates', [
            'user_id' => $this->employee->id,
            'course_id' => $this->course->id,
            'status' => Certificate::STATUS_PENDING,
        ]);

        Notification::assertSentTo(
            $this->admin,
            LearningNotification::class,
            fn (LearningNotification $notification) => $notification->category === LearningNotification::CATEGORY_ASSESSMENT
                && $notification->href === '/admin/certificates',
        );
    }

    public function test_admin_menyetujui_lalu_karyawan_mengunduh_pdf(): void
    {
        Notification::fake();
        $this->makeEligible();
        $this->as($this->employee)->postJson('/api/v1/karyawan/certificates', ['course_id' => $this->course->id])->assertCreated();
        $certificate = Certificate::query()->firstOrFail();

        $this->as($this->admin)
            ->getJson('/api/v1/admin/certificates')
            ->assertOk()
            ->assertJsonCount(1, 'data')
            ->assertJsonPath('meta.counts.pending', 1);

        $this->as($this->admin)
            ->patchJson("/api/v1/admin/certificates/{$certificate->id}", ['decision' => Certificate::STATUS_APPROVED])
            ->assertOk()
            ->assertJsonPath('data.status', Certificate::STATUS_APPROVED)
            ->assertJsonPath('data.number', fn ($number) => is_string($number) && str_starts_with($number, 'NO. '));

        Notification::assertSentTo(
            $this->employee,
            LearningNotification::class,
            fn (LearningNotification $notification) => $notification->href === '/karyawan/certificates',
        );

        $response = $this->as($this->employee)->get("/api/v1/karyawan/certificates/{$certificate->id}/download");
        $response->assertOk();
        $response->assertHeader('Content-Type', 'application/pdf');

        $pdf = $response->getContent();
        $this->assertStringStartsWith('%PDF-1.4', $pdf);
        // Nomor sudah berprefiks "NO. "; PDF tidak boleh menambahkannya lagi seperti di detail.
        $this->assertSame(1, substr_count($pdf, 'NO. '));
        $this->assertStringContainsString('Rudi Hartono', $pdf);
        $this->assertStringContainsString('Rina Kusumawati', $pdf);
    }

    public function test_sertifikat_belum_disetujui_tidak_bisa_diunduh(): void
    {
        $this->makeEligible();
        $this->as($this->employee)->postJson('/api/v1/karyawan/certificates', ['course_id' => $this->course->id])->assertCreated();
        $certificate = Certificate::query()->firstOrFail();

        $this->as($this->employee)
            ->get("/api/v1/karyawan/certificates/{$certificate->id}/download")
            ->assertForbidden();
    }

    public function test_penolakan_wajib_alasan_dan_bisa_diajukan_ulang(): void
    {
        $this->makeEligible();
        $this->as($this->employee)->postJson('/api/v1/karyawan/certificates', ['course_id' => $this->course->id])->assertCreated();
        $certificate = Certificate::query()->firstOrFail();

        $this->as($this->admin)
            ->patchJson("/api/v1/admin/certificates/{$certificate->id}", ['decision' => Certificate::STATUS_REJECTED])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['note']);

        $this->as($this->admin)
            ->patchJson("/api/v1/admin/certificates/{$certificate->id}", [
                'decision' => Certificate::STATUS_REJECTED,
                'note' => 'Lampiran evaluasi belum lengkap.',
            ])
            ->assertOk()
            ->assertJsonPath('data.status', Certificate::STATUS_REJECTED);

        $this->as($this->employee)
            ->getJson('/api/v1/karyawan/certificates')
            ->assertOk()
            ->assertJsonPath('data.0.can_resubmit', true)
            ->assertJsonPath('data.0.rejected_reason', 'Lampiran evaluasi belum lengkap.');

        $this->as($this->employee)
            ->postJson("/api/v1/karyawan/certificates/{$certificate->id}/resubmit")
            ->assertOk()
            ->assertJsonPath('data.status', Certificate::STATUS_PENDING);
    }

    public function test_sertifikat_karyawan_lain_tidak_bisa_dilihat_atau_diunduh(): void
    {
        $this->makeEligible();
        $this->as($this->employee)->postJson('/api/v1/karyawan/certificates', ['course_id' => $this->course->id])->assertCreated();
        $certificate = Certificate::query()->firstOrFail();

        $this->as($this->otherEmployee)
            ->getJson("/api/v1/karyawan/certificates/{$certificate->id}")
            ->assertForbidden();

        $this->as($this->otherEmployee)
            ->get("/api/v1/karyawan/certificates/{$certificate->id}/download")
            ->assertForbidden();
    }

    public function test_hanya_admin_pemegang_izin_yang_bisa_mereview_sertifikat(): void
    {
        $this->as($this->mentor)
            ->getJson('/api/v1/admin/certificates')
            ->assertForbidden();

        $this->as($this->employee)
            ->getJson('/api/v1/admin/certificates')
            ->assertForbidden();

        $this->as($this->admin)
            ->getJson('/api/v1/admin/certificates')
            ->assertOk();
    }

    public function test_pengajuan_kedua_untuk_pelatihan_yang_sama_ditolak(): void
    {
        $this->makeEligible();
        $this->as($this->employee)->postJson('/api/v1/karyawan/certificates', ['course_id' => $this->course->id])->assertCreated();

        $this->as($this->employee)
            ->postJson('/api/v1/karyawan/certificates', ['course_id' => $this->course->id])
            ->assertUnprocessable();
    }

    public function test_pengajuan_ditolak_selama_masih_ada_sesi_yang_belum_selesai(): void
    {
        $this->makeEligible();

        $session = new ClassSession([
            'title' => 'Sesi Mendatang',
            'starts_at' => now()->addDays(3),
            'ends_at' => now()->addDays(3)->addHours(2),
            'mode' => ClassSession::MODE_ONLINE,
            'status' => ClassSession::STATUS_SCHEDULED,
        ]);
        $session->course_id = $this->course->id;
        $session->save();

        $response = $this->as($this->employee)
            ->postJson('/api/v1/karyawan/certificates', ['course_id' => $this->course->id])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['certificate']);

        $this->assertStringContainsString('seluruh sesi selesai', $response->json('errors.certificate.0'));
        $this->assertDatabaseCount('certificates', 0);
    }

    public function test_sesi_lampau_tanpa_kehadiran_mengunci_sertifikat(): void
    {
        $this->makeEligible();
        SessionAttendance::query()->delete();

        $response = $this->as($this->employee)
            ->postJson('/api/v1/karyawan/certificates', ['course_id' => $this->course->id])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['certificate']);

        $this->assertStringContainsString('Kehadiran minimal', $response->json('errors.certificate.0'));
        $this->assertDatabaseCount('certificates', 0);
    }

    public function test_detail_pelatihan_mengunci_sertifikat_sampai_sesi_selesai(): void
    {
        $this->makeEligible();

        $session = new ClassSession([
            'title' => 'Sesi Mendatang',
            'starts_at' => now()->addDays(2),
            'ends_at' => now()->addDays(2)->addHours(2),
            'mode' => ClassSession::MODE_ONLINE,
            'status' => ClassSession::STATUS_SCHEDULED,
        ]);
        $session->course_id = $this->course->id;
        $session->save();

        $this->as($this->employee)
            ->getJson('/api/v1/karyawan/courses/'.$this->course->id)
            ->assertOk()
            ->assertJsonPath('data.certificate.eligibility.eligible', false)
            ->assertJsonPath('data.certificate.eligibility.sessions.met', false)
            ->assertJsonPath('data.certificate.eligibility.sessions.pending', 1)
            ->assertJsonPath('data.certificate.eligibility.attendance.met', false)
            ->assertJsonPath('data.certificate.eligibility.materials.met', true);
    }

    /** Webinar tanpa sesi belum pernah dilaksanakan, jadi sertifikat belum boleh diajukan. */
    public function test_webinar_tanpa_sesi_belum_boleh_diajukan_sertifikat(): void
    {
        $webinar = Course::factory()->webinar()->active()->mentoredBy($this->mentor)->create([
            'title' => 'Webinar Tanpa Jadwal',
        ]);

        Enrollment::factory()->create([
            'course_id' => $webinar->id,
            'user_id' => $this->employee->id,
            'status' => Enrollment::STATUS_ACTIVE,
        ]);

        $assignment = new Assignment([
            'title' => 'Evaluasi Webinar',
            'kind' => Assignment::KIND_EXAM,
            'max_score' => 100,
            'status' => Assignment::STATUS_APPROVED,
            'is_active' => true,
        ]);
        $assignment->course_id = $webinar->id;
        $assignment->created_by = $this->mentor->id;
        $assignment->save();

        AssignmentSubmission::query()->create([
            'assignment_id' => $assignment->id,
            'user_id' => $this->employee->id,
            'submitted_at' => now()->subDay(),
            'status' => AssignmentSubmission::STATUS_GRADED,
            'score' => 90,
            'graded_at' => now()->subDay(),
        ]);

        $response = $this->as($this->employee)
            ->postJson('/api/v1/karyawan/certificates', ['course_id' => $webinar->id])
            ->assertUnprocessable()
            ->assertJsonValidationErrors(['certificate']);

        $this->assertStringContainsString('Belum ada sesi webinar', $response->json('errors.certificate.0'));
        $this->assertDatabaseCount('certificates', 0);

        // Setelah sesi dijadwalkan dan selesai, sertifikat baru bisa diajukan.
        $session = new ClassSession([
            'title' => 'Sesi Webinar',
            'starts_at' => now()->subDays(2),
            'ends_at' => now()->subDays(2)->addHours(2),
            'mode' => ClassSession::MODE_ONLINE,
            'status' => ClassSession::STATUS_SCHEDULED,
        ]);
        $session->course_id = $webinar->id;
        $session->save();

        SessionAttendance::query()->create([
            'class_session_id' => $session->id,
            'user_id' => $this->employee->id,
            'joined_at' => $session->starts_at,
        ]);

        $this->as($this->employee)
            ->postJson('/api/v1/karyawan/certificates', ['course_id' => $webinar->id])
            ->assertCreated();
    }

    /** Webinar selesai: menyiapkan webinar dengan materi dan evaluasi yang sengaja belum dikerjakan. */
    private function finishedWebinarWithUntouchedWork(): Course
    {
        $webinar = Course::factory()->webinar()->active()->mentoredBy($this->mentor)->create(['title' => 'Webinar Selesai']);
        Enrollment::factory()->create(['course_id' => $webinar->id, 'user_id' => $this->employee->id, 'status' => Enrollment::STATUS_ACTIVE]);
        Enrollment::factory()->create(['course_id' => $webinar->id, 'user_id' => $this->otherEmployee->id, 'status' => Enrollment::STATUS_ACTIVE]);

        $module = new CourseModule(['title' => 'Slide Webinar', 'position' => 1]);
        $module->course_id = $webinar->id;
        $module->save();
        $material = new Material(['title' => 'Slide', 'type' => Material::TYPE_LINK, 'external_url' => 'https://contoh.test/slide', 'xp_points' => 0, 'position' => 1]);
        $material->course_module_id = $module->id;
        $material->save();

        $assignment = new Assignment(['title' => 'Kuis Webinar', 'kind' => Assignment::KIND_QUIZ, 'max_score' => 100, 'status' => Assignment::STATUS_APPROVED, 'is_active' => true]);
        $assignment->course_id = $webinar->id;
        $assignment->created_by = $this->mentor->id;
        $assignment->save();

        $session = new ClassSession([
            'title' => 'Sesi Webinar',
            'starts_at' => now()->subDay(),
            'ends_at' => now()->subDay()->addHours(2),
            'mode' => ClassSession::MODE_ONLINE,
            'status' => ClassSession::STATUS_SCHEDULED,
        ]);
        $session->course_id = $webinar->id;
        $session->save();

        // Hanya Rudi yang menekan "Bergabung"; Sari terdaftar tetapi tidak hadir.
        SessionAttendance::query()->create(['class_session_id' => $session->id, 'user_id' => $this->employee->id, 'joined_at' => $session->starts_at]);

        return $webinar;
    }

    /** Aturan 17 Des 2026: webinar selesai + hadir = boleh mengajukan, tanpa syarat materi dan evaluasi. */
    public function test_peserta_webinar_yang_hadir_langsung_bisa_mengajukan_setelah_webinar_selesai(): void
    {
        $webinar = $this->finishedWebinarWithUntouchedWork();

        $this->as($this->employee)
            ->getJson("/api/v1/karyawan/courses/{$webinar->id}")
            ->assertOk()
            ->assertJsonPath('data.certificate.eligibility.eligible', true)
            ->assertJsonPath('data.certificate.eligibility.reasons', [])
            ->assertJsonPath('data.certificate.eligibility.attendance.minimum', null);

        $this->as($this->employee)
            ->postJson('/api/v1/karyawan/certificates', ['course_id' => $webinar->id])
            ->assertCreated();

        // Tetap melalui review Admin.
        $this->assertSame(Certificate::STATUS_PENDING, Certificate::query()->where('course_id', $webinar->id)->value('status'));
    }

    public function test_peserta_webinar_yang_tidak_hadir_tidak_bisa_mengajukan(): void
    {
        $webinar = $this->finishedWebinarWithUntouchedWork();

        $response = $this->as($this->otherEmployee)
            ->postJson('/api/v1/karyawan/certificates', ['course_id' => $webinar->id])
            ->assertUnprocessable();

        $this->assertStringContainsString('hanya untuk peserta yang hadir', $response->json('errors.certificate.0'));
        $this->assertDatabaseCount('certificates', 0);
    }

    public function test_webinar_yang_belum_selesai_belum_bisa_diajukan_walau_sudah_bergabung(): void
    {
        $webinar = $this->finishedWebinarWithUntouchedWork();
        $upcoming = new ClassSession([
            'title' => 'Sesi Lanjutan',
            'starts_at' => now()->addDay(),
            'ends_at' => now()->addDay()->addHour(),
            'mode' => ClassSession::MODE_ONLINE,
            'status' => ClassSession::STATUS_SCHEDULED,
        ]);
        $upcoming->course_id = $webinar->id;
        $upcoming->save();

        $response = $this->as($this->employee)
            ->postJson('/api/v1/karyawan/certificates', ['course_id' => $webinar->id])
            ->assertUnprocessable();

        $this->assertStringContainsString('setelah webinar selesai', $response->json('errors.certificate.0'));
    }
}

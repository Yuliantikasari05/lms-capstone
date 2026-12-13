<?php

namespace Tests\Feature;

use App\Models\AttendanceRecord;
use App\Models\ClassSession;
use App\Models\Course;
use App\Models\Enrollment;
use App\Models\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * Absensi sesi: Mentor pengampu mengisi kehadiran pesertanya, Admin boleh mengoreksi semua kursus,
 * peserta hanya bisa melihat absensinya sendiri.
 */
class AttendanceApiTest extends TestCase
{
    use RefreshDatabase;

    private User $mentor;

    private User $otherMentor;

    private User $employee;

    private User $outsider;

    private Course $course;

    private ClassSession $session;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedRbac();

        $this->mentor = $this->userWithRole(Role::MENTOR);
        $this->otherMentor = $this->userWithRole(Role::MENTOR);
        $this->employee = $this->userWithRole(Role::KARYAWAN);
        $this->outsider = $this->userWithRole(Role::KARYAWAN);

        $this->course = Course::factory()->training()->active()->mentoredBy($this->mentor)->create([
            'title' => 'Pelatihan Absensi',
        ]);

        Enrollment::factory()->create([
            'course_id' => $this->course->id,
            'user_id' => $this->employee->id,
            'status' => Enrollment::STATUS_ACTIVE,
        ]);

        $this->session = new ClassSession([
            'title' => 'Pertemuan Absensi',
            'starts_at' => now()->subDay(),
            'ends_at' => now()->subDay()->addHours(2),
            'mode' => ClassSession::MODE_ONLINE,
            'status' => ClassSession::STATUS_SCHEDULED,
        ]);
        $this->session->course_id = $this->course->id;
        $this->session->save();
    }

    private function as(User $user): static
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs($user, 'web');
    }

    public function test_mentor_melihat_peserta_dan_mengisi_absensi_sesinya(): void
    {
        $this->as($this->mentor)
            ->getJson("/api/v1/sessions/{$this->session->id}/attendances")
            ->assertOk()
            ->assertJsonPath('data.items.0.user_id', $this->employee->id)
            ->assertJsonPath('data.items.0.status', null)
            ->assertJsonPath('meta.can_manage', true);

        $this->as($this->mentor)
            ->putJson("/api/v1/sessions/{$this->session->id}/attendances", [
                'records' => [[
                    'user_id' => $this->employee->id,
                    'status' => AttendanceRecord::STATUS_HADIR,
                    'note' => 'Hadir tepat waktu.',
                ]],
            ])
            ->assertOk()
            ->assertJsonPath('data.summary.hadir', 1)
            ->assertJsonPath('data.summary.belum', 0)
            ->assertJsonPath('data.summary.percent', 100)
            ->assertJsonPath('data.items.0.recorded_by', $this->mentor->name);

        $this->assertDatabaseHas('attendance_records', [
            'class_session_id' => $this->session->id,
            'user_id' => $this->employee->id,
            'status' => AttendanceRecord::STATUS_HADIR,
            'note' => 'Hadir tepat waktu.',
            'recorded_by' => $this->mentor->id,
        ]);
        $this->assertDatabaseHas('audit_logs', ['action' => 'attendance.updated']);
    }

    public function test_mentor_lain_tidak_boleh_mengakses_sesi_ini(): void
    {
        $this->as($this->otherMentor)
            ->getJson("/api/v1/sessions/{$this->session->id}/attendances")
            ->assertForbidden();

        $this->as($this->otherMentor)
            ->putJson("/api/v1/sessions/{$this->session->id}/attendances", [
                'records' => [['user_id' => $this->employee->id, 'status' => AttendanceRecord::STATUS_ALPA]],
            ])
            ->assertForbidden();

        $this->assertDatabaseCount('attendance_records', 0);
    }

    public function test_admin_boleh_mengisi_absensi_kursus_mentor(): void
    {
        $admin = $this->userWithRole(Role::ADMIN);

        $this->as($admin)
            ->putJson("/api/v1/sessions/{$this->session->id}/attendances", [
                'records' => [['user_id' => $this->employee->id, 'status' => AttendanceRecord::STATUS_IZIN]],
            ])
            ->assertOk()
            ->assertJsonPath('data.summary.izin', 1);

        $this->assertDatabaseHas('attendance_records', [
            'class_session_id' => $this->session->id,
            'status' => AttendanceRecord::STATUS_IZIN,
            'recorded_by' => $admin->id,
        ]);
    }

    public function test_peserta_tidak_boleh_membuka_absensi_sesi_dan_hanya_melihat_miliknya(): void
    {
        $this->as($this->employee)
            ->getJson("/api/v1/sessions/{$this->session->id}/attendances")
            ->assertForbidden();

        AttendanceRecord::query()->create([
            'class_session_id' => $this->session->id,
            'user_id' => $this->employee->id,
            'status' => AttendanceRecord::STATUS_SAKIT,
            'recorded_by' => $this->mentor->id,
            'recorded_at' => now(),
        ]);

        $this->as($this->employee)
            ->getJson('/api/v1/karyawan/attendance')
            ->assertOk()
            ->assertJsonPath('data.0.status', AttendanceRecord::STATUS_SAKIT)
            ->assertJsonPath('data.0.status_label', 'Sakit')
            ->assertJsonPath('meta.summary.sakit', 1);

        // Peserta lain tidak melihat apa pun.
        $this->as($this->outsider)
            ->getJson('/api/v1/karyawan/attendance')
            ->assertOk()
            ->assertJsonCount(0, 'data');
    }

    public function test_status_kosong_mengembalikan_absensi_ke_belum_diisi(): void
    {
        AttendanceRecord::query()->create([
            'class_session_id' => $this->session->id,
            'user_id' => $this->employee->id,
            'status' => AttendanceRecord::STATUS_ALPA,
            'recorded_by' => $this->mentor->id,
            'recorded_at' => now(),
        ]);

        $this->as($this->mentor)
            ->putJson("/api/v1/sessions/{$this->session->id}/attendances", [
                'records' => [['user_id' => $this->employee->id, 'status' => null]],
            ])
            ->assertOk()
            ->assertJsonPath('data.summary.belum', 1);

        $this->assertDatabaseCount('attendance_records', 0);
    }

    public function test_peserta_yang_tidak_terdaftar_ditolak(): void
    {
        $this->as($this->mentor)
            ->putJson("/api/v1/sessions/{$this->session->id}/attendances", [
                'records' => [['user_id' => $this->outsider->id, 'status' => AttendanceRecord::STATUS_HADIR]],
            ])
            ->assertUnprocessable()
            ->assertJsonValidationErrors('records');
    }
}

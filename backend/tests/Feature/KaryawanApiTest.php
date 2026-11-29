<?php

namespace Tests\Feature;

use App\Models\ClassSession;
use App\Models\Course;
use App\Models\CourseModule;
use App\Models\Enrollment;
use App\Models\Material;
use App\Models\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class KaryawanApiTest extends TestCase
{
    use RefreshDatabase;

    private User $mentor;

    private User $employee;

    private User $otherEmployee;

    private Course $training;

    private CourseModule $module;

    private Material $material;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedRbac();

        $this->mentor = $this->userWithRole(Role::MENTOR);
        $this->employee = $this->userWithRole(Role::KARYAWAN, ['name' => 'Rudi Hartono']);
        $this->otherEmployee = $this->userWithRole(Role::KARYAWAN, ['name' => 'Sari Wulandari']);

        $this->training = Course::factory()->training()->active()->mentoredBy($this->mentor)->create([
            'title' => 'Excel untuk Karyawan',
        ]);
        $this->training->price = 150000;
        $this->training->save();

        $this->module = new CourseModule(['title' => 'Rumus Dasar', 'position' => 1]);
        $this->module->course_id = $this->training->id;
        $this->module->save();

        $this->material = new Material([
            'title' => 'Pengenalan Rumus',
            'type' => Material::TYPE_VIDEO,
            'external_url' => 'https://contoh.test/materi',
            'duration_minutes' => 20,
            'xp_points' => 0,
            'position' => 1,
        ]);
        $this->material->course_module_id = $this->module->id;
        $this->material->save();
    }

    private function as(User $user): static
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs($user, 'web');
    }

    public function test_karyawan_melihat_katalog_pelatihan_dan_webinar_aktif(): void
    {
        Course::factory()->webinar()->active()->mentoredBy($this->mentor)->create(['title' => 'Webinar Karier']);
        Course::factory()->academic()->active()->mentoredBy($this->mentor)->create(['title' => 'Kursus Akademik']);
        Course::factory()->training()->mentoredBy($this->mentor)->create(['title' => 'Pelatihan Draf']);

        $this->as($this->employee)
            ->getJson('/api/v1/karyawan/catalog')
            ->assertOk()
            ->assertJsonCount(2, 'data')
            ->assertJsonFragment(['title' => 'Excel untuk Karyawan', 'price' => 150000, 'is_enrolled' => false]);
    }

    public function test_karyawan_membeli_pelatihan_dan_tidak_bisa_membeli_dua_kali(): void
    {
        $this->as($this->employee)
            ->postJson("/api/v1/karyawan/courses/{$this->training->id}/enroll")
            ->assertCreated()
            ->assertJsonPath('data.paid_amount', 150000);

        $this->assertDatabaseHas('enrollments', [
            'course_id' => $this->training->id,
            'user_id' => $this->employee->id,
            'status' => Enrollment::STATUS_ACTIVE,
            'source' => Enrollment::SOURCE_PURCHASE,
        ]);

        $this->as($this->employee)
            ->postJson("/api/v1/karyawan/courses/{$this->training->id}/enroll")
            ->assertUnprocessable();
    }

    public function test_karyawan_tidak_bisa_membeli_kursus_akademik(): void
    {
        $academic = Course::factory()->academic()->active()->mentoredBy($this->mentor)->create();

        $this->as($this->employee)
            ->postJson("/api/v1/karyawan/courses/{$academic->id}/enroll")
            ->assertNotFound();
    }

    public function test_detail_menyembunyikan_tautan_materi_sebelum_dibeli(): void
    {
        $this->as($this->employee)
            ->getJson("/api/v1/karyawan/courses/{$this->training->id}")
            ->assertOk()
            ->assertJsonPath('data.is_enrolled', false)
            ->assertJsonPath('data.modules.0.materials.0.external_url', null);

        $this->as($this->employee)->postJson("/api/v1/karyawan/courses/{$this->training->id}/enroll")->assertCreated();

        $this->as($this->employee)
            ->getJson("/api/v1/karyawan/courses/{$this->training->id}")
            ->assertOk()
            ->assertJsonPath('data.is_enrolled', true)
            ->assertJsonPath('data.modules.0.materials.0.external_url', 'https://contoh.test/materi');
    }

    public function test_progres_materi_dan_waktu_belajar_tercatat(): void
    {
        Enrollment::factory()->create([
            'course_id' => $this->training->id,
            'user_id' => $this->employee->id,
            'status' => Enrollment::STATUS_ACTIVE,
        ]);

        $this->as($this->employee)
            ->postJson("/api/v1/karyawan/materials/{$this->material->id}/complete")
            ->assertOk()
            ->assertJsonPath('data.completed', true)
            ->assertJsonPath('data.progress', 100);

        $this->as($this->employee)
            ->postJson("/api/v1/karyawan/materials/{$this->material->id}/study")
            ->assertOk()
            ->assertJsonPath('data.minutes_today', 1);

        $this->assertDatabaseHas('material_completions', ['user_id' => $this->employee->id, 'material_id' => $this->material->id]);
        $this->assertDatabaseHas('study_logs', ['user_id' => $this->employee->id, 'course_id' => $this->training->id, 'minutes' => 1]);
    }

    public function test_karyawan_tidak_bisa_mengubah_progres_pelatihan_orang_lain(): void
    {
        $this->as($this->otherEmployee)
            ->postJson("/api/v1/karyawan/materials/{$this->material->id}/complete")
            ->assertForbidden();
    }

    public function test_ringkasan_dan_laporan_hanya_memuat_pelatihan_yang_diikuti(): void
    {
        $session = new ClassSession([
            'title' => 'Sesi 1',
            'starts_at' => now()->subDays(3),
            'ends_at' => now()->subDays(3)->addHours(2),
            'mode' => ClassSession::MODE_ONLINE,
            'status' => ClassSession::STATUS_SCHEDULED,
        ]);
        $session->course_id = $this->training->id;
        $session->save();

        Enrollment::factory()->create([
            'course_id' => $this->training->id,
            'user_id' => $this->employee->id,
            'status' => Enrollment::STATUS_ACTIVE,
        ]);
        Course::factory()->training()->active()->mentoredBy($this->mentor)->create(['title' => 'Pelatihan Lain']);

        $this->as($this->employee)
            ->getJson('/api/v1/karyawan/summary')
            ->assertOk()
            ->assertJsonPath('data.active_training.title', 'Excel untuk Karyawan')
            ->assertJsonPath('data.courses_total', 1)
            ->assertJsonPath('data.completion.not_started', 1);

        $this->as($this->employee)
            ->getJson('/api/v1/karyawan/report')
            ->assertOk()
            ->assertJsonCount(12, 'data.months')
            ->assertJsonPath('data.trainings.0.title', 'Excel untuk Karyawan')
            ->assertJsonPath('data.trainings_total', 1);
    }

    public function test_role_lain_ditolak_dari_endpoint_karyawan(): void
    {
        $student = $this->userWithRole(Role::SISWA);
        $admin = $this->userWithRole(Role::ADMIN);

        $this->as($student)->getJson('/api/v1/karyawan/catalog')->assertForbidden();
        $this->as($admin)->getJson('/api/v1/karyawan/catalog')->assertForbidden();
        $this->as($this->mentor)->getJson('/api/v1/karyawan/summary')->assertForbidden();
    }
}

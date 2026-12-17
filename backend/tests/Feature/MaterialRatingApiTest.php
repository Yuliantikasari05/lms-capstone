<?php

namespace Tests\Feature;

use App\Models\Course;
use App\Models\CourseModule;
use App\Models\Enrollment;
use App\Models\Institution;
use App\Models\Material;
use App\Models\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * Rating materi (aturan 17 Des 2026): bintang 1–5 setelah materi ditandai selesai, boleh diubah,
 * rata-rata dan jumlahnya terlihat semua peserta, komentar hanya kembali ke pemiliknya.
 */
class MaterialRatingApiTest extends TestCase
{
    use RefreshDatabase;

    private User $mentor;

    private User $student;

    private User $classmate;

    private Course $course;

    private Material $material;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedRbac();

        $this->mentor = $this->userWithRole(Role::MENTOR);
        $this->student = $this->userWithRole(Role::SISWA);
        $this->classmate = $this->userWithRole(Role::SISWA);

        $this->course = Course::factory()->academic()->active()->mentoredBy($this->mentor)->create(['created_by' => $this->mentor->id]);
        foreach ([$this->student, $this->classmate] as $user) {
            Enrollment::factory()->create(['course_id' => $this->course->id, 'user_id' => $user->id, 'status' => Enrollment::STATUS_ACTIVE]);
        }

        $module = CourseModule::factory()->create(['course_id' => $this->course->id, 'position' => 1]);
        $this->material = Material::factory()->create(['course_module_id' => $module->id, 'title' => 'Belajar Penjumlahan']);
    }

    private function as(User $user): static
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs($user, 'web');
    }

    private function completeAndRate(User $user, int $rating, ?string $comment = null): \Illuminate\Testing\TestResponse
    {
        $this->as($user)->postJson("/api/v1/siswa/materials/{$this->material->id}/complete")->assertOk();

        return $this->as($user)->putJson("/api/v1/siswa/materials/{$this->material->id}/rating", ['rating' => $rating, 'comment' => $comment]);
    }

    public function test_rating_hanya_bisa_diberikan_setelah_materi_selesai(): void
    {
        $this->as($this->student)
            ->putJson("/api/v1/siswa/materials/{$this->material->id}/rating", ['rating' => 5])
            ->assertStatus(422)
            ->assertJsonPath('message', 'Tandai materi selesai terlebih dahulu sebelum memberi rating.');

        $this->assertDatabaseCount('material_ratings', 0);
    }

    public function test_siswa_memberi_lalu_mengubah_rating_tanpa_membuat_baris_baru(): void
    {
        $this->completeAndRate($this->student, 3, 'Cukup jelas')
            ->assertOk()
            ->assertJsonPath('data.average', 3)
            ->assertJsonPath('data.count', 1)
            ->assertJsonPath('data.mine', 3)
            ->assertJsonPath('data.my_comment', 'Cukup jelas');

        $this->as($this->student)
            ->putJson("/api/v1/siswa/materials/{$this->material->id}/rating", ['rating' => 5, 'comment' => '  '])
            ->assertOk()
            ->assertJsonPath('data.mine', 5)
            ->assertJsonPath('data.my_comment', null)
            ->assertJsonPath('data.count', 1);

        $this->assertDatabaseCount('material_ratings', 1);
        $this->assertDatabaseHas('material_ratings', ['user_id' => $this->student->id, 'material_id' => $this->material->id, 'rating' => 5]);
    }

    public function test_rata_rata_terlihat_semua_peserta_tetapi_komentar_hanya_milik_sendiri(): void
    {
        $this->completeAndRate($this->student, 5, 'Mantap')->assertOk();
        $this->completeAndRate($this->classmate, 4)->assertOk();

        $this->as($this->classmate)
            ->getJson("/api/v1/siswa/courses/{$this->course->id}")
            ->assertOk()
            ->assertJsonPath('data.modules.0.materials.0.rating.average', 4.5)
            ->assertJsonPath('data.modules.0.materials.0.rating.count', 2)
            ->assertJsonPath('data.modules.0.materials.0.rating.mine', 4)
            ->assertJsonPath('data.modules.0.materials.0.rating.my_comment', null);

        $this->as($this->student)
            ->getJson("/api/v1/siswa/courses/{$this->course->id}")
            ->assertJsonPath('data.modules.0.materials.0.rating.mine', 5)
            ->assertJsonPath('data.modules.0.materials.0.rating.my_comment', 'Mantap');
    }

    public function test_materi_tanpa_rating_mengembalikan_rata_rata_kosong(): void
    {
        $this->as($this->student)
            ->getJson("/api/v1/siswa/courses/{$this->course->id}")
            ->assertOk()
            ->assertJsonPath('data.modules.0.materials.0.rating', ['average' => null, 'count' => 0, 'mine' => null, 'my_comment' => null]);
    }

    public function test_nilai_rating_harus_1_sampai_5(): void
    {
        $this->as($this->student)->postJson("/api/v1/siswa/materials/{$this->material->id}/complete")->assertOk();

        foreach ([0, 6, 'lima', null] as $invalid) {
            $this->as($this->student)
                ->putJson("/api/v1/siswa/materials/{$this->material->id}/rating", ['rating' => $invalid])
                ->assertStatus(422)
                ->assertJsonValidationErrors('rating');
        }

        $this->as($this->student)
            ->putJson("/api/v1/siswa/materials/{$this->material->id}/rating", ['rating' => 4, 'comment' => str_repeat('a', 501)])
            ->assertStatus(422)
            ->assertJsonValidationErrors('comment');
    }

    public function test_peserta_kursus_lain_dan_role_lain_ditolak(): void
    {
        $outsider = $this->userWithRole(Role::SISWA);
        $this->as($outsider)
            ->putJson("/api/v1/siswa/materials/{$this->material->id}/rating", ['rating' => 5])
            ->assertForbidden();

        $this->as($this->mentor)
            ->putJson("/api/v1/siswa/materials/{$this->material->id}/rating", ['rating' => 5])
            ->assertForbidden();
    }

    public function test_karyawan_memberi_rating_materi_pelatihan(): void
    {
        $employee = $this->userWithRole(Role::KARYAWAN);
        $training = Course::factory()->training()->active()->mentoredBy($this->mentor)->create();
        Enrollment::factory()->create(['course_id' => $training->id, 'user_id' => $employee->id, 'status' => Enrollment::STATUS_ACTIVE]);
        $module = CourseModule::factory()->create(['course_id' => $training->id, 'position' => 1]);
        $material = Material::factory()->create(['course_module_id' => $module->id]);

        $this->as($employee)
            ->putJson("/api/v1/karyawan/materials/{$material->id}/rating", ['rating' => 4])
            ->assertStatus(422);

        $this->as($employee)->postJson("/api/v1/karyawan/materials/{$material->id}/complete")->assertOk();
        $this->as($employee)
            ->putJson("/api/v1/karyawan/materials/{$material->id}/rating", ['rating' => 4, 'comment' => 'Bermanfaat'])
            ->assertOk()
            ->assertJsonPath('data.mine', 4);

        $this->as($employee)
            ->getJson("/api/v1/karyawan/courses/{$training->id}")
            ->assertOk()
            ->assertJsonPath('data.modules.0.materials.0.rating.average', 4)
            ->assertJsonPath('data.modules.0.materials.0.rating.count', 1)
            ->assertJsonPath('data.modules.0.materials.0.rating.mine', 4);

        // Karyawan yang belum membeli tetap melihat rata-rata, tanpa data milik sendiri.
        $buyer = $this->userWithRole(Role::KARYAWAN);
        $this->as($buyer)
            ->getJson("/api/v1/karyawan/courses/{$training->id}")
            ->assertOk()
            ->assertJsonPath('data.modules.0.materials.0.rating.count', 1)
            ->assertJsonPath('data.modules.0.materials.0.rating.mine', null);

        $this->as($buyer)
            ->putJson("/api/v1/karyawan/materials/{$material->id}/rating", ['rating' => 1])
            ->assertForbidden();
    }

    // ------------------------------------------------------------------ pengelola kursus

    public function test_mentor_pengampu_dan_admin_membaca_rating_dan_komentar_dengan_nama(): void
    {
        $this->completeAndRate($this->student, 5, 'Mantap')->assertOk();
        $this->completeAndRate($this->classmate, 2)->assertOk();

        $admin = $this->userWithRole(Role::ADMIN);
        foreach ([$this->mentor, $admin] as $reader) {
            $response = $this->as($reader)->getJson("/api/v1/courses/{$this->course->id}/material-ratings")->assertOk();
            $response->assertJsonPath('data.summary.average', 3.5)
                ->assertJsonPath('data.summary.count', 2)
                ->assertJsonPath('data.summary.comments', 1)
                ->assertJsonPath('data.summary.materials_rated', 1)
                ->assertJsonPath('data.summary.distribution.5', 1)
                ->assertJsonPath('data.summary.distribution.2', 1)
                ->assertJsonPath('data.materials.0.title', 'Belajar Penjumlahan')
                ->assertJsonPath('data.materials.0.count', 2)
                ->assertJsonCount(2, 'data.ratings');

            $comment = collect($response->json('data.ratings'))->firstWhere('comment', 'Mantap');
            $this->assertSame($this->student->name, $comment['user']['name']);
            $this->assertSame('Belajar Penjumlahan', $comment['material']['title']);
        }
    }

    public function test_mentor_lain_dan_peserta_tidak_bisa_membaca_komentar(): void
    {
        $this->completeAndRate($this->student, 5, 'Rahasia')->assertOk();

        $otherMentor = $this->userWithRole(Role::MENTOR);
        foreach ([$otherMentor, $this->student, $this->classmate] as $reader) {
            $this->as($reader)->getJson("/api/v1/courses/{$this->course->id}/material-ratings")->assertForbidden();
        }
    }

    public function test_lembaga_hanya_membaca_rating_program_miliknya(): void
    {
        $owner = $this->userWithRole(Role::LEMBAGA);
        $otherInstitution = $this->userWithRole(Role::LEMBAGA);
        $program = Course::factory()->institution($owner)->active()->create();
        Enrollment::factory()->create(['course_id' => $program->id, 'user_id' => $this->student->id, 'status' => Enrollment::STATUS_ACTIVE]);
        $module = CourseModule::factory()->create(['course_id' => $program->id, 'position' => 1]);
        $material = Material::factory()->create(['course_module_id' => $module->id]);

        $this->as($this->student)->postJson("/api/v1/siswa/materials/{$material->id}/complete")->assertOk();
        $this->as($this->student)->putJson("/api/v1/siswa/materials/{$material->id}/rating", ['rating' => 4, 'comment' => 'Bagus'])->assertOk();

        $this->as($owner)
            ->getJson("/api/v1/courses/{$program->id}/material-ratings")
            ->assertOk()
            ->assertJsonPath('data.ratings.0.comment', 'Bagus')
            ->assertJsonPath('data.ratings.0.user.name', $this->student->name);

        $this->as($otherInstitution)->getJson("/api/v1/courses/{$program->id}/material-ratings")->assertForbidden();
        $this->as($this->mentor)->getJson("/api/v1/courses/{$program->id}/material-ratings")->assertForbidden();
    }

    public function test_kursus_tanpa_rating_mengembalikan_ringkasan_kosong(): void
    {
        $this->as($this->mentor)
            ->getJson("/api/v1/courses/{$this->course->id}/material-ratings")
            ->assertOk()
            ->assertJsonPath('data.summary.average', null)
            ->assertJsonPath('data.summary.count', 0)
            ->assertJsonPath('data.summary.materials_total', 1)
            ->assertJsonPath('data.materials.0.average', null)
            ->assertJsonCount(0, 'data.ratings');
    }

    // ------------------------------------------------------------------ rating kursus (kartu)

    public function test_rating_kursus_adalah_rata_rata_semua_rating_materinya(): void
    {
        $second = Material::factory()->create(['course_module_id' => $this->material->course_module_id]);
        $this->completeAndRate($this->student, 5)->assertOk();
        $this->completeAndRate($this->classmate, 4)->assertOk();
        $this->as($this->student)->postJson("/api/v1/siswa/materials/{$second->id}/complete")->assertOk();
        $this->as($this->student)->putJson("/api/v1/siswa/materials/{$second->id}/rating", ['rating' => 3])->assertOk();

        // (5 + 4 + 3) / 3 = 4,0 dari 3 rating
        $this->as($this->mentor)->getJson('/api/v1/courses')
            ->assertOk()
            ->assertJsonPath('data.0.rating.average', 4)
            ->assertJsonPath('data.0.rating.count', 3);
        $this->as($this->mentor)->getJson("/api/v1/courses/{$this->course->id}")
            ->assertJsonPath('data.rating.count', 3);
        $this->as($this->student)->getJson('/api/v1/siswa/courses')
            ->assertJsonPath('data.0.rating', 4)
            ->assertJsonPath('data.0.ratings_count', 3);

        // Materi yang dihapus tidak ikut dihitung.
        $second->delete();
        $this->as($this->mentor)->getJson("/api/v1/courses/{$this->course->id}")
            ->assertJsonPath('data.rating.average', 4.5)
            ->assertJsonPath('data.rating.count', 2);
    }

    public function test_kursus_tanpa_rating_bernilai_null(): void
    {
        $this->as($this->mentor)->getJson('/api/v1/courses')
            ->assertJsonPath('data.0.rating', ['average' => null, 'count' => 0]);
    }

    public function test_rating_pelatihan_program_dan_profil_lembaga(): void
    {
        $employee = $this->userWithRole(Role::KARYAWAN);
        $training = Course::factory()->training()->active()->mentoredBy($this->mentor)->create();
        Enrollment::factory()->create(['course_id' => $training->id, 'user_id' => $employee->id, 'status' => Enrollment::STATUS_ACTIVE]);
        $trainingMaterial = Material::factory()->create(['course_module_id' => CourseModule::factory()->create(['course_id' => $training->id])->id]);
        $this->as($employee)->postJson("/api/v1/karyawan/materials/{$trainingMaterial->id}/complete")->assertOk();
        $this->as($employee)->putJson("/api/v1/karyawan/materials/{$trainingMaterial->id}/rating", ['rating' => 2])->assertOk();

        $this->as($employee)->getJson('/api/v1/karyawan/catalog')
            ->assertOk()
            ->assertJsonPath('data.0.rating', 2)
            ->assertJsonPath('data.0.ratings_count', 1);
        $this->as($employee)->getJson("/api/v1/karyawan/courses/{$training->id}")
            ->assertJsonPath('data.rating', 2);

        $owner = $this->userWithRole(Role::LEMBAGA);
        Institution::factory()->forUser($owner)->create();
        $program = Course::factory()->institution($owner)->active()->create();
        Enrollment::factory()->create(['course_id' => $program->id, 'user_id' => $this->student->id, 'status' => Enrollment::STATUS_ACTIVE]);
        $programMaterial = Material::factory()->create(['course_module_id' => CourseModule::factory()->create(['course_id' => $program->id])->id]);

        $this->as($owner)->getJson('/api/v1/lembaga/profile')->assertOk()->assertJsonPath('data.stats.rating', null);

        $this->as($this->student)->postJson("/api/v1/siswa/materials/{$programMaterial->id}/complete")->assertOk();
        $this->as($this->student)->putJson("/api/v1/siswa/materials/{$programMaterial->id}/rating", ['rating' => 5])->assertOk();

        $this->as($this->student)->getJson('/api/v1/siswa/programs')
            ->assertOk()
            ->assertJsonPath('data.0.rating', 5)
            ->assertJsonPath('data.0.ratings_count', 1);
        $this->as($owner)->getJson('/api/v1/lembaga/profile')->assertJsonPath('data.stats.rating', 5);
    }
}

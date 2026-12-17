<?php

namespace Tests\Feature;

use App\Models\Course;
use App\Models\Enrollment;
use App\Models\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\Storage;
use Tests\TestCase;

/**
 * Profil tersimpan di server (aturan 17 Des 2026): nama, pekerjaan/sekolah, lokasi, foto unggahan
 * (JPG/PNG/WebP, maks 2 MB) atau avatar sistem; untuk Siswa, Karyawan, Mentor, Lembaga (bukan Admin).
 * Foto tampil untuk pengguna lain di diskusi dan papan peringkat.
 */
class ProfileApiTest extends TestCase
{
    use RefreshDatabase;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedRbac();
        Storage::fake((string) config('lms.uploads.disk', 'local'));
    }

    private function as(User $user): static
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs($user, 'web');
    }

    public function test_data_profil_tersimpan_dan_muncul_di_auth_me(): void
    {
        $student = $this->userWithRole(Role::SISWA, ['name' => 'Nama Lama']);

        $this->as($student)
            ->patchJson('/api/v1/profile', ['name' => '  Nadia Safitri ', 'job_title' => 'SMA Negeri 1, kelas XII', 'location' => 'Yogyakarta'])
            ->assertOk()
            ->assertJsonPath('data.name', 'Nadia Safitri')
            ->assertJsonPath('data.job_title', 'SMA Negeri 1, kelas XII')
            ->assertJsonPath('data.location', 'Yogyakarta');

        $this->as($student)->getJson('/api/v1/auth/me')
            ->assertJsonPath('data.name', 'Nadia Safitri')
            ->assertJsonPath('data.location', 'Yogyakarta')
            ->assertJsonPath('data.avatar_url', null)
            ->assertJsonPath('data.avatar_system', null);

        // Kosongkan lokasi = null; nama tidak boleh kosong.
        $this->as($student)->patchJson('/api/v1/profile', ['location' => ' '])->assertOk()->assertJsonPath('data.location', null);
        $this->as($student)->patchJson('/api/v1/profile', ['name' => ''])->assertStatus(422);
        $this->as($student)->patchJson('/api/v1/profile', ['job_title' => str_repeat('a', 101)])->assertStatus(422);
    }

    public function test_upload_foto_lalu_ganti_avatar_sistem_menghapus_file_lama(): void
    {
        $mentor = $this->userWithRole(Role::MENTOR);
        $disk = Storage::disk((string) config('lms.uploads.disk', 'local'));

        $url = $this->as($mentor)
            ->post('/api/v1/profile/avatar', ['photo' => UploadedFile::fake()->image('foto.png', 200, 200)], ['Accept' => 'application/json'])
            ->assertOk()
            ->assertJsonPath('data.avatar_system', null)
            ->json('data.avatar_url');

        $this->assertStringStartsWith("/users/{$mentor->id}/avatar?v=", $url);
        $path = $mentor->refresh()->avatar_path;
        $disk->assertExists($path);

        $this->as($mentor)->get('/api/v1'.$url)->assertOk()->assertHeader('Content-Type', 'image/png');

        $this->as($mentor)
            ->putJson('/api/v1/profile/avatar', ['avatar' => 'system:cat-amber'])
            ->assertOk()
            ->assertJsonPath('data.avatar_system', 'system:cat-amber')
            ->assertJsonPath('data.avatar_url', null);
        $disk->assertMissing($path);

        $this->as($mentor)->putJson('/api/v1/profile/avatar', ['avatar' => 'system:tidak-ada'])->assertStatus(422);

        $this->as($mentor)->deleteJson('/api/v1/profile/avatar')
            ->assertOk()
            ->assertJsonPath('data.avatar_system', null);
    }

    public function test_foto_ditolak_bila_bukan_gambar_atau_lebih_dari_2_mb(): void
    {
        $employee = $this->userWithRole(Role::KARYAWAN);

        $this->as($employee)
            ->post('/api/v1/profile/avatar', ['photo' => UploadedFile::fake()->image('besar.jpg')->size(2049)], ['Accept' => 'application/json'])
            ->assertStatus(422)
            ->assertJsonValidationErrors('photo');

        $this->as($employee)
            ->post('/api/v1/profile/avatar', ['photo' => UploadedFile::fake()->createWithContent('bukan.svg', '<svg xmlns="http://www.w3.org/2000/svg"></svg>')], ['Accept' => 'application/json'])
            ->assertStatus(422)
            ->assertJsonValidationErrors('photo');

        $this->assertNull($employee->refresh()->avatar_path);
    }

    public function test_admin_tidak_memakai_profil_ini_tetapi_lembaga_boleh(): void
    {
        $admin = $this->userWithRole(Role::ADMIN);
        $this->as($admin)->patchJson('/api/v1/profile', ['location' => 'Jakarta'])->assertForbidden();
        $this->as($admin)->putJson('/api/v1/profile/avatar', ['avatar' => 'system:cat-amber'])->assertForbidden();

        $lembaga = $this->userWithRole(Role::LEMBAGA);
        $this->as($lembaga)
            ->post('/api/v1/profile/avatar', ['photo' => UploadedFile::fake()->image('logo.jpg')], ['Accept' => 'application/json'])
            ->assertOk();
    }

    public function test_foto_terlihat_di_diskusi_dan_papan_peringkat(): void
    {
        $mentor = $this->userWithRole(Role::MENTOR);
        $student = $this->userWithRole(Role::SISWA);
        $classmate = $this->userWithRole(Role::SISWA);
        $course = Course::factory()->academic()->active()->mentoredBy($mentor)->create();
        foreach ([$student, $classmate] as $user) {
            Enrollment::factory()->create(['course_id' => $course->id, 'user_id' => $user->id, 'status' => Enrollment::STATUS_ACTIVE]);
        }

        $this->as($student)->post('/api/v1/profile/avatar', ['photo' => UploadedFile::fake()->image('saya.jpg')], ['Accept' => 'application/json'])->assertOk();
        $student->refresh();
        $avatarUrl = "/users/{$student->id}/avatar";

        $this->as($student)->postJson("/api/v1/courses/{$course->id}/discussions", ['title' => 'Tanya soal', 'body' => 'Bagaimana caranya?'])->assertCreated();

        $discussions = $this->as($classmate)->getJson("/api/v1/courses/{$course->id}/discussions")->assertOk();
        $this->assertStringStartsWith($avatarUrl, $discussions->json('data.0.author.avatar_url'));

        $board = $this->as($classmate)->getJson('/api/v1/siswa/leaderboard?period=all')->assertOk();
        $row = collect($board->json('data'))->firstWhere('user_id', $student->id);
        $this->assertStringStartsWith($avatarUrl, $row['avatar_url']);

        // Pengguna lain yang login boleh memuat fotonya; tamu tidak.
        $this->as($classmate)->get('/api/v1'.$row['avatar_url'])->assertOk();
        $this->app['auth']->forgetGuards();
        $this->getJson('/api/v1'.$row['avatar_url'])->assertUnauthorized();
    }

    public function test_pengguna_tanpa_foto_mengembalikan_404(): void
    {
        $student = $this->userWithRole(Role::SISWA);
        $other = $this->userWithRole(Role::SISWA);

        $this->as($student)->get("/api/v1/users/{$other->id}/avatar")->assertNotFound();
    }
}

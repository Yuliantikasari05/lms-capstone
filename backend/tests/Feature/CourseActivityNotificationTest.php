<?php

namespace Tests\Feature;

use App\Models\Assignment;
use App\Models\Course;
use App\Models\CourseModule;
use App\Models\Enrollment;
use App\Models\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

/**
 * Notifikasi aktivitas kursus: diskusi baru, modul/materi baru, dan tugas yang baru tersedia
 * sampai ke orang-orang di kursus itu (bukan ke aktor, bukan ke pengguna di luar kursus), dengan
 * tautan yang sesuai role penerima.
 */
class CourseActivityNotificationTest extends TestCase
{
    use RefreshDatabase;

    private User $admin;

    private User $mentor;

    private User $student;

    private User $classmate;

    private User $outsider;

    private Course $course;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedRbac();

        $this->admin = $this->userWithRole(Role::ADMIN, ['name' => 'Admin Uji']);
        $this->mentor = $this->userWithRole(Role::MENTOR, ['name' => 'Mentor Uji']);
        $this->student = $this->userWithRole(Role::SISWA, ['name' => 'Siswa Uji']);
        $this->classmate = $this->userWithRole(Role::SISWA, ['name' => 'Teman Sekelas']);
        $this->outsider = $this->userWithRole(Role::SISWA, ['name' => 'Siswa Lain']);

        $this->course = Course::factory()->academic()->active()->mentoredBy($this->mentor)->create(['title' => 'Kursus Uji']);
        $this->enroll($this->course, $this->student);
        $this->enroll($this->course, $this->classmate);
    }

    private function as(User $user): static
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs(User::findOrFail($user->id), 'web');
    }

    private function enroll(Course $course, User $user): void
    {
        Enrollment::factory()->create(['course_id' => $course->id, 'user_id' => $user->id, 'status' => Enrollment::STATUS_ACTIVE]);
    }

    private function module(Course $course): CourseModule
    {
        $module = new CourseModule(['title' => 'Bab 1']);
        $module->course_id = $course->id;
        $module->position = 1;
        $module->save();

        return $module;
    }

    /** @return array<string,mixed> */
    private function only(User $user): array
    {
        return $user->fresh()->notifications()->sole()->data;
    }

    private function countFor(User $user): int
    {
        return $user->fresh()->notifications()->count();
    }

    public function test_a_mentor_discussion_notifies_every_participant_but_not_the_mentor_or_outsiders(): void
    {
        $this->as($this->mentor)->postJson("/api/v1/courses/{$this->course->id}/discussions", [
            'title' => 'Pembahasan Bab 1',
            'body' => 'Silakan bertanya di sini.',
        ])->assertCreated();

        foreach ([$this->student, $this->classmate] as $participant) {
            $data = $this->only($participant);
            $this->assertSame('discussion', $data['category']);
            $this->assertSame('Diskusi baru: Pembahasan Bab 1', $data['title']);
            $this->assertSame('Mentor Uji', $data['actor_name']);
            $this->assertSame("/siswa/materials/{$this->course->id}", $data['href']);
        }

        $this->assertSame(0, $this->countFor($this->mentor), 'Pembuat diskusi tidak menerima notifikasinya sendiri.');
        $this->assertSame(0, $this->countFor($this->outsider), 'Siswa di luar kursus tidak diberi tahu.');
        $this->assertSame(0, $this->countFor($this->admin));
    }

    public function test_a_student_discussion_notifies_the_mentor_and_other_participants(): void
    {
        $this->as($this->student)->postJson("/api/v1/courses/{$this->course->id}/discussions", [
            'title' => 'Bingung soal nomor 3',
            'body' => 'Ada yang bisa bantu?',
        ])->assertCreated();

        $this->assertSame("/mentor/courses/{$this->course->id}", $this->only($this->mentor)['href']);
        $this->assertSame('Diskusi baru: Bingung soal nomor 3', $this->only($this->classmate)['title']);
        $this->assertSame(0, $this->countFor($this->student));
    }

    public function test_karyawan_links_point_to_the_training_discussion_tab_or_the_webinar(): void
    {
        $employee = $this->userWithRole(Role::KARYAWAN);
        $training = Course::factory()->training()->active()->mentoredBy($this->mentor)->create();
        $webinar = Course::factory()->webinar()->active()->mentoredBy($this->mentor)->create();
        $this->enroll($training, $employee);
        $this->enroll($webinar, $employee);

        $this->as($this->mentor)->postJson("/api/v1/courses/{$training->id}/discussions", ['title' => 'A', 'body' => 'a'])->assertCreated();
        $this->as($this->mentor)->postJson("/api/v1/courses/{$webinar->id}/discussions", ['title' => 'B', 'body' => 'b'])->assertCreated();

        $hrefs = $employee->fresh()->notifications()->get()->pluck('data.href')->sort()->values()->all();
        $this->assertSame(["/karyawan/trainings/{$training->id}?tab=diskusi", "/karyawan/webinars/{$webinar->id}"], $hrefs);
    }

    public function test_session_and_enrollment_links_open_the_karyawan_training_page(): void
    {
        $employee = $this->userWithRole(Role::KARYAWAN);
        $training = Course::factory()->training()->active()->mentoredBy($this->mentor)->create();

        $this->as($this->admin)->postJson("/api/v1/courses/{$training->id}/enrollments", ['user_ids' => [$employee->id]])->assertCreated();
        $this->assertSame("/karyawan/trainings/{$training->id}", $this->only($employee)['href']);

        $this->as($this->mentor)->postJson("/api/v1/courses/{$this->course->id}/sessions", [
            'title' => 'Sesi Uji',
            'starts_at' => now()->addDay()->toIso8601String(),
            'ends_at' => now()->addDay()->addHour()->toIso8601String(),
            'mode' => 'online',
            'meeting_url' => 'https://meet.example.com/abc',
        ])->assertCreated();
        $this->assertSame('/siswa/schedule', $this->only($this->student)['href']);
    }

    public function test_an_inactive_course_sends_nothing(): void
    {
        $this->course->update(['status' => Course::STATUS_INACTIVE]);

        $this->as($this->mentor)->postJson("/api/v1/courses/{$this->course->id}/modules", ['title' => 'Modul Rahasia']);

        $this->assertSame(0, $this->countFor($this->student));
    }

    public function test_new_modules_and_materials_notify_participants(): void
    {
        $this->as($this->mentor)->postJson("/api/v1/courses/{$this->course->id}/modules", ['title' => 'Bab 2'])->assertCreated();
        $data = $this->only($this->student);
        $this->assertSame('material', $data['category']);
        $this->assertSame('Modul baru: Bab 2', $data['title']);

        $module = $this->module($this->course);
        $this->as($this->mentor)->postJson("/api/v1/modules/{$module->id}/materials", [
            'type' => 'link',
            'title' => 'Bacaan Tambahan',
            'external_url' => 'https://example.com/bacaan',
        ])->assertCreated();

        $titles = $this->student->fresh()->notifications()->get()->pluck('data.title')->all();
        $this->assertContains('Materi baru: Bacaan Tambahan', $titles);
        $this->assertSame(0, $this->countFor($this->mentor));
    }

    public function test_a_new_task_notifies_participants_once(): void
    {
        $response = $this->as($this->mentor)->postJson("/api/v1/courses/{$this->course->id}/assignments", [
            'title' => 'Latihan 1',
            'kind' => Assignment::KIND_TASK,
            'questions' => [['type' => 'essay', 'prompt' => 'Jelaskan.', 'points' => 10]],
        ])->assertCreated();

        $data = $this->only($this->student);
        $this->assertSame('assessment', $data['category']);
        $this->assertSame('Tugas baru: Latihan 1', $data['title']);
        $this->assertSame('/siswa/assignments', $data['href']);

        // Edit biasa tidak mengirim ulang.
        $this->as($this->mentor)->patchJson('/api/v1/assignments/'.$response->json('data.id'), ['title' => 'Latihan 1 (revisi)'])->assertOk();
        $this->assertSame(1, $this->countFor($this->student));
    }

    public function test_an_exam_reaches_participants_only_after_admin_approval(): void
    {
        $response = $this->as($this->mentor)->postJson("/api/v1/courses/{$this->course->id}/assignments", [
            'title' => 'Ujian Akhir',
            'kind' => Assignment::KIND_EXAM,
            'questions' => [['type' => 'essay', 'prompt' => 'Jelaskan.', 'points' => 20]],
        ])->assertCreated();

        $this->assertSame(0, $this->countFor($this->student), 'Ujian yang menunggu review belum terlihat peserta.');

        $this->as($this->admin)->postJson('/api/v1/assignments/'.$response->json('data.id').'/review', ['decision' => 'approve'])->assertOk();

        $data = $this->only($this->student);
        $this->assertSame('Ujian baru: Ujian Akhir', $data['title']);
        $this->assertSame('Mentor Uji', $data['actor_name'], 'Atas nama pembuat ujian, bukan reviewer.');
    }

    public function test_liking_a_discussion_notifies_its_author_once(): void
    {
        $discussionId = $this->as($this->student)->postJson("/api/v1/courses/{$this->course->id}/discussions", [
            'title' => 'Tips belajar',
            'body' => 'Bagikan tipsmu.',
        ])->assertCreated()->json('data.id');
        $this->student->notifications()->delete();

        $this->as($this->mentor)->putJson("/api/v1/discussions/{$discussionId}/like")->assertOk();

        $data = $this->only($this->student);
        $this->assertSame('like', $data['category']);
        $this->assertSame('Diskusi Anda disukai: Tips belajar', $data['title']);
        $this->assertSame('Mentor Uji menyukai diskusi Anda di Kursus Uji.', $data['message']);
        $this->assertSame("/siswa/materials/{$this->course->id}", $data['href']);

        // Like ulang, batal, lalu like lagi oleh orang yang sama: tetap satu notifikasi.
        $this->as($this->mentor)->putJson("/api/v1/discussions/{$discussionId}/like")->assertOk();
        $this->as($this->mentor)->deleteJson("/api/v1/discussions/{$discussionId}/like")->assertOk();
        $this->as($this->mentor)->putJson("/api/v1/discussions/{$discussionId}/like")->assertOk();
        $this->assertSame(1, $this->countFor($this->student));

        // Orang lain yang menyukai menghasilkan notifikasi sendiri.
        $this->as($this->classmate)->putJson("/api/v1/discussions/{$discussionId}/like")->assertOk();
        $this->assertSame(2, $this->countFor($this->student));
    }

    public function test_liking_a_reply_notifies_the_reply_author_but_not_self_likes(): void
    {
        $discussionId = $this->as($this->mentor)->postJson("/api/v1/courses/{$this->course->id}/discussions", [
            'title' => 'Tanya jawab',
            'body' => 'Silakan.',
        ])->assertCreated()->json('data.id');
        $replyId = $this->as($this->student)->postJson("/api/v1/discussions/{$discussionId}/replies", [
            'body' => 'Saya mau bertanya.',
        ])->assertCreated()->json('data.id');
        $this->student->notifications()->delete();
        $this->mentor->notifications()->delete();

        $this->as($this->student)->putJson("/api/v1/discussion-replies/{$replyId}/like")->assertOk();
        $this->assertSame(0, $this->countFor($this->student), 'Menyukai pesan sendiri tidak mengirim notifikasi.');

        $this->as($this->mentor)->putJson("/api/v1/discussion-replies/{$replyId}/like")->assertOk();
        $data = $this->only($this->student);
        $this->assertSame('Pesan Anda disukai: Tanya jawab', $data['title']);
        $this->assertSame('Mentor Uji menyukai pesan Anda di Kursus Uji.', $data['message']);
        $this->assertSame(0, $this->countFor($this->mentor));
    }

    public function test_institution_programs_notify_their_students_and_the_owner(): void
    {
        $owner = $this->userWithRole(Role::LEMBAGA, ['name' => 'Lembaga Uji']);
        $program = Course::factory()->institution($owner)->active()->create(['title' => 'Program Uji']);
        $this->enroll($program, $this->student);
        $module = $this->module($program);

        $this->as($owner)->postJson("/api/v1/modules/{$module->id}/materials", [
            'type' => 'link',
            'title' => 'Ringkasan Bab',
            'external_url' => 'https://example.com/ringkasan',
        ])->assertCreated();
        $this->assertSame('Materi baru: Ringkasan Bab', $this->only($this->student)['title']);

        $this->as($this->student)->postJson("/api/v1/courses/{$program->id}/discussions", ['title' => 'Tanya', 'body' => 'Halo'])->assertCreated();
        $data = $this->only($owner);
        $this->assertSame('Diskusi baru: Tanya', $data['title']);
        $this->assertSame("/lembaga/modules/{$program->id}/sessions", $data['href']);
    }
}

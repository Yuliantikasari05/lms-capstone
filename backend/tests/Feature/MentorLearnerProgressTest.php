<?php

namespace Tests\Feature;

use App\Models\Assignment;
use App\Models\AssignmentSubmission;
use App\Models\Course;
use App\Models\CourseModule;
use App\Models\Enrollment;
use App\Models\Material;
use App\Models\MaterialCompletion;
use App\Models\Role;
use App\Models\User;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Tests\TestCase;

class MentorLearnerProgressTest extends TestCase
{
    use RefreshDatabase;

    private User $mentor;

    private Course $course;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedRbac();
        $this->mentor = $this->userWithRole(Role::MENTOR);
        $this->course = Course::factory()->active()->mentoredBy($this->mentor)->create();
    }

    private function as(User $user): static
    {
        $this->app['auth']->forgetGuards();

        return $this->actingAs($user, 'web');
    }

    private function assignment(Course $course, ?CourseModule $module, array $attributes = []): Assignment
    {
        return Assignment::query()->create(array_merge([
            'course_id' => $course->id,
            'course_module_id' => $module?->id,
            'title' => 'Tugas uji',
            'kind' => Assignment::KIND_TASK,
            'status' => Assignment::STATUS_APPROVED,
            'is_active' => true,
        ], $attributes));
    }

    public function test_progress_counts_completed_materials_and_submitted_module_assignments(): void
    {
        $learner = $this->userWithRole(Role::SISWA);
        Enrollment::factory()->create(['course_id' => $this->course->id, 'user_id' => $learner->id]);
        $firstModule = CourseModule::factory()->create(['course_id' => $this->course->id, 'title' => 'Modul Pertama']);
        $secondModule = CourseModule::factory()->create(['course_id' => $this->course->id, 'title' => 'Modul Kedua']);
        $firstMaterials = Material::factory()->count(3)->create(['course_module_id' => $firstModule->id]);
        Material::factory()->create(['course_module_id' => $secondModule->id]);
        $this->assignment($this->course, $firstModule);
        $this->assignment($this->course, $firstModule, ['title' => 'Kuis uji', 'kind' => Assignment::KIND_QUIZ]);
        $secondAssignment = $this->assignment($this->course, $secondModule);
        $this->assignment($this->course, $firstModule, ['title' => 'Nonaktif', 'is_active' => false]);
        $this->assignment($this->course, $firstModule, ['title' => 'Belum disetujui', 'status' => Assignment::STATUS_PENDING]);
        $this->assignment($this->course, null, ['title' => 'Belum ditambahkan ke modul']);

        MaterialCompletion::query()->create([
            'user_id' => $learner->id,
            'material_id' => $firstMaterials[0]->id,
            'completed_at' => now(),
        ]);
        AssignmentSubmission::query()->create([
            'assignment_id' => $secondAssignment->id,
            'user_id' => $learner->id,
            'submitted_at' => now(),
            'status' => AssignmentSubmission::STATUS_SUBMITTED,
        ]);

        $this->as($this->mentor)
            ->getJson("/api/v1/courses/{$this->course->id}/enrollments/{$learner->id}/progress")
            ->assertOk()
            ->assertJsonPath('data.items_done', 2)
            ->assertJsonPath('data.items_total', 7)
            ->assertJsonPath('data.percent', 29)
            ->assertJsonPath('data.modules.0.title', 'Modul Pertama')
            ->assertJsonPath('data.modules.0.items_done', 1)
            ->assertJsonPath('data.modules.0.items_total', 5)
            ->assertJsonPath('data.modules.0.percent', 20)
            ->assertJsonPath('data.modules.1.items_done', 1)
            ->assertJsonPath('data.modules.1.items_total', 2)
            ->assertJsonPath('data.modules.1.percent', 50);

    }

    public function test_progress_is_limited_to_the_mentor_owned_course_and_active_enrollment(): void
    {
        $learner = $this->userWithRole(Role::SISWA);
        $otherMentor = $this->userWithRole(Role::MENTOR);
        $otherCourse = Course::factory()->active()->mentoredBy($otherMentor)->create();
        Enrollment::factory()->create(['course_id' => $otherCourse->id, 'user_id' => $learner->id]);

        $this->as($otherMentor)
            ->getJson("/api/v1/courses/{$this->course->id}/enrollments/{$learner->id}/progress")
            ->assertForbidden();

        $this->as($this->mentor)
            ->getJson("/api/v1/courses/{$this->course->id}/enrollments/{$learner->id}/progress")
            ->assertNotFound();
    }
}

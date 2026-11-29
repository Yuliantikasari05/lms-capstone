<?php

namespace App\Http\Controllers\Api\V1\Karyawan;

use App\Http\Controllers\Controller;
use App\Models\ClassSession;
use App\Models\Course;
use App\Models\Enrollment;
use App\Models\Material;
use App\Models\Role;
use App\Models\StudyLog;
use App\Services\StudentLearningService;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Ringkasan dashboard Karyawan: pelatihan aktif, tugas terdekat, penyelesaian kursus,
 * webinar mendatang, dan materi terbaru. Semua angka dihitung dari pendaftaran aktif pengguna.
 */
class KaryawanSummaryController extends Controller
{
    public function __invoke(Request $request, StudentLearningService $learning): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->hasRole(Role::KARYAWAN), 403, 'Halaman ini hanya untuk Karyawan.');

        $courses = Course::query()
            ->whereIn('type', [Course::TYPE_TRAINING, Course::TYPE_WEBINAR])
            ->where('status', Course::STATUS_ACTIVE)
            ->whereHas('enrollments', fn (Builder $query) => $query
                ->where('user_id', $user->id)
                ->where('status', Enrollment::STATUS_ACTIVE))
            ->with(['mentor', 'modules.materials'])
            ->get();

        $progress = $courses->mapWithKeys(fn (Course $course) => [$course->id => $learning->progress($user, $course)]);
        $trainings = $courses->where('type', Course::TYPE_TRAINING);
        $webinars = $courses->where('type', Course::TYPE_WEBINAR);

        $lastStudied = StudyLog::query()
            ->where('user_id', $user->id)
            ->orderByDesc('studied_on')
            ->orderByDesc('updated_at')
            ->value('course_id');

        $activeTraining = $trainings->firstWhere('id', $lastStudied)
            ?? $trainings->first(fn (Course $course) => ($progress[$course->id]['percent'] ?? 0) < 100)
            ?? $trainings->first();

        $weeklyMinutes = (int) StudyLog::query()
            ->where('user_id', $user->id)
            ->where('studied_on', '>=', now()->startOfWeek()->toDateString())
            ->sum('minutes');
        $target = 300;

        $pending = $learning->availableAssignments($user)
            ->whereIn('course_id', $courses->pluck('id'))
            ->whereDoesntHave('submissions', fn (Builder $query) => $query->where('user_id', $user->id))
            ->whereNotNull('due_at')
            ->orderBy('due_at')
            ->get();

        $upcomingSessions = ClassSession::query()
            ->whereIn('course_id', $webinars->pluck('id'))
            ->where('status', '!=', ClassSession::STATUS_CANCELLED)
            ->where('starts_at', '>=', now())
            ->with('course.mentor')
            ->orderBy('starts_at')
            ->limit(2)
            ->get()
            ->map(fn ($session) => [
                'id' => $session->id,
                'course_id' => $session->course_id,
                'title' => $session->title,
                'speaker' => $session->course?->mentor?->name ?? 'Mentor',
                'starts_at' => $session->starts_at?->toIso8601String(),
                'ends_at' => $session->ends_at?->toIso8601String(),
            ]);

        // Materi hanya dari pelatihan/webinar yang diikuti; 3 terbaru.
        $moduleIds = $courses->flatMap(fn (Course $course) => $course->modules->pluck('id'));
        $latestMaterials = Material::query()
            ->whereIn('course_module_id', $moduleIds)
            ->orderByDesc('updated_at')
            ->orderByDesc('id')
            ->limit(3)
            ->get()
            ->map(fn (Material $material) => [
                'id' => $material->id,
                'title' => $material->title,
                'type' => match ($material->type) {
                    Material::TYPE_VIDEO => 'video',
                    Material::TYPE_PDF => 'pdf',
                    default => 'word',
                },
            ]);

        return response()->json(['data' => [
            'active_training' => $activeTraining === null ? null : [
                'course_id' => $activeTraining->id,
                'title' => $activeTraining->title,
                'modules_done' => $progress[$activeTraining->id]['modules_done'],
                'modules_total' => $progress[$activeTraining->id]['modules_total'],
                'percent' => $progress[$activeTraining->id]['percent'],
            ],
            'weekly' => [
                'minutes' => $weeklyMinutes,
                'target_minutes' => $target,
                'percent' => min(100, (int) round($weeklyMinutes / $target * 100)),
            ],
            'tasks' => [
                'remaining' => $learning->availableAssignments($user)
                    ->whereIn('course_id', $courses->pluck('id'))
                    ->whereDoesntHave('submissions', fn (Builder $query) => $query->where('user_id', $user->id))
                    ->count(),
                'nearest' => $pending->take(2)->map(fn ($assignment) => [
                    'id' => $assignment->id,
                    'title' => $assignment->title,
                    'course_id' => $assignment->course_id,
                    'due_at' => $assignment->due_at?->toIso8601String(),
                ])->values(),
            ],
            'completion' => [
                'done' => $courses->filter(fn (Course $course) => $progress[$course->id]['percent'] === 100 && $progress[$course->id]['total'] > 0)->count(),
                'running' => $courses->filter(function (Course $course) use ($progress) {
                    $percent = $progress[$course->id]['percent'];

                    return $percent > 0 && $percent < 100;
                })->count(),
                'not_started' => $courses->filter(fn (Course $course) => $progress[$course->id]['percent'] === 0)->count(),
            ],
            'upcoming_webinars' => $upcomingSessions,
            'latest_materials' => $latestMaterials,
            'courses_total' => $courses->count(),
        ]]);
    }
}

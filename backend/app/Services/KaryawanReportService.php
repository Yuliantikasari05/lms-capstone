<?php

namespace App\Services;

use App\Models\Assignment;
use App\Models\AssignmentSubmission;
use App\Models\Course;
use App\Models\Enrollment;
use App\Models\StudyLog;
use App\Models\User;
use Illuminate\Support\Carbon;

/**
 * Laporan aktivitas Karyawan (FR-47) dari data nyata: menit belajar per bulan, progres materi,
 * jumlah evaluasi yang dikumpulkan, rata-rata nilai (skala 0-100), dan jumlah pelatihan/webinar.
 */
class KaryawanReportService
{
    public function __construct(private readonly StudentLearningService $learning)
    {
    }

    public function build(User $user, ?string $month = null): array
    {
        $selected = $this->parseMonth($month);

        $courses = Course::query()
            ->whereIn('type', [Course::TYPE_TRAINING, Course::TYPE_WEBINAR])
            ->where('status', Course::STATUS_ACTIVE)
            ->whereHas('enrollments', fn ($query) => $query
                ->where('user_id', $user->id)
                ->where('status', Enrollment::STATUS_ACTIVE))
            ->with(['mentor', 'modules.materials'])
            ->orderBy('title')
            ->get();

        $assignments = $this->learning->availableAssignments($user)
            ->whereIn('course_id', $courses->pluck('id'))
            ->get();

        $submissions = AssignmentSubmission::query()
            ->where('user_id', $user->id)
            ->whereIn('assignment_id', $assignments->pluck('id'))
            ->get()
            ->keyBy('assignment_id');

        $studyByCourseMonth = StudyLog::query()
            ->where('user_id', $user->id)
            ->whereIn('course_id', $courses->pluck('id'))
            ->whereBetween('studied_on', [$selected->copy()->startOfMonth()->toDateString(), $selected->copy()->endOfMonth()->toDateString()])
            ->get()
            ->groupBy('course_id');

        $rows = $courses->map(function (Course $course) use ($user, $assignments, $submissions, $studyByCourseMonth) {
            $courseAssignments = $assignments->where('course_id', $course->id);
            $scores = $courseAssignments
                ->map(function (Assignment $assignment) use ($submissions) {
                    $submission = $submissions->get($assignment->id);
                    if ($submission === null || $submission->score === null) {
                        return null;
                    }
                    $max = (int) ($assignment->max_score ?? 0);

                    return $max > 0 ? min(100, round($submission->score / $max * 100, 1)) : (float) $submission->score;
                })
                ->filter(fn ($score) => $score !== null);

            $progress = $this->learning->progress($user, $course);

            return [
                'id' => $course->id,
                'title' => $course->title,
                'type' => $course->type,
                'type_label' => $course->typeLabel(),
                'mentor' => $course->mentor?->name,
                'progress' => $progress['percent'],
                'modules_done' => $progress['modules_done'],
                'modules_total' => $progress['modules_total'],
                'tasks_done' => $courseAssignments->filter(fn (Assignment $assignment) => $submissions->has($assignment->id))->count(),
                'tasks_total' => $courseAssignments->count(),
                'average_score' => $scores->isEmpty() ? null : round($scores->sum() / $scores->count(), 1),
                'study_minutes' => (int) ($studyByCourseMonth[$course->id] ?? collect())->sum('minutes'),
            ];
        });

        $studyByMonth = StudyLog::query()
            ->where('user_id', $user->id)
            ->whereIn('course_id', $courses->pluck('id'))
            ->where('studied_on', '>=', $selected->copy()->startOfMonth()->subMonths(11)->toDateString())
            ->get()
            ->groupBy(fn (StudyLog $log) => $log->studied_on->format('Y-m'));

        $months = collect(range(11, 0))->map(function (int $back) use ($selected, $studyByMonth) {
            $month = $selected->copy()->startOfMonth()->subMonths($back);
            $minutes = (int) ($studyByMonth[$month->format('Y-m')] ?? collect())->sum('minutes');

            return [
                'month' => $month->format('Y-m'),
                'label' => $month->translatedFormat('M'),
                'minutes' => $minutes,
                'hours' => round($minutes / 60, 1),
            ];
        })->values();

        $trainings = $rows->where('type', Course::TYPE_TRAINING)->values();
        $webinars = $rows->where('type', Course::TYPE_WEBINAR)->values();
        $scored = $rows->pluck('average_score')->filter(fn ($score) => $score !== null);

        return [
            'month' => $selected->format('Y-m'),
            'month_label' => $selected->translatedFormat('F Y'),
            'study_minutes' => (int) ($months->firstWhere('month', $selected->format('Y-m'))['minutes'] ?? 0),
            'months' => $months,
            'trainings' => $trainings,
            'webinars' => $webinars,
            'trainings_done' => $trainings->filter(fn ($row) => $row['progress'] === 100 && $row['modules_total'] > 0)->count(),
            'trainings_total' => $trainings->count(),
            'webinars_joined' => $webinars->count(),
            'webinars_total' => $webinars->count(),
            'assignments_done' => $rows->sum('tasks_done'),
            'assignments_total' => $rows->sum('tasks_total'),
            'average_score' => $scored->isEmpty() ? null : round($scored->sum() / $scored->count(), 1),
        ];
    }

    private function parseMonth(?string $month): Carbon
    {
        if ($month !== null && preg_match('/^\d{4}-\d{2}$/', $month)) {
            return Carbon::createFromFormat('Y-m-d', $month.'-01')->startOfMonth();
        }

        return now()->startOfMonth();
    }
}

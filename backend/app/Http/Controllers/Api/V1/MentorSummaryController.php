<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\ClassSession;
use App\Models\Course;
use App\Models\Enrollment;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;

/**
 * Ringkasan dashboard Mentor. Hanya kursus yang diampu pengguna ini yang dihitung, dan
 * semua angka berasal dari database (tidak ada data contoh).
 *
 * Klasifikasi peserta memakai aktivitas terakhir (studi, pengumpulan tugas, atau tanggal daftar):
 * aktif = 7 hari terakhir, berisiko = 8-21 hari, tidak aktif = lebih dari 21 hari.
 */
class MentorSummaryController extends Controller
{
    private const ACTIVE_DAYS = 7;

    private const AT_RISK_DAYS = 21;

    public function __invoke(Request $request): JsonResponse
    {
        $user = $request->user();

        $courses = Course::query()
            ->where('mentor_id', $user->id)
            ->withCount(['modules', 'sessions', 'activeEnrollments as participants_count'])
            ->orderBy('title')
            ->get();

        $courseIds = $courses->pluck('id')->all();

        $activeEnrollments = Enrollment::query()
            ->whereIn('course_id', $courseIds)
            ->where('status', Enrollment::STATUS_ACTIVE);

        $upcoming = ClassSession::query()
            ->whereIn('course_id', $courseIds)
            ->where('ends_at', '>=', now())
            ->with('course:id,title')
            ->orderBy('starts_at')
            ->limit(5)
            ->get();

        return response()->json(['data' => [
            'courses_total' => $courses->count(),
            'courses_active' => $courses->where('status', Course::STATUS_ACTIVE)->count(),
            'students_total' => (clone $activeEnrollments)->distinct()->count('user_id'),
            'students_active' => (clone $activeEnrollments)
                ->whereHas('user', fn ($query) => $query->where('status', User::STATUS_ACTIVE))
                ->distinct()
                ->count('user_id'),
            'new_students_this_month' => (clone $activeEnrollments)
                ->where('enrolled_at', '>=', now()->startOfMonth())
                ->distinct()
                ->count('user_id'),
            'upcoming_sessions_total' => ClassSession::query()
                ->whereIn('course_id', $courseIds)
                ->where('ends_at', '>=', now())
                ->count(),
            'upcoming_sessions' => $upcoming->map(fn (ClassSession $session) => [
                'id' => $session->id,
                'course_id' => $session->course_id,
                'course_title' => $session->course?->title,
                'title' => $session->title,
                'starts_at' => $session->starts_at?->toIso8601String(),
                'ends_at' => $session->ends_at?->toIso8601String(),
            ])->values(),
            'courses' => $courses->map(fn (Course $course) => [
                'id' => $course->id,
                'title' => $course->title,
                'type' => $course->type,
                'status' => $course->status,
                'status_label' => $course->statusLabel(),
                'modules_count' => $course->modules_count,
                'sessions_count' => $course->sessions_count,
                'participants_count' => $course->participants_count,
            ])->values(),
            'students_by_status' => $this->studentsByStatus($courseIds),
            'weekly_assignments' => $this->weeklyAssignments($courseIds),
        ]]);
    }

    /**
     * Jumlah peserta per status aktivitas, dipisah Siswa dan Karyawan.
     *
     * @param  array<int,int>  $courseIds
     * @return array<int, array<string,mixed>>
     */
    private function studentsByStatus(array $courseIds): array
    {
        $buckets = [
            'active' => ['key' => 'active', 'label' => 'Aktif', 'siswa' => 0, 'karyawan' => 0],
            'at_risk' => ['key' => 'at_risk', 'label' => 'Berisiko', 'siswa' => 0, 'karyawan' => 0],
            'inactive' => ['key' => 'inactive', 'label' => 'Tidak aktif', 'siswa' => 0, 'karyawan' => 0],
        ];

        if ($courseIds === []) {
            return array_values(array_map(fn ($row) => $row + ['total' => 0], $buckets));
        }

        $enrollments = Enrollment::query()
            ->whereIn('course_id', $courseIds)
            ->where('status', Enrollment::STATUS_ACTIVE)
            ->get(['user_id', 'course_id', 'enrolled_at']);

        if ($enrollments->isEmpty()) {
            return array_values(array_map(fn ($row) => $row + ['total' => 0], $buckets));
        }

        $userIds = $enrollments->pluck('user_id')->unique()->values()->all();

        $lastStudy = DB::table('study_logs')
            ->whereIn('course_id', $courseIds)
            ->whereIn('user_id', $userIds)
            ->selectRaw('user_id, max(studied_on) as last_at')
            ->groupBy('user_id')
            ->pluck('last_at', 'user_id');

        $lastCompletion = DB::table('material_completions')
            ->join('materials', 'materials.id', '=', 'material_completions.material_id')
            ->join('course_modules', 'course_modules.id', '=', 'materials.course_module_id')
            ->whereIn('course_modules.course_id', $courseIds)
            ->whereIn('material_completions.user_id', $userIds)
            ->selectRaw('material_completions.user_id as user_id, max(material_completions.completed_at) as last_at')
            ->groupBy('material_completions.user_id')
            ->pluck('last_at', 'user_id');

        $lastSubmission = DB::table('assignment_submissions')
            ->join('assignments', 'assignments.id', '=', 'assignment_submissions.assignment_id')
            ->whereIn('assignments.course_id', $courseIds)
            ->whereIn('assignment_submissions.user_id', $userIds)
            ->selectRaw('assignment_submissions.user_id as user_id, max(assignment_submissions.submitted_at) as last_at')
            ->groupBy('assignment_submissions.user_id')
            ->pluck('last_at', 'user_id');

        $byUser = $enrollments->groupBy('user_id');
        $audiences = $this->audienceByUser($courseIds);

        foreach ($byUser as $userId => $rows) {
            $lastAt = collect([
                $lastStudy[$userId] ?? null,
                $lastCompletion[$userId] ?? null,
                $lastSubmission[$userId] ?? null,
                optional($rows->first())->enrolled_at,
            ])->filter()->map(fn ($value) => Carbon::parse($value))->max();

            $key = $this->statusKey($lastAt);
            $audience = $audiences[$userId] ?? 'siswa';
            $buckets[$key][$audience] += 1;
        }

        return array_values(array_map(fn ($row) => $row + ['total' => $row['siswa'] + $row['karyawan']], $buckets));
    }

    private function statusKey(?Carbon $lastAt): string
    {
        if ($lastAt === null) {
            return 'inactive';
        }

        $days = (int) $lastAt->diffInDays(now(), false);

        return match (true) {
            $days <= self::ACTIVE_DAYS => 'active',
            $days <= self::AT_RISK_DAYS => 'at_risk',
            default => 'inactive',
        };
    }

    /** @param  array<int,int>  $courseIds  @return array<int,string> */
    private function audienceByUser(array $courseIds): array
    {
        $types = Course::query()->whereIn('id', $courseIds)->pluck('type', 'id');
        $rows = Enrollment::query()
            ->whereIn('course_id', $courseIds)
            ->where('status', Enrollment::STATUS_ACTIVE)
            ->get(['user_id', 'course_id']);

        $out = [];
        foreach ($rows as $row) {
            $type = $types[$row->course_id] ?? Course::TYPE_ACADEMIC;
            $audience = in_array($type, [Course::TYPE_ACADEMIC, Course::TYPE_INSTITUTION], true) ? 'siswa' : 'karyawan';
            // Satu peserta bisa mengikuti dua jenis kursus; tampilkan sebagai Karyawan bila pernah ikut pelatihan/webinar.
            if (($out[$row->user_id] ?? null) === null || $audience === 'karyawan') {
                $out[$row->user_id] = $audience;
            }
        }

        return $out;
    }

    /**
     * Rekap tugas minggu ini: belum dikumpulkan, menunggu penilaian, sudah dinilai.
     *
     * @param  array<int,int>  $courseIds
     * @return array{total:int, items: array<int, array<string,mixed>>}
     */
    private function weeklyAssignments(array $courseIds): array
    {
        $start = now()->startOfWeek();
        $end = now()->endOfWeek();

        $notSubmitted = DB::table('assignments')
            ->whereIn('course_id', $courseIds)
            ->where('is_active', true)
            ->whereBetween('due_at', [$start, $end])
            ->whereNotExists(function ($query) {
                $query->select(DB::raw(1))
                    ->from('assignment_submissions')
                    ->whereColumn('assignment_submissions.assignment_id', 'assignments.id');
            })
            ->count();

        $pendingReview = DB::table('assignment_submissions')
            ->join('assignments', 'assignments.id', '=', 'assignment_submissions.assignment_id')
            ->whereIn('assignments.course_id', $courseIds)
            ->where('assignment_submissions.status', 'submitted')
            ->whereBetween('assignment_submissions.submitted_at', [$start, $end])
            ->count();

        $graded = DB::table('assignment_submissions')
            ->join('assignments', 'assignments.id', '=', 'assignment_submissions.assignment_id')
            ->whereIn('assignments.course_id', $courseIds)
            ->where('assignment_submissions.status', 'graded')
            ->whereBetween('assignment_submissions.graded_at', [$start, $end])
            ->count();

        $items = [
            ['key' => 'not_submitted', 'label' => 'Belum dikumpulkan', 'count' => $notSubmitted],
            ['key' => 'pending_review', 'label' => 'Menunggu penilaian', 'count' => $pendingReview],
            ['key' => 'graded', 'label' => 'Sudah dinilai', 'count' => $graded],
        ];

        return ['total' => array_sum(array_column($items, 'count')), 'items' => $items];
    }
}

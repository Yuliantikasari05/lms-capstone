<?php

namespace App\Support\Certificates;

use App\Models\Assignment;
use App\Models\AssignmentSubmission;
use App\Models\ClassSession;
use App\Models\Course;
use App\Models\Enrollment;
use App\Models\SessionAttendance;
use App\Models\User;
use App\Services\StudentLearningService;

/**
 * Syarat sertifikat Karyawan (blueprint bagian C langkah 5):
 *   1. seluruh tugas/evaluasi sudah dikumpulkan dan dinilai, dengan rata-rata nilai >= batas minimum;
 *   2. persentase kehadiran sesi yang sudah selesai >= batas minimum.
 *
 * Batas minimum diatur di config/lms.php (LMS_CERTIFICATE_MIN_SCORE, LMS_CERTIFICATE_MIN_ATTENDANCE).
 * Bila kursus belum punya evaluasi atau sesi lampau, syarat terkait dianggap terpenuhi karena tidak
 * ada yang bisa dipenuhi/dilanggar; hasilnya tetap ditampilkan sebagai null agar transparan.
 *
 * Nilai dinormalisasi ke skala 0-100 (score / max_score * 100) agar tugas berbobot berbeda adil.
 */
final class CertificateEligibility
{
    public function __construct(private readonly StudentLearningService $learning)
    {
    }

    /** @return array<string,mixed> */
    public function for(User $user, Course $course): array
    {
        $minScore = (int) config('lms.certificate.min_score', 70);
        $minAttendance = (int) config('lms.certificate.min_attendance', 75);

        $assignments = $this->learning->availableAssignments($user)
            ->where('course_id', $course->id)
            ->get();

        $submissions = AssignmentSubmission::query()
            ->where('user_id', $user->id)
            ->whereIn('assignment_id', $assignments->pluck('id'))
            ->get()
            ->keyBy('assignment_id');

        $gradedPercentages = $assignments
            ->map(function (Assignment $assignment) use ($submissions) {
                $submission = $submissions->get($assignment->id);
                if ($submission === null || $submission->score === null) {
                    return null;
                }

                $max = (int) ($assignment->max_score ?? 0);

                return $max > 0
                    ? min(100, round($submission->score / $max * 100, 1))
                    : (float) $submission->score;
            })
            ->filter(fn ($value) => $value !== null);

        $allSubmitted = $assignments->every(fn (Assignment $assignment) => $submissions->has($assignment->id));
        $allGraded = $assignments->every(fn (Assignment $assignment) => $submissions->get($assignment->id)?->score !== null);
        $average = $gradedPercentages->isEmpty() ? null : round($gradedPercentages->sum() / $gradedPercentages->count(), 1);

        $scoreMet = $assignments->isEmpty()
            || ($allSubmitted && $allGraded && $average !== null && $average >= $minScore);

        $elapsed = ClassSession::query()
            ->where('course_id', $course->id)
            ->where('status', '!=', ClassSession::STATUS_CANCELLED)
            ->where('ends_at', '<', now())
            ->get();

        $attended = SessionAttendance::query()
            ->where('user_id', $user->id)
            ->whereIn('class_session_id', $elapsed->pluck('id'))
            ->count();

        $attendancePercent = $elapsed->isEmpty() ? null : (int) round($attended / $elapsed->count() * 100);
        $attendanceMet = $elapsed->isEmpty() || ($attendancePercent !== null && $attendancePercent >= $minAttendance);

        $progress = $this->learning->progress($user, $course);

        // Kursus tanpa evaluasi dianggap memenuhi syarat nilai, jadi cabang ini hanya untuk
        // evaluasi yang belum lengkap/dinilai atau rata-ratanya masih di bawah batas.
        $reasons = [];
        if (! $scoreMet) {
            $reasons[] = "Selesaikan dan dapatkan nilai semua evaluasi (rata-rata minimal {$minScore}, saat ini "
                .($average === null ? 'belum ada nilai' : $average).').';
        }
        if (! $attendanceMet) {
            $reasons[] = "Kehadiran minimal {$minAttendance}% (saat ini {$attendancePercent}%).";
        }

        return [
            'eligible' => $scoreMet && $attendanceMet,
            'reasons' => $reasons,
            'score' => [
                'average' => $average,
                'minimum' => $minScore,
                'met' => $scoreMet,
                'graded' => $gradedPercentages->count(),
                'total' => $assignments->count(),
            ],
            'attendance' => [
                'percent' => $attendancePercent,
                'minimum' => $minAttendance,
                'met' => $attendanceMet,
                'attended' => $attended,
                'total' => $elapsed->count(),
            ],
            'materials' => [
                'percent' => $progress['percent'],
                'done' => $progress['done'],
                'total' => $progress['total'],
            ],
        ];
    }

    /** Peserta aktif pada kursus yang berjenis pelatihan/webinar. */
    public function isParticipant(User $user, Course $course): bool
    {
        if (! in_array($course->type, [Course::TYPE_TRAINING, Course::TYPE_WEBINAR], true)) {
            return false;
        }

        return Enrollment::query()
            ->where('course_id', $course->id)
            ->where('user_id', $user->id)
            ->where('status', Enrollment::STATUS_ACTIVE)
            ->exists();
    }
}

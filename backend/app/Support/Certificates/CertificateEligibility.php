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
 * Webinar memakai syarat tersendiri yang lebih ringan, lihat webinarResult().
 *
 * Syarat sertifikat Karyawan untuk PELATIHAN (blueprint bagian C langkah 5):
 *   0. seluruh materi pelatihan sudah diselesaikan (bukti peserta benar-benar mengikuti pelatihan);
 *   1. seluruh tugas/evaluasi sudah dikumpulkan dan dinilai, dengan rata-rata nilai >= batas minimum;
 *   2. seluruh sesi pelatihan sudah selesai (tidak ada sesi yang masih berlangsung/terjadwal), lalu
 *      persentase kehadiran sesi yang sudah selesai >= batas minimum.
 *
 * Batas minimum diatur di config/lms.php (LMS_CERTIFICATE_MIN_SCORE, LMS_CERTIFICATE_MIN_ATTENDANCE).
 * Bila kursus belum punya evaluasi, syarat nilai dianggap terpenuhi karena tidak ada yang bisa
 * dilanggar; hasilnya tetap ditampilkan sebagai null agar transparan. Sebaliknya, selama masih ada
 * sesi yang belum selesai, syarat kehadiran selalu terkunci supaya sertifikat tidak bisa diajukan
 * sebelum webinar/pelatihan benar-benar berlangsung.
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

        $sessions = ClassSession::query()
            ->where('course_id', $course->id)
            ->where('status', '!=', ClassSession::STATUS_CANCELLED)
            ->get();

        $elapsed = $sessions->filter(fn (ClassSession $session) => $session->ends_at !== null && $session->ends_at->isPast());
        $unfinished = $sessions->reject(fn (ClassSession $session) => $elapsed->contains('id', $session->id));

        $attended = SessionAttendance::query()
            ->where('user_id', $user->id)
            ->whereIn('class_session_id', $elapsed->pluck('id'))
            ->count();

        $attendancePercent = $elapsed->isEmpty() ? null : (int) round($attended / $elapsed->count() * 100);

        // Webinar adalah acara terjadwal: tanpa satu pun sesi berarti acara belum pernah dilaksanakan,
        // jadi sertifikat tidak boleh terbit walau materi dan evaluasi sudah selesai.
        $webinarNotHeld = $course->type === Course::TYPE_WEBINAR && $sessions->isEmpty();
        $sessionsCompleted = $unfinished->isEmpty() && ! $webinarNotHeld;
        $attendanceMet = $sessionsCompleted
            && (($elapsed->isEmpty()) || ($attendancePercent !== null && $attendancePercent >= $minAttendance));

        $progress = $this->learning->progress($user, $course);
        $materialsMet = $progress['total'] === 0 || $progress['done'] >= $progress['total'];

        if ($course->type === Course::TYPE_WEBINAR) {
            return $this->webinarResult($sessions->count(), $elapsed->count(), $unfinished->count(), $attended, $attendancePercent, $progress, $average, $gradedPercentages->count(), $assignments->count());
        }

        // Kursus tanpa evaluasi dianggap memenuhi syarat nilai, jadi cabang ini hanya untuk
        // evaluasi yang belum lengkap/dinilai atau rata-ratanya masih di bawah batas.
        $reasons = [];
        if (! $materialsMet) {
            $reasons[] = "Selesaikan seluruh materi ({$progress['done']} dari {$progress['total']} selesai).";
        }
        if (! $scoreMet) {
            $reasons[] = match (true) {
                ! $allSubmitted => "Kumpulkan seluruh evaluasi ({$submissions->count()} dari {$assignments->count()} terkumpul).",
                ! $allGraded => 'Masih ada evaluasi yang belum dinilai Mentor.',
                default => "Naikkan rata-rata nilai evaluasi menjadi minimal {$minScore} (saat ini "
                    .($average === null ? 'belum ada nilai' : $average).').',
            };
        }
        if ($webinarNotHeld) {
            $reasons[] = 'Sertifikat dapat diajukan setelah webinar dilaksanakan. Belum ada sesi webinar yang dijadwalkan.';
        } elseif (! $sessionsCompleted) {
            $reasons[] = 'Sertifikat dapat diajukan setelah seluruh sesi selesai. Masih ada '
                .$unfinished->count().' sesi yang belum berlangsung dari total '.$sessions->count().' sesi.';
        } elseif (! $attendanceMet) {
            $reasons[] = "Kehadiran minimal {$minAttendance}% (saat ini {$attendancePercent}%).";
        }

        return [
            'eligible' => $materialsMet && $scoreMet && $attendanceMet && $sessionsCompleted,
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
            'sessions' => [
                'met' => $sessionsCompleted,
                'total' => $sessions->count(),
                'finished' => $elapsed->count(),
                'pending' => $unfinished->count(),
            ],
            'materials' => [
                'percent' => $progress['percent'],
                'done' => $progress['done'],
                'total' => $progress['total'],
                'met' => $materialsMet,
            ],
        ];
    }

    /**
     * Syarat sertifikat WEBINAR (aturan 17 Des 2026, berbeda dari pelatihan): begitu seluruh sesi webinar
     * selesai, peserta yang tercatat hadir (menekan "Bergabung" pada minimal satu sesi) langsung bisa
     * mengajukan. Materi, nilai evaluasi, dan persentase kehadiran tidak dicek. Pengajuan tetap direview Admin.
     *
     * Bentuk hasil sama dengan pelatihan; nilai dan materi ditandai terpenuhi (bukan syarat), dan batas
     * minimum dikosongkan (null) agar layar review Admin tidak menampilkan batas yang tidak berlaku.
     *
     * @param  array{percent:int|float,done:int,total:int}  $progress
     * @return array<string,mixed>
     */
    private function webinarResult(
        int $sessionTotal,
        int $finished,
        int $pending,
        int $attended,
        ?int $attendancePercent,
        array $progress,
        ?float $average,
        int $graded,
        int $assignmentTotal,
    ): array {
        $held = $sessionTotal > 0;
        $sessionsCompleted = $held && $pending === 0;
        $present = $attended > 0;

        $reasons = [];
        if (! $held) {
            $reasons[] = 'Sertifikat dapat diajukan setelah webinar dilaksanakan. Belum ada sesi webinar yang dijadwalkan.';
        } elseif (! $sessionsCompleted) {
            $reasons[] = 'Sertifikat dapat diajukan setelah webinar selesai. Masih ada '.$pending.' sesi yang belum berlangsung.';
        } elseif (! $present) {
            $reasons[] = 'Sertifikat webinar hanya untuk peserta yang hadir. Kehadiran Anda tidak tercatat (tombol "Bergabung" tidak ditekan saat webinar berlangsung).';
        }

        return [
            'eligible' => $sessionsCompleted && $present,
            'reasons' => $reasons,
            'score' => [
                'average' => $average,
                'minimum' => null,
                'met' => true,
                'graded' => $graded,
                'total' => $assignmentTotal,
            ],
            'attendance' => [
                'percent' => $attendancePercent,
                'minimum' => null,
                'met' => $present,
                'attended' => $attended,
                'total' => $finished,
            ],
            'sessions' => [
                'met' => $sessionsCompleted,
                'total' => $sessionTotal,
                'finished' => $finished,
                'pending' => $pending,
            ],
            'materials' => [
                'percent' => $progress['percent'],
                'done' => $progress['done'],
                'total' => $progress['total'],
                'met' => true,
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

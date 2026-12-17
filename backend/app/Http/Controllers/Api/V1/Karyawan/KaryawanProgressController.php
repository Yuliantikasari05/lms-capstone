<?php

namespace App\Http\Controllers\Api\V1\Karyawan;

use App\Http\Controllers\Controller;
use App\Models\ClassSession;
use App\Models\Course;
use App\Models\Material;
use App\Models\MaterialCompletion;
use App\Models\MaterialRating;
use App\Models\Role;
use App\Models\SessionAttendance;
use App\Models\User;
use App\Services\MaterialRatingService;
use App\Services\StudentLearningService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Progres belajar Karyawan: tandai materi selesai, beri rating materi, catat waktu belajar, dan bergabung ke sesi.
 * XP hanya untuk Siswa (blueprint), jadi penyelesaian materi Karyawan tidak memberi XP.
 */
class KaryawanProgressController extends Controller
{
    public function __construct(private readonly StudentLearningService $learning)
    {
    }

    public function complete(Request $request, Material $material): JsonResponse
    {
        $user = $this->participant($request);
        $course = $this->courseOf($user, $material);

        MaterialCompletion::query()->firstOrCreate(
            ['user_id' => $user->id, 'material_id' => $material->id],
            ['completed_at' => now(), 'xp_awarded' => 0],
        );

        return response()->json([
            'data' => [
                'completed' => true,
                'progress' => $this->learning->progress($user, $course)['percent'],
            ],
            'message' => 'Materi ditandai selesai.',
        ]);
    }

    /** Rating bintang 1–5 (komentar opsional) untuk materi yang sudah diselesaikan; mengirim ulang = mengubah. */
    public function rate(Request $request, Material $material, MaterialRatingService $ratings): JsonResponse
    {
        $user = $this->participant($request);
        $this->courseOf($user, $material);

        $data = $request->validate([
            'rating' => ['required', 'integer', 'min:'.MaterialRating::MIN, 'max:'.MaterialRating::MAX],
            'comment' => ['nullable', 'string', 'max:500'],
        ]);

        return response()->json([
            'data' => $ratings->rate($user, $material, (int) $data['rating'], $data['comment'] ?? null),
            'message' => 'Terima kasih, rating Anda tersimpan.',
        ]);
    }

    /** Sinyal 1 menit selama halaman materi terbuka (aturan 2 Nov 2026). */
    public function study(Request $request, Material $material): JsonResponse
    {
        $user = $this->participant($request);
        $course = $this->courseOf($user, $material);

        return response()->json([
            'data' => ['minutes_today' => $this->learning->recordStudyMinute($user, $course)],
            'message' => 'Waktu belajar tercatat.',
        ]);
    }

    /** "Gabung sesi": aktif 15 menit sebelum sesi sampai selesai, lalu kehadiran dicatat. */
    public function join(Request $request, ClassSession $session): JsonResponse
    {
        $user = $this->participant($request);
        $course = $session->course;
        abort_if($course === null, 404, 'Sesi tidak ditemukan.');
        abort_unless($this->learning->isEnrolled($user, $course), 403, 'Anda tidak terdaftar pada pelatihan ini.');
        abort_unless(in_array($course->type, [Course::TYPE_TRAINING, Course::TYPE_WEBINAR], true), 404, 'Sesi tidak ditemukan.');

        if ($session->status === ClassSession::STATUS_CANCELLED) {
            abort(422, 'Sesi ini dibatalkan.');
        }
        if (! $this->learning->canJoin($session)) {
            abort(422, 'Sesi dapat diikuti mulai 15 menit sebelum jadwal sampai sesi selesai.');
        }

        $attendance = SessionAttendance::query()->firstOrCreate(
            ['class_session_id' => $session->id, 'user_id' => $user->id],
            ['joined_at' => now()],
        );

        return response()->json([
            'data' => [
                'session_id' => $session->id,
                'mode' => $session->mode,
                'location' => $session->location,
                'meeting_url' => $session->isOffline() ? null : $session->meeting_url,
                'joined_at' => $attendance->joined_at?->toIso8601String(),
            ],
            'message' => $attendance->wasRecentlyCreated ? 'Kehadiran tercatat.' : 'Anda sudah tercatat pada sesi ini.',
        ]);
    }

    private function participant(Request $request): User
    {
        /** @var User $user */
        $user = $request->user();
        abort_unless($user->hasRole(Role::KARYAWAN), 403, 'Halaman ini hanya untuk Karyawan.');

        return $user;
    }

    /** Materi harus milik pelatihan/webinar yang diikuti Karyawan. */
    private function courseOf(User $user, Material $material): Course
    {
        $course = $material->module?->course;
        abort_if($course === null, 404, 'Materi tidak ditemukan.');
        abort_unless(in_array($course->type, [Course::TYPE_TRAINING, Course::TYPE_WEBINAR], true), 404, 'Materi tidak ditemukan.');
        abort_unless($this->learning->isEnrolled($user, $course), 403, 'Anda tidak terdaftar pada pelatihan ini.');

        return $course;
    }
}

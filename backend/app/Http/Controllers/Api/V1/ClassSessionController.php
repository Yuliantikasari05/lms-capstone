<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Requests\SessionRequest;
use App\Http\Resources\ClassSessionResource;
use App\Models\AuditLog;
use App\Models\ClassSession;
use App\Models\Course;
use App\Models\Role;
use App\Notifications\LearningNotification;
use App\Support\Notifications\CourseLinks;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

class ClassSessionController extends Controller
{
    public function index(Course $course)
    {
        Gate::authorize('viewContent', $course);

        return ClassSessionResource::collection($this->withScheduleContext($course->sessions())->get());
    }

    public function show(ClassSession $session): ClassSessionResource
    {
        $course = $this->courseOf($session);
        Gate::authorize('viewContent', $course);

        return new ClassSessionResource($this->withScheduleContext(ClassSession::whereKey($session->id))->firstOrFail());
    }

    public function store(SessionRequest $request, Course $course): JsonResponse
    {
        $data = $request->validated();
        // Sesi Offline tidak memakai tautan meeting.
        if (($data['mode'] ?? ClassSession::MODE_ONLINE) === ClassSession::MODE_OFFLINE) {
            $data['meeting_url'] = null;
        }

        $session = DB::transaction(function () use ($data, $course, $request) {
            $session = new ClassSession($data);
            $session->course_id = $course->id;
            $session->save();

            AuditLog::record('session.created', $session, [
                'course_id' => $course->id,
                'after' => $this->snapshot($session),
            ], $request);

            return $session;
        });

        $this->notifyEnrolledStudents($course, $session, $request);

        return (new ClassSessionResource($session->load('course.mentor')))
            ->additional(['message' => 'Sesi berhasil dibuat.'])
            ->response()
            ->setStatusCode(201);
    }

    public function update(SessionRequest $request, ClassSession $session): ClassSessionResource
    {
        $data = $request->validated();
        if (($data['mode'] ?? $session->mode) === ClassSession::MODE_OFFLINE) {
            $data['meeting_url'] = null;
        }
        $before = $this->snapshot($session);
        $oldUrl = $session->meeting_url;

        DB::transaction(function () use ($session, $data, $before, $oldUrl, $request) {
            $session->fill($data)->save();

            $after = $this->snapshot($session);
            $changed = array_keys(array_filter($after, fn ($value, $key) => $value !== $before[$key], ARRAY_FILTER_USE_BOTH));
            $urlChanged = $oldUrl !== $session->meeting_url;

            if ($changed !== [] || $urlChanged) {
                // Isi link meeting TIDAK dicatat (bisa memuat kode/passcode); hanya bahwa link berubah.
                AuditLog::record('session.updated', $session, array_filter([
                    'course_id' => $session->course_id,
                    'before' => array_intersect_key($before, array_flip($changed)) ?: null,
                    'after' => array_intersect_key($after, array_flip($changed)) ?: null,
                    'meeting_url_changed' => $urlChanged ?: null,
                ], fn ($v) => $v !== null), $request);
            }
        });

        return (new ClassSessionResource($session->load('course.mentor')))->additional(['message' => 'Sesi berhasil diperbarui.']);
    }

    public function destroy(Request $request, ClassSession $session): JsonResponse
    {
        $course = $this->courseOf($session);
        Gate::authorize('manageContent', $course);

        DB::transaction(function () use ($session, $course, $request) {
            $session->delete();
            AuditLog::record('session.deleted', $session, ['course_id' => $course->id], $request);
        });

        return response()->json(['message' => 'Sesi berhasil dihapus.']);
    }

    /**
     * Link meeting (Zoom/Google Meet) diambil lewat endpoint tersendiri, bukan ikut di daftar sesi.
     * Saat ini hanya untuk yang berhak mengelola kursus; aturan jendela waktu untuk peserta
     * ("aktif 15 menit sebelum sesi") dan pencatatan kehadiran ditambahkan di tahap 2b.
     */
    public function meetingLink(ClassSession $session): JsonResponse
    {
        $course = $this->courseOf($session);
        Gate::authorize('manageContent', $course);

        return response()->json(['data' => ['meeting_url' => $session->meeting_url]])
            ->header('Cache-Control', 'private, no-store');
    }

    /** Beri tahu peserta aktif bahwa sesi baru dijadwalkan (notifikasi dalam aplikasi). */
    private function notifyEnrolledStudents(Course $course, ClassSession $session, Request $request): void
    {
        $students = $course->activeEnrollments()->with('user.roles')->get()
            ->pluck('user')
            ->filter()
            ->values();

        if ($students->isEmpty()) {
            return;
        }

        $startsAt = $session->starts_at?->timezone(config('app.timezone'))->translatedFormat('d M Y, H:i');

        // Tautan per penerima: Siswa ke Jadwal, Karyawan ke halaman pelatihan/webinarnya.
        foreach ($students as $student) {
            $student->notify(new LearningNotification(
                LearningNotification::CATEGORY_SCHEDULE,
                'Sesi bimbingan baru: '.$session->title,
                'Sesi untuk '.$course->title.' dijadwalkan pada '.$startsAt.'.',
                $request->user()->name,
                $request->user()->roles->first()?->name ?? 'Mentor',
                'Lihat jadwal',
                $student->hasRole(Role::SISWA) ? '/siswa/schedule' : CourseLinks::forUser($student, $course),
            ));
        }
    }

    /** Sertakan jumlah peserta aktif dan Mentor agar resource tidak menembak query per baris. */
    private function withScheduleContext($query)
    {
        return $query->with([
            'course.mentor',
            'course' => fn ($course) => $course->withCount('activeEnrollments'),
        ]);
    }

    private function courseOf(ClassSession $session): Course
    {
        $course = $session->course;
        abort_if($course->trashed(), 404);

        return $course;
    }

    /** @return array<string,mixed> */
    private function snapshot(ClassSession $session): array
    {
        return [
            'title' => $session->title,
            'starts_at' => $session->starts_at?->toIso8601String(),
            'ends_at' => $session->ends_at?->toIso8601String(),
        ];
    }
}

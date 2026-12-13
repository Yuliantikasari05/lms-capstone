<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\AuditLog;
use App\Models\ClassSession;
use App\Models\Course;
use App\Models\Role;
use App\Models\User;
use App\Support\Attendance\AttendanceService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Absensi sesi bimbingan (Mentor pengampu dan Admin).
 *
 * - Mentor hanya boleh mengisi absensi sesi dari kursus yang ia ampu.
 * - Admin boleh mengisi absensi semua kursus (mis. mengoreksi kesalahan Mentor).
 * Izin route: `attendance.view` untuk membaca, `attendance.manage` untuk menyimpan.
 */
class SessionAttendanceController extends Controller
{
    public function __construct(private readonly AttendanceService $service)
    {
    }

    public function index(Request $request, ClassSession $session): JsonResponse
    {
        $this->authorizeSession($request->user(), $session);

        return response()->json([
            'data' => $this->service->roster($session),
            'meta' => ['can_manage' => $this->canManage($request->user(), $session)],
        ]);
    }

    public function update(Request $request, ClassSession $session): JsonResponse
    {
        $this->authorizeSession($request->user(), $session);

        $validated = $request->validate([
            'records' => ['required', 'array', 'min:1'],
            'records.*.user_id' => ['required', 'integer', 'exists:users,id'],
            'records.*.status' => ['nullable', Rule::in(array_keys(\App\Models\AttendanceRecord::STATUS_LABELS))],
            'records.*.note' => ['nullable', 'string', 'max:255'],
        ], [
            'records.required' => 'Tidak ada data absensi yang dikirim.',
        ]);

        $roster = $this->service->mark($session, $request->user(), $validated['records']);

        AuditLog::record('attendance.updated', $session, [
            'course_id' => $session->course_id,
            'summary' => $roster['summary'],
        ], $request);

        return response()->json([
            'data' => $roster,
            'meta' => ['can_manage' => true],
            'message' => 'Absensi sesi tersimpan.',
        ]);
    }

    /** Mentor pengampu kursus atau Admin (yang punya izin kelola absensi). */
    private function authorizeSession(User $user, ClassSession $session): void
    {
        $course = $this->courseOf($session);

        abort_unless(
            (int) $course->mentor_id === (int) $user->id || $user->hasRole(Role::ADMIN),
            403,
            'Hanya Mentor pengampu kursus atau Admin yang dapat mengakses absensi sesi ini.',
        );
    }

    private function canManage(User $user, ClassSession $session): bool
    {
        $course = $session->course;

        return $course !== null && ((int) $course->mentor_id === (int) $user->id || $user->hasRole(Role::ADMIN));
    }

    private function courseOf(ClassSession $session): Course
    {
        $course = $session->course;
        abort_if($course === null || $course->trashed(), 404);

        return $course;
    }
}

<?php

namespace App\Support\Attendance;

use App\Models\AttendanceRecord;
use App\Models\ClassSession;
use App\Models\Course;
use App\Models\Enrollment;
use App\Models\SessionAttendance;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

/**
 * Absensi sesi bimbingan: daftar peserta terdaftar, penyimpanan status oleh Mentor/Admin,
 * dan rekap untuk laporan peserta. Satu baris per (sesi, peserta); status kosong menghapus baris.
 */
class AttendanceService
{
    /** @return array{items: array<int, array<string,mixed>>, summary: array<string,int>, session: array<string,mixed>} */
    public function roster(ClassSession $session): array
    {
        $session->loadMissing('course');
        $course = $session->course;

        $enrollments = $course === null
            ? collect()
            : $course->enrollments()
                ->where('status', Enrollment::STATUS_ACTIVE)
                ->with('user:id,name,email,status')
                ->orderBy('id')
                ->get();

        $records = AttendanceRecord::query()
            ->where('class_session_id', $session->id)
            ->with('recorder:id,name')
            ->get()
            ->keyBy('user_id');

        $joined = SessionAttendance::query()
            ->where('class_session_id', $session->id)
            ->pluck('joined_at', 'user_id');

        $items = $enrollments
            ->filter(fn (Enrollment $enrollment) => $enrollment->user !== null)
            ->map(function (Enrollment $enrollment) use ($records, $joined) {
                $user = $enrollment->user;
                $record = $records->get($user->id);

                return [
                    'user_id' => $user->id,
                    'name' => $user->name,
                    'email' => $user->email,
                    'account_status' => $user->status,
                    'joined_at' => isset($joined[$user->id]) ? \Illuminate\Support\Carbon::parse($joined[$user->id])->toIso8601String() : null,
                    'status' => $record?->status,
                    'status_label' => $record?->statusLabel(),
                    'note' => $record?->note,
                    'recorded_at' => $record?->recorded_at?->toIso8601String(),
                    'recorded_by' => $record?->recorder?->name,
                ];
            })
            ->values()
            ->all();

        return [
            'session' => [
                'id' => $session->id,
                'course_id' => $course?->id,
                'course_title' => $course?->title,
                'title' => $session->title,
                'starts_at' => $session->starts_at?->toIso8601String(),
                'ends_at' => $session->ends_at?->toIso8601String(),
                'schedule_status' => $session->status,
                'time_status' => $session->timeStatus(),
            ],
            'items' => $items,
            'summary' => $this->summarize($items),
        ];
    }

    /**
     * Simpan absensi. `status` null/kosong menghapus catatan (kembali "belum diisi").
     *
     * @param  array<int, array{user_id:int, status?:string|null, note?:string|null}>  $records
     * @return array{items: array<int, array<string,mixed>>, summary: array<string,int>, session: array<string,mixed>}
     *
     * @throws ValidationException
     */
    public function mark(ClassSession $session, User $actor, array $records): array
    {
        $session->loadMissing('course');
        $course = $session->course;

        if ($course === null) {
            throw ValidationException::withMessages(['session' => ['Sesi ini tidak terhubung ke kursus mana pun.']]);
        }

        $allowed = $course->enrollments()
            ->where('status', Enrollment::STATUS_ACTIVE)
            ->pluck('user_id')
            ->map(fn ($id) => (int) $id)
            ->all();

        $invalid = array_values(array_diff(array_map(fn ($row) => (int) $row['user_id'], $records), $allowed));
        if ($invalid !== []) {
            throw ValidationException::withMessages(['records' => ['Peserta berikut tidak terdaftar aktif pada kursus ini: '.implode(', ', $invalid).'.']]);
        }

        DB::transaction(function () use ($session, $actor, $records) {
            foreach ($records as $row) {
                $status = $row['status'] ?? null;
                $key = ['class_session_id' => $session->id, 'user_id' => (int) $row['user_id']];

                if ($status === null || $status === '') {
                    AttendanceRecord::query()->where($key)->delete();

                    continue;
                }

                AttendanceRecord::query()->updateOrCreate($key, [
                    'status' => $status,
                    'note' => $row['note'] ?? null,
                    'recorded_by' => $actor->id,
                    'recorded_at' => now(),
                ]);
            }
        });

        return $this->roster($session->refresh());
    }

    /** Rekap kehadiran peserta pada satu kursus (dipakai profil peserta oleh Mentor/Admin). */
    public function forCourse(Course $course, User $learner): array
    {
        $sessions = $course->sessions()
            ->where('status', '!=', ClassSession::STATUS_DRAFT)
            ->orderBy('starts_at')
            ->get();

        $records = AttendanceRecord::query()
            ->whereIn('class_session_id', $sessions->pluck('id'))
            ->where('user_id', $learner->id)
            ->get()
            ->keyBy('class_session_id');

        $items = $sessions->map(function (ClassSession $session) use ($records) {
            $record = $records->get($session->id);

            return [
                'session_id' => $session->id,
                'title' => $session->title,
                'starts_at' => $session->starts_at?->toIso8601String(),
                'time_status' => $session->timeStatus(),
                'status' => $record?->status,
                'status_label' => $record?->statusLabel() ?? 'Belum diisi',
                'note' => $record?->note,
            ];
        })->values()->all();

        return ['items' => $items, 'summary' => $this->summarize($items)];
    }

    /** Semua sesi dari kursus yang diikuti pengguna beserta status absensinya. */
    public function forUser(User $user): array
    {
        $courseIds = Enrollment::query()
            ->where('user_id', $user->id)
            ->where('status', Enrollment::STATUS_ACTIVE)
            ->pluck('course_id')
            ->all();

        if ($courseIds === []) {
            return ['items' => [], 'summary' => $this->summarize([])];
        }

        $sessions = ClassSession::query()
            ->whereIn('course_id', $courseIds)
            ->where('status', '!=', ClassSession::STATUS_DRAFT)
            ->with('course:id,title')
            ->orderByDesc('starts_at')
            ->limit(100)
            ->get();

        $records = AttendanceRecord::query()
            ->whereIn('class_session_id', $sessions->pluck('id'))
            ->where('user_id', $user->id)
            ->get()
            ->keyBy('class_session_id');

        $items = $sessions->map(function (ClassSession $session) use ($records) {
            $record = $records->get($session->id);

            return [
                'session_id' => $session->id,
                'course_id' => $session->course_id,
                'course_title' => $session->course?->title,
                'title' => $session->title,
                'starts_at' => $session->starts_at?->toIso8601String(),
                'time_status' => $session->timeStatus(),
                'status' => $record?->status,
                'status_label' => $record?->statusLabel() ?? 'Belum diisi',
                'note' => $record?->note,
            ];
        })->values()->all();

        return ['items' => $items, 'summary' => $this->summarize($items)];
    }

    /** @param  array<int, array<string,mixed>>  $items */
    public function summarize(array $items): array
    {
        $summary = [
            'total' => count($items),
            'hadir' => 0,
            'izin' => 0,
            'sakit' => 0,
            'alpa' => 0,
            'belum' => 0,
        ];

        foreach ($items as $item) {
            $status = $item['status'] ?? null;
            $key = in_array($status, array_keys(AttendanceRecord::STATUS_LABELS), true) ? $status : 'belum';
            $summary[$key] += 1;
        }

        // Persentase kehadiran dihitung dari sesi yang sudah diisi, agar sesi mendatang tidak menurunkan angka.
        $marked = $summary['total'] - $summary['belum'];
        $summary['marked'] = $marked;
        $summary['percent'] = $marked > 0 ? (int) round($summary['hadir'] / $marked * 100) : null;

        return $summary;
    }
}

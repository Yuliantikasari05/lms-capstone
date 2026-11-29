<?php

namespace App\Http\Controllers\Api\V1\Karyawan;

use App\Http\Controllers\Controller;
use App\Models\Certificate;
use App\Models\ClassSession;
use App\Models\Course;
use App\Models\Enrollment;
use App\Models\Material;
use App\Models\Role;
use App\Models\User;
use App\Notifications\LearningNotification;
use App\Services\StudentLearningService;
use App\Support\Certificates\CertificateEligibility;
use App\Support\Notifications\NotificationRecipients;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

/**
 * Katalog, pelatihan/webinar yang diikuti, dan pembelian (simulasi) untuk Karyawan.
 *
 * Batas data: hanya kursus berjenis pelatihan/webinar. Karyawan hanya melihat isi kursus yang
 * dibelinya sendiri; katalog hanya berisi kursus aktif. Admin dan role lain ditolak middleware izin
 * `karyawan.*` dan pemeriksaan role di sini.
 */
class KaryawanCourseController extends Controller
{
    public function __construct(
        private readonly StudentLearningService $learning,
        private readonly CertificateEligibility $eligibility,
    ) {
    }

    /** Katalog pelatihan/webinar aktif, termasuk status pembelian pengguna. */
    public function catalog(Request $request): JsonResponse
    {
        $user = $this->participant($request);

        $filters = $request->validate([
            'type' => ['nullable', Rule::in([Course::TYPE_TRAINING, Course::TYPE_WEBINAR])],
            'q' => ['nullable', 'string', 'max:100'],
        ]);

        return $this->listing($user, $this->baseQuery()
            ->when($filters['type'] ?? null, fn (Builder $query, string $type) => $query->where('type', $type))
            ->when(filled($filters['q'] ?? null), fn (Builder $query) => $query->where('title', 'like', '%'.$filters['q'].'%'))
            ->orderByDesc('created_at')
            ->orderByDesc('id'));
    }

    /** Pelatihan/webinar yang sudah dibeli Karyawan. */
    public function index(Request $request): JsonResponse
    {
        $user = $this->participant($request);

        $filters = $request->validate([
            'type' => ['nullable', Rule::in([Course::TYPE_TRAINING, Course::TYPE_WEBINAR])],
        ]);

        return $this->listing($user, $this->baseQuery()
            ->whereHas('enrollments', fn (Builder $query) => $query
                ->where('user_id', $user->id)
                ->where('status', Enrollment::STATUS_ACTIVE))
            ->when($filters['type'] ?? null, fn (Builder $query, string $type) => $query->where('type', $type))
            ->orderByDesc('id'));
    }

    /**
     * Detail pelatihan/webinar. Karyawan yang belum membeli tetap boleh melihat silabus (materi
     * terkunci, tanpa tautan/file) agar dapat memutuskan pembelian.
     */
    public function show(Request $request, Course $course): JsonResponse
    {
        $user = $this->participant($request);
        $this->assertKaryawanCourse($course);

        if ($course->status !== Course::STATUS_ACTIVE) {
            abort(404, 'Pelatihan tidak ditemukan.');
        }

        $course->load(['mentor', 'modules.materials', 'sessions']);
        $enrolled = $this->learning->isEnrolled($user, $course);
        $progress = $enrolled ? $this->learning->progress($user, $course) : ['total' => 0, 'done' => 0, 'percent' => 0, 'modules_done' => 0, 'modules_total' => $course->modules->count()];
        $completed = $enrolled
            ? $this->learning->completedMaterialIds($user, $course->modules->flatMap(fn ($module) => $module->materials->pluck('id')))
            : [];
        $certificate = Certificate::query()->where('user_id', $user->id)->where('course_id', $course->id)->first();

        return response()->json(['data' => [
            'id' => $course->id,
            'title' => $course->title,
            'description' => $course->description,
            'category' => $course->category,
            'type' => $course->type,
            'type_label' => $course->typeLabel(),
            'mentor' => $course->mentor ? ['id' => $course->mentor->id, 'name' => $course->mentor->name] : null,
            'price' => $course->effectivePrice(),
            'price_label' => $course->priceLabel(),
            'is_free' => $course->isFree(),
            'is_enrolled' => $enrolled,
            'progress' => $progress['percent'],
            'materials_done' => $progress['done'],
            'materials_total' => $progress['total'],
            'modules_done' => $progress['modules_done'],
            'modules_total' => $progress['modules_total'],
            'duration_minutes' => (int) $course->modules->flatMap(fn ($module) => $module->materials)->sum('duration_minutes'),
            'study_minutes_this_month' => $enrolled ? $this->learning->studyMinutesThisMonth($user, $course) : 0,
            'certificate' => [
                'status' => $certificate?->status,
                'status_label' => $certificate?->statusLabel(),
                'number' => $certificate?->number,
                'certificate_id' => $certificate?->id,
                'eligibility' => $enrolled ? $this->eligibility->for($user, $course) : null,
            ],
            'modules' => $course->modules->map(fn ($module) => [
                'id' => $module->id,
                'title' => $module->title,
                'description' => $module->description,
                'completed' => $module->materials->isNotEmpty()
                    && $module->materials->every(fn ($material) => isset($completed[$material->id])),
                'materials' => $module->materials->map(fn ($material) => [
                    'id' => $material->id,
                    'title' => $material->title,
                    'type' => $material->type,
                    'type_label' => Material::TYPE_LABELS[$material->type] ?? $material->type,
                    'duration_minutes' => $material->duration_minutes,
                    'has_file' => $material->hasFile(),
                    'external_url' => $enrolled ? $material->external_url : null,
                    'completed' => isset($completed[$material->id]),
                ])->values(),
            ])->values(),
            'sessions' => $course->sessions
                ->where('status', '!=', 'cancelled')
                ->map(fn ($session) => [
                    'id' => $session->id,
                    'title' => $session->title,
                    'description' => $session->description,
                    'starts_at' => $session->starts_at?->toIso8601String(),
                    'ends_at' => $session->ends_at?->toIso8601String(),
                    'mode' => $session->mode,
                    'location' => $session->location,
                    'time_status' => $session->timeStatus(),
                    'can_join' => $enrolled && $this->learning->canJoin($session),
                    'joined' => $enrolled && $session->attendances()->where('user_id', $user->id)->exists(),
                ])->values(),
        ]]);
    }

    /**
     * Pembelian (simulasi). Belum ada payment gateway: setelah menyetujui, pendaftaran langsung aktif
     * dan materi terbuka, sesuai aturan "Karyawan memilih dan membayar sendiri" (4 Nov 2026).
     */
    public function enroll(Request $request, Course $course): JsonResponse
    {
        $user = $this->participant($request);
        $this->assertKaryawanCourse($course);

        if ($course->status !== Course::STATUS_ACTIVE) {
            throw ValidationException::withMessages(['course' => ['Pelatihan ini belum aktif.']]);
        }

        $existing = Enrollment::query()->where('course_id', $course->id)->where('user_id', $user->id)->first();
        if ($existing?->status === Enrollment::STATUS_ACTIVE) {
            throw ValidationException::withMessages(['course' => ['Anda sudah terdaftar pada pelatihan ini.']]);
        }

        $enrollment = DB::transaction(function () use ($course, $user, $existing) {
            $enrollment = $existing ?? new Enrollment;
            $enrollment->course_id = $course->id;
            $enrollment->user_id = $user->id;
            $enrollment->status = Enrollment::STATUS_ACTIVE;
            $enrollment->source = Enrollment::SOURCE_PURCHASE;
            $enrollment->enrolled_by = $user->id;
            $enrollment->enrolled_at = now();
            $enrollment->cancelled_at = null;
            $enrollment->save();

            return $enrollment;
        });

        $this->notifyMentor($course, $user);

        return response()->json([
            'data' => [
                'enrollment_id' => $enrollment->id,
                'course_id' => $course->id,
                'status' => $enrollment->status,
                'paid_amount' => $course->effectivePrice(),
            ],
            'message' => $course->isFree()
                ? 'Pendaftaran berhasil. Materi sudah terbuka.'
                : 'Pembayaran simulasi berhasil. Materi sudah terbuka.',
        ], 201);
    }

    // ------------------------------------------------------------------ pembantu

    private function participant(Request $request): User
    {
        /** @var User $user */
        $user = $request->user();
        abort_unless($user->hasRole(Role::KARYAWAN), 403, 'Halaman ini hanya untuk Karyawan.');

        return $user;
    }

    private function baseQuery(): Builder
    {
        return Course::query()
            ->whereIn('type', [Course::TYPE_TRAINING, Course::TYPE_WEBINAR])
            ->where('status', Course::STATUS_ACTIVE)
            ->with(['mentor', 'modules.materials', 'sessions'])
            ->withSum('materials as materials_duration_minutes', 'duration_minutes');
    }

    /** Daftar katalog dan daftar pelatihan yang diikuti memakai bentuk respons yang sama. */
    private function listing(User $user, Builder $query): JsonResponse
    {
        $courses = $query->get();
        $certificates = Certificate::query()->where('user_id', $user->id)->get()->keyBy('course_id');

        return response()->json([
            'data' => $courses->map(fn (Course $course) => $this->coursePayload($user, $course, $certificates->get($course->id)))->values(),
            'meta' => ['total' => $courses->count()],
        ]);
    }

    private function assertKaryawanCourse(Course $course): void
    {
        abort_unless(in_array($course->type, [Course::TYPE_TRAINING, Course::TYPE_WEBINAR], true), 404, 'Pelatihan tidak ditemukan.');
    }

    /** @return array<string,mixed> */
    private function coursePayload(User $user, Course $course, ?Certificate $certificate): array
    {
        $enrolled = $this->learning->isEnrolled($user, $course);
        $progress = $enrolled
            ? $this->learning->progress($user, $course)
            : ['total' => 0, 'done' => 0, 'percent' => 0, 'modules_done' => 0, 'modules_total' => $course->modules->count()];

        // Webinar/pelatihan memakai sesi untuk tanggal dan tombol "Bergabung".
        $nextSession = $course->relationLoaded('sessions')
            ? ($course->sessions->firstWhere(fn ($session) => $session->status !== ClassSession::STATUS_CANCELLED && $session->ends_at?->isFuture())
                ?? $course->sessions->where('status', '!=', ClassSession::STATUS_CANCELLED)->sortByDesc('starts_at')->first())
            : null;

        return [
            'id' => $course->id,
            'title' => $course->title,
            'description' => $course->description,
            'category' => $course->category,
            'type' => $course->type,
            'type_label' => $course->typeLabel(),
            'mentor' => $course->mentor?->name,
            'price' => $course->effectivePrice(),
            'price_label' => $course->priceLabel(),
            'is_free' => $course->isFree(),
            'modules_count' => $course->modules->count(),
            'materials_done' => $progress['done'],
            'duration_minutes' => (int) ($course->materials_duration_minutes ?? 0),
            'is_enrolled' => $enrolled,
            'progress' => $progress['percent'],
            'modules_done' => $progress['modules_done'],
            'modules_total' => $progress['modules_total'],
            'study_minutes_this_month' => $enrolled ? $this->learning->studyMinutesThisMonth($user, $course) : 0,
            'certificate_status' => $certificate?->status,
            'next_session' => $nextSession === null ? null : [
                'id' => $nextSession->id,
                'starts_at' => $nextSession->starts_at?->toIso8601String(),
                'ends_at' => $nextSession->ends_at?->toIso8601String(),
            ],
            'published_at' => $course->created_at?->toDateString(),
        ];
    }

    private function notifyMentor(Course $course, User $participant): void
    {
        $mentor = NotificationRecipients::courseMentor($course, 'courses.view', $participant);
        if ($mentor === null) {
            return;
        }

        $mentor->notify(new LearningNotification(
            LearningNotification::CATEGORY_ROSTER,
            'Peserta baru di '.$course->title,
            $participant->name.' membeli dan mengikuti pelatihan yang Anda ampu. Periksa daftar peserta untuk menyapa mereka.',
            $participant->name,
            'Karyawan',
            'Lihat peserta',
            '/mentor/courses/'.$course->id,
        ));
    }
}

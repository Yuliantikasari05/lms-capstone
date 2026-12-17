<?php

namespace App\Http\Controllers\Api\V1\Student;

use App\Http\Controllers\Controller;
use App\Models\Course;
use App\Models\Material;
use App\Models\Role;
use App\Services\PaymentService;
use App\Services\StudentLearningService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/**
 * Katalog program Lembaga Bimbingan untuk Siswa (FR-39, FR-40).
 *
 * Program berasal dari pihak ketiga (lembaga) dan bersifat tambahan: Siswa dapat melihat silabusnya,
 * lalu membelinya lewat modul pembayaran. Tautan materi tidak pernah ikut sebelum dibeli.
 */
class StudentProgramController extends Controller
{
    public function __construct(
        private readonly StudentLearningService $learning,
        private readonly PaymentService $payments,
    ) {
    }

    public function index(Request $request): JsonResponse
    {
        $student = $request->user();
        abort_unless($student->hasRole(Role::SISWA), 403, 'Halaman ini hanya untuk Siswa.');

        $filters = $request->validate([
            'q' => ['nullable', 'string', 'max:100'],
        ]);

        $programs = Course::query()
            ->where('type', Course::TYPE_INSTITUTION)
            ->where('status', Course::STATUS_ACTIVE)
            ->with(['creator', 'modules.materials'])
            ->withRatingSummary()
            ->when(filled($filters['q'] ?? null), fn ($query) => $query->where('title', 'like', '%'.$filters['q'].'%'))
            ->orderBy('title')
            ->get();

        $data = $programs->map(function (Course $course) use ($student) {
            $enrolled = $this->payments->isEnrolled($student, $course);
            $pending = \App\Models\Payment::query()
                ->where('user_id', $student->id)
                ->where('course_id', $course->id)
                ->where('status', \App\Models\Payment::STATUS_PENDING)
                ->latest('id')
                ->first();

            return [
                'id' => $course->id,
                'title' => $course->title,
                'description' => $course->description,
                'owner' => $course->creator?->name ?? 'Lembaga Bimbingan',
                'price' => $course->effectivePrice(),
                'price_label' => $course->priceLabel(),
                'is_free' => $course->isFree(),
                'is_enrolled' => $enrolled,
                'has_pending_payment' => $pending !== null,
                'modules_count' => $course->modules->count(),
                'rating' => $course->ratingSummary()['average'],
                'ratings_count' => $course->ratingSummary()['count'],
                'materials_count' => $course->modules->flatMap(fn ($module) => $module->materials)->count(),
                'duration_minutes' => (int) $course->modules->flatMap(fn ($module) => $module->materials)->sum('duration_minutes'),
                'progress' => $enrolled ? $this->learning->progress($student, $course)['percent'] : 0,
                'modules' => $course->modules->map(fn ($module) => [
                    'id' => $module->id,
                    'title' => $module->title,
                    'materials_count' => $module->materials->count(),
                ])->values(),
                'published_at' => $course->created_at?->toDateString(),
            ];
        })->values();

        return response()->json(['data' => $data, 'meta' => ['total' => $data->count()]]);
    }
}

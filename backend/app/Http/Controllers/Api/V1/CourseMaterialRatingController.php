<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Course;
use App\Models\Material;
use App\Models\MaterialRating;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Gate;

/**
 * Rating dan komentar materi untuk pengelola kursus (aturan 17 Des 2026): Admin semua kursus,
 * Mentor kursus yang diampu, Lembaga programnya sendiri (CoursePolicy::view). Nama peserta ditampilkan.
 */
class CourseMaterialRatingController extends Controller
{
    public function index(Course $course): JsonResponse
    {
        Gate::authorize('view', $course);

        $course->load('modules.materials');
        $materials = $course->modules->flatMap(fn ($module) => $module->materials->map(fn (Material $material) => [
            'material' => $material,
            'module_title' => $module->title,
        ]));
        $materialIds = $materials->pluck('material.id');

        $ratings = MaterialRating::query()
            ->whereIn('material_id', $materialIds)
            ->with(['user.roles'])
            ->latest('updated_at')
            ->get();
        $byMaterial = $ratings->groupBy('material_id');

        $distribution = [];
        foreach (range(MaterialRating::MAX, MaterialRating::MIN) as $star) {
            $distribution[(string) $star] = $ratings->where('rating', $star)->count();
        }

        $titles = $materials->mapWithKeys(fn ($row) => [$row['material']->id => $row['material']->title]);

        return response()->json(['data' => [
            'summary' => [
                'average' => $ratings->isEmpty() ? null : round((float) $ratings->avg('rating'), 1),
                'count' => $ratings->count(),
                'comments' => $ratings->whereNotNull('comment')->count(),
                'raters' => $ratings->pluck('user_id')->unique()->count(),
                'materials_total' => $materials->count(),
                'materials_rated' => $byMaterial->count(),
                'distribution' => $distribution,
            ],
            'materials' => $materials->map(function ($row) use ($byMaterial) {
                $own = $byMaterial->get($row['material']->id, collect());

                return [
                    'id' => $row['material']->id,
                    'title' => $row['material']->title,
                    'type' => $row['material']->type,
                    'module_title' => $row['module_title'],
                    'average' => $own->isEmpty() ? null : round((float) $own->avg('rating'), 1),
                    'count' => $own->count(),
                ];
            })->values(),
            'ratings' => $ratings->map(fn (MaterialRating $rating) => [
                'id' => $rating->id,
                'rating' => $rating->rating,
                'comment' => $rating->comment,
                'material' => ['id' => $rating->material_id, 'title' => $titles[$rating->material_id] ?? 'Materi'],
                'user' => [
                    'id' => $rating->user_id,
                    'name' => $rating->user?->name ?? 'Pengguna dihapus',
                    'role' => $rating->user?->roles->first()?->name,
                ],
                'created_at' => $rating->created_at?->toIso8601String(),
                'updated_at' => $rating->updated_at?->toIso8601String(),
            ])->values(),
        ]]);
    }
}

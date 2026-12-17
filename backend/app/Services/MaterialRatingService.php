<?php

namespace App\Services;

use App\Models\Material;
use App\Models\MaterialCompletion;
use App\Models\MaterialRating;
use App\Models\User;
use Illuminate\Support\Collection;

/**
 * Rating materi (aturan 17 Des 2026): peserta memberi bintang 1–5 setelah menandai materi selesai,
 * boleh dilewati dan boleh diubah. Rata-rata dan jumlah rating terlihat oleh semua peserta kursus;
 * komentar hanya disimpan dan dikembalikan ke pemiliknya.
 */
class MaterialRatingService
{
    /**
     * Simpan atau perbarui rating milik peserta. Materi harus sudah diselesaikan peserta itu.
     *
     * @return array{average: float|null, count: int, mine: int|null, my_comment: string|null}
     */
    public function rate(User $user, Material $material, int $rating, ?string $comment): array
    {
        $completed = MaterialCompletion::query()
            ->where('user_id', $user->id)
            ->where('material_id', $material->id)
            ->exists();
        abort_unless($completed, 422, 'Tandai materi selesai terlebih dahulu sebelum memberi rating.');

        $comment = $comment !== null ? trim($comment) : null;

        MaterialRating::query()->updateOrCreate(
            ['material_id' => $material->id, 'user_id' => $user->id],
            ['rating' => $rating, 'comment' => $comment === '' ? null : $comment],
        );

        return $this->summaries($user, collect([$material->id]))[$material->id];
    }

    /**
     * Rata-rata semua rating materi pada kumpulan kursus (mis. seluruh program satu Lembaga).
     *
     * @param  array<int,int>  $courseIds
     * @return array{average: float|null, count: int}
     */
    public function acrossCourses(array $courseIds): array
    {
        if ($courseIds === []) {
            return ['average' => null, 'count' => 0];
        }

        $row = MaterialRating::query()
            ->join('materials', 'materials.id', '=', 'material_ratings.material_id')
            ->join('course_modules', 'course_modules.id', '=', 'materials.course_module_id')
            ->whereIn('course_modules.course_id', $courseIds)
            ->whereNull('materials.deleted_at')
            ->whereNull('course_modules.deleted_at')
            ->selectRaw('AVG(material_ratings.rating) as average, COUNT(*) as total')
            ->first();
        $count = (int) ($row?->total ?? 0);

        return ['average' => $count > 0 ? round((float) $row->average, 1) : null, 'count' => $count];
    }

    /**
     * Ringkasan rating per materi untuk ditempel ke daftar materi.
     *
     * @param  Collection<int, int>  $materialIds
     * @return array<int, array{average: float|null, count: int, mine: int|null, my_comment: string|null}>
     */
    public function summaries(?User $user, Collection $materialIds): array
    {
        $ids = $materialIds->unique()->values();
        if ($ids->isEmpty()) {
            return [];
        }

        $totals = MaterialRating::query()
            ->whereIn('material_id', $ids)
            ->groupBy('material_id')
            ->selectRaw('material_id, AVG(rating) as average, COUNT(*) as total')
            ->get()
            ->keyBy('material_id');

        $mine = $user === null ? collect() : MaterialRating::query()
            ->whereIn('material_id', $ids)
            ->where('user_id', $user->id)
            ->get(['material_id', 'rating', 'comment'])
            ->keyBy('material_id');

        $result = [];
        foreach ($ids as $id) {
            $total = $totals->get($id);
            $own = $mine->get($id);
            $result[$id] = [
                'average' => $total ? round((float) $total->average, 1) : null,
                'count' => $total ? (int) $total->total : 0,
                'mine' => $own?->rating,
                'my_comment' => $own?->comment,
            ];
        }

        return $result;
    }
}

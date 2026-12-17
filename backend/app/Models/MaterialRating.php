<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** Rating bintang (1–5) dan komentar opsional seorang peserta untuk satu materi. */
class MaterialRating extends Model
{
    public const MIN = 1;
    public const MAX = 5;

    protected $fillable = ['material_id', 'user_id', 'rating', 'comment'];

    protected function casts(): array
    {
        return [
            'rating' => 'integer',
        ];
    }

    public function material(): BelongsTo
    {
        return $this->belongsTo(Material::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class)->withTrashed();
    }
}

<?php

namespace App\Models;

use Database\Factories\CourseFactory;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasManyThrough;
use Illuminate\Database\Eloquent\SoftDeletes;

/**
 * Kursus. Di desain disebut juga "kurikulum"; di aplikasi selalu "kursus".
 */
class Course extends Model
{
    /** @use HasFactory<CourseFactory> */
    use HasFactory, SoftDeletes;

    public const TYPE_ACADEMIC = 'academic';       // Siswa, diampu Mentor, ada XP
    public const TYPE_TRAINING = 'training';       // Karyawan, diampu Mentor, ada sertifikat
    public const TYPE_WEBINAR = 'webinar';         // Karyawan, diampu Mentor, ada sertifikat
    public const TYPE_INSTITUTION = 'institution'; // Program Lembaga (dibuat Lembaga, tahap 4)

    public const TYPES = [self::TYPE_ACADEMIC, self::TYPE_TRAINING, self::TYPE_WEBINAR, self::TYPE_INSTITUTION];

    /** Jenis yang boleh dibuat lewat manajemen kursus Admin/Mentor. Program Lembaga dibuat Lembaga. */
    public const CREATABLE_TYPES = [self::TYPE_ACADEMIC, self::TYPE_TRAINING, self::TYPE_WEBINAR];

    public const TYPE_LABELS = [
        self::TYPE_ACADEMIC => 'Akademik',
        self::TYPE_TRAINING => 'Pelatihan',
        self::TYPE_WEBINAR => 'Webinar',
        self::TYPE_INSTITUTION => 'Program Lembaga',
    ];

    public const STATUS_DRAFT = 'draft';
    public const STATUS_ACTIVE = 'active';
    public const STATUS_INACTIVE = 'inactive';

    public const STATUSES = [self::STATUS_DRAFT, self::STATUS_ACTIVE, self::STATUS_INACTIVE];

    public const STATUS_LABELS = [
        self::STATUS_DRAFT => 'Draf',
        self::STATUS_ACTIVE => 'Aktif',
        self::STATUS_INACTIVE => 'Nonaktif',
    ];

    /** mentor_id dan created_by sengaja tidak fillable: diisi eksplisit oleh controller. */
    protected $fillable = ['type', 'title', 'description', 'status', 'category'];

    protected function casts(): array
    {
        return [
            'price' => 'integer',
            'discount_price' => 'integer',
        ];
    }

    // ------------------------------------------------------------------ relasi

    /** withTrashed: nama Mentor tetap tampil walaupun akunnya sudah dihapus. */
    public function mentor(): BelongsTo
    {
        return $this->belongsTo(User::class, 'mentor_id')->withTrashed();
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by')->withTrashed();
    }

    public function modules(): HasMany
    {
        return $this->hasMany(CourseModule::class)->orderBy('position')->orderBy('id');
    }

    /** Seluruh materi kursus (lewat modul); dipakai untuk total durasi pada kartu kursus. */
    public function materials(): HasManyThrough
    {
        return $this->hasManyThrough(Material::class, CourseModule::class, 'course_id', 'course_module_id');
    }

    public function sessions(): HasMany
    {
        return $this->hasMany(ClassSession::class)->orderBy('starts_at')->orderBy('id');
    }

    public function enrollments(): HasMany
    {
        return $this->hasMany(Enrollment::class);
    }

    /** Forum diskusi kursus (satu forum untuk seluruh kelas). */
    public function discussions(): HasMany
    {
        return $this->hasMany(CourseDiscussion::class);
    }

    public function activeEnrollments(): HasMany
    {
        return $this->enrollments()->where('status', Enrollment::STATUS_ACTIVE);
    }

    /** Penjualan program (dipakai laporan lembaga dan bagi hasil). */
    public function transactions(): HasMany
    {
        return $this->hasMany(Transaction::class);
    }

    // ------------------------------------------------------------------ aturan jenis kursus

    public function typeLabel(): string
    {
        return self::TYPE_LABELS[$this->type] ?? $this->type;
    }

    public function statusLabel(): string
    {
        return self::STATUS_LABELS[$this->status] ?? $this->status;
    }

    /** Role peserta yang boleh didaftarkan: akademik/program lembaga = Siswa, pelatihan/webinar = Karyawan. */
    public function participantRole(): string
    {
        return match ($this->type) {
            self::TYPE_TRAINING, self::TYPE_WEBINAR => Role::KARYAWAN,
            default => Role::SISWA,
        };
    }

    /** XP hanya berlaku untuk kursus akademik dan program lembaga (Siswa). */
    public function allowsXp(): bool
    {
        return in_array($this->type, [self::TYPE_ACADEMIC, self::TYPE_INSTITUTION], true);
    }

    public function isInstitutionProgram(): bool
    {
        return $this->type === self::TYPE_INSTITUTION;
    }

    /** Jenis kursus yang dijual dengan harga: Pelatihan, Webinar, dan Program Lembaga. */
    public function hasPrice(): bool
    {
        return in_array($this->type, [self::TYPE_TRAINING, self::TYPE_WEBINAR, self::TYPE_INSTITUTION], true);
    }

    /** Harga yang benar-benar dibayar: harga diskon bila ada dan lebih murah, selain itu harga normal. */
    public function effectivePrice(): int
    {
        if ($this->discount_price !== null && $this->discount_price < $this->price) {
            return $this->discount_price;
        }

        return (int) $this->price;
    }

    public function isFree(): bool
    {
        return $this->effectivePrice() <= 0;
    }

    public function priceLabel(): string
    {
        return $this->isFree() ? 'Gratis' : 'Rp '.number_format($this->effectivePrice(), 0, ',', '.');
    }

    /** Program Lembaga tidak memakai Mentor. */
    public function requiresMentor(): bool
    {
        return ! $this->isInstitutionProgram();
    }

    /** Pemilik: Mentor pengampu, atau Lembaga pembuat program lembaga. */
    public function isOwnedBy(User $user): bool
    {
        if ($this->isInstitutionProgram()) {
            return $this->created_by !== null && $this->created_by === $user->id && $user->hasRole(Role::LEMBAGA);
        }

        return $this->mentor_id !== null && $this->mentor_id === $user->id && $user->hasRole(Role::MENTOR);
    }

    public function auditLabel(): string
    {
        return $this->title;
    }

    // ------------------------------------------------------------------ visibilitas per pengguna

    /**
     * Kursus yang boleh dilihat pengguna:
     * Admin = semua; Mentor = yang diampunya; Lembaga = program miliknya;
     * Siswa/Karyawan = kursus AKTIF yang diikutinya (pendaftaran aktif).
     * Pengguna dengan role lain tidak melihat apa pun.
     */
    /**
     * Rating kursus = rata-rata SEMUA rating materi di kursus ini (aturan 17 Des 2026), dihitung
     * di query yang sama (subquery) agar daftar kursus tidak memicu query per kartu.
     */
    public function scopeWithRatingSummary(Builder $query): Builder
    {
        $ratings = fn () => MaterialRating::query()
            ->join('materials', 'materials.id', '=', 'material_ratings.material_id')
            ->join('course_modules', 'course_modules.id', '=', 'materials.course_module_id')
            ->whereColumn('course_modules.course_id', 'courses.id')
            ->whereNull('materials.deleted_at')
            ->whereNull('course_modules.deleted_at');

        return $query->addSelect([
            'rating_average' => $ratings()->selectRaw('AVG(material_ratings.rating)'),
            'ratings_count' => $ratings()->selectRaw('COUNT(*)'),
        ]);
    }

    /**
     * Ringkasan rating kursus: {average: float|null, count: int}. Memakai hasil withRatingSummary()
     * bila ada; bila tidak, dihitung langsung untuk kursus ini.
     *
     * @return array{average: float|null, count: int}
     */
    public function ratingSummary(): array
    {
        if (! array_key_exists('ratings_count', $this->attributes)) {
            $row = static::query()->whereKey($this->getKey())->withRatingSummary()->first(['courses.id']);
            $this->setAttribute('rating_average', $row?->rating_average);
            $this->setAttribute('ratings_count', $row?->ratings_count ?? 0);
        }

        $count = (int) $this->getAttribute('ratings_count');

        return [
            'average' => $count > 0 ? round((float) $this->getAttribute('rating_average'), 1) : null,
            'count' => $count,
        ];
    }

    public function scopeVisibleTo(Builder $query, User $user): Builder
    {
        if ($user->hasRole(Role::ADMIN)) {
            return $query;
        }

        return $query->where(function (Builder $visible) use ($user) {
            $any = false;

            if ($user->hasRole(Role::MENTOR)) {
                $visible->orWhere(fn (Builder $q) => $q->where('type', '!=', self::TYPE_INSTITUTION)->where('mentor_id', $user->id));
                $any = true;
            }

            if ($user->hasRole(Role::LEMBAGA)) {
                $visible->orWhere(fn (Builder $q) => $q->where('type', self::TYPE_INSTITUTION)->where('created_by', $user->id));
                $any = true;
            }

            if ($user->hasRole([Role::SISWA, Role::KARYAWAN])) {
                $visible->orWhere(fn (Builder $q) => $q
                    ->where('status', self::STATUS_ACTIVE)
                    ->whereHas('enrollments', fn (Builder $e) => $e->where('user_id', $user->id)->where('status', Enrollment::STATUS_ACTIVE)));
                $any = true;
            }

            if (! $any) {
                $visible->whereRaw('1 = 0');
            }
        });
    }
}

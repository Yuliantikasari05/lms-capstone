<?php

namespace App\Models;

use DateTimeInterface;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Sertifikat pelatihan/webinar milik satu Karyawan.
 *
 * Alur (blueprint bagian C): Karyawan mengajukan setelah syarat nilai dan kehadiran terpenuhi,
 * Admin mereview, lalu sertifikat diterbitkan (bisa diunduh) atau ditolak dengan alasan.
 */
class Certificate extends Model
{
    public const STATUS_PENDING = 'pending';
    public const STATUS_APPROVED = 'approved';
    public const STATUS_REJECTED = 'rejected';

    public const STATUSES = [self::STATUS_PENDING, self::STATUS_APPROVED, self::STATUS_REJECTED];

    public const STATUS_LABELS = [
        self::STATUS_PENDING => 'Menunggu Review',
        self::STATUS_APPROVED => 'Disetujui',
        self::STATUS_REJECTED => 'Ditolak',
    ];

    /** Diisi eksplisit oleh CertificateService; tidak ada mass assignment dari request. */
    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'data' => 'array',
            'submitted_at' => 'datetime',
            'reviewed_at' => 'datetime',
            'issued_at' => 'datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class)->withTrashed();
    }

    public function course(): BelongsTo
    {
        return $this->belongsTo(Course::class)->withTrashed();
    }

    public function reviewer(): BelongsTo
    {
        return $this->belongsTo(User::class, 'reviewed_by')->withTrashed();
    }

    public function statusLabel(): string
    {
        return self::STATUS_LABELS[$this->status] ?? $this->status;
    }

    public function isApproved(): bool
    {
        return $this->status === self::STATUS_APPROVED;
    }

    /** Nomor sertifikat dibuat sekali, saat Admin menyetujui pengajuan. */
    public function assignNumber(?DateTimeInterface $issuedAt = null): void
    {
        $this->number = sprintf(
            'NO. %d/LMS/CA-%d/%s',
            $this->id,
            $this->course_id,
            ($issuedAt ?? now())->format('Y'),
        );
    }

    public function auditLabel(): string
    {
        return $this->number ?? ('Sertifikat #'.$this->id);
    }
}

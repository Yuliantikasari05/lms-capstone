<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Absensi satu peserta pada satu sesi, diisi Mentor pengampu atau Admin.
 * Berbeda dari `session_attendances` (rekaman otomatis saat peserta menekan "Gabung sesi"):
 * tabel ini adalah keputusan manual yang bisa dikoreksi.
 */
class AttendanceRecord extends Model
{
    public const STATUS_HADIR = 'hadir';
    public const STATUS_IZIN = 'izin';
    public const STATUS_SAKIT = 'sakit';
    public const STATUS_ALPA = 'alpa';

    public const STATUS_LABELS = [
        self::STATUS_HADIR => 'Hadir',
        self::STATUS_IZIN => 'Izin',
        self::STATUS_SAKIT => 'Sakit',
        self::STATUS_ALPA => 'Tidak hadir',
    ];

    /** Status yang menandai peserta benar-benar hadir (dipakai syarat sertifikat). */
    public const PRESENT = [self::STATUS_HADIR];

    protected $fillable = ['class_session_id', 'user_id', 'status', 'note', 'recorded_by', 'recorded_at'];

    protected function casts(): array
    {
        return ['recorded_at' => 'datetime'];
    }

    public function session(): BelongsTo
    {
        return $this->belongsTo(ClassSession::class, 'class_session_id');
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class)->withTrashed();
    }

    public function recorder(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by')->withTrashed();
    }

    public function statusLabel(): string
    {
        return self::STATUS_LABELS[$this->status] ?? $this->status;
    }
}

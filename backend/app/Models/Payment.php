<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * Tagihan pembayaran satu kursus/pelatihan/webinar. Status mengikuti gateway; `paid` berarti
 * enrollment sudah aktif dan pendapatan sudah dicatat di `transactions`.
 */
class Payment extends Model
{
    public const STATUS_PENDING = 'pending';
    public const STATUS_PAID = 'paid';
    public const STATUS_EXPIRED = 'expired';
    public const STATUS_FAILED = 'failed';
    public const STATUS_CANCELED = 'canceled';
    public const STATUS_REFUNDED = 'refunded';

    public const STATUSES = [
        self::STATUS_PENDING, self::STATUS_PAID, self::STATUS_EXPIRED,
        self::STATUS_FAILED, self::STATUS_CANCELED, self::STATUS_REFUNDED,
    ];

    public const STATUS_LABELS = [
        self::STATUS_PENDING => 'Menunggu Pembayaran',
        self::STATUS_PAID => 'Lunas',
        self::STATUS_EXPIRED => 'Kedaluwarsa',
        self::STATUS_FAILED => 'Gagal',
        self::STATUS_CANCELED => 'Dibatalkan',
        self::STATUS_REFUNDED => 'Dikembalikan',
    ];

    /** Tidak ada mass assignment dari request; diisi PaymentService. */
    protected $guarded = [];

    protected function casts(): array
    {
        return [
            'amount' => 'integer',
            'payload' => 'array',
            'expires_at' => 'datetime',
            'paid_at' => 'datetime',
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

    public function institution(): BelongsTo
    {
        return $this->belongsTo(Institution::class)->withTrashed();
    }

    public function scopePending($query)
    {
        return $query->where('payments.status', self::STATUS_PENDING);
    }

    public function scopePaid($query)
    {
        return $query->where('payments.status', self::STATUS_PAID);
    }

    public function isPending(): bool
    {
        return $this->status === self::STATUS_PENDING;
    }

    public function isPaid(): bool
    {
        return $this->status === self::STATUS_PAID;
    }

    public function statusLabel(): string
    {
        return self::STATUS_LABELS[$this->status] ?? $this->status;
    }

    public function amountLabel(): string
    {
        return 'Rp '.number_format((int) $this->amount, 0, ',', '.');
    }
}

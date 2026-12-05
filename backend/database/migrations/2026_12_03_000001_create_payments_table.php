<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Tagihan pembayaran (checkout) sebelum menjadi enrollment aktif.
 *
 * Satu baris = satu percobaan pembayaran dengan order_id unik yang dikirim ke Midtrans. Buku besar
 * keuangan tetap di tabel `transactions`; baris di sini menyimpan status gateway, token Snap, dan
 * jawaban Midtrans terakhir (payload) agar penagihan idempoten dan dapat diaudit.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('payments', function (Blueprint $table) {
            $table->id();
            $table->string('order_id', 64)->unique();
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->foreignId('course_id')->nullable()->constrained('courses')->nullOnDelete();
            $table->foreignId('institution_id')->nullable()->constrained('institutions')->nullOnDelete();
            $table->unsignedBigInteger('amount');
            $table->string('status', 20)->default('pending');
            $table->string('payment_type', 40)->nullable();
            $table->string('snap_token', 255)->nullable();
            $table->string('redirect_url', 500)->nullable();
            $table->string('midtrans_transaction_id', 100)->nullable();
            $table->string('failure_reason', 500)->nullable();
            $table->json('payload')->nullable();
            $table->timestamp('expires_at')->nullable();
            $table->timestamp('paid_at')->nullable();
            $table->timestamps();

            $table->index(['user_id', 'status']);
            $table->index(['status', 'paid_at']);
            $table->index('course_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('payments');
    }
};

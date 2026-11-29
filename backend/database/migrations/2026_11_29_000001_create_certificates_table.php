<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Sertifikat Karyawan untuk pelatihan dan webinar.
 *
 * Satu pasangan (pengguna, kursus) hanya punya satu baris agar pengajuan ulang setelah ditolak
 * memperbarui baris yang sama (riwayat keputusan tetap terlihat di kolom review_*).
 * `data` menyimpan salinan data saat pengajuan (nama penerima, judul pelatihan, mentor, tanggal,
 * ringkasan kemampuan) sehingga isi sertifikat tidak berubah bila kursus diubah kemudian.
 * Nomor sertifikat baru dibuat saat Admin menyetujui.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::create('certificates', function (Blueprint $table) {
            $table->id();
            $table->foreignId('user_id')->constrained('users')->cascadeOnDelete();
            $table->foreignId('course_id')->constrained('courses')->cascadeOnDelete();
            $table->string('status', 20)->default('pending');
            $table->string('number', 64)->nullable()->unique();
            $table->json('data')->nullable();
            $table->timestamp('submitted_at')->nullable();
            $table->timestamp('reviewed_at')->nullable();
            $table->foreignId('reviewed_by')->nullable()->constrained('users')->nullOnDelete();
            $table->text('review_note')->nullable();
            $table->timestamp('issued_at')->nullable();
            $table->timestamps();

            $table->unique(['user_id', 'course_id']);
            $table->index(['status', 'submitted_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('certificates');
    }
};

<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

/**
 * Profil yang tersimpan di server (aturan 17 Des 2026): pekerjaan/sekolah, lokasi, dan foto profil
 * (file unggahan di disk privat ATAU salah satu avatar sistem). Sebelumnya hanya disimpan di browser.
 */
return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->string('job_title', 100)->nullable();
            $table->string('location', 100)->nullable();
            $table->string('avatar_path')->nullable();
            $table->string('avatar_system', 40)->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('users', function (Blueprint $table) {
            $table->dropColumn(['job_title', 'location', 'avatar_path', 'avatar_system']);
        });
    }
};

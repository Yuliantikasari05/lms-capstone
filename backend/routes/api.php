<?php

use App\Http\Controllers\Api\V1\AdminSummaryController;
use App\Http\Controllers\Api\V1\AuditLogController;
use App\Http\Controllers\Api\V1\Auth\AuthController;
use App\Http\Controllers\Api\V1\HealthController;
use App\Http\Controllers\Api\V1\PaymentController;
use App\Http\Controllers\Api\V1\RoleController;
use App\Http\Controllers\Api\V1\UserController;
use Illuminate\Support\Facades\Route;

Route::prefix('v1')->group(function () {
    Route::get('health', HealthController::class);

    Route::post('auth/login', [AuthController::class, 'login'])->middleware('throttle:login');

    // Webhook Midtrans: tanpa login, keabsahan dijamin tanda tangan (signature_key) pada body.
    Route::post('payments/notification', [PaymentController::class, 'notification'])->middleware('throttle:300,1');

    Route::middleware('auth:sanctum')->group(function () {
        // Logout selalu boleh, bahkan untuk akun yang sudah dinonaktifkan.
        Route::post('auth/logout', [AuthController::class, 'logout'])->name('auth.logout');

        // 'password.changed': akun dengan kata sandi sementara hanya boleh ke auth.me dan auth.password.
        Route::middleware(['active', 'password.changed'])->group(function () {
            Route::get('auth/me', [AuthController::class, 'me'])->name('auth.me');
            Route::post('auth/password', [AuthController::class, 'changePassword'])->name('auth.password')->middleware('throttle:5,1');

            Route::get('roles', RoleController::class)->middleware('permission:roles.view');
            Route::get('admin/summary', AdminSummaryController::class)->middleware('permission:dashboard.admin');

            // Otorisasi per aksi ditangani oleh UserPolicy.
            // PENTING: rute statis `users/export` harus didaftarkan SEBELUM apiResource,
            // jika tidak kata "export" akan dibaca sebagai {user}.
            // Profil & foto profil milik sendiri: lihat routes/api/profile.php
            require __DIR__.'/api/profile.php';

            Route::get('users/export', [UserController::class, 'export'])->middleware('throttle:10,1');
            Route::post('users/{user}/restore', [UserController::class, 'restore'])->withTrashed();
            Route::post('users/{user}/reset-password', [UserController::class, 'resetPassword'])->middleware('throttle:20,1');
            Route::get('audit-logs', AuditLogController::class)->middleware('permission:audit.view');
            Route::apiResource('users', UserController::class)->withTrashed(['show']);

            // Modul kursus (kursus, modul, materi, sesi, peserta): lihat routes/api/courses.php
            require __DIR__.'/api/courses.php';

            // Modul belajar Siswa (dashboard, materi, tugas, jadwal, laporan, peringkat): lihat routes/api/learning.php
            require __DIR__.'/api/learning.php';

            // Notifikasi pengguna (self-service): lihat routes/api/notifications.php
            require __DIR__.'/api/notifications.php';

            // Manajemen Kupon Admin: lihat routes/api/coupons.php
            require __DIR__.'/api/coupons.php';

            // Gamifikasi Admin (peringkat, XP, level): lihat routes/api/gamification.php
            require __DIR__.'/api/gamification.php';

            // Manajemen Lembaga Bimbingan Admin (profil, dashboard, pencairan): lihat routes/api/institutions.php
            require __DIR__.'/api/institutions.php';

            // Lembaga Bimbingan swa-layan (dashboard, siswa, voucher, harga, profil, laporan): lihat routes/api/lembaga.php
            require __DIR__.'/api/lembaga.php';

            // Modul belajar Karyawan (pelatihan, webinar, laporan, sertifikat): lihat routes/api/karyawan.php
            require __DIR__.'/api/karyawan.php';

            // Pembayaran Midtrans (checkout, riwayat, daftar Admin): lihat routes/api/payments.php
            require __DIR__.'/api/payments.php';

            // Pengaturan Admin: Role dan Akses (matriks izin): lihat routes/api/settings.php
            require __DIR__.'/api/settings.php';
        });
    });
});

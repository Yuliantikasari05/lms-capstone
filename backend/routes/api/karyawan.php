<?php

use App\Http\Controllers\Api\V1\AdminCertificateController;
use App\Http\Controllers\Api\V1\Karyawan\KaryawanCertificateController;
use App\Http\Controllers\Api\V1\MyAttendanceController;
use App\Http\Controllers\Api\V1\Karyawan\KaryawanCourseController;
use App\Http\Controllers\Api\V1\Karyawan\KaryawanProgressController;
use App\Http\Controllers\Api\V1\Karyawan\KaryawanReportController;
use App\Http\Controllers\Api\V1\Karyawan\KaryawanSummaryController;
use App\Http\Controllers\Api\V1\Student\StudentAssignmentController;
use Illuminate\Support\Facades\Route;

/*
 | Modul belajar Karyawan (pelatihan, webinar, laporan, sertifikat).
 | Dimuat dari routes/api.php di dalam grup auth:sanctum + active + password.changed.
 |
 | Dua lapis: middleware izin (matriks Pengaturan > Role & Akses) dan pemeriksaan role/kepemilikan
 | di controller. Semua endpoint hanya mengembalikan data milik Karyawan yang login.
 |
 | Tugas/evaluasi memakai controller yang sama dengan Siswa: aturan pengerjaan identik, dan XP hanya
 | diberikan pada kursus yang mengizinkan XP (pelatihan/webinar tidak).
 */

Route::get('karyawan/summary', KaryawanSummaryController::class)->middleware('permission:karyawan.learning.view');
Route::get('karyawan/catalog', [KaryawanCourseController::class, 'catalog'])->middleware('permission:karyawan.learning.view');
Route::get('karyawan/courses', [KaryawanCourseController::class, 'index'])->middleware('permission:karyawan.learning.view');
Route::get('karyawan/courses/{course}', [KaryawanCourseController::class, 'show'])->middleware('permission:karyawan.learning.view');

// Progres dan waktu belajar.
Route::post('karyawan/materials/{material}/complete', [KaryawanProgressController::class, 'complete'])->middleware('permission:karyawan.learning.progress');
Route::post('karyawan/materials/{material}/study', [KaryawanProgressController::class, 'study'])->middleware('permission:karyawan.learning.progress');
Route::put('karyawan/materials/{material}/rating', [KaryawanProgressController::class, 'rate'])->middleware('permission:karyawan.learning.progress');

// Kehadiran sesi pelatihan/webinar.
Route::post('karyawan/sessions/{session}/join', [KaryawanProgressController::class, 'join'])->middleware('permission:karyawan.sessions.join');
Route::get('karyawan/attendance', MyAttendanceController::class)->middleware('permission:karyawan.learning.view');

// Tugas dan evaluasi (mengisi syarat nilai sertifikat).
Route::get('karyawan/assignments', [StudentAssignmentController::class, 'index'])->middleware('permission:karyawan.assignments.submit');
Route::get('karyawan/assignments/{assignment}', [StudentAssignmentController::class, 'show'])->middleware('permission:karyawan.assignments.submit');
Route::post('karyawan/assignments/{assignment}/submissions', [StudentAssignmentController::class, 'submit'])
    ->middleware(['permission:karyawan.assignments.submit', 'throttle:30,1']);

// Laporan aktivitas.
Route::get('karyawan/report', KaryawanReportController::class)->middleware('permission:karyawan.reports.view');

// Sertifikat: daftar, detail, pengajuan, pengajuan ulang, unduhan PDF.
Route::get('karyawan/certificates', [KaryawanCertificateController::class, 'index'])->middleware('permission:karyawan.certificates.request');
Route::post('karyawan/certificates', [KaryawanCertificateController::class, 'store'])->middleware('permission:karyawan.certificates.request');
Route::get('karyawan/certificates/{certificate}', [KaryawanCertificateController::class, 'show'])->middleware('permission:karyawan.certificates.request');
Route::get('karyawan/certificates/{certificate}/download', [KaryawanCertificateController::class, 'download'])->middleware('permission:karyawan.certificates.request');
Route::post('karyawan/certificates/{certificate}/resubmit', [KaryawanCertificateController::class, 'resubmit'])->middleware('permission:karyawan.certificates.request');

// Manajemen sertifikasi di laman Admin (izin terpisah).
Route::get('admin/certificates', [AdminCertificateController::class, 'index'])->middleware('permission:certificates.review');
Route::patch('admin/certificates/{certificate}', [AdminCertificateController::class, 'update'])->middleware('permission:certificates.review');

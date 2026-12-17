<?php

use App\Http\Controllers\Api\V1\ProfileController;
use Illuminate\Support\Facades\Route;

/*
 | Profil milik sendiri (Siswa, Karyawan, Mentor, Lembaga): data profil dan foto tersimpan di server.
 | Dimuat dari routes/api.php di dalam grup auth:sanctum + active + password.changed.
 */

Route::patch('profile', [ProfileController::class, 'update'])->middleware('throttle:30,1');
Route::post('profile/avatar', [ProfileController::class, 'uploadAvatar'])->middleware('throttle:20,1');
Route::put('profile/avatar', [ProfileController::class, 'systemAvatar'])->middleware('throttle:30,1');
Route::delete('profile/avatar', [ProfileController::class, 'deleteAvatar'])->middleware('throttle:30,1');

// Foto profil siapa pun untuk pengguna yang login (dipakai di diskusi dan papan peringkat).
Route::get('users/{user}/avatar', [ProfileController::class, 'showAvatar'])->name('users.avatar');

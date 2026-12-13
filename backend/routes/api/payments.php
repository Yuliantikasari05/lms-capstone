<?php

use App\Http\Controllers\Api\V1\PaymentController;
use Illuminate\Support\Facades\Route;

/*
 | Pembayaran Midtrans. Dimuat dari routes/api.php di dalam grup auth:sanctum + active + password.changed,
 | kecuali webhook `payments/notification` yang didaftarkan terpisah (tanpa login, diverifikasi tanda tangan).
 |
 | Izin: payments.checkout (membuat tagihan), payments.self (riwayat sendiri), payments.view (Admin).
 */

Route::get('payments', [PaymentController::class, 'index'])->middleware('permission:payments.self');
Route::post('payments/courses/{course}', [PaymentController::class, 'checkout'])
    ->middleware(['permission:payments.checkout', 'throttle:20,1']);
Route::get('payments/{payment}', [PaymentController::class, 'show'])->middleware('permission:payments.self');
Route::post('payments/{payment}/sync', [PaymentController::class, 'sync'])
    ->middleware(['permission:payments.self', 'throttle:30,1']);

// Admin: seluruh transaksi platform beserta bagi hasil.
Route::get('admin/payments', [PaymentController::class, 'adminIndex'])->middleware('permission:payments.view');

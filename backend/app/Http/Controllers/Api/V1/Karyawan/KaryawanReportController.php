<?php

namespace App\Http\Controllers\Api\V1\Karyawan;

use App\Http\Controllers\Controller;
use App\Models\Role;
use App\Services\KaryawanReportService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Laporan aktivitas pelatihan dan webinar Karyawan (FR-47). */
class KaryawanReportController extends Controller
{
    public function __invoke(Request $request, KaryawanReportService $report): JsonResponse
    {
        $user = $request->user();
        abort_unless($user->hasRole(Role::KARYAWAN), 403, 'Halaman ini hanya untuk Karyawan.');

        $validated = $request->validate([
            'month' => ['nullable', 'date_format:Y-m'],
        ]);

        return response()->json(['data' => $report->build($user, $validated['month'] ?? null)]);
    }
}

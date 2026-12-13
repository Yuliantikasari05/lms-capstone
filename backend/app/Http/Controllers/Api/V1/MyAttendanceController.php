<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Support\Attendance\AttendanceService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

/** Absensi sesi untuk peserta yang login (hanya data miliknya). */
class MyAttendanceController extends Controller
{
    public function __invoke(Request $request, AttendanceService $service): JsonResponse
    {
        $data = $service->forUser($request->user());

        return response()->json(['data' => $data['items'], 'meta' => ['summary' => $data['summary']]]);
    }
}

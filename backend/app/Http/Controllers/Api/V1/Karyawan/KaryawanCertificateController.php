<?php

namespace App\Http\Controllers\Api\V1\Karyawan;

use App\Http\Controllers\Controller;
use App\Models\Certificate;
use App\Models\Course;
use App\Models\Role;
use App\Models\User;
use App\Support\Certificates\CertificateEligibility;
use App\Support\Certificates\CertificatePdf;
use App\Support\Certificates\CertificateService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;

/**
 * Sertifikat milik Karyawan yang login.
 *
 * Pengajuan hanya bisa dilakukan setelah syarat nilai & kehadiran terpenuhi (diperiksa server).
 * Sertifikat baru dapat diunduh setelah Admin menyetujui.
 */
class KaryawanCertificateController extends Controller
{
    public function __construct(
        private readonly CertificateService $service,
        private readonly CertificateEligibility $eligibility,
    ) {
    }

    public function index(Request $request): JsonResponse
    {
        $user = $this->participant($request);

        $certificates = Certificate::query()
            ->where('user_id', $user->id)
            ->with('course.mentor')
            ->orderByDesc('submitted_at')
            ->orderByDesc('id')
            ->get();

        return response()->json([
            'data' => $certificates->map(fn (Certificate $certificate) => $this->payload($user, $certificate))->values(),
            'meta' => ['total' => $certificates->count()],
        ]);
    }

    public function show(Request $request, Certificate $certificate): JsonResponse
    {
        $user = $this->participant($request);
        abort_unless($certificate->user_id === $user->id, 403, 'Sertifikat ini bukan milik Anda.');
        $certificate->load('course.mentor');

        return response()->json(['data' => $this->payload($user, $certificate)]);
    }

    /** Ajukan sertifikat baru untuk pelatihan/webinar yang sudah selesai syaratnya. */
    public function store(Request $request): JsonResponse
    {
        $user = $this->participant($request);

        $validated = $request->validate([
            'course_id' => ['required', 'integer', 'exists:courses,id'],
        ], [
            'course_id.required' => 'Pilih pelatihan atau webinar.',
            'course_id.exists' => 'Pelatihan tidak ditemukan.',
        ]);

        $course = Course::query()->findOrFail($validated['course_id']);
        $certificate = $this->service->request($user, $course);

        return response()->json([
            'data' => $this->payload($user, $certificate->load('course')),
            'message' => 'Pengajuan sertifikat dikirim. Admin akan mereview pengajuan Anda.',
        ], 201);
    }

    /** Ajukan ulang setelah ditolak, bila syaratnya sekarang terpenuhi. */
    public function resubmit(Request $request, Certificate $certificate): JsonResponse
    {
        $user = $this->participant($request);
        abort_unless($certificate->user_id === $user->id, 403, 'Sertifikat ini bukan milik Anda.');

        if ($certificate->status !== Certificate::STATUS_REJECTED) {
            throw ValidationException::withMessages(['certificate' => ['Hanya pengajuan yang ditolak dapat diajukan ulang.']]);
        }

        $certificate->load('course');
        $updated = $this->service->request($user, $certificate->course);

        return response()->json([
            'data' => $this->payload($user, $updated->load('course')),
            'message' => 'Pengajuan ulang dikirim. Admin akan mereview kembali.',
        ]);
    }

    /** Unduhan PDF hanya untuk sertifikat yang sudah disetujui dan milik pengguna sendiri. */
    public function download(Request $request, Certificate $certificate)
    {
        $user = $this->participant($request);
        abort_unless($certificate->user_id === $user->id, 403, 'Sertifikat ini bukan milik Anda.');

        if (! $certificate->isApproved()) {
            abort(403, 'Sertifikat belum disetujui Admin.');
        }

        $certificate->load(['course.mentor', 'user']);
        $pdf = CertificatePdf::render($certificate);
        $slug = (string) str($certificate->course?->title ?? 'pelatihan')->slug();
        $filename = 'sertifikat-'.($slug !== '' ? $slug : 'pelatihan').'.pdf';

        return response($pdf, 200, [
            'Content-Type' => 'application/pdf',
            'Content-Disposition' => 'attachment; filename="'.$filename.'"',
            'Cache-Control' => 'private, no-store',
        ]);
    }

    // ------------------------------------------------------------------ pembantu

    private function participant(Request $request): User
    {
        /** @var User $user */
        $user = $request->user();
        abort_unless($user->hasRole(Role::KARYAWAN), 403, 'Halaman ini hanya untuk Karyawan.');

        return $user;
    }

    /** @return array<string,mixed> */
    private function payload(User $user, Certificate $certificate): array
    {
        $data = is_array($certificate->data) ? $certificate->data : [];
        $course = $certificate->course;
        $canResubmit = false;

        if ($certificate->status === Certificate::STATUS_REJECTED && $course !== null) {
            $canResubmit = $this->eligibility->for($user, $course)['eligible'];
        }

        return [
            'id' => $certificate->id,
            'status' => $certificate->status,
            'status_label' => $certificate->statusLabel(),
            'number' => $certificate->number,
            'course_id' => $certificate->course_id,
            'title' => $data['course_title'] ?? $course?->title,
            'description' => $course?->description,
            'kind' => $data['kind'] ?? ($course?->type === Course::TYPE_WEBINAR ? 'Webinar' : 'Pelatihan'),
            'submitted_at' => $certificate->submitted_at?->toDateString(),
            'issued_at' => $certificate->issued_at?->toDateString(),
            'held_at' => $data['held_at'] ?? null,
            'skills' => $data['skills'] ?? $course?->description,
            'recipient_name' => $data['recipient_name'] ?? $user->name,
            'mentor' => $data['mentor_name'] ?? $course?->mentor?->name,
            'issuer' => $data['issuer_name'] ?? config('lms.certificate.issuer_name'),
            'rejected_reason' => $certificate->review_note,
            'can_resubmit' => $canResubmit,
        ];
    }
}

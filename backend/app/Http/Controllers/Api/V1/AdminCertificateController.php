<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Models\Certificate;
use App\Support\Certificates\CertificateService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;

/**
 * Manajemen sertifikasi Karyawan (FR-12) di laman Admin.
 * Akses dibatasi middleware `permission:certificates.review`; Admin memutuskan menerima atau
 * menolak pengajuan beserta alasannya. Nomor sertifikat dibuat otomatis saat disetujui.
 */
class AdminCertificateController extends Controller
{
    public function __construct(private readonly CertificateService $service)
    {
    }

    public function index(Request $request): JsonResponse
    {
        $filters = $request->validate([
            'status' => ['nullable', Rule::in([...Certificate::STATUSES, 'all'])],
            'q' => ['nullable', 'string', 'max:100'],
            'per_page' => ['nullable', 'integer', 'min:1', 'max:100'],
        ]);

        $status = $filters['status'] ?? Certificate::STATUS_PENDING;

        $query = Certificate::query()
            ->with(['user', 'course.mentor'])
            ->when($status !== 'all', fn ($builder) => $builder->where('status', $status))
            ->when(filled($filters['q'] ?? null), function ($builder) use ($filters) {
                $term = '%'.$filters['q'].'%';
                $builder->where(fn ($inner) => $inner
                    ->whereHas('user', fn ($user) => $user->where('name', 'like', $term)->orWhere('email', 'like', $term))
                    ->orWhereHas('course', fn ($course) => $course->where('title', 'like', $term)));
            })
            ->orderByDesc('submitted_at')
            ->orderByDesc('id');

        $certificates = $query->paginate($filters['per_page'] ?? 20);

        return response()->json([
            'data' => $certificates->getCollection()->map(fn (Certificate $certificate) => $this->payload($certificate))->values(),
            'meta' => [
                'current_page' => $certificates->currentPage(),
                'last_page' => $certificates->lastPage(),
                'per_page' => $certificates->perPage(),
                'total' => $certificates->total(),
                'counts' => [
                    'pending' => Certificate::query()->where('status', Certificate::STATUS_PENDING)->count(),
                    'approved' => Certificate::query()->where('status', Certificate::STATUS_APPROVED)->count(),
                    'rejected' => Certificate::query()->where('status', Certificate::STATUS_REJECTED)->count(),
                ],
            ],
        ]);
    }

    /** Setujui (terbitkan) atau tolak pengajuan. Alasan wajib saat menolak. */
    public function update(Request $request, Certificate $certificate): JsonResponse
    {
        $validated = $request->validate([
            'decision' => ['required', Rule::in([Certificate::STATUS_APPROVED, Certificate::STATUS_REJECTED])],
            'note' => ['nullable', 'string', 'max:1000', Rule::requiredIf($request->input('decision') === Certificate::STATUS_REJECTED)],
        ], [
            'decision.required' => 'Pilih keputusan untuk pengajuan ini.',
            'decision.in' => 'Keputusan harus disetujui atau ditolak.',
            'note.required' => 'Alasan wajib diisi saat menolak pengajuan.',
            'note.max' => 'Alasan maksimal 1000 karakter.',
        ]);

        $updated = $this->service->review(
            $certificate,
            $request->user(),
            $validated['decision'] === Certificate::STATUS_APPROVED,
            $validated['note'] ?? null,
        );

        return response()->json([
            'data' => $this->payload($updated->load(['user', 'course.mentor'])),
            'message' => $updated->isApproved()
                ? 'Sertifikat diterbitkan dan dapat diunduh Karyawan.'
                : 'Pengajuan ditolak. Karyawan dapat mengajukan ulang bila syaratnya terpenuhi.',
        ]);
    }

    /** @return array<string,mixed> */
    private function payload(Certificate $certificate): array
    {
        $data = is_array($certificate->data) ? $certificate->data : [];

        return [
            'id' => $certificate->id,
            'status' => $certificate->status,
            'status_label' => $certificate->statusLabel(),
            'number' => $certificate->number,
            'title' => $data['course_title'] ?? $certificate->course?->title,
            'kind' => $data['kind'] ?? null,
            'held_at' => $data['held_at'] ?? null,
            'skills' => $data['skills'] ?? null,
            'mentor' => $data['mentor_name'] ?? $certificate->course?->mentor?->name,
            'user' => $certificate->user ? [
                'id' => $certificate->user->id,
                'name' => $certificate->user->name,
                'email' => $certificate->user->email,
            ] : null,
            'course' => $certificate->course ? [
                'id' => $certificate->course->id,
                'title' => $certificate->course->title,
                'type' => $certificate->course->type,
                'type_label' => $certificate->course->typeLabel(),
            ] : null,
            'eligibility' => $data['eligibility'] ?? null,
            'submitted_at' => $certificate->submitted_at?->toIso8601String(),
            'reviewed_at' => $certificate->reviewed_at?->toIso8601String(),
            'issued_at' => $certificate->issued_at?->toIso8601String(),
            'review_note' => $certificate->review_note,
        ];
    }
}

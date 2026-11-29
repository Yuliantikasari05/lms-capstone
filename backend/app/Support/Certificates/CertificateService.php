<?php

namespace App\Support\Certificates;

use App\Models\Certificate;
use App\Models\ClassSession;
use App\Models\Course;
use App\Models\Role;
use App\Models\User;
use App\Notifications\LearningNotification;
use App\Support\Notifications\NotificationRecipients;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Notification;
use Illuminate\Validation\ValidationException;

/**
 * Alur pengajuan dan keputusan sertifikat.
 *
 * - Syarat diperiksa ulang di server saat pengajuan dan pengajuan ulang (tidak percaya klien).
 * - Data cetak disalin saat pengajuan sehingga sertifikat tidak berubah bila kursus diubah.
 * - Admin pemegang izin `certificates.review` diberi tahu saat ada pengajuan; Karyawan diberi tahu
 *   saat keputusan Admin keluar.
 */
class CertificateService
{
    public function __construct(private readonly CertificateEligibility $eligibility)
    {
    }

    public function request(User $user, Course $course): Certificate
    {
        $this->assertCourse($user, $course);
        $eligibility = $this->eligibility->for($user, $course);

        if (! $eligibility['eligible']) {
            throw ValidationException::withMessages(['certificate' => $eligibility['reasons']]);
        }

        $certificate = DB::transaction(function () use ($user, $course, $eligibility) {
            $certificate = Certificate::query()
                ->where('user_id', $user->id)
                ->where('course_id', $course->id)
                ->first() ?? new Certificate;

            if (in_array($certificate->status, [Certificate::STATUS_PENDING, Certificate::STATUS_APPROVED], true)) {
                throw ValidationException::withMessages([
                    'certificate' => $certificate->status === Certificate::STATUS_APPROVED
                        ? ['Sertifikat untuk pelatihan ini sudah diterbitkan.']
                        : ['Pengajuan sertifikat ini sedang menunggu review Admin.'],
                ]);
            }

            $certificate->status = Certificate::STATUS_PENDING;
            $certificate->submitted_at = now();
            $certificate->reviewed_at = null;
            $certificate->reviewed_by = null;
            $certificate->review_note = null;
            $certificate->issued_at = null;
            $certificate->data = $this->snapshot($user, $course, $eligibility);
            $certificate->user_id = $user->id;
            $certificate->course_id = $course->id;
            $certificate->save();

            return $certificate;
        });

        $this->notifyReviewers($certificate, $user);

        return $certificate;
    }

    /** Menyetujui (menerbitkan nomor) atau menolak dengan alasan. Hanya untuk pengajuan menunggu. */
    public function review(Certificate $certificate, User $admin, bool $approve, ?string $note): Certificate
    {
        if ($certificate->status !== Certificate::STATUS_PENDING) {
            throw ValidationException::withMessages(['certificate' => ['Pengajuan ini sudah diproses.']]);
        }

        DB::transaction(function () use ($certificate, $admin, $approve, $note) {
            $certificate->status = $approve ? Certificate::STATUS_APPROVED : Certificate::STATUS_REJECTED;
            $certificate->reviewed_at = now();
            $certificate->reviewed_by = $admin->id;
            $certificate->review_note = $approve ? null : $note;

            if ($approve) {
                $certificate->issued_at = now();
                $certificate->assignNumber();
            }

            $certificate->save();
        });

        $this->notifyParticipant($certificate, $admin);

        return $certificate->refresh();
    }

    /** @return array<string,mixed> */
    private function snapshot(User $user, Course $course, array $eligibility): array
    {
        $course->loadMissing('mentor');
        $heldAt = ClassSession::query()
            ->where('course_id', $course->id)
            ->where('status', '!=', ClassSession::STATUS_CANCELLED)
            ->max('ends_at');

        return [
            'recipient_name' => $user->name,
            'course_title' => $course->title,
            'kind' => $course->type === Course::TYPE_WEBINAR ? 'Webinar' : 'Pelatihan',
            'held_at' => $heldAt ? date('Y-m-d', strtotime((string) $heldAt)) : now()->toDateString(),
            'skills' => trim((string) ($course->description ?: 'kompetensi yang relevan dengan kebutuhan industri')),
            'mentor_name' => $course->mentor?->name ?? 'Mentor',
            'issuer_name' => config('lms.certificate.issuer_name', 'LMS Maxy Academy'),
            'issuer_title' => config('lms.certificate.issuer_title', 'LMS Maxy Academy'),
            'eligibility' => $eligibility,
        ];
    }

    private function assertCourse(User $user, Course $course): void
    {
        if (! $this->eligibility->isParticipant($user, $course)) {
            abort(403, 'Sertifikat hanya untuk pelatihan atau webinar yang Anda ikuti.');
        }

        if ($course->status !== Course::STATUS_ACTIVE) {
            throw ValidationException::withMessages(['certificate' => ['Pelatihan ini belum aktif.']]);
        }
    }

    private function notifyReviewers(Certificate $certificate, User $participant): void
    {
        $admins = NotificationRecipients::withPermission('certificates.review', $participant, [Role::ADMIN]);
        if ($admins->isEmpty()) {
            return;
        }

        Notification::send($admins, new LearningNotification(
            LearningNotification::CATEGORY_ASSESSMENT,
            'Pengajuan sertifikat: '.$participant->name,
            $participant->name.' mengajukan sertifikat untuk '.$certificate->course?->title.'. Periksa syarat nilai dan kehadiran sebelum memutuskan.',
            $participant->name,
            'Karyawan',
            'Review sertifikat',
            '/admin/certificates',
        ));
    }

    private function notifyParticipant(Certificate $certificate, User $admin): void
    {
        $certificate->loadMissing(['user', 'course']);
        $user = $certificate->user;

        if ($user === null || $user->trashed()) {
            return;
        }

        $approved = $certificate->status === Certificate::STATUS_APPROVED;

        $user->notify(new LearningNotification(
            LearningNotification::CATEGORY_ASSESSMENT,
            $approved ? 'Sertifikat disetujui: '.$certificate->course?->title : 'Pengajuan sertifikat ditolak',
            $approved
                ? 'Sertifikat Anda untuk '.$certificate->course?->title.' sudah diterbitkan. Buka halaman Sertifikat untuk melihat dan mengunduhnya.'
                : 'Pengajuan sertifikat untuk '.$certificate->course?->title.' ditolak. Alasan: '.($certificate->review_note ?? '-'),
            $admin->name,
            'Admin',
            $approved ? 'Lihat sertifikat' : 'Buka sertifikat',
            '/karyawan/certificates',
        ));
    }
}

<?php

namespace Tests\Feature;

use App\Models\Assignment;
use App\Models\AssignmentSubmission;
use App\Models\Certificate;
use App\Models\ClassSession;
use App\Models\Coupon;
use App\Models\Course;
use App\Models\CourseDiscussion;
use App\Models\CourseDiscussionReply;
use App\Models\CourseModule;
use App\Models\Enrollment;
use App\Models\Institution;
use App\Models\InstitutionPayout;
use App\Models\Level;
use App\Models\Material;
use App\Models\Payment;
use App\Models\Role;
use App\Models\Transaction;
use App\Models\User;
use App\Support\Rbac\Catalog;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Illuminate\Support\Facades\Route;
use PHPUnit\Framework\Attributes\DataProvider;
use Tests\TestCase;

/**
 * BUKTI bahwa sakelar di Pengaturan > Role & Akses benar-benar mengendalikan fiturnya.
 *
 * Untuk setiap izin yang ditegakkan backend dan setiap role yang boleh menerimanya:
 *   1. Admin MENYALAKAN izin lewat API Pengaturan yang asli, lalu endpoint fiturnya dipanggil sebagai pengguna role itu: harus terbuka.
 *   2. Admin MEMATIKAN izin lewat API yang sama (izin lain tetap menyala), lalu endpoint yang sama harus 403.
 * Ditambah dua penyapu seluruh rute API:
 *   - role tanpa satu pun izin harus ditolak (403) di SEMUA rute kecuali rute swa-layan yang didaftarkan eksplisit;
 *   - Admin dengan seluruh izin tidak boleh ditolak di rute mana pun (tidak ada izin yang terlupa).
 * Rute baru tanpa penjagaan izin akan membuat penyapu pertama gagal sehingga tidak bisa lolos tanpa disadari.
 */
class RbacEnforcementTest extends TestCase
{
    use RefreshDatabase;

    /** Rute swa-layan: hanya butuh login (atau tanpa login), tidak diatur matriks. */
    private const SELF_SERVICE = [
        'GET api/v1/health',
        'POST api/v1/auth/login',
        'POST api/v1/auth/logout',
        'POST api/v1/auth/password',
        'GET api/v1/auth/me',
        // Notifikasi selalu tersedia untuk akun yang login dan hanya mengembalikan data miliknya sendiri.
        'GET api/v1/notifications',
        'POST api/v1/notifications/read-all',
        'DELETE api/v1/notifications',
        'PATCH api/v1/notifications/{notification}/read',
        'DELETE api/v1/notifications/{notification}',
        // Webhook Midtrans: tanpa login dan diverifikasi tanda tangan, bukan lewat matriks izin.
        'POST api/v1/payments/notification',
        // Profil milik sendiri (data & foto) untuk Siswa/Karyawan/Mentor/Lembaga; role dibatasi di ProfileController.
        'PATCH api/v1/profile',
        'POST api/v1/profile/avatar',
        'PUT api/v1/profile/avatar',
        'DELETE api/v1/profile/avatar',
        // Foto profil untuk pengguna yang login (diskusi, papan peringkat).
        'GET api/v1/users/{user}/avatar',
    ];

    /** Status yang berarti "lolos otorisasi" (respons sukses atau galat validasi). */
    private const ALLOWED = [200, 201, 202, 204, 422];

    private User $admin;

    /** Penghitung agar nilai unik fixture (kode, slug, batas XP) tidak bentrok saat fixture dibuat ulang. */
    private int $seq = 0;

    protected function setUp(): void
    {
        parent::setUp();
        $this->seedRbac();
        $this->admin = $this->userWithRole(Role::ADMIN);
    }

    // ------------------------------------------------------------------ probe: izin => panggilan endpoint

    /**
     * Setiap izin memiliki minimal satu panggilan yang HANYA dijaga izin itu (ditambah batas kepemilikan data).
     *
     * @return array<string, array<int, callable(object): array{0:string,1:string,2?:array<string,mixed>}>>
     */
    public static function probes(): array
    {
        $base = '/api/v1';

        return [
            'users.view' => [fn ($f) => ['GET', "$base/users"], fn ($f) => ['GET', "$base/users/{$f->student->id}"]],
            'users.create' => [fn ($f) => ['POST', "$base/users", ['name' => 'Baru', 'email' => 'baru-'.uniqid().'@x.test', 'role' => 'siswa']]],
            'users.update' => [fn ($f) => ['PATCH', "$base/users/{$f->student->id}", ['name' => 'Diubah']]],
            'users.delete' => [fn ($f) => ['DELETE', "$base/users/{$f->student->id}"]],
            'users.export' => [fn ($f) => ['GET', "$base/users/export"]],
            'users.reset_password' => [fn ($f) => ['POST', "$base/users/{$f->student->id}/reset-password"]],
            'audit.view' => [fn ($f) => ['GET', "$base/audit-logs"]],

            'courses.view' => [fn ($f) => ['GET', "$base/courses"], fn ($f) => ['GET', "$base/courses/{$f->course->id}"], fn ($f) => ['GET', "$base/courses/{$f->course->id}/modules"], fn ($f) => ['GET', "$base/courses/{$f->course->id}/sessions"]],
            'courses.create' => [fn ($f) => ['POST', "$base/courses", ['type' => 'academic', 'title' => 'Kursus Uji RBAC']]],
            'courses.update' => [fn ($f) => ['PATCH', "$base/courses/{$f->course->id}", ['title' => 'Judul Baru']]],
            'courses.delete' => [fn ($f) => ['DELETE', "$base/courses/{$f->course->id}"]],
            'courses.assign_mentor' => [fn ($f) => ['PUT', "$base/courses/{$f->course->id}/mentor", ['mentor_id' => null]]],
            'content.manage' => [
                fn ($f) => ['POST', "$base/courses/{$f->course->id}/modules", ['title' => 'Modul Uji']],
                fn ($f) => ['PATCH', "$base/modules/{$f->module->id}", ['title' => 'Modul Diubah']],
                fn ($f) => ['DELETE', "$base/materials/{$f->material->id}"],
                fn ($f) => ['GET', "$base/sessions/{$f->session->id}/meeting-link"],
                fn ($f) => ['DELETE', "$base/sessions/{$f->session->id}"],
            ],
            'enrollments.manage' => [fn ($f) => ['GET', "$base/courses/{$f->course->id}/enrollment-candidates"], fn ($f) => ['POST', "$base/courses/{$f->course->id}/enrollments", ['user_ids' => [$f->student->id]]], fn ($f) => ['DELETE', "$base/enrollments/{$f->enrollment->id}"]],

            'assignments.view' => [fn ($f) => ['GET', "$base/assignments"], fn ($f) => ['GET', "$base/assignments/{$f->assignment->id}"]],
            'assignments.manage' => [
                fn ($f) => ['POST', "$base/courses/{$f->course->id}/assignments", ['title' => 'Tugas Uji', 'kind' => 'task', 'questions' => [['type' => 'essay', 'prompt' => 'Jelaskan.', 'points' => 100]]]],
                fn ($f) => ['PATCH', "$base/assignments/{$f->assignment->id}", ['title' => 'Tugas Diubah']],
                fn ($f) => ['PATCH', "$base/assignments/{$f->assignment->id}/activation", ['is_active' => false]],
                fn ($f) => ['DELETE', "$base/assignments/{$f->assignment->id}"],
            ],
            'assignments.grade' => [
                fn ($f) => ['GET', "$base/assignments/{$f->assignment->id}/submissions"],
                fn ($f) => ['GET', "$base/submissions/{$f->submission->id}"],
                fn ($f) => ['PATCH', "$base/submissions/{$f->submission->id}", ['score' => 80]],
            ],
            'assignments.review' => [fn ($f) => ['POST', "$base/assignments/{$f->assignment->id}/review", ['decision' => 'approve']]],

            'attendance.view' => [fn ($f) => ['GET', "$base/sessions/{$f->session->id}/attendances"]],
            'attendance.manage' => [fn ($f) => ['PUT', "$base/sessions/{$f->session->id}/attendances", ['records' => [['user_id' => $f->student->id, 'status' => 'hadir']]]]],

            'coupons.view' => [fn ($f) => ['GET', "$base/coupons"], fn ($f) => ['GET', "$base/coupons/{$f->coupon->id}"]],
            'coupons.create' => [fn ($f) => ['POST', "$base/coupons", ['code' => 'RBAC'.random_int(100, 999), 'discount_type' => 'percentage', 'discount_value' => 10]]],
            'coupons.update' => [fn ($f) => ['PATCH', "$base/coupons/{$f->coupon->id}", ['name' => 'Diubah']]],
            'coupons.delete' => [fn ($f) => ['DELETE', "$base/coupons/{$f->coupon->id}"]],

            'gamification.view' => [fn ($f) => ['GET', "$base/gamification/leaderboard"], fn ($f) => ['GET', "$base/gamification/summary"], fn ($f) => ['GET', "$base/gamification/levels"], fn ($f) => ['GET', "$base/gamification/users/{$f->student->id}/xp"]],
            'gamification.manage' => [
                fn ($f) => ['POST', "$base/gamification/levels", ['name' => 'Level Uji', 'min_xp' => 100]],
                fn ($f) => ['PATCH', "$base/gamification/levels/{$f->level->id}", ['name' => 'Level Diubah']],
                fn ($f) => ['POST', "$base/gamification/users/{$f->student->id}/xp-adjustments", ['amount' => 5, 'reason' => 'Uji RBAC']],
            ],

            'institutions.view' => [fn ($f) => ['GET', "$base/institutions"], fn ($f) => ['GET', "$base/institutions/{$f->institution->id}"], fn ($f) => ['GET', "$base/institutions/{$f->institution->id}/dashboard"], fn ($f) => ['GET', "$base/institutions/{$f->institution->id}/payouts"]],
            'institutions.create' => [fn ($f) => ['POST', "$base/institutions", ['name' => 'Bimbel '.uniqid(), 'email' => 'lembaga-'.uniqid().'@x.test', 'revenue_share_percent' => 80]]],
            'institutions.update' => [fn ($f) => ['PATCH', "$base/institutions/{$f->institution->id}", ['description' => 'Diubah']]],
            'institutions.delete' => [fn ($f) => ['DELETE', "$base/institutions/{$f->emptyInstitution->id}"], fn ($f) => ['POST', "$base/institutions/{$f->emptyInstitution->id}/restore"]],
            'institutions.payout' => [fn ($f) => ['POST', "$base/institutions/{$f->institution->id}/payouts", ['amount' => 1000]], fn ($f) => ['PATCH', "$base/institutions/{$f->institution->id}/payouts/{$f->payout->id}", ['status' => 'completed']]],

            'roles.view' => [fn ($f) => ['GET', "$base/roles"], fn ($f) => ['GET', "$base/settings/roles"], fn ($f) => ['GET', "$base/settings/roles/{$f->customRole->id}"], fn ($f) => ['GET', "$base/settings/permissions"]],
            'roles.manage' => [
                fn ($f) => ['POST', "$base/settings/roles", ['name' => 'Peran Uji '.uniqid()]],
                fn ($f) => ['PATCH', "$base/settings/roles/{$f->customRole->id}", ['description' => 'Diubah']],
                fn ($f) => ['POST', "$base/settings/roles/{$f->customRole->id}/reset"],
                fn ($f) => ['DELETE', "$base/settings/roles/{$f->customRole->id}"],
            ],
            'dashboard.admin' => [fn ($f) => ['GET', "$base/admin/summary"]],

            // Fitur belajar Siswa: hanya data milik peserta sendiri (enrollment aktif pada kursus aktif).
            'learning.view' => [
                fn ($f) => ['GET', "$base/siswa/summary"],
                fn ($f) => ['GET', "$base/siswa/courses"],
                fn ($f) => ['GET', "$base/siswa/courses/{$f->ownCourse->id}"],
            ],
            'learning.progress' => [fn ($f) => ['POST', "$base/siswa/materials/{$f->ownMaterial->id}/complete"]],
            'schedule.view' => [fn ($f) => ['GET', "$base/siswa/schedule"]],
            'schedule.join' => [fn ($f) => ['POST', "$base/siswa/sessions/{$f->ownSession->id}/join"]],
            'assignments.submit' => [
                fn ($f) => ['GET', "$base/siswa/assignments"],
                fn ($f) => ['GET', "$base/siswa/assignments/{$f->ownAssignment->id}"],
                fn ($f) => ['POST', "$base/siswa/assignments/{$f->ownAssignment->id}/submissions", ['answers' => []]],
            ],
            'reports.view' => [fn ($f) => ['GET', "$base/siswa/report"]],
            'leaderboard.view' => [fn ($f) => ['GET', "$base/siswa/leaderboard"]],

            // Fitur belajar Karyawan: hanya pelatihan/webinar yang dibeli sendiri.
            'karyawan.learning.view' => [
                fn ($f) => ['GET', "$base/karyawan/summary"],
                fn ($f) => ['GET', "$base/karyawan/catalog"],
                fn ($f) => ['GET', "$base/karyawan/courses"],
                fn ($f) => ['GET', "$base/karyawan/courses/{$f->training->id}"],
            ],
            'karyawan.learning.progress' => [
                fn ($f) => ['POST', "$base/karyawan/materials/{$f->trainingMaterial->id}/complete"],
                fn ($f) => ['POST', "$base/karyawan/materials/{$f->trainingMaterial->id}/study"],
            ],
            'karyawan.sessions.join' => [fn ($f) => ['POST', "$base/karyawan/sessions/{$f->trainingSession->id}/join"]],
            'karyawan.assignments.submit' => [
                fn ($f) => ['GET', "$base/karyawan/assignments"],
                fn ($f) => ['GET', "$base/karyawan/assignments/{$f->trainingAssignment->id}"],
                fn ($f) => ['POST', "$base/karyawan/assignments/{$f->trainingAssignment->id}/submissions", ['answers' => []]],
            ],
            'karyawan.reports.view' => [fn ($f) => ['GET', "$base/karyawan/report"]],

            // Pembayaran: role menentukan kursus yang boleh dibeli (Siswa = program lembaga, Karyawan = pelatihan).
            'payments.checkout' => [fn ($f) => ['POST', "$base/payments/courses/".($f->actorRole === Role::SISWA ? $f->purchasableProgram->id : $f->purchasableTraining->id)]],
            'payments.self' => [fn ($f) => ['GET', "$base/payments"]],
            'payments.view' => [fn ($f) => ['GET', "$base/admin/payments"]],
            'karyawan.certificates.request' => [
                fn ($f) => ['GET', "$base/karyawan/certificates"],
                fn ($f) => ['POST', "$base/karyawan/certificates", ['course_id' => $f->training->id]],
                fn ($f) => ['GET', "$base/karyawan/certificates/{$f->approvedCertificate->id}"],
                fn ($f) => ['GET', "$base/karyawan/certificates/{$f->approvedCertificate->id}/download"],
                fn ($f) => ['POST', "$base/karyawan/certificates/{$f->rejectedCertificate->id}/resubmit"],
            ],
            'certificates.review' => [
                fn ($f) => ['GET', "$base/admin/certificates"],
                fn ($f) => ['PATCH', "$base/admin/certificates/{$f->reviewCertificate->id}", ['decision' => Certificate::STATUS_APPROVED]],
            ],

            'lembaga.students.view' => [fn ($f) => ['GET', "$base/lembaga/students"], fn ($f) => ['GET', "$base/lembaga/students/{$f->student->id}"]],
            'lembaga.vouchers.view' => [fn ($f) => ['GET', "$base/lembaga/vouchers"], fn ($f) => ['GET', "$base/lembaga/vouchers/{$f->coupon->id}"]],
            'lembaga.vouchers.create' => [fn ($f) => ['POST', "$base/lembaga/vouchers", ['name' => 'Voucher Uji', 'code' => 'LEM'.random_int(1000, 9999), 'discount_type' => 'percentage', 'discount_value' => 10, 'expires_at' => now()->addMonth()->toDateString()]]],
            'lembaga.vouchers.update' => [fn ($f) => ['PATCH', "$base/lembaga/vouchers/{$f->coupon->id}", ['name' => 'Diubah']]],
            'lembaga.vouchers.delete' => [fn ($f) => ['DELETE', "$base/lembaga/vouchers/{$f->coupon->id}"]],
            'lembaga.pricing.view' => [fn ($f) => ['GET', "$base/lembaga/pricing"]],
            'lembaga.pricing.update' => [fn ($f) => ['PATCH', "$base/lembaga/programs/{$f->course->id}/pricing", ['price' => 100_000, 'discount_price' => null]]],
            'lembaga.profile.view' => [fn ($f) => ['GET', "$base/lembaga/profile"]],
            'lembaga.profile.update' => [fn ($f) => ['PATCH', "$base/lembaga/profile", ['description' => 'Diubah']]],
            'lembaga.report.view' => [fn ($f) => ['GET', "$base/lembaga/reports"]],
        ];
    }


    // ------------------------------------------------------------------ probe per SEL matriks: aktivitas.aksi => panggilan endpoint

    /**
     * Setiap sel aktif di matriks dipetakan ke fitur yang dikendalikannya. Dipakai untuk membuktikan bahwa
     * sakelar "Sesi dan Live > Hapus" memang mengendalikan penghapusan sesi (bukan hanya bahwa izinnya dipakai di suatu tempat).
     *
     * @return array<string, array<int, callable(object): array{0:string,1:string,2?:array<string,mixed>}>>
     */
    public static function cellProbes(): array
    {
        $b = '/api/v1';
        $admin = [fn ($f) => ['GET', "$b/admin/summary"]];

        return [
            'dashboard_admin.read' => $admin,
            'platform_statistics.read' => $admin,

            'users.create' => [fn ($f) => ['POST', "$b/users", ['name' => 'Baru', 'email' => 'baru-'.uniqid().'@x.test', 'role' => 'siswa']]],
            'users.read' => [fn ($f) => ['GET', "$b/users"], fn ($f) => ['GET', "$b/users/{$f->student->id}"]],
            'users.update' => [fn ($f) => ['PATCH', "$b/users/{$f->student->id}", ['name' => 'Diubah']]],
            'users.delete' => [fn ($f) => ['DELETE', "$b/users/{$f->student->id}"]],
            'users_export.read' => [fn ($f) => ['GET', "$b/users/export"]],
            'users_reset_password.update' => [fn ($f) => ['POST', "$b/users/{$f->student->id}/reset-password"]],
            'audit_log.read' => [fn ($f) => ['GET', "$b/audit-logs"]],

            'courses.create' => [fn ($f) => ['POST', "$b/courses", ['type' => 'academic', 'title' => 'Kursus Uji']]],
            'courses.read' => [fn ($f) => ['GET', "$b/courses"], fn ($f) => ['GET', "$b/courses/{$f->course->id}"]],
            'courses.update' => [fn ($f) => ['PATCH', "$b/courses/{$f->course->id}", ['title' => 'Judul Baru']]],
            'courses.delete' => [fn ($f) => ['DELETE', "$b/courses/{$f->course->id}"]],

            'modules_materials.create' => [fn ($f) => ['POST', "$b/courses/{$f->course->id}/modules", ['title' => 'Modul Baru']], fn ($f) => ['POST', "$b/modules/{$f->module->id}/materials", ['title' => 'Materi Baru', 'type' => 'link', 'url' => 'https://contoh.test/x']]],
            'modules_materials.read' => [fn ($f) => ['GET', "$b/courses/{$f->course->id}/modules"]],
            'modules_materials.update' => [fn ($f) => ['PATCH', "$b/modules/{$f->module->id}", ['title' => 'Diubah']], fn ($f) => ['PATCH', "$b/materials/{$f->material->id}", ['title' => 'Diubah']]],
            'modules_materials.delete' => [fn ($f) => ['DELETE', "$b/materials/{$f->material->id}"], fn ($f) => ['DELETE', "$b/modules/{$f->module->id}"]],

            'sessions.create' => [fn ($f) => ['POST', "$b/courses/{$f->course->id}/sessions", ['title' => 'Sesi Baru']]],
            'sessions.read' => [fn ($f) => ['GET', "$b/courses/{$f->course->id}/sessions"], fn ($f) => ['GET', "$b/sessions/{$f->session->id}"]],
            'sessions.update' => [fn ($f) => ['PATCH', "$b/sessions/{$f->session->id}", ['title' => 'Diubah']]],
            'sessions.delete' => [fn ($f) => ['DELETE', "$b/sessions/{$f->session->id}"]],

            'session_attendance.read' => [fn ($f) => ['GET', "$b/sessions/{$f->session->id}/attendances"]],
            'session_attendance.update' => [fn ($f) => ['PUT', "$b/sessions/{$f->session->id}/attendances", ['records' => [['user_id' => $f->student->id, 'status' => 'hadir']]]]],

            'assign_mentor.update' => [fn ($f) => ['PUT', "$b/courses/{$f->course->id}/mentor", ['mentor_id' => null]]],

            'exam_review.read' => [fn ($f) => ['POST', "$b/assignments/{$f->assignment->id}/review", ['decision' => 'approve']]],
            'exam_review.update' => [fn ($f) => ['POST', "$b/assignments/{$f->assignment->id}/review", ['decision' => 'reject', 'note' => 'Perbaiki soal.']]],
            'assignments.create' => [fn ($f) => ['POST', "$b/courses/{$f->course->id}/assignments", ['title' => 'Tugas Baru', 'kind' => 'task', 'questions' => [['type' => 'essay', 'prompt' => 'Jelaskan.', 'points' => 100]]]]],
            'assignments.read' => [fn ($f) => ['GET', "$b/assignments"], fn ($f) => ['GET', "$b/assignments/{$f->assignment->id}"]],
            'assignments.update' => [fn ($f) => ['PATCH', "$b/assignments/{$f->assignment->id}", ['title' => 'Diubah']], fn ($f) => ['PATCH', "$b/assignments/{$f->assignment->id}/activation", ['is_active' => false]]],
            'assignments.delete' => [fn ($f) => ['DELETE', "$b/assignments/{$f->assignment->id}"]],
            'grading.read' => [fn ($f) => ['GET', "$b/assignments/{$f->assignment->id}/submissions"]],
            'grading.update' => [fn ($f) => ['PATCH', "$b/submissions/{$f->submission->id}", ['score' => 90]]],
            'participants.create' => [fn ($f) => ['POST', "$b/courses/{$f->course->id}/enrollments", ['user_ids' => [$f->student->id]]]],
            'participants.read' => [fn ($f) => ['GET', "$b/courses/{$f->course->id}/enrollments"]],
            'participants.delete' => [fn ($f) => ['DELETE', "$b/enrollments/{$f->enrollment->id}"]],

            'discussions.create' => [fn ($f) => ['POST', "$b/courses/{$f->course->id}/discussions", ['title' => 'Diskusi Uji', 'body' => 'Isi diskusi uji.']]],
            'discussions.read' => [fn ($f) => ['GET', "$b/courses/{$f->course->id}/discussions"]],
            'discussions.update' => [fn ($f) => ['PATCH', "$b/discussions/{$f->discussion->id}", ['title' => 'Diskusi Diubah', 'body' => 'Isi diskusi diubah.']]],
            'discussions.delete' => [fn ($f) => ['DELETE', "$b/discussions/{$f->discussion->id}"]],

            'mentor_students.read' => [fn ($f) => ['GET', "$b/courses/{$f->course->id}/enrollments/{$f->student->id}/progress"]],

            'my_classes.read' => [fn ($f) => ['GET', "$b/siswa/courses"], fn ($f) => ['GET', "$b/siswa/courses/{$f->ownCourse->id}"]],
            'material_progress.update' => [fn ($f) => ['POST', "$b/siswa/materials/{$f->ownMaterial->id}/complete"]],
            'schedule.read' => [fn ($f) => ['GET', "$b/siswa/schedule"]],
            'attendance.create' => [fn ($f) => ['POST', "$b/siswa/sessions/{$f->ownSession->id}/join"]],
            'my_assignments.read' => [fn ($f) => ['GET', "$b/siswa/assignments"], fn ($f) => ['GET', "$b/siswa/assignments/{$f->ownAssignment->id}"]],
            'my_assignments.create' => [fn ($f) => ['POST', "$b/siswa/assignments/{$f->ownAssignment->id}/submissions", ['answers' => []]]],
            'learning_report.read' => [fn ($f) => ['GET', "$b/siswa/report"]],
            'leaderboard_student.read' => [fn ($f) => ['GET', "$b/siswa/leaderboard"]],

            'karyawan_classes.read' => [fn ($f) => ['GET', "$b/karyawan/summary"], fn ($f) => ['GET', "$b/karyawan/courses"], fn ($f) => ['GET', "$b/karyawan/courses/{$f->training->id}"]],
            'karyawan_progress.update' => [fn ($f) => ['POST', "$b/karyawan/materials/{$f->trainingMaterial->id}/complete"], fn ($f) => ['POST', "$b/karyawan/materials/{$f->trainingMaterial->id}/study"]],
            'karyawan_attendance.create' => [fn ($f) => ['POST', "$b/karyawan/sessions/{$f->trainingSession->id}/join"]],
            'karyawan_assignments.create' => [fn ($f) => ['POST', "$b/karyawan/assignments/{$f->trainingAssignment->id}/submissions", ['answers' => []]]],
            'karyawan_assignments.read' => [fn ($f) => ['GET', "$b/karyawan/assignments"], fn ($f) => ['GET', "$b/karyawan/assignments/{$f->trainingAssignment->id}"]],
            'karyawan_report.read' => [fn ($f) => ['GET', "$b/karyawan/report"]],
            'payment.create' => [fn ($f) => ['POST', "$b/payments/courses/".($f->actorRole === Role::SISWA ? $f->purchasableProgram->id : $f->purchasableTraining->id)]],
            'payment.read' => [fn ($f) => ['GET', "$b/payments"]],
            'payment_transactions.read' => [fn ($f) => ['GET', "$b/admin/payments"]],
            'certificate_request.create' => [fn ($f) => ['POST', "$b/karyawan/certificates", ['course_id' => $f->training->id]]],
            'certificate_request.read' => [fn ($f) => ['GET', "$b/karyawan/certificates"], fn ($f) => ['GET', "$b/karyawan/certificates/{$f->approvedCertificate->id}"], fn ($f) => ['GET', "$b/karyawan/certificates/{$f->approvedCertificate->id}/download"]],
            'certification.read' => [fn ($f) => ['GET', "$b/admin/certificates"]],
            'certification.update' => [fn ($f) => ['PATCH', "$b/admin/certificates/{$f->reviewCertificate->id}", ['decision' => Certificate::STATUS_APPROVED]]],

            'coupons.create' => [fn ($f) => ['POST', "$b/coupons", ['code' => 'CELL'.random_int(100, 999), 'discount_type' => 'percentage', 'discount_value' => 10]]],
            'coupons.read' => [fn ($f) => ['GET', "$b/coupons"], fn ($f) => ['GET', "$b/coupons/{$f->coupon->id}"]],
            'coupons.update' => [fn ($f) => ['PATCH', "$b/coupons/{$f->coupon->id}", ['name' => 'Diubah']]],
            'coupons.delete' => [fn ($f) => ['DELETE', "$b/coupons/{$f->coupon->id}"]],

            'leaderboard.read' => [fn ($f) => ['GET', "$b/gamification/leaderboard"], fn ($f) => ['GET', "$b/gamification/summary"], fn ($f) => ['GET', "$b/gamification/users/{$f->student->id}/xp"]],
            'xp.update' => [fn ($f) => ['POST', "$b/gamification/users/{$f->student->id}/xp-adjustments", ['amount' => 5, 'reason' => 'Uji RBAC']]],
            'xp.delete' => [fn ($f) => ['POST', "$b/gamification/users/{$f->student->id}/xp-reset", ['reason' => 'Uji RBAC']]],
            'levels.create' => [fn ($f) => ['POST', "$b/gamification/levels", ['name' => 'Level Baru', 'min_xp' => 777]]],
            'levels.read' => [fn ($f) => ['GET', "$b/gamification/levels"], fn ($f) => ['GET', "$b/gamification/levels/{$f->level->id}"]],
            'levels.update' => [fn ($f) => ['PATCH', "$b/gamification/levels/{$f->level->id}", ['name' => 'Diubah']]],
            'levels.delete' => [fn ($f) => ['DELETE', "$b/gamification/levels/{$f->level->id}"]],

            'institutions.create' => [fn ($f) => ['POST', "$b/institutions", ['name' => 'Bimbel '.uniqid(), 'email' => 'lembaga-'.uniqid().'@x.test', 'revenue_share_percent' => 80]]],
            'institutions.read' => [fn ($f) => ['GET', "$b/institutions"], fn ($f) => ['GET', "$b/institutions/{$f->institution->id}"], fn ($f) => ['GET', "$b/institutions/{$f->institution->id}/dashboard"], fn ($f) => ['GET', "$b/institutions/{$f->institution->id}/payouts"]],
            'institutions.update' => [fn ($f) => ['PATCH', "$b/institutions/{$f->institution->id}", ['description' => 'Diubah']]],
            'institutions.delete' => [fn ($f) => ['DELETE', "$b/institutions/{$f->emptyInstitution->id}"]],
            'institution_payouts.create' => [fn ($f) => ['POST', "$b/institutions/{$f->institution->id}/payouts", ['amount' => 1000]]],
            'institution_payouts.update' => [fn ($f) => ['PATCH', "$b/institutions/{$f->institution->id}/payouts/{$f->payout->id}", ['status' => 'completed']]],

            'lembaga_students.read' => [fn ($f) => ['GET', "$b/lembaga/students"], fn ($f) => ['GET', "$b/lembaga/students/{$f->student->id}"]],
            'lembaga_vouchers.create' => [fn ($f) => ['POST', "$b/lembaga/vouchers", ['name' => 'Voucher Uji', 'code' => 'CELL'.random_int(1000, 9999), 'discount_type' => 'percentage', 'discount_value' => 10, 'expires_at' => now()->addMonth()->toDateString()]]],
            'lembaga_vouchers.read' => [fn ($f) => ['GET', "$b/lembaga/vouchers"], fn ($f) => ['GET', "$b/lembaga/vouchers/{$f->coupon->id}"]],
            'lembaga_vouchers.update' => [fn ($f) => ['PATCH', "$b/lembaga/vouchers/{$f->coupon->id}", ['name' => 'Diubah']]],
            'lembaga_vouchers.delete' => [fn ($f) => ['DELETE', "$b/lembaga/vouchers/{$f->coupon->id}"]],
            'lembaga_pricing.read' => [fn ($f) => ['GET', "$b/lembaga/pricing"]],
            'lembaga_pricing.update' => [fn ($f) => ['PATCH', "$b/lembaga/programs/{$f->course->id}/pricing", ['price' => 100_000]]],
            'lembaga_profile.read' => [fn ($f) => ['GET', "$b/lembaga/profile"]],
            'lembaga_profile.update' => [fn ($f) => ['PATCH', "$b/lembaga/profile", ['description' => 'Diubah']]],
            'lembaga_report.read' => [fn ($f) => ['GET', "$b/lembaga/reports"]],

            'roles.create' => [fn ($f) => ['POST', "$b/settings/roles", ['name' => 'Peran Uji '.uniqid()]]],
            'roles.read' => [fn ($f) => ['GET', "$b/settings/roles"], fn ($f) => ['GET', "$b/settings/roles/{$f->customRole->id}"], fn ($f) => ['GET', "$b/settings/permissions"]],
            'roles.update' => [fn ($f) => ['PATCH', "$b/settings/roles/{$f->customRole->id}", ['description' => 'Diubah']], fn ($f) => ['POST', "$b/settings/roles/{$f->customRole->id}/reset"]],
            'roles.delete' => [fn ($f) => ['DELETE', "$b/settings/roles/{$f->customRole->id}"]],
        ];
    }

    /** @return array<string, array{0:string,1:string,2:string,3:string}> setiap sel aktif x role penerimanya: [aktivitas.aksi, slug, role] */
    public static function cellRolePairs(): array
    {
        $pairs = [];
        foreach (Catalog::activities() as $activity) {
            if ($activity['status'] !== Catalog::STATUS_ACTIVE) {
                continue;
            }
            foreach ($activity['cells'] as $action => $cell) {
                if (in_array($cell['slug'], Catalog::CLIENT_ONLY, true)) {
                    continue;
                }
                foreach ($cell['roles'] as $roleKey) {
                    $key = "{$activity['key']}.{$action}";
                    $pairs["$key -> $roleKey"] = [$key, $cell['slug'], $roleKey];
                }
            }
        }

        return $pairs;
    }

    /** Izin yang tidak punya endpoint API: dikirim ke frontend lewat /auth/me. */
    private function clientOnly(): array
    {
        return Catalog::CLIENT_ONLY;
    }

    // ------------------------------------------------------------------ data provider

    /** @return array<string, array{0:string,1:string}> setiap pasangan (izin, role penerima) */
    public static function permissionRolePairs(): array
    {
        $pairs = [];
        foreach (Catalog::enforcedSlugs() as $slug) {
            if (in_array($slug, Catalog::CLIENT_ONLY, true)) {
                continue;
            }
            foreach ([...Catalog::SYSTEM_ROLES, Catalog::CUSTOM] as $roleKey) {
                if (in_array($slug, Catalog::assignable($roleKey), true)) {
                    $pairs["$slug -> $roleKey"] = [$slug, $roleKey];
                }
            }
        }

        return $pairs;
    }

    // ------------------------------------------------------------------ pembantu

    private function asUser(User $user): static
    {
        $this->app['auth']->forgetGuards();

        // fresh(): di produksi tiap request memuat ulang pengguna; objek lama menyimpan izin yang sudah di-cache.
        return $this->actingAs(User::findOrFail($user->id), 'web');
    }

    /** Pengguna dengan role yang diuji. Role khusus dibuat lewat API Pengaturan, seperti yang dilakukan Admin. */
    private function userFor(string $roleKey): array
    {
        if ($roleKey === Catalog::CUSTOM) {
            $roleId = $this->asUser($this->admin)->postJson('/api/v1/settings/roles', ['name' => 'Staf Uji'])->assertCreated()->json('data.id');
            $role = Role::findOrFail($roleId);
            $user = User::factory()->create();
            $user->roles()->attach($role);

            return [$user, $role];
        }

        $role = Role::where('slug', $roleKey)->firstOrFail();

        return [$this->userWithRole($roleKey), $role];
    }

    /** Fixture data. Data milik Mentor/Lembaga dibuat atas nama pengguna yang diuji (batas kepemilikan tetap berlaku). */
    private function fixtures(User $actor, string $roleKey): object
    {
        $student = $this->userWithRole(Role::SISWA);
        $mentor = $roleKey === Catalog::MENTOR ? $actor : $this->userWithRole(Role::MENTOR);

        $course = match ($roleKey) {
            Catalog::LEMBAGA => Course::factory()->institution($actor)->active()->create(),
            default => Course::factory()->academic()->active()->mentoredBy($mentor)->create(['created_by' => $mentor->id]),
        };

        $n = ++$this->seq;

        // Data milik peserta sendiri, dipakai probe fitur belajar Siswa. Selalu dibuat agar probe
        // bisa dipanggil dari role mana pun (role yang tidak berhak tetap mendapat 403).
        $ownCourse = Course::factory()->academic()->active()->mentoredBy($this->userWithRole(Role::MENTOR))->create();
            Enrollment::factory()->create(['course_id' => $ownCourse->id, 'user_id' => $actor->id, 'status' => Enrollment::STATUS_ACTIVE]);
            $ownModule = CourseModule::factory()->create(['course_id' => $ownCourse->id]);
            $ownMaterial = Material::factory()->create(['course_module_id' => $ownModule->id, 'xp_points' => 10]);
            $ownSession = ClassSession::factory()->create([
                'course_id' => $ownCourse->id,
                'starts_at' => now()->subMinutes(5),
                'ends_at' => now()->addHour(),
                'status' => ClassSession::STATUS_SCHEDULED,
                'mode' => ClassSession::MODE_ONLINE,
                'meeting_url' => 'https://meet.google.com/uji-rbac',
            ]);
            $ownAssignment = Assignment::create([
                'course_id' => $ownCourse->id,
                'title' => 'Tugas Siswa '.$n,
                'kind' => Assignment::KIND_TASK,
                'status' => Assignment::STATUS_APPROVED,
                'is_active' => true,
                'starts_at' => now()->subHour(),
                'due_at' => now()->addDay(),
                'xp_points' => 0,
        ]);

        // Pelatihan milik Karyawan sendiri: dipakai probe fitur belajar dan sertifikat.
        $training = Course::factory()->training()->active()->mentoredBy($this->userWithRole(Role::MENTOR))->create();
        Enrollment::factory()->create(['course_id' => $training->id, 'user_id' => $actor->id, 'status' => Enrollment::STATUS_ACTIVE]);
        $trainingModule = CourseModule::factory()->create(['course_id' => $training->id]);
        $trainingMaterial = Material::factory()->create(['course_module_id' => $trainingModule->id, 'xp_points' => 0]);
        $trainingSession = ClassSession::factory()->create([
            'course_id' => $training->id,
            'starts_at' => now()->subMinutes(5),
            'ends_at' => now()->addHour(),
            'status' => ClassSession::STATUS_SCHEDULED,
            'mode' => ClassSession::MODE_ONLINE,
            'meeting_url' => 'https://meet.google.com/uji-karyawan',
        ]);
        $trainingAssignment = Assignment::create([
            'course_id' => $training->id,
            'title' => 'Evaluasi Karyawan '.$n,
            'kind' => Assignment::KIND_TASK,
            'status' => Assignment::STATUS_APPROVED,
            'is_active' => true,
            'starts_at' => now()->subHour(),
            'due_at' => now()->addDay(),
            'xp_points' => 0,
        ]);

        $certificateData = fn (Course $course) => [
            'recipient_name' => $actor->name,
            'course_title' => $course->title,
            'kind' => 'Pelatihan',
            'held_at' => now()->toDateString(),
            'skills' => 'kompetensi uji RBAC',
            'mentor_name' => $course->mentor?->name,
            'issuer_name' => 'LMS Maxy Academy',
            'issuer_title' => 'LMS Maxy Academy',
        ];

        $approvedCertificate = Certificate::create([
            'user_id' => $actor->id,
            'course_id' => $training->id,
            'status' => Certificate::STATUS_APPROVED,
            'number' => 'NO. RBAC-'.$n.'/2026',
            'data' => $certificateData($training),
            'submitted_at' => now()->subDay(),
            'reviewed_at' => now()->subDay(),
            'issued_at' => now()->subDay(),
        ]);

        // Kursus kedua tanpa evaluasi/sesi lampau: syarat sertifikat terpenuhi untuk pengajuan ulang.
        $retakeCourse = Course::factory()->training()->active()->mentoredBy($this->userWithRole(Role::MENTOR))->create();
        Enrollment::factory()->create(['course_id' => $retakeCourse->id, 'user_id' => $actor->id, 'status' => Enrollment::STATUS_ACTIVE]);
        $rejectedCertificate = Certificate::create([
            'user_id' => $actor->id,
            'course_id' => $retakeCourse->id,
            'status' => Certificate::STATUS_REJECTED,
            'data' => $certificateData($retakeCourse),
            'submitted_at' => now()->subDays(2),
            'reviewed_at' => now()->subDay(),
            'review_note' => 'Data kehadiran belum lengkap.',
        ]);

        // Pengajuan menunggu untuk probe keputusan Admin.
        $reviewCourse = Course::factory()->training()->active()->mentoredBy($this->userWithRole(Role::MENTOR))->create();
        $reviewCertificate = Certificate::create([
            'user_id' => $student->id,
            'course_id' => $reviewCourse->id,
            'status' => Certificate::STATUS_PENDING,
            'data' => array_merge($certificateData($reviewCourse), ['recipient_name' => $student->name]),
            'submitted_at' => now(),
        ]);

        $institution = Institution::factory()->withBank()->create();
        Transaction::factory()->amount(1_000_000)->create(['institution_id' => $institution->id]);

        // Endpoint swa-layan Lembaga membaca profil dari akun yang login (bukan id dari klien).
        // Fixture dibuat ulang beberapa kali per test, jadi profil hanya dibuat bila belum ada.
        if ($roleKey === Catalog::LEMBAGA && ! Institution::where('user_id', $actor->id)->exists()) {
            Institution::factory()->create(['user_id' => $actor->id, 'deleted_at' => null]);
        }
        $module = CourseModule::factory()->create(['course_id' => $course->id]);

        // Kandidat pembelian: kursus berbayar yang belum diikuti pelaku uji (role menentukan jenisnya).
        $purchasableTraining = Course::factory()->training()->active()->mentoredBy($this->userWithRole(Role::MENTOR))->create();
        $purchasableTraining->price = 100_000;
        $purchasableTraining->save();
        $purchasableProgram = Course::factory()->institution($this->userWithRole(Role::LEMBAGA))->active()->create();
        $purchasableProgram->price = 100_000;
        $purchasableProgram->save();

        $payment = new Payment(['order_id' => 'RBAC-PAY-'.$n, 'amount' => 1000, 'status' => Payment::STATUS_PENDING]);
        $payment->user_id = $actor->id;
        $payment->course_id = $training->id;
        $payment->save();

        // Forum diskusi kursus: topik dan satu balasan milik peserta (bukan pelaku uji).
        $discussion = new CourseDiscussion(['title' => 'Diskusi Fixture '.$n, 'body' => 'Isi diskusi fixture.']);
        $discussion->course_id = $course->id;
        $discussion->user_id = $student->id;
        $discussion->save();

        $reply = new CourseDiscussionReply(['body' => 'Balasan fixture '.$n]);
        $reply->course_discussion_id = $discussion->id;
        $reply->user_id = $student->id;
        $reply->save();

        return (object) [
            'student' => $student,
            'course' => $course,
            'module' => $module,
            'material' => Material::factory()->create(['course_module_id' => $module->id]),
            'session' => ClassSession::factory()->create(['course_id' => $course->id]),
            'assignment' => Assignment::create([
                'course_id' => $course->id, 'title' => 'Tugas Fixture '.$n, 'kind' => Assignment::KIND_TASK, 'status' => Assignment::STATUS_APPROVED,
            ]),
            'submission' => AssignmentSubmission::create([
                'assignment_id' => Assignment::where('course_id', $course->id)->latest('id')->firstOrFail()->id,
                'user_id' => $student->id, 'submitted_at' => now(), 'status' => AssignmentSubmission::STATUS_SUBMITTED,
            ]),
            'enrollment' => Enrollment::factory()->create(['course_id' => $course->id, 'user_id' => $student->id]),
            // Voucher Lembaga dimiliki akun yang diuji; kupon Admin tetap dipakai probe kupon Admin.
            'coupon' => $roleKey === Catalog::LEMBAGA
                ? Coupon::factory()->create(['owner_type' => Coupon::OWNER_INSTITUTION, 'owner_id' => $actor->id])
                : Coupon::factory()->create(),
            'level' => Level::create(['name' => 'Level Fixture '.$n, 'min_xp' => $n * 1000]),
            'institution' => $institution,
            'discussion' => $discussion,
            'reply' => $reply,
            'emptyInstitution' => Institution::factory()->create(),
            'payout' => InstitutionPayout::create(['code' => 'PO-RBAC-'.$n, 'amount' => 1000, 'institution_id' => $institution->id]),
            'customRole' => Role::create(['slug' => 'peran-fixture-'.$n, 'name' => 'Peran Fixture '.$n]),
            'ownCourse' => $ownCourse,
            'ownMaterial' => $ownMaterial,
            'ownSession' => $ownSession,
            'ownAssignment' => $ownAssignment,
            'training' => $training,
            'trainingMaterial' => $trainingMaterial,
            'trainingSession' => $trainingSession,
            'trainingAssignment' => $trainingAssignment,
            'approvedCertificate' => $approvedCertificate,
            'rejectedCertificate' => $rejectedCertificate,
            'reviewCertificate' => $reviewCertificate,
            'actorRole' => $roleKey,
            'purchasableTraining' => $purchasableTraining,
            'purchasableProgram' => $purchasableProgram,
            'payment' => $payment,
        ];
    }

    /** Admin memasang daftar izin pada role LEWAT API Pengaturan (bukan lewat database). */
    private function setRolePermissions(Role $role, array $permissions): void
    {
        $this->asUser($this->admin)
            ->patchJson("/api/v1/settings/roles/{$role->id}", ['permissions' => array_values(array_unique($permissions))])
            ->assertOk();
    }

    /** @param  array<int, callable> $probes */
    private function statuses(User $actor, object $fixtures, array $probes): array
    {
        $out = [];
        foreach ($probes as $i => $probe) {
            [$method, $uri, $payload] = array_pad($probe($fixtures), 3, []);
            $out["$method $uri"] = $this->asUser($actor)->json($method, $uri, $payload)->getStatusCode();
        }

        return $out;
    }

    // ------------------------------------------------------------------ 1. satu sakelar = satu fitur (menyala dan mati)

    #[DataProvider('permissionRolePairs')]
    public function test_turning_a_permission_on_enables_its_feature_and_turning_it_off_disables_it(string $slug, string $roleKey): void
    {
        $this->assertArrayHasKey($slug, self::probes(), "Izin {$slug} belum punya probe penegakan.");

        [$actor, $role] = $this->userFor($roleKey);
        $fixtures = $this->fixtures($actor, $roleKey);
        $probes = self::probes()[$slug];
        $required = Catalog::required($roleKey);

        // MENYALA: hanya izin ini (dan izin wajib role) -> semua panggilannya lolos otorisasi.
        $this->setRolePermissions($role, [...$required, $slug]);
        foreach ($this->statuses($actor, $fixtures, $probes) as $call => $status) {
            $this->assertContains($status, self::ALLOWED, "[{$roleKey}] {$slug} NYALA tetapi {$call} => {$status}");
        }

        // MATI: semua izin lain menyala kecuali ini -> panggilan yang sama harus 403.
        if (! in_array($slug, $required, true)) {
            $others = array_values(array_diff(Catalog::assignable($roleKey), [$slug]));
            $this->setRolePermissions($role, $others);

            // Fixture dibuat ulang: panggilan sebelumnya (mis. DELETE) bisa sudah mengubah datanya.
            $fixtures = $this->fixtures($actor, $roleKey);
            foreach ($this->statuses($actor, $fixtures, $probes) as $call => $status) {
                $this->assertSame(403, $status, "[{$roleKey}] {$slug} MATI tetapi {$call} => {$status}");
            }
        }
    }


    // ------------------------------------------------------------------ 1b. satu SEL matriks = satu fitur

    #[DataProvider('cellRolePairs')]
    public function test_each_matrix_cell_controls_exactly_the_feature_it_is_labelled_with(string $cell, string $slug, string $roleKey): void
    {
        $this->assertArrayHasKey($cell, self::cellProbes(), "Sel {$cell} belum punya probe.");

        [$actor, $role] = $this->userFor($roleKey);
        $probes = self::cellProbes()[$cell];
        $required = Catalog::required($roleKey);

        $this->setRolePermissions($role, [...$required, $slug]);
        foreach ($this->statuses($actor, $this->fixtures($actor, $roleKey), $probes) as $call => $status) {
            $this->assertContains($status, self::ALLOWED, "[{$roleKey}] sel {$cell} NYALA ({$slug}) tetapi {$call} => {$status}");
        }

        if (! in_array($slug, $required, true)) {
            $this->setRolePermissions($role, array_values(array_diff(Catalog::assignable($roleKey), [$slug])));
            foreach ($this->statuses($actor, $this->fixtures($actor, $roleKey), $probes) as $call => $status) {
                $this->assertSame(403, $status, "[{$roleKey}] sel {$cell} MATI ({$slug}) tetapi {$call} => {$status}");
            }
        }
    }

    public function test_every_active_matrix_cell_has_a_probe_and_no_probe_is_orphaned(): void
    {
        $cells = [];
        foreach (Catalog::activities() as $activity) {
            if ($activity['status'] !== Catalog::STATUS_ACTIVE) {
                continue;
            }
            foreach ($activity['cells'] as $action => $cell) {
                if (! in_array($cell['slug'], Catalog::CLIENT_ONLY, true)) {
                    $cells[] = "{$activity['key']}.{$action}";
                }
            }
        }

        $this->assertSame([], array_values(array_diff($cells, array_keys(self::cellProbes()))), 'Sel aktif tanpa probe penegakan.');
        $this->assertSame([], array_values(array_diff(array_keys(self::cellProbes()), $cells)), 'Probe untuk sel yang tidak ada di katalog.');
    }

    // ------------------------------------------------------------------ 2. semua mati = tidak ada akses; semua nyala = akses penuh

    #[DataProvider('roleKeys')]
    public function test_a_role_with_only_its_required_permissions_cannot_use_any_feature(string $roleKey): void
    {
        [$actor, $role] = $this->userFor($roleKey);
        $fixtures = $this->fixtures($actor, $roleKey);
        $this->setRolePermissions($role, Catalog::required($roleKey));

        foreach (self::probes() as $slug => $probes) {
            if (in_array($slug, Catalog::required($roleKey), true)) {
                continue; // izin wajib role ini memang menyala
            }
            foreach ($this->statuses($actor, $fixtures, $probes) as $call => $status) {
                $this->assertSame(403, $status, "[{$roleKey}] semua izin mati tetapi {$call} ({$slug}) => {$status}");
            }
        }
    }

    #[DataProvider('roleKeys')]
    public function test_a_role_with_every_applicable_permission_can_use_every_feature_it_may_have(string $roleKey): void
    {
        [$actor, $role] = $this->userFor($roleKey);
        $fixtures = $this->fixtures($actor, $roleKey);
        $this->setRolePermissions($role, Catalog::assignable($roleKey));

        $assignable = Catalog::assignable($roleKey);
        foreach (self::probes() as $slug => $probes) {
            if (! in_array($slug, $assignable, true)) {
                // Fitur di luar jangkauan role: tetap 403 walau semua izin yang berlaku dinyalakan.
                foreach ($this->statuses($actor, $fixtures, $probes) as $call => $status) {
                    $this->assertSame(403, $status, "[{$roleKey}] {$call} ({$slug}) seharusnya tertutup => {$status}");
                }

                continue;
            }

            foreach ($this->statuses($actor, $this->fixtures($actor, $roleKey), $probes) as $call => $status) {
                $this->assertContains($status, self::ALLOWED, "[{$roleKey}] {$slug} nyala tetapi {$call} => {$status}");
            }
        }
    }

    public static function roleKeys(): array
    {
        return array_combine([...Catalog::SYSTEM_ROLES, Catalog::CUSTOM], array_map(fn ($k) => [$k], [...Catalog::SYSTEM_ROLES, Catalog::CUSTOM]));
    }

    // ------------------------------------------------------------------ 3. penyapu seluruh rute

    /**
     * @return array<int, array{0:string,1:string,2:array<string,string>}> [method, uri template, nama parameter]
     */
    private function apiRoutes(): array
    {
        $routes = [];
        foreach (Route::getRoutes() as $route) {
            if (! str_starts_with($route->uri(), 'api/v1')) {
                continue;
            }
            $method = collect($route->methods())->first(fn ($m) => ! in_array($m, ['HEAD', 'OPTIONS'], true));
            if (in_array("$method {$route->uri()}", self::SELF_SERVICE, true)) {
                continue;
            }
            $routes[] = [$method, '/'.$route->uri(), $route->parameterNames()];
        }

        return $routes;
    }

    private function resolve(string $uri, array $names, object $f): string
    {
        $map = [
            'course' => $f->course->id, 'module' => $f->module->id, 'material' => $f->material->id, 'session' => $f->session->id,
            'enrollment' => $f->enrollment->id, 'coupon' => $f->coupon->id, 'user' => $f->student->id, 'institution' => $f->institution->id,
            'payout' => $f->payout->id, 'role' => $f->customRole->id, 'level' => $f->level->id,
            'assignment' => $f->assignment->id, 'submission' => $f->submission->id,
            'discussion' => $f->discussion->id, 'reply' => $f->reply->id,
            'learner' => $f->student->id,
            'certificate' => $f->reviewCertificate->id,
            'payment' => $f->payment->id,
        ];

        foreach ($names as $name) {
            $this->assertArrayHasKey($name, $map, "Parameter rute {{$name}} belum ada di peta fixture penyapu.");
            $uri = str_replace('{'.$name.'}', (string) $map[$name], $uri);
        }

        return $uri;
    }

    public function test_the_sweep_covers_every_api_route(): void
    {
        $routes = $this->apiRoutes();

        $this->assertGreaterThanOrEqual(60, count($routes), 'Penyapu seharusnya mencakup seluruh rute API.');
        $this->assertSame(count(array_unique(array_map(fn ($r) => "$r[0] $r[1]", $routes))), count($routes));
    }

    public function test_a_role_with_no_permission_at_all_is_denied_on_every_non_self_service_route(): void
    {
        [$actor, $role] = $this->userFor(Catalog::CUSTOM);
        $this->setRolePermissions($role, []);
        $fixtures = $this->fixtures($actor, Catalog::CUSTOM);
        $open = [];

        foreach ($this->apiRoutes() as [$method, $uri, $names]) {
            $status = $this->asUser($actor)->json($method, $this->resolve($uri, $names, $fixtures))->getStatusCode();

            if ($status !== 403) {
                $open[] = "$method $uri => $status";
            }
        }

        $this->assertSame([], $open, "Rute tanpa penjagaan izin (tambahkan permission/policy, atau daftarkan sebagai swa-layan bila memang untuk semua pengguna login):\n".implode("\n", $open));
    }

    public function test_an_admin_with_every_permission_is_never_denied_on_any_route(): void
    {
        $adminRole = Role::where('slug', Role::ADMIN)->firstOrFail();
        $this->setRolePermissions($adminRole, Catalog::assignable(Catalog::ADMIN));
        $probeAdmin = $this->userWithRole(Role::ADMIN);
        $fixtures = $this->fixtures($probeAdmin, Catalog::ADMIN);
        $denied = [];

        // Urutan: baca dahulu, ubah/hapus belakangan, agar fixture tetap ada saat dibaca.
        $routes = $this->apiRoutes();
        usort($routes, fn ($a, $b) => (int) ($a[0] !== 'GET') <=> (int) ($b[0] !== 'GET'));

        foreach ($routes as [$method, $uri, $names]) {
            // Rute /siswa/*, /karyawan/*, dan /lembaga/* menyajikan data milik pengguna yang login
            // (peran Siswa/Karyawan/Lembaga), sama seperti batas kepemilikan pada Policy: Admin pun
            // tidak boleh membaca data orang lain lewat rute itu.
            if (str_starts_with($uri, '/api/v1/siswa/') || str_starts_with($uri, '/api/v1/karyawan/') || str_starts_with($uri, '/api/v1/lembaga/')) {
                continue;
            }

            // Checkout dan riwayat pembayaran juga swa-layan: hanya untuk pembeli (Siswa/Karyawan), bukan Admin.
            if ($uri === '/api/v1/payments' || str_starts_with($uri, '/api/v1/payments/')) {
                continue;
            }

            $status = $this->asUser($probeAdmin)->json($method, $this->resolve($uri, $names, $fixtures))->getStatusCode();

            if (in_array($status, [401, 403], true)) {
                $denied[] = "$method $uri => $status";
            }
        }

        $this->assertSame([], $denied, "Admin dengan semua izin ditolak di:\n".implode("\n", $denied));
    }

    // ------------------------------------------------------------------ 4. kelengkapan peta penegakan

    public function test_every_enforced_permission_has_a_probe_or_is_client_only(): void
    {
        foreach (Catalog::enforcedSlugs() as $slug) {
            $this->assertTrue(
                array_key_exists($slug, self::probes()) || in_array($slug, $this->clientOnly(), true),
                "Izin {$slug} aktif di matriks tetapi belum diuji penegakannya. Tambahkan probe di RbacEnforcementTest::probes()."
            );
        }

        foreach (array_keys(self::probes()) as $slug) {
            $this->assertContains($slug, Catalog::enforcedSlugs(), "Probe untuk {$slug} tetapi izinnya tidak ada di katalog.");
        }
    }

    public function test_client_only_permissions_reach_the_frontend_through_auth_me(): void
    {
        foreach ($this->clientOnly() as $slug) {
            $roleSlug = substr($slug, strlen('dashboard.'));
            $user = $this->userWithRole($roleSlug);
            $this->app['auth']->forgetGuards();

            $permissions = $this->actingAs($user, 'web')->getJson('/api/v1/auth/me')->assertOk()->json('data.permissions');
            $this->assertContains($slug, $permissions);
            $this->assertEqualsCanonicalizing(Role::where('slug', $roleSlug)->firstOrFail()->permissions->pluck('slug')->all(), $permissions);
        }
    }
}

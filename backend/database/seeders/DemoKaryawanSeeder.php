<?php

namespace Database\Seeders;

use App\Models\Assignment;
use App\Models\AssignmentSubmission;
use App\Models\Certificate;
use App\Models\ClassSession;
use App\Models\Course;
use App\Models\CourseModule;
use App\Models\Enrollment;
use App\Models\Material;
use App\Models\MaterialCompletion;
use App\Models\Role;
use App\Models\SessionAttendance;
use App\Models\StudyLog;
use App\Models\User;
use App\Support\Certificates\CertificateEligibility;
use Illuminate\Database\Seeder;
use Illuminate\Support\Carbon;

/**
 * Data contoh role Karyawan: pelatihan, webinar, progres materi, evaluasi yang sudah dinilai,
 * kehadiran sesi, waktu belajar, dan sertifikat (disetujui, menunggu, ditolak).
 *
 * Jalankan manual SETELAH DemoUserSeeder dan DemoCourseSeeder:
 *   php artisan db:seed --class=DemoKaryawanSeeder
 * Sengaja tidak masuk DatabaseSeeder agar `db:seed` biasa tidak membuat data contoh.
 *
 * - Hanya berjalan di lingkungan local/testing.
 * - Fokus pada Rudi Hartono (rudi.hartono@demo.test); Sari ikut beberapa kursus agar forum berisi.
 * - Aman dijalankan berulang: kursus dicocokkan lewat judul, materi lewat judul, evaluasi/sertifikat
 *   lewat pasangan (kursus, pengguna), dan menit belajar tidak menimpa nilai yang lebih besar.
 * - Hapus data contoh: Course::withTrashed()->whereIn('title', DemoKaryawanSeeder::titles())->forceDelete();
 */
class DemoKaryawanSeeder extends Seeder
{
    public const PARTICIPANT = 'rudi.hartono';
    public const SECOND_PARTICIPANT = 'sari.wulandari';

    /**
     * modules: judul => daftar [judul materi, durasi menit].
     * sessions: [judul, hari dari hari ini (negatif = lampau), jam mulai, durasi jam].
     *           Tanggal tetap dipakai bila jam mulai berupa string 'Y-m-d H:i'.
     * assignments: [judul, nilai|null]; null = belum dikumpulkan (syarat sertifikat belum terpenuhi).
     * certificate: null | [status, tanggal pengajuan, tanggal terbit, alasan].
     *
     * @return array<int, array<string,mixed>>
     */
    private static function definitions(): array
    {
        return [
            [
                'title' => 'Fullstack', 'type' => Course::TYPE_TRAINING, 'mentor' => 'rina.kusumawati',
                'description' => 'Membangun aplikasi web dari tampilan sampai server: HTML, CSS, JavaScript, basis data, dan deployment.',
                'price' => 190000,
                'modules' => [
                    'Introduction to fullstack' => [['Introduction-to-fullstack-slides', 30], ['Arsitektur aplikasi web', 25]],
                    'Database design' => [['Database-design-slides', 65], ['Latihan normalisasi data', 40]],
                    'Laravel basics' => [['Laravel-basics-slides', 45], ['Membuat REST API pertama', 50]],
                    'React basics' => [['React-basics-slides', 45]],
                    'Deployment' => [['Panduan deployment', 40]],
                ],
                'sessions' => [['Sesi Pelatihan Fullstack', -10, 9, 2], ['Sesi Lanjutan Fullstack', 6, 9, 2]],
                'assignments' => [['Tugas 1: Struktur Aplikasi', 82], ['Kuis Basis Data Waktu', null], ['Evaluasi Proyek', null]],
                'certificate' => null,
            ],
            [
                'title' => 'Forensik', 'type' => Course::TYPE_TRAINING, 'mentor' => 'bagas.prasetyo',
                'description' => 'Dasar investigasi digital: akuisisi bukti, analisis log dan memori, serta penulisan laporan.',
                'price' => 190000,
                'modules' => [
                    'Pengantar forensik digital' => [['Pengantar-forensik-slides', 30]],
                    'Akuisisi bukti' => [['Panduan akuisisi bukti', 50]],
                    'Analisis log' => [['Panduan-analisis-log', 60]],
                    'Analisis memori' => [['Analisis-memori-slides', 45]],
                    'Penulisan laporan' => [['Template laporan forensik', 25]],
                ],
                'sessions' => [['Sesi Forensik', -20, 13, 2]],
                'assignments' => [['Tugas: Analisis Bukti Digital', 88]],
                'certificate' => null,
            ],
            [
                'title' => 'Pelatihan Terbaru', 'type' => Course::TYPE_TRAINING, 'mentor' => 'intan.maharani',
                'description' => 'Materi terbaru untuk mengembangkan kompetensi kerja dan kebiasaan belajar berkelanjutan.',
                'price' => 190000,
                'modules' => [
                    'Pengenalan' => [['Pengenalan-slides', 20]],
                    'Konsep utama' => [['Konsep-utama-slides', 40]],
                    'Studi kasus' => [['Studi-kasus-slides', 35]],
                    'Praktik' => [['Lembar praktik', 60]],
                    'Evaluasi' => [['Panduan evaluasi', 15]],
                ],
                'sessions' => [['Sesi Pelatihan Terbaru', 8, 10, 2]],
                'assignments' => [],
                'certificate' => null,
            ],
            [
                'title' => 'Proyek Pengembangan Mandiri', 'type' => Course::TYPE_TRAINING, 'mentor' => 'rina.kusumawati',
                'description' => 'Merencanakan, menjalankan, dan mengevaluasi proyek pengembangan kompetensi secara mandiri.',
                'price' => 190000,
                'modules' => [
                    'Menetapkan tujuan' => [['Template tujuan pengembangan', 30]],
                    'Menyusun rencana' => [['Template-rencana-proyek', 40]],
                    'Menjalankan proyek' => [['Panduan pelaksanaan proyek', 90]],
                    'Memantau kemajuan' => [['Lembar pemantauan', 45]],
                    'Evaluasi proyek' => [['Contoh-laporan-proyek', 60]],
                    'Presentasi hasil' => [['Panduan presentasi', 30]],
                ],
                'sessions' => [['Sesi Review Proyek', -5, 15, 2]],
                'assignments' => [['Laporan Proyek Mandiri', 85]],
                'certificate' => null,
            ],
            [
                'title' => 'Kepemimpinan Tim', 'type' => Course::TYPE_TRAINING, 'mentor' => 'bagas.prasetyo',
                'description' => 'Memimpin dan menggerakkan tim secara efektif melalui komunikasi, delegasi, dan umpan balik.',
                'price' => 190000,
                'modules' => [
                    'Peran pemimpin' => [['Peran-pemimpin-slides', 45]],
                    'Komunikasi tim' => [['Komunikasi-tim-slides', 60]],
                    'Memberi umpan balik' => [['Panduan umpan balik', 40]],
                ],
                'sessions' => [['Sesi Kepemimpinan Tim', -30, 9, 2]],
                'assignments' => [['Evaluasi Kepemimpinan', 90]],
                'certificate' => null,
            ],
            [
                'title' => 'Komunikasi Efektif', 'type' => Course::TYPE_TRAINING, 'mentor' => 'rina.kusumawati',
                'description' => 'Berkomunikasi dengan jelas di lingkungan kerja, menyampaikan gagasan, dan bekerja sama dalam tim.',
                'price' => 150000,
                'modules' => [
                    'Dasar komunikasi kerja' => [['Dasar-komunikasi-kerja', 40]],
                    'Menyampaikan gagasan' => [['Menyampaikan-gagasan-slides', 35]],
                ],
                'sessions' => [['Sesi Komunikasi Efektif', '2026-10-09 09:00', 0, 2]],
                'assignments' => [['Evaluasi Komunikasi', 90]],
                'certificate' => [Certificate::STATUS_APPROVED, '2026-10-10', '2026-10-12', null],
            ],
            [
                'title' => 'Manajemen Waktu', 'type' => Course::TYPE_TRAINING, 'mentor' => 'rina.kusumawati',
                'description' => 'Mengatur prioritas dan waktu kerja agar pekerjaan selesai tepat waktu tanpa kelelahan.',
                'price' => 150000,
                'modules' => [
                    'Prioritas kerja' => [['Matriks prioritas', 35]],
                    'Perencanaan harian' => [['Template rencana harian', 30]],
                ],
                'sessions' => [['Sesi Manajemen Waktu', '2026-10-30 13:00', 0, 2]],
                'assignments' => [['Evaluasi Manajemen Waktu', 85]],
                'certificate' => [Certificate::STATUS_PENDING, '2026-11-03', null, null],
            ],
            [
                'title' => 'Etika Kerja', 'type' => Course::TYPE_TRAINING, 'mentor' => 'bagas.prasetyo',
                'description' => 'Menerapkan etika, integritas, dan tanggung jawab profesional di lingkungan kerja.',
                'price' => 150000,
                'modules' => [
                    'Etika dan integritas' => [['Etika-kerja-slides', 40]],
                ],
                'sessions' => [['Sesi Etika Kerja', '2026-10-20 10:00', 0, 2]],
                'assignments' => [['Evaluasi Etika Kerja', 80]],
                'certificate' => [Certificate::STATUS_REJECTED, '2026-10-22', null, 'Nilai evaluasi sudah diperbaiki, silakan ajukan kembali.'],
            ],
            [
                'title' => 'Strategi Leadership', 'type' => Course::TYPE_WEBINAR, 'mentor' => 'bagas.prasetyo',
                'description' => 'Menyusun strategi memimpin tim di tengah perubahan organisasi.',
                'price' => 150000,
                'modules' => [
                    'Dasar strategi kepemimpinan' => [['Strategi-leadership-slides', 30]],
                    'Studi kasus perusahaan' => [['Studi-kasus-leadership', 60]],
                ],
                'sessions' => [['Webinar Strategi Leadership', 2, 10, 1]],
                'assignments' => [],
                'certificate' => null,
            ],
            [
                'title' => 'Advanced Data Compliance', 'type' => Course::TYPE_WEBINAR, 'mentor' => 'bagas.prasetyo',
                'description' => 'Memahami kepatuhan data dan auditnya untuk kebutuhan perusahaan.',
                'price' => 150000,
                'modules' => [
                    'Regulasi perlindungan data' => [['Data-compliance-slides', 45]],
                    'Audit kepatuhan data' => [['Panduan audit kepatuhan', 75]],
                ],
                'sessions' => [['Webinar Data Compliance', 5, 10, 2]],
                'assignments' => [],
                'certificate' => null,
            ],
            [
                'title' => 'Kepemimpinan Digital', 'type' => Course::TYPE_WEBINAR, 'mentor' => 'rina.kusumawati',
                'description' => 'Memimpin tim dengan memanfaatkan teknologi digital dan data.',
                'price' => 150000,
                'modules' => [
                    'Pengenalan Leadership' => [['Pengenalan-leadership-slides', 30]],
                    'Leadership di era digital' => [['Leadership-digital-slides', 65]],
                ],
                'sessions' => [['Webinar Kepemimpinan Digital', 7, 9, 1]],
                'assignments' => [],
                'certificate' => null,
            ],
            [
                'title' => 'Advanced Data Security', 'type' => Course::TYPE_WEBINAR, 'mentor' => 'rina.kusumawati',
                'description' => 'Keamanan data, tata kelola informasi, identifikasi kerentanan, mitigasi risiko, serta implementasi standar keamanan digital yang relevan dengan kebutuhan industri',
                'price' => 150000,
                'modules' => [
                    'Keamanan data perusahaan' => [['Advanced-data-security-slides', 60]],
                ],
                'sessions' => [['Webinar Advanced Data Security', '2026-10-18 10:00', 0, 2]],
                'assignments' => [['Evaluasi Advanced Data Security', 88]],
                'certificate' => [Certificate::STATUS_APPROVED, '2026-10-19', '2026-10-21', null],
            ],
            [
                'title' => 'Dasar Keuangan Perusahaan', 'type' => Course::TYPE_WEBINAR, 'mentor' => 'rina.kusumawati',
                'description' => 'Memahami laporan keuangan dasar dan menggunakannya untuk keputusan kerja.',
                'price' => 150000,
                'modules' => [
                    'Laporan keuangan dasar' => [['Laporan-keuangan-slides', 45]],
                ],
                'sessions' => [['Webinar Keuangan Perusahaan', '2026-10-25 13:00', 0, 2]],
                'assignments' => [['Evaluasi Keuangan Dasar', null]],
                'certificate' => [Certificate::STATUS_REJECTED, '2026-10-28', null, 'Data kehadiran belum lengkap.'],
            ],
        ];
    }

    /** @return array<int,string> */
    public static function titles(): array
    {
        return array_column(self::definitions(), 'title');
    }

    public function run(): void
    {
        if (! app()->environment(['local', 'testing'])) {
            $this->command?->error('DemoKaryawanSeeder hanya boleh dijalankan di lingkungan local. Dibatalkan.');

            return;
        }

        $user = $this->demoUser(self::PARTICIPANT);
        $second = $this->demoUser(self::SECOND_PARTICIPANT);

        if ($user === null || ! $user->hasRole(Role::KARYAWAN)) {
            $this->command?->error('Akun Karyawan demo belum ada. Jalankan `php artisan db:seed --class=DemoUserSeeder` dulu.');

            return;
        }

        $admin = User::query()->whereHas('roles', fn ($query) => $query->where('slug', Role::ADMIN))->oldest('id')->first();
        $seeded = 0;

        foreach (self::definitions() as $def) {
            $course = $this->seedCourse($def, $admin);
            $this->seedModules($course, $def['modules']);
            $this->seedSessions($course, $def['sessions']);
            $this->seedAssignments($course, $def['assignments']);

            // Harus setelah sesi dibuat agar salinan syarat kehadiran pada sertifikat akurat.
            $this->seedAttendance($user);

            $enrolled = $this->enroll($course, $user);
            if ($enrolled) {
                $this->completeAll($course, $user);
            }

            if ($second !== null) {
                $this->enroll($course, $second);
            }

            if ($def['certificate'] !== null && $enrolled) {
                $this->seedCertificate($course, $user, $def['certificate'], $def['assignments']);
            }

            $seeded++;
        }

        $this->seedStudyLogs($user);

        $this->command?->info($seeded.' pelatihan/webinar demo siap untuk '.$user->name.'.');
    }

    private function demoUser(string $local): ?User
    {
        return User::query()->where('email', $local.'@'.DemoUserSeeder::DOMAIN)->first();
    }

    /** @param array<string,mixed> $def */
    private function seedCourse(array $def, ?User $admin): Course
    {
        $mentor = $this->demoUser($def['mentor']);
        $course = Course::query()->where('title', $def['title'])->first() ?? new Course;

        $course->fill([
            'type' => $def['type'],
            'title' => $def['title'],
            'description' => $def['description'],
            'status' => Course::STATUS_ACTIVE,
            'category' => $def['type'] === Course::TYPE_WEBINAR ? 'Webinar' : 'Pelatihan',
        ]);
        $course->price = $def['price'];
        $course->discount_price = null;
        $course->mentor_id = $mentor?->id;
        $course->created_by ??= $admin?->id;
        $course->save();

        return $course;
    }

    /** @param array<string, array<int, array{0:string,1:int}>> $modules */
    private function seedModules(Course $course, array $modules): void
    {
        $position = 0;
        foreach ($modules as $title => $materials) {
            $module = CourseModule::query()
                ->where('course_id', $course->id)
                ->where('title', $title)
                ->first() ?? new CourseModule;
            $module->course_id = $course->id;
            $module->fill(['title' => $title, 'position' => ++$position])->save();

            foreach (array_values($materials) as $index => [$materialTitle, $minutes]) {
                $material = Material::query()
                    ->where('course_module_id', $module->id)
                    ->where('title', $materialTitle)
                    ->first() ?? new Material;
                $material->course_module_id = $module->id;
                $material->fill([
                    'title' => $materialTitle,
                    'type' => Material::TYPE_VIDEO,
                    'external_url' => 'https://contoh.demo.test/materi/'.str($materialTitle)->slug(),
                    'duration_minutes' => $minutes,
                    'xp_points' => 0,
                    'position' => $index + 1,
                ])->save();
            }
        }
    }

    /** @param array<int, array{0:string,1:int|string,2:int,3:int}> $sessions */
    private function seedSessions(Course $course, array $sessions): void
    {
        foreach ($sessions as [$title, $day, $hour, $hours]) {
            $start = is_string($day)
                ? Carbon::parse($day)
                : now()->startOfDay()->addDays($day)->setTime($hour, 0);

            $session = ClassSession::query()
                ->where('course_id', $course->id)
                ->where('title', $title)
                ->first() ?? new ClassSession;
            $session->course_id = $course->id;
            $session->fill([
                'title' => $title,
                'starts_at' => $start,
                'ends_at' => $start->copy()->addHours($hours),
                'mode' => ClassSession::MODE_ONLINE,
                'meeting_url' => DemoCourseSeeder::DEMO_MEETING_URL,
                'status' => ClassSession::STATUS_SCHEDULED,
            ])->save();
        }
    }

    /** @param array<int, array{0:string,1:int|null}> $assignments */
    private function seedAssignments(Course $course, array $assignments): void
    {
        foreach ($assignments as [$title, $score]) {
            $assignment = Assignment::query()
                ->where('course_id', $course->id)
                ->where('title', $title)
                ->first() ?? new Assignment;
            $assignment->fill([
                'course_id' => $course->id,
                'title' => $title,
                'description' => 'Evaluasi pelatihan: '.$title.'.',
                'kind' => Assignment::KIND_TASK,
                'starts_at' => now()->subDays(14),
                'due_at' => now()->addDays(7),
                'max_score' => 100,
                'allow_late' => true,
                'late_penalty' => 0,
                'xp_points' => 0,
                'status' => Assignment::STATUS_APPROVED,
                'is_active' => true,
            ]);
            $assignment->created_by = $course->mentor_id;
            $assignment->save();

            if ($score === null) {
                continue;
            }

            $user = $this->demoUser(self::PARTICIPANT);
            if ($user === null) {
                continue;
            }

            $submission = AssignmentSubmission::query()->firstOrNew([
                'assignment_id' => $assignment->id,
                'user_id' => $user->id,
            ]);
            $submission->fill([
                'submitted_at' => now()->subDays(9),
                'status' => AssignmentSubmission::STATUS_GRADED,
                'score' => $score,
                'feedback' => 'Jawaban sudah baik. Perhatikan kembali istilah teknis pada bagian kesimpulan.',
                'graded_at' => now()->subDays(8),
            ])->save();
        }
    }

    private function enroll(Course $course, User $user): bool
    {
        $enrollment = Enrollment::query()->firstOrNew(['course_id' => $course->id, 'user_id' => $user->id]);
        $enrollment->fill([
            'status' => Enrollment::STATUS_ACTIVE,
            'source' => Enrollment::SOURCE_PURCHASE,
            'enrolled_by' => $user->id,
            'cancelled_at' => null,
        ]);
        $enrollment->enrolled_at ??= now()->subDays(30);
        $enrollment->save();

        return true;
    }

    /** Semua materi ditandai selesai tanpa XP (XP hanya untuk Siswa). */
    private function completeAll(Course $course, User $user): void
    {
        $course->loadMissing('modules.materials');

        foreach ($course->modules->flatMap(fn ($module) => $module->materials) as $material) {
            MaterialCompletion::query()->firstOrCreate(
                ['user_id' => $user->id, 'material_id' => $material->id],
                ['completed_at' => now()->subDays(12), 'xp_awarded' => 0],
            );
        }
    }

    /**
     * Waktu belajar 6 bulan terakhir untuk grafik Laporan, plus beberapa hari di pekan ini
     * agar Target Mingguan dashboard terisi.
     */
    private function seedStudyLogs(User $user): void
    {
        $courses = Course::query()
            ->whereIn('title', self::titles())
            ->whereIn('id', Enrollment::query()->where('user_id', $user->id)->where('status', Enrollment::STATUS_ACTIVE)->pluck('course_id'))
            ->orderBy('id')
            ->get();

        foreach ($courses as $index => $course) {
            for ($back = 5; $back >= 0; $back--) {
                $day = now()->startOfMonth()->subMonths($back)->addDays(4 + ($index % 5));
                $minutes = 35 + ($index % 4) * 10 + (5 - $back) * 6;

                $log = StudyLog::query()->firstOrNew([
                    'user_id' => $user->id,
                    'course_id' => $course->id,
                    'studied_on' => $day->toDateString(),
                ]);
                $log->minutes = max((int) $log->minutes, $minutes);
                $log->save();
            }
        }

        $primary = $courses->first();
        if ($primary !== null) {
            foreach ([0, 1, 2, 3] as $daysAgo) {
                $day = now()->subDays($daysAgo);
                $log = StudyLog::query()->firstOrNew([
                    'user_id' => $user->id,
                    'course_id' => $primary->id,
                    'studied_on' => $day->toDateString(),
                ]);
                $log->minutes = max((int) $log->minutes, 45);
                $log->save();
            }
        }
    }

    /** Kehadiran pada sesi lampau agar persentase kehadiran (syarat sertifikat) punya dasar nyata. */
    private function seedAttendance(User $user): void
    {
        $sessions = ClassSession::query()
            ->whereIn('course_id', Course::query()->whereIn('title', self::titles())->pluck('id'))
            ->where('ends_at', '<', now())
            ->where('status', '!=', ClassSession::STATUS_CANCELLED)
            ->get();

        foreach ($sessions as $session) {
            SessionAttendance::query()->firstOrCreate(
                ['class_session_id' => $session->id, 'user_id' => $user->id],
                ['joined_at' => $session->starts_at],
            );
        }
    }

    /** @param array{0:string,1:string|null,2:string|null,3:string|null} $definition */
    private function seedCertificate(Course $course, User $user, array $definition, array $assignments): void
    {
        [$status, $submittedAt, $issuedAt, $note] = $definition;

        $eligibility = app(CertificateEligibility::class)->for($user, $course);
        $course->loadMissing('mentor');
        $heldAt = ClassSession::query()->where('course_id', $course->id)->max('ends_at');

        $certificate = Certificate::query()->firstOrNew(['user_id' => $user->id, 'course_id' => $course->id]);
        $certificate->fill([
            'status' => $status,
            'submitted_at' => $submittedAt ? Carbon::parse($submittedAt.' 09:00') : now(),
            'issued_at' => $issuedAt ? Carbon::parse($issuedAt.' 09:00') : null,
            'reviewed_at' => in_array($status, [Certificate::STATUS_APPROVED, Certificate::STATUS_REJECTED], true)
                ? Carbon::parse(($issuedAt ?? $submittedAt ?? now()->toDateString()).' 10:00')
                : null,
            'review_note' => $note,
            'data' => [
                'recipient_name' => $user->name,
                'course_title' => $course->title,
                'kind' => $course->type === Course::TYPE_WEBINAR ? 'Webinar' : 'Pelatihan',
                'held_at' => $heldAt ? date('Y-m-d', strtotime((string) $heldAt)) : now()->toDateString(),
                'skills' => trim((string) $course->description),
                'mentor_name' => $course->mentor?->name ?? 'Mentor',
                'issuer_name' => config('lms.certificate.issuer_name'),
                'issuer_title' => config('lms.certificate.issuer_title'),
                'eligibility' => $eligibility,
            ],
        ]);
        $certificate->save();

        if ($status === Certificate::STATUS_APPROVED && $certificate->number === null) {
            $certificate->assignNumber(Carbon::parse($issuedAt ?? now()));
            $certificate->save();
        }
    }
}

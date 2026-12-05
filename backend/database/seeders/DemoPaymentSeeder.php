<?php

namespace Database\Seeders;

use App\Models\ClassSession;
use App\Models\Course;
use App\Models\CourseModule;
use App\Models\Enrollment;
use App\Models\Institution;
use App\Models\Material;
use App\Models\Payment;
use App\Models\Role;
use App\Models\User;
use App\Services\PaymentService;
use Illuminate\Database\Seeder;

/**
 * Data contoh modul pembayaran:
 *  - katalog pelatihan/webinar yang BELUM dibeli Karyawan (agar halaman Katalog berbeda dari Pelatihan Saya),
 *  - program Lembaga Bimbingan premium yang belum dibeli Siswa,
 *  - riwayat pembayaran (lunas, menunggu, kedaluwarsa) untuk Karyawan dan Siswa demo.
 *
 * Jalankan manual SETELAH DemoUserSeeder, DemoCourseSeeder, DemoKaryawanSeeder, dan DemoInstitutionSeeder:
 *   php artisan db:seed --class=DemoPaymentSeeder
 *
 * Hanya berjalan di local/testing. Aman dijalankan berulang: order_id dan judul kursus dipakai sebagai kunci.
 * Hapus data contoh:
 *   Course::withTrashed()->whereIn('title', DemoPaymentSeeder::catalogTitles())->forceDelete();
 *   Payment::where('order_id', 'like', 'DEMO-PAY-%')->delete();
 */
class DemoPaymentSeeder extends Seeder
{
    public const KARYAWAN = 'rudi.hartono';
    public const SISWA = 'adi.saputra';

    /** @return array<int, array<string,mixed>> */
    private static function catalog(): array
    {
        return [
            ['title' => 'Data Analytics untuk Pemula', 'type' => Course::TYPE_TRAINING, 'mentor' => 'rina.kusumawati', 'price' => 250000, 'category' => 'Data', 'description' => 'Membaca data, membuat ringkasan, dan menyusun keputusan berbasis data untuk pekerjaan sehari-hari.'],
            ['title' => 'Public Speaking Profesional', 'type' => Course::TYPE_TRAINING, 'mentor' => 'intan.maharani', 'price' => 175000, 'category' => 'Soft Skill', 'description' => 'Berlatih menyampaikan ide dengan percaya diri di rapat, presentasi, dan forum publik.'],
            ['title' => 'Desain Grafis dengan Canva', 'type' => Course::TYPE_TRAINING, 'mentor' => 'bagas.prasetyo', 'price' => 200000, 'category' => 'Kreatif', 'description' => 'Membuat materi promosi dan presentasi yang rapi tanpa latar belakang desain.'],
            ['title' => 'Webinar AI untuk Produktivitas Kerja', 'type' => Course::TYPE_WEBINAR, 'mentor' => 'rina.kusumawati', 'price' => 99000, 'category' => 'Webinar', 'description' => 'Memanfaatkan asisten AI secara bertanggung jawab untuk pekerjaan harian.'],
            ['title' => 'Webinar Kesehatan Mental di Tempat Kerja', 'type' => Course::TYPE_WEBINAR, 'mentor' => 'intan.maharani', 'price' => 0, 'category' => 'Webinar', 'description' => 'Mengenali tanda kelelahan kerja dan menjaga keseimbangan hidup.'],
        ];
    }

    /** Program Lembaga premium yang belum dibeli Siswa demo. */
    private const PREMIUM_PROGRAM = ['title' => 'TOEFL Preparation Premium', 'price' => 500000, 'institution' => 'prima.edukasi'];

    /** @return array<int,string> */
    public static function catalogTitles(): array
    {
        return array_column(self::catalog(), 'title');
    }

    public function run(): void
    {
        if (! app()->environment(['local', 'testing'])) {
            $this->command?->error('DemoPaymentSeeder hanya boleh dijalankan di lingkungan local. Dibatalkan.');

            return;
        }

        $employee = $this->user(self::KARYAWAN);
        $student = $this->user(self::SISWA);
        $admin = User::query()->whereHas('roles', fn ($q) => $q->where('slug', Role::ADMIN))->oldest('id')->first();

        if ($employee === null || $student === null) {
            $this->command?->error('Akun Karyawan/Siswa demo belum ada. Jalankan `db:seed --class=DemoUserSeeder` dulu.');

            return;
        }

        $this->seedCatalog($admin);
        $premium = $this->seedPremiumProgram();

        /** @var PaymentService $payments */
        $payments = app(PaymentService::class);

        $paid = 0;
        $paid += $this->history($payments, $employee, 3);
        $paid += $this->history($payments, $student, 2);
        if ($premium !== null) {
            $paid += $this->pending($student, $premium, -2);
        }

        $this->command?->info(count(self::catalog()).' katalog + '.$paid.' riwayat pembayaran demo siap.');
    }

    /** Katalog baru: kursus aktif berharga yang belum dibeli siapa pun (kolom enrollment kosong). */
    private function seedCatalog(?User $admin): void
    {
        foreach (self::catalog() as $index => $definition) {
            $course = Course::withTrashed()->firstOrNew(['title' => $definition['title']]);
            $course->fill([
                'type' => $definition['type'],
                'description' => $definition['description'],
                'status' => Course::STATUS_ACTIVE,
                'category' => $definition['category'],
            ]);
            $course->price = $definition['price'];
            $course->discount_price = null;
            $course->mentor_id = $this->user($definition['mentor'])?->id;
            $course->created_by ??= $admin?->id;
            $course->deleted_at = null;
            $course->save();

            foreach (['Pengantar', 'Praktik'] as $position => $moduleTitle) {
                $module = CourseModule::withTrashed()->firstOrNew(['course_id' => $course->id, 'title' => $moduleTitle.' '.$course->title]);
                $module->position = $position + 1;
                $module->deleted_at = null;
                $module->save();

                $material = Material::withTrashed()->firstOrNew(['course_module_id' => $module->id, 'title' => 'Materi '.$moduleTitle]);
                $material->fill([
                    'type' => Material::TYPE_VIDEO,
                    'external_url' => 'https://contoh.demo.test/katalog/'.str($course->title)->slug().'-'.($position + 1),
                    'duration_minutes' => 30 + $position * 15,
                    'xp_points' => 0,
                    'position' => 1,
                ]);
                $material->deleted_at = null;
                $material->save();
            }

            if ($course->type === Course::TYPE_WEBINAR) {
                $session = ClassSession::withTrashed()->firstOrNew(['course_id' => $course->id, 'title' => 'Sesi '.$course->title]);
                $session->fill([
                    'description' => 'Sesi daring bersama narasumber.',
                    'starts_at' => now()->addDays(10 + $index)->setTime(19, 0),
                    'ends_at' => now()->addDays(10 + $index)->setTime(20, 30),
                    'mode' => ClassSession::MODE_ONLINE,
                    'meeting_url' => DemoCourseSeeder::DEMO_MEETING_URL,
                    'status' => ClassSession::STATUS_SCHEDULED,
                ]);
                $session->deleted_at = null;
                $session->save();
            }
        }
    }

    /** Program Lembaga premium tanpa peserta, agar tombol "Beli" di tab Lembaga Bimbingan punya contoh. */
    private function seedPremiumProgram(): ?Course
    {
        $owner = $this->user(self::PREMIUM_PROGRAM['institution']);
        if ($owner === null || ! Institution::query()->where('user_id', $owner->id)->exists()) {
            return null;
        }

        $course = Course::withTrashed()->firstOrNew(['title' => self::PREMIUM_PROGRAM['title']]);
        $course->fill([
            'type' => Course::TYPE_INSTITUTION,
            'description' => 'Program intensif persiapan TOEFL bersama pengajar Lembaga Prima Edukasi.',
            'status' => Course::STATUS_ACTIVE,
            'category' => 'akademik',
        ]);
        $course->price = self::PREMIUM_PROGRAM['price'];
        $course->discount_price = null;
        $course->mentor_id = null;
        $course->created_by = $owner->id;
        $course->deleted_at = null;
        $course->save();

        foreach (['Listening & Structure', 'Reading & Writing'] as $position => $moduleTitle) {
            $module = CourseModule::withTrashed()->firstOrNew(['course_id' => $course->id, 'title' => $moduleTitle]);
            $module->position = $position + 1;
            $module->deleted_at = null;
            $module->save();

            $material = Material::withTrashed()->firstOrNew(['course_module_id' => $module->id, 'title' => 'Modul '.$moduleTitle]);
            $material->fill([
                'type' => Material::TYPE_LINK,
                'external_url' => 'https://contoh.demo.test/premium/'.str($moduleTitle)->slug(),
                'position' => 1,
                'xp_points' => 0,
            ]);
            $material->deleted_at = null;
            $material->save();
        }

        return $course;
    }

    /**
     * Riwayat lunas dari kursus yang memang sudah diikuti pengguna (enrollment aktif).
     * Lunas lewat PaymentService agar buku besar `transactions` dan bagi hasil ikut terisi.
     */
    private function history(PaymentService $payments, User $buyer, int $limit): int
    {
        $courses = Course::query()
            ->whereIn('id', Enrollment::query()
                ->where('user_id', $buyer->id)
                ->where('status', Enrollment::STATUS_ACTIVE)
                ->pluck('course_id'))
            ->whereIn('type', $buyer->hasRole(Role::SISWA)
                ? [Course::TYPE_INSTITUTION]
                : [Course::TYPE_TRAINING, Course::TYPE_WEBINAR])
            ->where('price', '>', 0)
            ->orderBy('id')
            ->limit($limit)
            ->get();

        $created = 0;
        foreach ($courses->values() as $index => $course) {
            $orderId = 'DEMO-PAY-'.$buyer->id.'-'.$course->id;
            $payment = Payment::query()->firstOrNew(['order_id' => $orderId]);
            if ($payment->exists && $payment->isPaid()) {
                continue;
            }

            $payment->fill([
                'amount' => $course->effectivePrice(),
                'status' => Payment::STATUS_PENDING,
                'payment_type' => ['qris', 'bank_transfer', 'gopay'][$index % 3],
            ]);
            $payment->user_id = $buyer->id;
            $payment->course_id = $course->id;
            $payment->institution_id = $course->isInstitutionProgram()
                ? Institution::query()->where('user_id', $course->created_by)->value('id')
                : null;
            $payment->save();

            $payments->settle($payment, ['demo' => true], $payment->payment_type, false);
            $created++;
        }

        return $created;
    }

    /** Tagihan yang belum dibayar (contoh tombol "Lanjutkan pembayaran" di halaman Pembayaran). */
    private function pending(User $buyer, Course $course, int $daysAgo): int
    {
        $orderId = 'DEMO-PAY-PENDING-'.$buyer->id.'-'.$course->id;
        if (Payment::query()->where('order_id', $orderId)->exists()) {
            return 0;
        }

        $payment = new Payment([
            'order_id' => $orderId,
            'amount' => $course->effectivePrice(),
            'status' => Payment::STATUS_PENDING,
            'expires_at' => now()->addDay(),
        ]);
        $payment->user_id = $buyer->id;
        $payment->course_id = $course->id;
        $payment->institution_id = $course->isInstitutionProgram()
            ? Institution::query()->where('user_id', $course->created_by)->value('id')
            : null;
        $payment->created_at = now()->subDays(abs($daysAgo));
        $payment->save();

        return 1;
    }

    private function user(string $local): ?User
    {
        return User::query()->where('email', $local.'@'.DemoUserSeeder::DOMAIN)->first();
    }
}

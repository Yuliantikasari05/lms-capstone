<?php

return [
    // Dibaca dari .env hanya oleh AdminSeeder. Jangan commit nilai asli.
    'admin' => [
        'name' => env('ADMIN_NAME', 'Administrator'),
        'email' => env('ADMIN_EMAIL'),
        'password' => env('ADMIN_PASSWORD'),
    ],

    // Dibaca hanya oleh DemoUserSeeder (khusus lingkungan local). Kosong = dibuat acak lalu ditampilkan sekali.
    'demo_password' => env('DEMO_USER_PASSWORD'),

    // Sertifikat Karyawan (blueprint bagian C). Syarat nilai dan kehadiran minimum, serta nama
    // penanda tangan pada berkas PDF. Batas ini berlaku untuk semua pelatihan/webinar.
    'certificate' => [
        'min_score' => (int) env('LMS_CERTIFICATE_MIN_SCORE', 70),
        'min_attendance' => (int) env('LMS_CERTIFICATE_MIN_ATTENDANCE', 75),
        'issuer_name' => env('LMS_CERTIFICATE_ISSUER', 'Fulan bin Fulan'),
        'issuer_title' => env('LMS_CERTIFICATE_ISSUER_TITLE', 'LMS Maxy Academy'),
    ],

    // File materi kursus. Disk privat (bukan URL publik); unduhan lewat endpoint berizin.
    'uploads' => [
        'disk' => env('LMS_UPLOAD_DISK', 'local'),
        // Batas ukuran per file dalam KB (51200 = 50 MB). Server (php.ini, Nginx, Cloudflare) harus mengizinkan ukuran ini.
        'max_kb' => (int) env('LMS_UPLOAD_MAX_KB', 51200),
    ],
];

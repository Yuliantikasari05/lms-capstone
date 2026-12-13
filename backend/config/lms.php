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

    // Payment gateway Midtrans (Snap). Kunci sandbox/produksi hanya dari .env, jangan pernah ditulis di kode.
    // Sejak 28 Okt 2026 Midtrans memisahkan dua kunci:
    //  - server_key     : dibuat lewat "Generate server key" (hanya tampil sekali), dipakai memanggil API Snap.
    //  - signature_key  : "Signature Secret Key", dipakai memverifikasi signature_key pada notifikasi.
    // Tanpa server_key, pembayaran berjalan dalam mode simulasi HANYA di local/testing.
    'midtrans' => [
        'server_key' => env('MIDTRANS_SERVER_KEY'),
        'signature_key' => env('MIDTRANS_SIGNATURE_KEY'),
        'client_key' => env('MIDTRANS_CLIENT_KEY'),
        'is_production' => filter_var(env('MIDTRANS_IS_PRODUCTION', false), FILTER_VALIDATE_BOOLEAN),
        // Opsional: berkas CA untuk verifikasi TLS. Diperlukan bila PHP tidak punya curl.cainfo
        // (umum pada instalasi Windows/XAMPP). Path relatif dihitung dari folder backend.
        'ca_bundle' => env('MIDTRANS_CA_BUNDLE'),
    ],

    // File materi kursus. Disk privat (bukan URL publik); unduhan lewat endpoint berizin.
    'uploads' => [
        'disk' => env('LMS_UPLOAD_DISK', 'local'),
        // Batas ukuran per file dalam KB (51200 = 50 MB). Server (php.ini, Nginx, Cloudflare) harus mengizinkan ukuran ini.
        'max_kb' => (int) env('LMS_UPLOAD_MAX_KB', 51200),
    ],
];

# API Karyawan: Pelatihan, Webinar, Laporan, dan Sertifikasi

Semua endpoint memerlukan login (`auth:sanctum`), akun aktif, dan password yang sudah diganti.
Selain role `karyawan`, setiap endpoint memeriksa izin dari matriks **Pengaturan > Role & Akses**
dan memastikan data yang dikembalikan hanya milik akun yang login.

| Kebutuhan | Izin |
| --- | --- |
| Melihat katalog, detail, ringkasan | `karyawan.learning.view` |
| Membeli pelatihan/webinar | `payments.checkout`, `payments.self` (modul pembayaran) |
| Menandai materi selesai, mencatat waktu belajar | `karyawan.learning.progress` |
| Mencatat kehadiran sesi | `karyawan.sessions.join` |
| Tugas & evaluasi | `karyawan.assignments.submit` |
| Laporan aktivitas | `karyawan.reports.view` |
| Sertifikat (daftar, ajukan, unduh) | `karyawan.certificates.request` |
| Review sertifikat (Admin) | `certificates.review` |

## Katalog dan pembelian

```http
GET  /api/v1/karyawan/catalog?type=training|webinar
GET  /api/v1/karyawan/courses
GET  /api/v1/karyawan/courses/{course}
```

- Katalog hanya berisi kursus jenis `training` dan `webinar` yang aktif.
- Pembelian memakai modul pembayaran (`POST /api/v1/payments/courses/{course}`, Midtrans Snap); tidak
  ada endpoint yang membuka materi tanpa pembayaran. Enrollment sumber `purchase` dibuat otomatis
  saat pembayaran lunas. Detail: `docs/api-pembayaran.md`.
- Detail menyembunyikan tautan materi sebelum kursus dibeli.
- Setiap materi pada detail membawa `rating`: `average`, `count` (semua peserta), `mine`, `my_comment` (milik sendiri; `null` bila belum membeli).

## Progres, sesi, dan tugas

```http
POST /api/v1/karyawan/materials/{material}/complete
PUT  /api/v1/karyawan/materials/{material}/rating      body: { "rating": 1-5, "comment": "opsional, maks. 500" }
POST /api/v1/karyawan/materials/{material}/study       body: { "minutes": 15 }
POST /api/v1/karyawan/sessions/{session}/join
GET  /api/v1/karyawan/assignments
GET  /api/v1/karyawan/assignments/{assignment}
POST /api/v1/karyawan/assignments/{assignment}/submissions
```

Aturan tugas/evaluasi sama dengan Siswa (memakai controller yang sama). XP hanya diberikan pada
kursus yang mengizinkan XP; pelatihan dan webinar tidak memberi XP.

## Ringkasan dan laporan

```http
GET /api/v1/karyawan/summary
GET /api/v1/karyawan/report?month=YYYY-MM
```

`summary` mengisi Dashboard (target mingguan, pelatihan aktif, tugas terdekat, penyelesaian kursus,
webinar mendatang, materi terbaru). `report` mengisi Laporan Aktivitas: total jam per bulan, pelatihan
selesai, webinar diikuti, rata-rata nilai, serta performa per pelatihan.

## Sertifikat

```http
GET  /api/v1/karyawan/certificates
GET  /api/v1/karyawan/certificates/{certificate}
POST /api/v1/karyawan/certificates                    body: { "course_id": 25 }
POST /api/v1/karyawan/certificates/{certificate}/resubmit
GET  /api/v1/karyawan/certificates/{certificate}/download
```

Alur:

1. Karyawan menyelesaikan pelatihan/webinar.
2. Karyawan mengajukan sertifikat. Sistem menyalin syarat saat pengajuan ke `certificates.data`
   (nilai, kehadiran, materi, evaluasi) agar keputusan Admin dapat diaudit.
3. Admin membuka **Sertifikat** di laman Admin dan memutuskan:
   - **Setujui**: nomor terbit otomatis `NO. {id}/LMS/CA-{course_id}/{tahun}`, Karyawan dapat
     mengunduh PDF.
   - **Tolak**: alasan wajib diisi dan ditampilkan ke Karyawan. Pengajuan ulang diizinkan bila syarat
     sudah terpenuhi.
4. Satu baris `certificates` per (user, course). Pengajuan ganda ditolak.

Syarat global ada di `config/lms.php`:

```php
'certificate' => [
    'min_score' => 70,
    'min_attendance' => 75,
    'issuer_name' => 'Fulan bin Fulan',
    'issuer_title' => 'LMS Maxy Academy',
],
```

Sertifikat hanya dapat diajukan setelah peserta benar-benar mengikuti pelatihan: **seluruh materi
selesai**, seluruh evaluasi dinilai dengan rata-rata minimal, dan kehadiran sesi lampau memenuhi batas.
Jika pelatihan tidak punya materi, evaluasi, atau sesi, syarat terkait dianggap terpenuhi. PDF dibuat tanpa dependensi eksternal (A4 lanskap, font standar)
dan datanya disalin dari `certificates.data`.

## Review di laman Admin

```http
GET   /api/v1/admin/certificates?status=pending|approved|rejected|all&q=cari
PATCH /api/v1/admin/certificates/{certificate}
      body: { "decision": "approved" }  atau  { "decision": "rejected", "note": "..." }
```

Respons daftar menyertakan `meta.counts` untuk tab status, data pemohon, pelatihan, dan salinan
syarat. Endpoint ini hanya untuk pemegang izin `certificates.review`.

## Notifikasi balasan diskusi

Balasan baru pada topik mengirim notifikasi dalam aplikasi ke penulis topik (bukan ke pembalas
sendiri). Tautan menyesuaikan role penerima:

- Siswa: `/siswa/materials/{course_id}`
- Mentor: `/mentor/courses/{course_id}`
- Lembaga: `/lembaga/modules/{course_id}/sessions`
- Karyawan: `/karyawan/trainings/{course_id}?tab=diskusi`
- Admin: `/admin/courses/{course_id}`

## Seeder demo

```bash
php artisan db:seed --class=DemoKaryawanSeeder --force
```

Membuat 13 pelatihan/webinar (modul, sesi, evaluasi bernilai), enrollment, progres, kehadiran sesi
lampau, log belajar, serta 5 sertifikat contoh (2 disetujui, 1 menunggu review, 2 ditolak) untuk
`rudi.hartono@demo.test`. Aman dijalankan berulang; data dicocokkan lewat judul kursus.

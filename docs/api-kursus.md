# API Kursus (Tahap 2)

Kontrak API modul kursus untuk tim frontend. Semua endpoint berada di bawah `/api/v1`, memakai login cookie (Sanctum) seperti modul lain, dan hanya dapat diakses akun yang `must_change_password`-nya sudah false. Pesan error dalam bahasa Indonesia; kesalahan validasi berbentuk `422 { message, errors: { kolom: [pesan] } }`.

Istilah di desain "kurikulum" dan "kursus" dimaksudkan sama; di kode dan UI selalu **kursus**.

## Siapa boleh apa

Dua lapis, sesuai docs: **permission** (izin umum role) dan **kepemilikan** (CoursePolicy).

| Kemampuan | Permission | Admin | Mentor | Lembaga (tahap 4) |
|---|---|---|---|---|
| Lihat daftar/detail | `courses.view` | semua kursus | hanya yang diampu | hanya program miliknya |
| Buat kursus | `courses.create` | ya (menunjuk Mentor) | ya (otomatis jadi pengampu) | - |
| Ubah kursus | `courses.update` | ya | hanya miliknya | hanya miliknya |
| Hapus kursus | `courses.delete` | ya | tidak | - |
| Tetapkan/ganti Mentor | `courses.assign_mentor` | ya | tidak | - |
| Modul, materi, sesi | `content.manage` | ya | hanya miliknya | hanya miliknya |
| Lihat peserta | `courses.view` | semua kursus | hanya kursus yang diampu | - |
| Tambah/cabut peserta | `enrollments.manage` | ya | tidak | - |
| Absensi sesi | `attendance.view` (baca), `attendance.manage` (isi) | semua sesi | hanya sesi kursus yang diampu | - |

## Absensi sesi

Setiap sesi punya absensi untuk tiap peserta yang terdaftar aktif. Mentor mengisi lewat halaman
**Jadwal Bimbingan**; Admin lewat menu **Absensi** (boleh mengoreksi isian Mentor).

| Metode | Path | Izin | Keterangan |
|---|---|---|---|
| GET | `/api/v1/sessions/{session}/attendances` | `attendance.view` | Daftar peserta + status + rekap; `meta.can_manage` |
| PUT | `/api/v1/sessions/{session}/attendances` | `attendance.manage` | Body `{ records: [{ user_id, status, note }] }` |
| GET | `/api/v1/siswa/attendance` | `schedule.view` | Absensi milik Siswa sendiri |
| GET | `/api/v1/karyawan/attendance` | `karyawan.learning.view` | Absensi milik Karyawan sendiri |

Status: `hadir`, `izin`, `sakit`, `alpa`. Status `null` menghapus catatan (kembali "belum diisi").
Peserta di luar enrollment aktif ditolak `422`. Profil peserta di menu Mentor menampilkan rekap
absensi dari `GET /courses/{course}/enrollments/{learner}/progress` (field `attendance`, `attendance_summary`).

Mentor sudah memegang izin bawaannya (`courses.view`, `courses.create`, `courses.update`, `content.manage`), sehingga halaman Kursus Saya dapat memakai endpoint ini; kepemilikan tetap membatasi ke kursus yang diampu. Izin Lembaga baru diberikan saat tahap 4 dikerjakan.

Program Lembaga (`type=institution`) tampil di daftar Admin tetapi **hanya-baca**: ubah, hapus, konten, dan peserta ditolak 403 ("Program Lembaga hanya dapat diubah oleh lembaganya.").

Setiap kursus di response memuat `abilities` (`update`, `delete`, `assign_mentor`, `manage_content`, `manage_enrollments`) untuk menonaktifkan tombol. Backend tetap yang menentukan.

## Aturan bisnis

- Jenis: `academic` (Siswa, ada XP), `training` dan `webinar` (Karyawan, tanpa XP), `institution` (Program Lembaga, dibuat Lembaga). Form manajemen hanya boleh membuat tiga jenis pertama. **Jenis tidak dapat diubah.**
- Status: `draft`, `active`, `inactive`. Mengaktifkan kursus butuh Mentor; kursus aktif tidak boleh kehilangan Mentor.
- Hapus kursus = soft delete, ditolak bila masih ada peserta aktif (nonaktifkan saja).
- Mentor yang masih mengampu kursus draf/aktif tidak dapat dihapus atau diubah rolenya (`/users`).
- Peserta: Akademik hanya Siswa, Pelatihan dan Webinar hanya Karyawan. Akun harus aktif. Satu akun satu kali per kursus; pencabutan mengubah status menjadi `cancelled` (riwayat tetap), mendaftar ulang mengaktifkannya lagi.
- XP materi hanya untuk kursus akademik (0 sampai 100).
- Instruktur sesi = Mentor kursus. Tipe sesi mengikuti jenis kursus (Kelas, Pelatihan, Webinar). Waktu selesai harus setelah waktu mulai.

## Endpoint

### Kursus

| Metode | Path | Keterangan |
|---|---|---|
| GET | `/courses` | Filter: `q` (judul atau nama Mentor), `type`, `status`, `mentor_id`, `per_page` (1 sampai 100, bawaan 12). Terbaru di atas. Memuat `modules_count`, `sessions_count`, `participants_count` (peserta aktif). |
| POST | `/courses` | `type`, `title`, `description?`, `status?` (draft/active), `mentor_id?`, `price?` (hanya Pelatihan/Webinar; 0 = gratis) |
| GET | `/courses/{id}` | Detail |
| PATCH | `/courses/{id}` | `title`, `description`, `status`, `price?` (hanya Pelatihan/Webinar). `type` dan `mentor_id` ditolak. |
| PUT | `/courses/{id}/mentor` | `mentor_id` (wajib dikirim; `null` = cabut, hanya untuk kursus belum aktif) |
| DELETE | `/courses/{id}` | Soft delete |

Harga: Pelatihan dan Webinar dijual ke Karyawan dan defaultnya berbayar. `price` dalam rupiah (0 = gratis) dan dibayar lewat Midtrans. Respons kursus memuat `price`, `discount_price`, `has_price`, `is_free`, dan `price_label` (null untuk kursus Akademik). Mengubah harga hanya berlaku untuk transaksi berikutnya.

### Modul dan materi

| Metode | Path | Keterangan |
|---|---|---|
| GET | `/courses/{id}/modules` | Modul beserta materi dan tugas/asesmen yang telah ditambahkan, disetujui, serta aktif, terurut |
| POST | `/courses/{id}/modules` | `title`, `description?` |
| PATCH / DELETE | `/modules/{id}` | `title`, `description?` |
| PUT | `/courses/{id}/modules/order` | `ids`: seluruh id modul kursus dalam urutan baru |
| POST | `/modules/{id}/materials` | **multipart/form-data**. `title`, `type` (`video` `pdf` `document` `link`), `description?`, `file` atau `external_url` sesuai tipe, `duration_minutes?` (video), `xp_points?` (akademik) |
| PATCH | `/materials/{id}` | Tipe tidak dapat diubah. Bila menyertakan file baru, kirim `POST` dengan `_method=PATCH` (PHP tidak membaca multipart pada PATCH). |
| DELETE | `/materials/{id}` | Soft delete (file fisik dibersihkan perintah `lms:purge-material-files`) |
| PUT | `/modules/{id}/materials/order` | `ids` |
| GET | `/materials/{id}/file` | Unduh/tampilkan file (berizin). Path penyimpanan tidak pernah dikirim ke klien. |

Aturan file: PDF `pdf`; dokumen `doc docx ppt pptx xls xlsx txt csv`; video `mp4 webm` atau tautan; tautan hanya `http`/`https`. Ukuran maksimal dari `LMS_UPLOAD_MAX_KB` (bawaan 50 MB). Server (php.ini, Nginx, Cloudflare) harus mengizinkan ukuran yang sama.

### Sesi

| Metode | Path | Keterangan |
|---|---|---|
| GET | `/courses/{id}/sessions` | Terurut waktu mulai. Memuat `status` waktu (`upcoming` `ongoing` `finished`), `mode`/`mode_label` (`online`/`offline`), `location`, `schedule_status` (`draft` `scheduled` `cancelled`) beserta labelnya, `participants` (peserta aktif), dan `mentor_name`. |
| POST | `/courses/{id}/sessions` | `title`, `description?`, `starts_at`, `ends_at` (ISO 8601; diubah ke zona waktu aplikasi), `mode` (`online` bawaan, `offline`), `location?`, `status?` (`draft` `scheduled` `cancelled`), `meeting_url`. |
| GET / PATCH / DELETE | `/sessions/{id}` | `meeting_url` hanya muncul bagi yang berhak mengelola. |
| GET | `/sessions/{id}/meeting-link` | Tautan meeting, diambil saat diperlukan (bukan ikut di daftar) |

Aturan sesi:

- **Sesi `online` wajib punya `meeting_url`** dan hanya boleh `http`/`https`. Sesi **`offline` tidak memakai tautan**; `meeting_url` disimpan `null` dan `location` diisi tempat pertemuan.
- Mengubah sesi menjadi `offline` otomatis mengosongkan tautan lamanya.
- Membatalkan sesi (`status=cancelled`) mewajibkan `cancellation_reason` (maks. 500 karakter).
- Jam dan tautan meeting tidak pernah masuk audit log; hanya perubahan tautan yang dicatat sebagai `meeting_url_changed`.

### Peserta

| Metode | Path | Keterangan |
|---|---|---|
| GET | `/courses/{id}/enrollments` | Admin dengan `courses.view`; Mentor dengan `courses.view` hanya untuk kursus yang diampu. Tambah/cabut peserta tetap memerlukan `enrollments.manage`. Filter: `q`, `status` (`active` bawaan, `cancelled`, `all`), `per_page` |
| GET | `/courses/{id}/enrollment-candidates` | Akun yang boleh didaftarkan (role sesuai, aktif, belum terdaftar) |
| POST | `/courses/{id}/enrollments` | `user_ids` (semua-atau-tidak-sama-sekali; kesalahan per indeks `user_ids.N`) |
| DELETE | `/enrollments/{id}` | Mencabut (status `cancelled`) |

### Ringkasan dashboard Mentor

| Metode | Path | Keterangan |
|---|---|---|
| GET | `/mentor/summary` | Kursus yang diampu pengguna ini beserta jumlah modul/sesi/peserta; `students_total`, `students_active`, `new_students_this_month`, `upcoming_sessions_total`, `upcoming_sessions` (5 terdekat). Semua angka dari database. Butuh `courses.view`. |

### Forum diskusi kursus

Satu forum per kursus, terbuka untuk semua yang boleh melihat isi kursus (peserta terdaftar, Mentor pengampu, Lembaga pemilik program, Admin). Mentor hanya dapat mengubah/menghapus tulisannya sendiri; Mentor dapat menyukai dan membalas tulisan pengguna lain. Admin dan pengelola Lembaga tetap dapat memoderasi konten sesuai izin.

| Metode | Path | Keterangan |
|---|---|---|
| GET | `/courses/{id}/discussions` | Daftar topik terbaru (`per_page` 20, maks 50) beserta `replies_count`, `likes_count`, `is_liked`, `views`, `is_own`, `can_update`, `can_delete` |
| GET | `/courses/{id}/material-ratings` | Rating & komentar materi dari peserta (aturan 17 Des 2026). Hanya pengelola kursus (`CoursePolicy::view`): Admin semua kursus, Mentor kursus yang diampu, Lembaga programnya sendiri; Siswa/Karyawan 403. Berisi `summary` (`average`, `count`, `comments`, `raters`, `materials_total`, `materials_rated`, `distribution` 5→1), `materials[]` (rata-rata & jumlah per materi), dan `ratings[]` (bintang, komentar, materi, nama & role peserta, tanggal). |
| POST | `/courses/{id}/discussions` | `title` (maks 150), `body` (maks 5000) |
| GET | `/discussions/{id}` | Detail topik + seluruh balasan (termasuk `parent_reply_id`, `likes_count`, `is_liked`); menambah penghitung `views` |
| PUT | `/discussions/{id}/like` | Menyukai topik (idempoten) |
| DELETE | `/discussions/{id}/like` | Menghapus suka dari topik |
| PATCH | `/discussions/{id}` | `title`, `body` (penulis; Admin/pengelola Lembaga dapat memoderasi) |
| DELETE | `/discussions/{id}` | Menghapus topik dan seluruh balasannya (penulis; Admin/pengelola Lembaga dapat memoderasi) |
| POST | `/discussions/{id}/replies` | `body`; `parent_reply_id` opsional untuk membalas langsung ke balasan dalam topik yang sama |
| PUT | `/discussion-replies/{id}/like` | Menyukai balasan (idempoten) |
| DELETE | `/discussion-replies/{id}/like` | Menghapus suka dari balasan |
| PATCH | `/discussion-replies/{id}` | `body` (penulis; Admin/pengelola Lembaga dapat memoderasi) |
| DELETE | `/discussion-replies/{id}` | Penulis; Admin/pengelola Lembaga dapat memoderasi; balasan turunannya ikut terhapus |

Setiap balasan baru mengirim notifikasi kategori `discussion` kepada penulis topik atau penulis balasan induk (bukan kepada pembalas itu sendiri, dan tidak untuk akun nonaktif/dihapus). Tautannya menuju forum sesuai role penerima: `/siswa/materials/{course}`, `/mentor/courses/{course}`, `/lembaga/modules`, atau `/admin/courses`.

## Audit

Aksi yang dicatat di `/audit-logs`: `course.created`, `course.updated` (nilai sebelum/sesudah), `course.deleted`, `course.mentor_assigned`, serta aksi modul, materi, sesi, dan peserta. Kata sandi dan isi file tidak pernah dicatat.

## Yang belum ada (tahap berikutnya)

Progres materi, tombol "Gabung sesi" dan kehadiran peserta (Tahap 2b); Program Lembaga (Tahap 4); XP dan leaderboard (Tahap 5); sertifikat (Tahap 6). Tugas, kuis, dan ujian sudah tersedia — lihat `docs/api-tugas.md`. Forum diskusi kursus juga sudah tersedia (lihat bagian di atas).

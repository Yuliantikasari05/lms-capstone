# API Pembayaran (Midtrans)

Modul pembayaran menghubungkan Siswa (program Lembaga Bimbingan), Karyawan (pelatihan/webinar),
Mentor (peserta masuk), Lembaga (bagi hasil), dan Admin (seluruh transaksi).

## Konfigurasi (`backend/.env`)

Sejak 28 Oktober 2026 Midtrans memisahkan dua kunci pada **Dashboard → Payment**:

| Variabel | Isi | Dipakai untuk |
|---|---|---|
| `MIDTRANS_CLIENT_KEY` | Client Key (boleh publik) | snap.js di browser |
| `MIDTRANS_SERVER_KEY` | dibuat lewat **Generate server key** (nilai hanya tampil sekali) | memanggil API Snap & status |
| `MIDTRANS_SIGNATURE_KEY` | Signature Secret Key | memverifikasi `signature_key` notifikasi |
| `MIDTRANS_IS_PRODUCTION` | `false` untuk sandbox | memilih URL sandbox/produksi |
| `MIDTRANS_CA_BUNDLE` | opsional, path CA bundle | verifikasi TLS bila PHP belum punya `curl.cainfo` (umum di Windows/XAMPP) |

- **Tidak ada mode simulasi.** Bila `MIDTRANS_SERVER_KEY` kosong, checkout ditolak dengan pesan jelas
  (`422` pada field `payment`) dan tidak ada akses yang diberikan.
- Status `paid` hanya muncul setelah Midtrans menyatakan `settlement`/`capture` (webhook atau `sync`).
  Menekan tombol bayar tidak pernah melunasi tagihan secara otomatis.
- Buat Server Key baru di dashboard Midtrans sandbox; Signature Secret Key saja tidak dapat
  mengotorisasi panggilan API (Midtrans membalas `401 Unauthorized`).

## Alur

1. `POST /api/v1/payments/courses/{course}` — membuat (atau memakai ulang) tagihan `pending`,
   menghitung harga dari server, lalu membuat transaksi Snap. Respons `data.snap_token` dibuka
   dengan `snap.pay()`; `meta` berisi client key dan URL skrip.
2. Pengguna membayar di popup Snap.
3. Frontend memanggil `POST /api/v1/payments/{payment}/sync`; server membaca status langsung dari
   Midtrans lalu melunasi bila `settlement`/`capture` (tidak bergantung webhook, yang tidak dapat
   menjangkau `localhost`).
4. `POST /api/v1/payments/notification` — webhook Midtrans (tanpa login). Tanda tangan wajib sah.
   Aman dipanggil berulang: pelunasan idempoten menurut `order_id`.
5. Pelunasan: enrollment aktif (`source = purchase`), baris `transactions` dibuat, notifikasi dikirim.

## Endpoint

| Metode | Path | Izin | Keterangan |
|---|---|---|---|
| GET | `/payments` | `payments.self` | Riwayat milik sendiri + ringkasan |
| POST | `/payments/courses/{course}` | `payments.checkout` | Checkout Siswa/Karyawan |
| GET | `/payments/{payment}` | `payments.self` | Detail milik sendiri (`?sync=1` menyelaraskan) |
| POST | `/payments/{payment}/sync` | `payments.self` | Selaraskan status dengan Midtrans |
| GET | `/admin/payments` | `payments.view` | Seluruh transaksi + ringkasan bagi hasil |
| POST | `/payments/notification` | publik (signature) | Webhook Midtrans |

Aturan pembelian: **Siswa** hanya program Lembaga Bimbingan (`type = institution`),
**Karyawan** hanya pelatihan/webinar aktif. Nominal, diskon, dan status selalu ditentukan server.

## Pembagian dana

- Pembayaran masuk ke platform. Untuk program Lembaga, `InstitutionRevenueService` mencatat
  `institution_amount` dan `platform_amount` **saat transaksi** (persentase yang berlaku saat itu).
- Pencairan ke lembaga dilakukan Admin lewat menu Lembaga Bimbingan → Pencairan Dana sesuai
  jadwal internal yang disepakati; mengubah persentase tidak mengubah riwayat.

## Webhook di server

Atur URL notifikasi di dashboard Midtrans ke `https://domain-anda/api/v1/payments/notification`.
Untuk pengujian lokal gunakan tunnel (mis. ngrok) dan pastikan `APP_URL` sesuai.

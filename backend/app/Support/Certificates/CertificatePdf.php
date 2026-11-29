<?php

namespace App\Support\Certificates;

use App\Models\Certificate;

/**
 * Pembuat berkas PDF sertifikat tanpa dependensi tambahan.
 *
 * Tata letak mengikuti halaman detail sertifikat di frontend: kartu 1024 px dengan padding
 * 64 px samping / 56 px atas-bawah, judul SERTIFIKAT berfont serif, nomor, nama penerima
 * bergaris, keterangan pelatihan, lalu dua penanda tangan (kiri: penyelenggara, kanan: mentor).
 *
 * Tata letak dihitung dalam "satuan desain" (px kartu) lalu diskalakan ke satu halaman A4
 * lanskap (842 x 595 pt). Isi diambil dari salinan data saat pengajuan (`certificates.data`),
 * bukan data kursus saat ini. Font standar PDF (Helvetica/Times) dipakai agar tidak perlu
 * menyematkan berkas font; teks dikonversi ke Windows-1252 (encoding font standar).
 */
final class CertificatePdf
{
    private const PAGE_W = 842.0;
    private const PAGE_H = 595.0;
    private const PAGE_MARGIN = 20.0;

    // Kartu detail sertifikat di frontend.
    private const CARD_W = 1024.0;
    private const PAD_X = 64.0;
    private const PAD_TOP = 56.0;
    private const PAD_BOTTOM = 56.0;
    /** max-w-3xl pada paragraf. */
    private const PARAGRAPH_W = 768.0;
    private const PARAGRAPH_SIZE = 16.0;
    private const PARAGRAPH_LINE = 24.0;
    /** Batas baris agar halaman tetap terbaca bila deskripsi pelatihan sangat panjang. */
    private const PARAGRAPH_MAX_LINES = 6;
    private const ELLIPSIS = '…';

    private const BLUE = [0.145, 0.388, 0.922];
    private const GRAY = [0.294, 0.333, 0.388];
    private const MUTED = [0.42, 0.447, 0.502];
    private const INK = [0.067, 0.094, 0.153];
    private const INDIGO = [0.392, 0.396, 0.945];

    /**
     * Goresan tanda tangan dalam sintaks path PDF, digambar di sekitar titik (0,0) lalu
     * ditempatkan lewat matriks PDF. Subpath kedua memakai koordinat relatif (m) karena itu yang
     * dikenali PDF.
     */
    private const SIGNATURE_ISSUER = '-41 -5 m 24 -9 48 -6 60 3 c 9 7 -12 10 -8 18 c 3 6 22 -16 30 -24 c 5 -5 -10 -7 -18 -4 c -38 19 m 5 -9 9 -18 14 -22 c 4 6 1 18 2 26 c';
    private const SIGNATURE_MENTOR = '-34 10 m 18 -4 40 -10 56 -18 c 8 -5 -11 -12 -22 -4 c -10 8 -7 25 3 29 c 8 3 13 -9 19 -15 c 4 -4 11 -4 15 0 c -47 14 m 6 -12 13 -25 21 -33 c 3 10 1 23 3 33 c';

    /** Lebar karakter standar PDF (satuan 1/1000 em), indeks = kode Windows-1252 - 32. */
    private const WIDTHS = [
        'F1' => [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584],
        'F2' => [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584],
        'F3' => [250, 333, 408, 500, 500, 833, 778, 180, 333, 333, 500, 564, 250, 333, 250, 278, 500, 500, 500, 500, 500, 500, 500, 500, 500, 500, 278, 278, 564, 564, 564, 444, 921, 722, 667, 667, 722, 611, 556, 722, 722, 333, 389, 722, 611, 889, 722, 722, 556, 722, 667, 556, 611, 722, 722, 944, 722, 722, 611, 333, 278, 333, 469, 500, 333, 444, 500, 444, 500, 444, 333, 500, 500, 278, 278, 500, 278, 778, 500, 500, 500, 500, 333, 389, 278, 500, 500, 722, 500, 500, 444, 480, 200, 480, 541],
    ];

    /** Skala satuan desain → pt, dan jarak kiri kartu pada halaman. */
    private float $scale = 1.0;

    private float $offsetX = 0.0;

    public static function render(Certificate $certificate): string
    {
        return (new self)->build($certificate);
    }

    private function build(Certificate $certificate): string
    {
        $data = is_array($certificate->data) ? $certificate->data : [];
        $name = $this->encode((string) ($data['recipient_name'] ?? $certificate->user?->name ?? 'Peserta'));
        $title = $this->encode((string) ($data['course_title'] ?? $certificate->course?->title ?? 'Pelatihan'));
        $kind = $this->encode((string) ($data['kind'] ?? 'Pelatihan'));
        $skills = $this->encode((string) ($data['skills'] ?? 'kompetensi sesuai kebutuhan industri'));
        $mentor = $this->encode((string) ($data['mentor_name'] ?? $certificate->course?->mentor?->name ?? 'Mentor'));
        $issuer = $this->encode((string) ($data['issuer_name'] ?? config('lms.certificate.issuer_name', 'LMS Maxy Academy')));
        $issuerTitle = $this->encode((string) ($data['issuer_title'] ?? config('lms.certificate.issuer_title', 'LMS Maxy Academy')));
        // Nomor sudah memuat prefiks "NO. " (dibuat Certificate::assignNumber); jangan ditambah lagi.
        $number = $this->encode((string) ($certificate->number ?: '—'));
        $heldAt = $this->encode($this->longDate($data['held_at'] ?? null));

        $paragraph = $this->wrapParagraph([
            ['Dengan ini dinyatakan bahwa peserta telah berhasil menyelesaikan seluruh rangkaian pembelajaran dan proyek dalam '.$kind.' ', false],
            [$title.' ', true],
            ['yang diselenggarakan oleh Maxy Academy pada ', false],
            [$heldAt.'. ', true],
            ['Program ini dirancang untuk membekali peserta dengan pengetahuan dan keterampilan dalam '.$skills.'.', false],
        ]);

        // Posisi vertikal tiap blok (satuan desain, dari atas kartu), mengikuti jarak Tailwind
        // pada halaman detail: mt-3 / mt-4 / mt-6 / mt-8, text-7xl sampai text-base.
        $y = self::PAD_TOP;

        $titleTop = $y;
        $y += 72;

        $y += 12;
        $graduationTop = $y;
        $y += 32;

        $y += 12;
        $numberTop = $y;
        $y += 32;

        $y += 12;
        $introTop = $y;
        $y += 32;

        $y += 16;
        $nameTop = $y;
        $y += 72;

        $y += 16;
        $asTop = $y;
        $y += 28;

        $y += 4;
        $roleTop = $y;
        $y += 36;

        $y += 24;
        $paragraphTop = $y;
        $y += count($paragraph) * self::PARAGRAPH_LINE;

        $y += 32;
        $signatureTop = $y;
        $y += 128;

        $designHeight = $y + self::PAD_BOTTOM;

        $this->scale = min(
            (self::PAGE_W - 2 * self::PAGE_MARGIN) / self::CARD_W,
            (self::PAGE_H - 2 * self::PAGE_MARGIN) / $designHeight,
        );
        $this->offsetX = (self::PAGE_W - self::CARD_W * $this->scale) / 2;

        $content = '';

        $content .= $this->centered('SERTIFIKAT', $titleTop, 72, 72, 'F3', self::BLUE);
        $content .= $this->centered('KELULUSAN', $graduationTop, 32, 24, 'F2', self::GRAY);
        $content .= $this->centered($number, $numberTop, 32, 24, 'F1', self::MUTED);
        $content .= $this->centered('Dengan bangga diberikan kepada:', $introTop, 32, 24, 'F1', self::INK);

        $nameSize = $this->fit($name, 'F2', 60, self::CARD_W - 2 * self::PAD_X);
        $content .= $this->centered($name, $nameTop, 60, $nameSize, 'F2', self::BLUE);
        $content .= $this->rule(self::PAD_X, self::CARD_W - self::PAD_X, $nameTop + 72);

        $content .= $this->centered('sebagai', $asTop, 28, 20, 'F1', self::INK);
        $content .= $this->centered('PESERTA', $roleTop, 36, 30, 'F2', self::GRAY);

        $content .= $this->paragraph($paragraph, $paragraphTop);

        // Tanda tangan kiri (penyelenggara) dan kanan (mentor), masing-masing di tengah kolomnya.
        $leftCenter = self::PAD_X + 80;
        $rightCenter = self::CARD_W - self::PAD_X - 80;

        $content .= $this->signature(self::SIGNATURE_ISSUER, $leftCenter, $signatureTop + 32);
        $content .= $this->signature(self::SIGNATURE_MENTOR, $rightCenter, $signatureTop + 32);

        $content .= $this->centeredAt($issuer, $leftCenter, $signatureTop + 68, 28, 18, 'F2', self::INK);
        $content .= $this->centeredAt($issuerTitle, $leftCenter, $signatureTop + 104, 24, 16, 'F1', self::MUTED);
        $content .= $this->centeredAt($mentor, $rightCenter, $signatureTop + 68, 28, 18, 'F2', self::INK);
        $content .= $this->centeredAt('Mentor '.$kind, $rightCenter, $signatureTop + 104, 24, 16, 'F1', self::MUTED);

        return $this->document($content);
    }

    // ------------------------------------------------------------------ paragraf

    /**
     * @param  array<int, array{0:string,1:bool}>  $tokens
     * @return array<int, array{words: array<int, array{text:string,bold:bool,width:float,space:float}>, width: float, suffix?: string}>
     */
    private function wrapParagraph(array $tokens): array
    {
        $words = [];
        foreach ($tokens as [$text, $bold]) {
            foreach (preg_split('/\s+/', $text, -1, PREG_SPLIT_NO_EMPTY) as $word) {
                $words[] = ['text' => $word, 'bold' => $bold];
            }
        }

        $space = $this->width(' ', 'F1', self::PARAGRAPH_SIZE);
        $lines = [];
        $line = [];
        $width = 0.0;

        foreach ($words as $word) {
            $font = $word['bold'] ? 'F2' : 'F1';
            $wordWidth = $this->width($word['text'], $font, self::PARAGRAPH_SIZE);
            $gap = $line === [] ? 0.0 : $space;

            if ($line !== [] && $width + $gap + $wordWidth > self::PARAGRAPH_W) {
                $lines[] = ['words' => $line, 'width' => $width];
                $line = [];
                $width = 0.0;
                $gap = 0.0;
            }

            $line[] = $word + ['width' => $wordWidth, 'space' => $gap];
            $width += $gap + $wordWidth;
        }
        if ($line !== []) {
            $lines[] = ['words' => $line, 'width' => $width];
        }

        return $this->truncate($lines);
    }

    /**
     * Batasi jumlah baris; baris terakhir diberi elipsis agar tidak terpotong di tengah kata.
     *
     * @param  array<int, array{words: array<int, array{text:string,bold:bool,width:float,space:float}>, width: float}>  $lines
     * @return array<int, array{words: array<int, array{text:string,bold:bool,width:float,space:float}>, width: float, suffix?: string}>
     */
    private function truncate(array $lines): array
    {
        if (count($lines) <= self::PARAGRAPH_MAX_LINES) {
            return $lines;
        }

        $lines = array_slice($lines, 0, self::PARAGRAPH_MAX_LINES);
        $last = self::PARAGRAPH_MAX_LINES - 1;
        $suffix = $this->encode(' '.self::ELLIPSIS);
        $suffixWidth = $this->width($suffix, 'F1', self::PARAGRAPH_SIZE);

        while (count($lines[$last]['words']) > 1 && $lines[$last]['width'] + $suffixWidth > self::PARAGRAPH_W) {
            $removed = array_pop($lines[$last]['words']);
            $lines[$last]['width'] -= $removed['width'] + $removed['space'];
        }

        $lines[$last]['width'] += $suffixWidth;
        $lines[$last]['suffix'] = $suffix;

        return $lines;
    }

    /** Paragraf rata tengah dengan kata tebal; tiap baris dihitung ulang posisinya. */
    private function paragraph(array $lines, float $top): string
    {
        $out = '';

        foreach ($lines as $index => $line) {
            $baseline = $this->baseline($top + $index * self::PARAGRAPH_LINE, self::PARAGRAPH_LINE, self::PARAGRAPH_SIZE);
            $x = (self::CARD_W - $line['width']) / 2;

            foreach ($line['words'] as $word) {
                $x += $word['space'];
                $out .= $this->emit($word['text'], $x, $baseline, self::PARAGRAPH_SIZE, $word['bold'] ? 'F2' : 'F1', self::INK);
                $x += $word['width'];
            }

            if (isset($line['suffix'])) {
                $out .= $this->emit($line['suffix'], $x, $baseline, self::PARAGRAPH_SIZE, 'F1', self::INK);
            }
        }

        return $out;
    }

    // ------------------------------------------------------------------ gambar

    private function rule(float $designX1, float $designX2, float $designY): string
    {
        [$x1, $y] = $this->point($designX1, $designY);
        [$x2] = $this->point($designX2, $designY);

        return implode(' ', self::stroke(self::INDIGO, 1.0)).' '.self::num($x1).' '.self::num($y).' m '.self::num($x2).' '.self::num($y)." l S\n";
    }

    private function signature(string $path, float $centerX, float $centerY): string
    {
        [$x, $y] = $this->point($centerX, $centerY);
        $size = $this->scale * 1.5;

        return 'q '.implode(' ', self::stroke([0.15, 0.17, 0.22], 1.1)).' '
            .self::num($size).' 0 0 '.self::num($size).' '.self::num($x).' '.self::num($y).' cm '.$path." S Q\n";
    }

    private static function stroke(array $rgb, float $width): array
    {
        return [self::color($rgb, 'RG'), $width.' w', '1 J', '1 j'];
    }

    private static function color(array $rgb, string $operator = 'rg'): string
    {
        return implode(' ', array_map(fn ($value) => self::num($value), $rgb)).' '.$operator;
    }

    // ------------------------------------------------------------------ teks

    private function centered(string $text, float $top, float $lineHeight, float $size, string $font, array $rgb): string
    {
        return $this->centeredAt($text, self::CARD_W / 2, $top, $lineHeight, $size, $font, $rgb);
    }

    private function centeredAt(string $text, float $centerX, float $top, float $lineHeight, float $size, string $font, array $rgb): string
    {
        $x = $centerX - $this->width($text, $font, $size) / 2;

        return $this->emit($text, $x, $this->baseline($top, $lineHeight, $size), $size, $font, $rgb);
    }

    /** Garis dasar teks kira-kira di tengah kotak baris, seperti line-height di CSS. */
    private function baseline(float $top, float $lineHeight, float $size): float
    {
        return $top + ($lineHeight - $size) / 2 + $size * 0.72;
    }

    /** @return array{0:float,1:float} */
    private function point(float $x, float $y): array
    {
        return [$this->offsetX + $x * $this->scale, self::PAGE_H - self::PAGE_MARGIN - $y * $this->scale];
    }

    private function emit(string $text, float $designX, float $designY, float $size, string $font, array $rgb): string
    {
        [$x, $y] = $this->point($designX, $designY);

        return self::color($rgb)." BT /{$font} ".self::num($size * $this->scale).' Tf 1 0 0 1 '.self::num($x).' '.self::num($y)
            .' Tm ('.$this->escape($text).") Tj ET\n";
    }

    private function width(string $text, string $font, float $size): float
    {
        $table = self::WIDTHS[$font];
        $total = 0;

        foreach (str_split($text) as $char) {
            $total += $table[ord($char) - 32] ?? 556;
        }

        return $total / 1000 * $size;
    }

    private function fit(string $text, string $font, float $size, float $maxWidth): float
    {
        while ($size > 24 && $this->width($text, $font, $size) > $maxWidth) {
            $size -= 1;
        }

        return $size;
    }

    /**
     * Font standar PDF memakai Windows-1252; teks di luar itu diganti transliterasi atau "?".
     * Lebar dan pengiriman teks memakai hasil konversi ini agar tidak muncul karakter rusak.
     */
    private function encode(string $text): string
    {
        $encoded = @iconv('UTF-8', 'CP1252//TRANSLIT', $text);

        return $encoded === false ? (string) preg_replace('/[^\x20-\x7E]/', '?', $text) : $encoded;
    }

    private function escape(string $text): string
    {
        return str_replace(['\\', '(', ')', "\r", "\n"], ['\\\\', '\\(', '\\)', '', ' '], $text);
    }

    private static function num(float $value): string
    {
        return rtrim(rtrim(number_format($value, 3, '.', ''), '0'), '.');
    }

    private function longDate(?string $value): string
    {
        if (! $value) {
            return '-';
        }

        $months = [1 => 'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
        $timestamp = strtotime($value);
        if ($timestamp === false) {
            return $value;
        }

        return date('j', $timestamp).' '.$months[(int) date('n', $timestamp)].' '.date('Y', $timestamp);
    }

    // ------------------------------------------------------------------ dokumen

    private function document(string $content): string
    {
        $objects = [
            '<< /Type /Catalog /Pages 2 0 R >>',
            '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
            '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F1 4 0 R /F2 5 0 R /F3 6 0 R >> >> /Contents 7 0 R >>',
            '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
            '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
            '<< /Type /Font /Subtype /Type1 /BaseFont /Times-Roman /Encoding /WinAnsiEncoding >>',
            '<< /Length '.strlen($content)." >>\nstream\n".$content.'endstream',
        ];

        $pdf = "%PDF-1.4\n";
        $offsets = [];

        foreach ($objects as $index => $object) {
            $offsets[] = strlen($pdf);
            $pdf .= ($index + 1)." 0 obj\n".$object."\nendobj\n";
        }

        $xref = strlen($pdf);
        $pdf .= 'xref'."\n0 ".(count($objects) + 1)."\n0000000000 65535 f \n";
        foreach ($offsets as $offset) {
            $pdf .= str_pad((string) $offset, 10, '0', STR_PAD_LEFT)." 00000 n \n";
        }
        $pdf .= "trailer\n<< /Size ".(count($objects) + 1)." /Root 1 0 R >>\nstartxref\n".$xref."\n%%EOF\n";

        return $pdf;
    }
}

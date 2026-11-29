import type { KaryawanCertificate } from './api'

export type CertificateStatus = 'menunggu' | 'ditolak' | 'disetujui'

export interface Certificate {
  id: number
  status: CertificateStatus
  title: string
  description: string
  kind: 'Pelatihan' | 'Webinar'
  /** Tanggal Karyawan mengajukan sertifikat. */
  submittedAt: string
  /** Tanggal program diselenggarakan. */
  heldAt: string
  /** Lanjutan kalimat "membekali peserta dengan pengetahuan dan keterampilan dalam ...". */
  skills: string
  mentor: string
  issuer: string
  number?: string
  /** Tanggal terbit, ada setelah Admin menyetujui. */
  issuedAt?: string
  /** Alasan dari Admin, ada bila ditolak. */
  rejectedReason?: string
  /** Syarat nilai dan kehadiran terpenuhi; tombol Ajukan Ulang baru aktif bila true. */
  canResubmit?: boolean
}

const STATUS: Record<KaryawanCertificate['status'], CertificateStatus> = {
  pending: 'menunggu',
  rejected: 'ditolak',
  approved: 'disetujui',
}

/** Data API → bentuk yang dipakai halaman Sertifikat (markup tidak berubah). */
export function toCertificate(certificate: KaryawanCertificate): Certificate {
  return {
    id: certificate.id,
    status: STATUS[certificate.status],
    title: certificate.title,
    description: certificate.description ?? '',
    kind: certificate.kind,
    submittedAt: certificate.submitted_at ?? '',
    heldAt: certificate.held_at ?? certificate.issued_at ?? certificate.submitted_at ?? '',
    skills: certificate.skills ?? 'kompetensi yang relevan dengan kebutuhan industri',
    mentor: certificate.mentor ?? 'Mentor',
    issuer: certificate.issuer ?? 'LMS Maxy Academy',
    number: certificate.number ?? undefined,
    issuedAt: certificate.issued_at ?? undefined,
    rejectedReason: certificate.rejected_reason ?? undefined,
    canResubmit: certificate.can_resubmit,
  }
}

const longDate = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })

/** Contoh: "2026-10-21" → "21 Oktober 2026". */
export function formatLongDate(date: string): string {
  if (!date) return '—'

  return longDate.format(new Date(`${date.slice(0, 10)}T00:00:00`))
}

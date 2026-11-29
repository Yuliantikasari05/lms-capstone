import { api } from '../../lib/api'
import type { CertificateEligibility } from '../karyawan/api'

export type AdminCertificateStatus = 'pending' | 'approved' | 'rejected'

export interface AdminCertificate {
  id: number
  status: AdminCertificateStatus
  status_label: string
  number: string | null
  title: string
  kind: string | null
  held_at: string | null
  skills: string | null
  mentor: string | null
  user: { id: number; name: string; email: string } | null
  course: { id: number; title: string; type: string; type_label: string } | null
  eligibility: CertificateEligibility | null
  submitted_at: string | null
  reviewed_at: string | null
  issued_at: string | null
  review_note: string | null
}

export interface AdminCertificateList {
  items: AdminCertificate[]
  counts: { pending: number; approved: number; rejected: number }
}

export async function fetchAdminCertificates(
  status: AdminCertificateStatus | 'all',
  q = '',
): Promise<AdminCertificateList> {
  const response = await api.get<{ data: AdminCertificate[]; meta: { counts: AdminCertificateList['counts'] } }>('/admin/certificates', {
    params: { status, ...(q.trim() ? { q: q.trim() } : {}) },
  })

  return { items: response.data.data, counts: response.data.meta.counts }
}

export async function reviewAdminCertificate(
  id: number,
  decision: 'approved' | 'rejected',
  note?: string,
): Promise<AdminCertificate> {
  const response = await api.patch<{ data: AdminCertificate; message?: string }>(`/admin/certificates/${id}`, {
    decision,
    ...(note ? { note } : {}),
  })

  return response.data.data
}

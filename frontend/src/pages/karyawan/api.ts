import type { MaterialRatingSummary } from '../../components/MaterialRating'
import { api } from '../../lib/api'

/*
 * Penghubung halaman Karyawan ke API backend (backend/routes/api/karyawan.php).
 * Semua data berasal dari akun yang login; tidak ada id pengguna yang dikirim dari browser.
 */

export type KaryawanCourseType = 'training' | 'webinar'

export interface KaryawanSessionRef {
  id: number
  starts_at: string | null
  ends_at: string | null
}

export interface KaryawanCourseCard {
  id: number
  title: string
  description: string | null
  category: string | null
  type: KaryawanCourseType
  type_label: string
  mentor: string | null
  price: number
  price_label: string
  is_free: boolean
  modules_count: number
  /** Rata-rata semua rating materi (null bila belum ada). */
  rating: number | null
  ratings_count: number
  materials_done: number
  duration_minutes: number
  is_enrolled: boolean
  progress: number
  modules_done: number
  modules_total: number
  study_minutes_this_month: number
  certificate_status: 'pending' | 'approved' | 'rejected' | null
  next_session: KaryawanSessionRef | null
  published_at: string | null
}

export interface KaryawanMaterial {
  id: number
  title: string
  type: 'video' | 'pdf' | 'document' | 'link'
  type_label: string
  duration_minutes: number | null
  has_file: boolean
  external_url: string | null
  completed: boolean
  /** Rata-rata & jumlah rating semua peserta, plus rating milik sendiri. */
  rating?: MaterialRatingSummary
}

export interface KaryawanModule {
  id: number
  title: string
  description: string | null
  completed: boolean
  materials: KaryawanMaterial[]
}

export interface KaryawanSession {
  id: number
  title: string
  description: string | null
  starts_at: string | null
  ends_at: string | null
  mode: 'online' | 'offline'
  location: string | null
  time_status: 'upcoming' | 'ongoing' | 'finished'
  can_join: boolean
  joined: boolean
}

export interface CertificateEligibility {
  eligible: boolean
  reasons: string[]
  /** `minimum` null = tidak berlaku (webinar: cukup hadir setelah webinar selesai). */
  score: { average: number | null; minimum: number | null; met: boolean; graded: number; total: number }
  attendance: { percent: number | null; minimum: number | null; met: boolean; attended: number; total: number }
  sessions: { met: boolean; total: number; finished: number; pending: number }
  materials: { percent: number; done: number; total: number }
}

export interface KaryawanCourseDetail {
  id: number
  title: string
  description: string | null
  category: string | null
  type: KaryawanCourseType
  type_label: string
  mentor: { id: number; name: string } | null
  price: number
  price_label: string
  is_free: boolean
  is_enrolled: boolean
  rating: number | null
  ratings_count: number
  progress: number
  materials_done: number
  materials_total: number
  modules_done: number
  modules_total: number
  duration_minutes: number
  study_minutes_this_month: number
  certificate: {
    status: 'pending' | 'approved' | 'rejected' | null
    status_label: string | null
    number: string | null
    certificate_id: number | null
    eligibility: CertificateEligibility | null
  }
  modules: KaryawanModule[]
  sessions: KaryawanSession[]
}

export interface KaryawanSummary {
  active_training: {
    course_id: number
    title: string
    modules_done: number
    modules_total: number
    percent: number
  } | null
  weekly: { minutes: number; target_minutes: number; percent: number }
  tasks: {
    remaining: number
    nearest: { id: number; title: string; course_id: number; due_at: string | null }[]
  }
  completion: { done: number; running: number; not_started: number }
  upcoming_webinars: {
    id: number
    course_id: number
    title: string
    speaker: string
    starts_at: string | null
    ends_at: string | null
  }[]
  latest_materials: { id: number; title: string; type: 'word' | 'pdf' | 'video' }[]
  courses_total: number
}

export interface KaryawanReportRow {
  id: number
  title: string
  type: KaryawanCourseType
  type_label: string
  mentor: string | null
  progress: number
  modules_done: number
  modules_total: number
  tasks_done: number
  tasks_total: number
  average_score: number | null
  study_minutes: number
}

export interface KaryawanReport {
  month: string
  month_label: string
  study_minutes: number
  months: { month: string; label: string; minutes: number; hours: number }[]
  trainings: KaryawanReportRow[]
  webinars: KaryawanReportRow[]
  trainings_done: number
  trainings_total: number
  webinars_joined: number
  webinars_total: number
  assignments_done: number
  assignments_total: number
  average_score: number | null
}

export interface KaryawanCertificate {
  id: number
  status: 'pending' | 'approved' | 'rejected'
  status_label: string
  number: string | null
  course_id: number
  title: string
  description: string | null
  kind: 'Pelatihan' | 'Webinar'
  submitted_at: string | null
  issued_at: string | null
  held_at: string | null
  skills: string | null
  recipient_name: string
  mentor: string | null
  issuer: string | null
  rejected_reason: string | null
  can_resubmit: boolean
}

const unwrap = <T>(response: { data: { data: T } }): T => response.data.data

export async function fetchKaryawanSummary(): Promise<KaryawanSummary> {
  return unwrap(await api.get<{ data: KaryawanSummary }>('/karyawan/summary'))
}

export async function fetchKaryawanCatalog(type?: KaryawanCourseType): Promise<KaryawanCourseCard[]> {
  const response = await api.get<{ data: KaryawanCourseCard[] }>('/karyawan/catalog', { params: type ? { type } : undefined })
  return response.data.data
}

/** Pelatihan/webinar yang SUDAH dibeli Karyawan (halaman Pelatihan Saya dan Webinar Saya). */
export async function fetchKaryawanCourses(type?: KaryawanCourseType): Promise<KaryawanCourseCard[]> {
  const response = await api.get<{ data: KaryawanCourseCard[] }>('/karyawan/courses', { params: type ? { type } : undefined })
  return response.data.data
}

export async function fetchKaryawanCourse(courseId: string | number): Promise<KaryawanCourseDetail> {
  return unwrap(await api.get<{ data: KaryawanCourseDetail }>(`/karyawan/courses/${courseId}`))
}

export async function completeKaryawanMaterial(materialId: number): Promise<{ completed: boolean; progress: number }> {
  return unwrap(await api.post<{ data: { completed: boolean; progress: number } }>(`/karyawan/materials/${materialId}/complete`))
}

/** Rating bintang 1–5 untuk materi yang sudah selesai; mengirim ulang = mengubah. */
export async function rateKaryawanMaterial(materialId: number, rating: number, comment: string | null): Promise<MaterialRatingSummary> {
  return unwrap(await api.put<{ data: MaterialRatingSummary }>(`/karyawan/materials/${materialId}/rating`, { rating, comment }))
}

/** Sinyal waktu belajar (dipanggil sekali per menit selama materi terbuka). */
export async function recordKaryawanStudy(materialId: number): Promise<number> {
  const data = unwrap(await api.post<{ data: { minutes_today: number } }>(`/karyawan/materials/${materialId}/study`))
  return data.minutes_today
}

export async function joinKaryawanSession(sessionId: number): Promise<{ meeting_url: string | null; location: string | null; mode: string }> {
  return unwrap(await api.post<{ data: { meeting_url: string | null; location: string | null; mode: string } }>(`/karyawan/sessions/${sessionId}/join`))
}

export async function fetchKaryawanReport(month?: string): Promise<KaryawanReport> {
  return unwrap(await api.get<{ data: KaryawanReport }>('/karyawan/report', { params: month ? { month } : undefined }))
}

export async function fetchKaryawanCertificates(): Promise<KaryawanCertificate[]> {
  const response = await api.get<{ data: KaryawanCertificate[] }>('/karyawan/certificates')
  return response.data.data
}

export async function fetchKaryawanCertificate(id: string | number): Promise<KaryawanCertificate> {
  return unwrap(await api.get<{ data: KaryawanCertificate }>(`/karyawan/certificates/${id}`))
}

export async function requestKaryawanCertificate(courseId: number): Promise<KaryawanCertificate> {
  return unwrap(await api.post<{ data: KaryawanCertificate }>('/karyawan/certificates', { course_id: courseId }))
}

export async function resubmitKaryawanCertificate(id: number): Promise<KaryawanCertificate> {
  return unwrap(await api.post<{ data: KaryawanCertificate }>(`/karyawan/certificates/${id}/resubmit`))
}

/** Mengunduh PDF sertifikat (memerlukan cookie sesi, jadi lewat axios lalu dibuat tautan sementara). */
export async function downloadKaryawanCertificate(id: number, filename: string): Promise<void> {
  const response = await api.get<Blob>(`/karyawan/certificates/${id}/download`, { responseType: 'blob' })
  const url = URL.createObjectURL(response.data)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}

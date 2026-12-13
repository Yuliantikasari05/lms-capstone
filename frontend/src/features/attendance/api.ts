import { api } from '../../lib/api'

/* Absensi sesi (backend/routes/api/courses.php). Mentor pengampu dan Admin boleh mengisi. */

export type AttendanceStatus = 'hadir' | 'izin' | 'sakit' | 'alpa'

export const ATTENDANCE_STATUS_OPTIONS: { value: AttendanceStatus | ''; label: string }[] = [
  { value: '', label: 'Belum diisi' },
  { value: 'hadir', label: 'Hadir' },
  { value: 'izin', label: 'Izin' },
  { value: 'sakit', label: 'Sakit' },
  { value: 'alpa', label: 'Tidak hadir' },
]

export interface AttendanceParticipant {
  user_id: number
  name: string
  email: string
  account_status: string
  joined_at: string | null
  status: AttendanceStatus | null
  status_label: string | null
  note: string | null
  recorded_at: string | null
  recorded_by: string | null
}

export interface AttendanceSummary {
  total: number
  hadir: number
  izin: number
  sakit: number
  alpa: number
  belum: number
  marked: number
  percent: number | null
}

export interface AttendanceSessionInfo {
  id: number
  course_id: number | null
  course_title: string | null
  title: string
  starts_at: string | null
  ends_at: string | null
  schedule_status: string
  time_status: 'upcoming' | 'ongoing' | 'finished'
}

export interface AttendanceRoster {
  session: AttendanceSessionInfo
  items: AttendanceParticipant[]
  summary: AttendanceSummary
}

export interface AttendanceSaveRow {
  user_id: number
  status: AttendanceStatus | null
  note: string | null
}

export async function fetchSessionAttendance(sessionId: number): Promise<{ roster: AttendanceRoster; canManage: boolean }> {
  const response = await api.get<{ data: AttendanceRoster; meta: { can_manage: boolean } }>(
    `/sessions/${sessionId}/attendances`,
  )

  return { roster: response.data.data, canManage: response.data.meta.can_manage }
}

export async function saveSessionAttendance(sessionId: number, rows: AttendanceSaveRow[]): Promise<AttendanceRoster> {
  const response = await api.put<{ data: AttendanceRoster }>(`/sessions/${sessionId}/attendances`, { records: rows })

  return response.data.data
}

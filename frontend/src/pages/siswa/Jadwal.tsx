import { ArrowLeft, BookOpen, CalendarDays, ChevronLeft, ChevronRight, FileText, Loader2, MapPin, Target, Video, type LucideIcon } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ErrorState, Spinner } from '../../components/ui/States'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { formatDate } from '../../lib/format'
import { useApiData } from '../../lib/useApiData'
import { TASK_STATUS, subjectColor, subjectTextColor, timeFormat } from './shared'
import { apiErrorMessage } from './apiErrorMessage'
import {
  fetchStudentAttendance,
  fetchStudentSchedule,
  joinStudentSession,
  type StudentAttendanceItem,
  type StudentSchedule,
  type StudentScheduleAssignment,
  type StudentSession,
} from './studentApi'

type Filter = 'all' | 'bimbingan' | 'materi' | 'tugas'
type ScheduleType = 'bimbingan' | 'tugas' | 'materi'

interface ScheduleItem {
  id: string
  type: ScheduleType
  label: string
  title: string
  subtitle: string
  subject: string
  start: string
  end?: string
  status?: keyof typeof TASK_STATUS
  live?: boolean
  session?: StudentSession
  assignment?: StudentScheduleAssignment
  /** Sesi bimbingan yang sudah lewat (dari riwayat absensi). */
  past?: StudentAttendanceItem
}

/** Warna badge status kehadiran untuk sesi yang sudah lewat. */
const ATTENDANCE_BADGE: Record<NonNullable<StudentAttendanceItem['status']>, string> = {
  hadir: 'bg-emerald-200 text-emerald-700',
  izin: 'bg-amber-50 text-amber-700',
  sakit: 'bg-sky-50 text-sky-700',
  alpa: 'bg-red-50 text-red-700',
}
const attendanceBadge = (item: StudentAttendanceItem) => (item.status ? ATTENDANCE_BADGE[item.status] : 'bg-slate-100 text-slate-600')

const FILTERS: { key: Filter; label: string; Icon: LucideIcon; iconClass: string }[] = [
  { key: 'all', label: 'Semua', Icon: CalendarDays, iconClass: 'text-slate-700' },
  { key: 'bimbingan', label: 'Sesi Bimbingan', Icon: Video, iconClass: 'bg-emerald-100 text-emerald-600' },
  { key: 'materi', label: 'Materi', Icon: BookOpen, iconClass: 'bg-blue-50 text-blue-600' },
  { key: 'tugas', label: 'Tugas', Icon: Target, iconClass: 'bg-indigo-50 text-indigo-600' },
]

/** Ikon, warna kotak ikon, warna label, dan warna titik kalender per jenis jadwal. */
const TYPE_STYLE: Record<ScheduleType, { Icon: LucideIcon; dot: string; legend: string }> = {
  bimbingan: { Icon: Video, dot: 'bg-emerald-600', legend: 'Bimbingan' },
  tugas: { Icon: FileText, dot: 'bg-indigo-400', legend: 'Tugas' },
  materi: { Icon: BookOpen, dot: 'bg-blue-700', legend: 'Materi' },
}

function itemColors(item: ScheduleItem): { box: string; label: string } {
  if (item.type === 'bimbingan') return { box: 'bg-emerald-200 text-emerald-600', label: 'text-emerald-600' }
  if (item.type === 'materi') return { box: 'bg-blue-50 text-blue-600', label: 'text-blue-600' }
  return { box: subjectColor(item.subject), label: subjectTextColor(item.subject) }
}

/**
 * Jadwal + riwayat absensi. API jadwal hanya mengirim sesi mulai hari ini, jadi sesi yang sudah lewat
 * diambil dari riwayat absensi. Riwayat hanya pelengkap: kalau gagal dimuat, jadwal tetap tampil.
 */
async function loadSchedule() {
  const [schedule, attendance] = await Promise.all([
    fetchStudentSchedule(),
    fetchStudentAttendance().catch(() => [] as StudentAttendanceItem[]),
  ])
  return { schedule, attendance }
}

/** Response API jadwal (+ sesi lampau dari riwayat absensi) → baris jadwal yang dipakai tampilan. */
function buildItems(data: StudentSchedule, attendance: StudentAttendanceItem[]): ScheduleItem[] {
  const sessions: ScheduleItem[] = data.sessions.map((session) => ({
    id: `session-${session.id}`,
    type: 'bimbingan',
    label: 'Sesi Bimbingan',
    title: session.course_title ?? session.title,
    subtitle: session.mentor_name ?? session.title,
    subject: session.course_title ?? 'Sesi',
    start: session.starts_at,
    end: session.ends_at ?? undefined,
    live: session.can_join,
    session,
  }))

  const assignments: ScheduleItem[] = data.assignments.map((assignment) => ({
    id: `assignment-${assignment.id}`,
    type: 'tugas',
    label: assignment.kind_label,
    title: assignment.title,
    subtitle: assignment.course_title ?? '',
    subject: assignment.course_title ?? 'Tugas',
    start: assignment.due_at,
    status: assignment.submission.status,
    assignment,
  }))

  const scheduledIds = new Set(data.sessions.map((session) => session.id))
  const pastSessions: ScheduleItem[] = attendance
    .filter((item) => item.time_status === 'finished' && !scheduledIds.has(item.session_id))
    .map((item) => ({
      id: `session-${item.session_id}`,
      type: 'bimbingan',
      label: 'Sesi Bimbingan',
      title: item.course_title ?? item.title,
      subtitle: item.title,
      subject: item.course_title ?? 'Sesi',
      start: item.starts_at,
      past: item,
    }))

  return [...pastSessions, ...sessions, ...assignments]
}

const dayKey = (date: Date) => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`
const fullDateFormat = new Intl.DateTimeFormat('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
const weekdayFormat = new Intl.DateTimeFormat('id-ID', { weekday: 'long' })
const dayMonthFormat = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short' })
const monthFormat = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' })

type Selected =
  | { kind: 'session'; session: StudentSession }
  | { kind: 'assignment'; assignment: StudentScheduleAssignment }
  | { kind: 'past'; attendance: StudentAttendanceItem }
  | null

function selectionOf(item: ScheduleItem): Selected {
  if (item.session) return { kind: 'session', session: item.session }
  if (item.assignment) return { kind: 'assignment', assignment: item.assignment }
  if (item.past) return { kind: 'past', attendance: item.past }
  return null
}

export default function SiswaJadwal() {
  const [filter, setFilter] = useState<Filter>('all')
  const [selected, setSelected] = useState<Selected>(null)
  const schedule = useApiData(loadSchedule, [])

  const items = useMemo(() => (schedule.data ? buildItems(schedule.data.schedule, schedule.data.attendance) : []), [schedule.data])
  const today = new Date()
  const tomorrow = new Date(today.getFullYear(), today.getMonth(), today.getDate() + 1)
  // Tanggal yang diklik di kalender; awalnya hari ini.
  const [selectedDay, setSelectedDay] = useState(() => new Date(today.getFullYear(), today.getMonth(), today.getDate()))
  const isTodaySelected = dayKey(selectedDay) === dayKey(today)
  const visible = items.filter((item) => filter === 'all' || item.type === filter).sort((a, b) => a.start.localeCompare(b.start))
  const dayItems = visible.filter((item) => dayKey(new Date(item.start)) === dayKey(selectedDay))
  const upcomingItems = visible.filter((item) => new Date(item.start) >= tomorrow)

  return (
    <>
      <Link to="/siswa" className="inline-flex items-center gap-2 text-slate-600 hover:text-slate-900">
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Kembali ke Dashboard
      </Link>
      <h1 className="mt-4 text-5xl font-bold text-slate-900">Jadwal</h1>
      <p className="mt-2 text-slate-800">Kelola jadwal belajar dan jangan lewatkan kelasmu</p>

      {schedule.loading && !schedule.data && <Spinner label="Memuat jadwal…" />}
      {schedule.error && <ErrorState error={schedule.error} onRetry={schedule.reload} />}

      {schedule.data && (
        <div className="mt-10 grid gap-12 xl:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="min-w-0">
            <div className="flex flex-wrap gap-x-6 gap-y-3" role="group" aria-label="Filter jadwal">
              {FILTERS.map(({ key, label, Icon, iconClass }) => {
                const active = filter === key
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFilter(key)}
                    aria-pressed={active}
                    className={`flex items-center gap-3 rounded-2xl px-6 py-3 text-lg transition-colors ${
                      active ? 'bg-blue-600 font-semibold text-white shadow-sm' : 'border border-slate-200 bg-white text-slate-900 hover:border-slate-300'
                    }`}
                  >
                    <span className={`flex h-7 w-7 items-center justify-center rounded-md ${active ? 'text-white' : iconClass}`}>
                      <Icon className="h-4 w-4" aria-hidden />
                    </span>
                    {label}
                  </button>
                )
              })}
            </div>

            <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-2">
              <h2 className="flex flex-wrap gap-x-6 text-lg" aria-live="polite">
                <span className="font-semibold text-slate-900">{isTodaySelected ? 'Jadwal Hari Ini' : 'Jadwal Tanggal'}</span>
                <span className="text-blue-600">{fullDateFormat.format(selectedDay)}</span>
              </h2>
              {!isTodaySelected && (
                <button
                  type="button"
                  onClick={() => setSelectedDay(new Date(today.getFullYear(), today.getMonth(), today.getDate()))}
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700 hover:border-slate-400"
                >
                  Kembali ke hari ini
                </button>
              )}
            </div>
            <ScheduleList items={dayItems} upcoming={false} onSelect={setSelected} />

            <h2 className="mt-8 text-lg font-semibold text-slate-900">Jadwal Mendatang</h2>
            <ScheduleList items={upcomingItems} upcoming onSelect={setSelected} />
          </div>

          <Calendar today={today} items={items} selectedDay={selectedDay} onSelectDay={setSelectedDay} />
        </div>
      )}

      {selected && <ScheduleDialog selected={selected} onClose={() => setSelected(null)} onJoined={() => schedule.reload()} />}
    </>
  )
}

function ScheduleList({ items, upcoming, onSelect }: { items: ScheduleItem[]; upcoming: boolean; onSelect: (selected: Selected) => void }) {
  if (items.length === 0) {
    return <p className="mt-4 rounded-2xl border-2 border-slate-200 bg-white px-6 py-10 text-center text-slate-500">Tidak ada jadwal.</p>
  }

  return (
    <ul className="mt-4 divide-y divide-slate-200 rounded-2xl border-2 border-slate-200 bg-white px-6">
      {items.map((item) => (
        <ScheduleRow key={item.id} item={item} upcoming={upcoming} onSelect={onSelect} />
      ))}
    </ul>
  )
}

function ScheduleRow({ item, upcoming, onSelect }: { item: ScheduleItem; upcoming: boolean; onSelect: (selected: Selected) => void }) {
  const { Icon } = TYPE_STYLE[item.type]
  const colors = itemColors(item)
  const start = new Date(item.start)
  const status = item.status ? TASK_STATUS[item.status] : null

  return (
    <li
      className={`grid items-center gap-x-6 gap-y-3 py-4 ${
        upcoming ? 'grid-cols-[4.5rem_4rem_3rem_1fr] md:grid-cols-[4.5rem_4rem_3rem_1fr_10rem_7.5rem]' : 'grid-cols-[4rem_3rem_1fr] md:grid-cols-[4rem_3rem_1fr_10rem_7.5rem]'
      }`}
    >
      {upcoming ? (
        <>
          <div className="space-y-3 text-center text-lg font-semibold text-slate-900">
            <p>{weekdayFormat.format(start)}</p>
            <p>{dayMonthFormat.format(start)}</p>
          </div>
          <p className="text-center text-lg leading-tight text-slate-600">
            {timeFormat.format(start)}
            {item.end && (
              <>
                <br />-<br />
                {timeFormat.format(new Date(item.end))}
              </>
            )}
          </p>
        </>
      ) : (
        <p className="text-center text-lg text-slate-600">{timeFormat.format(start)}</p>
      )}

      <span className={`flex h-12 w-12 items-center justify-center rounded-xl ${colors.box}`}>
        <Icon className="h-6 w-6" strokeWidth={1.5} aria-hidden />
      </span>

      <div className="min-w-0">
        <p className={`text-xs ${colors.label}`}>{item.label}</p>
        <p className="text-sm font-semibold text-slate-900">{item.title}</p>
        <p className="text-xs text-slate-600">{item.subtitle}</p>
      </div>

      {status || item.live || item.past ? (
        <div className="col-start-[-2] justify-self-start md:col-start-auto md:justify-self-center">
          {status && <span className={`rounded-lg px-3 py-1.5 ${status.badge}`}>{status.label}</span>}
          {item.live && <span className="rounded-lg bg-emerald-200 px-9 py-1.5 text-lg text-emerald-600">LIVE</span>}
          {item.past && <span className={`rounded-lg px-3 py-1.5 ${attendanceBadge(item.past)}`}>{item.past.status_label}</span>}
        </div>
      ) : (
        // Materi tidak punya badge; sel kosong menjaga posisi kolom di layar lebar.
        <div className="hidden md:block" />
      )}

      <button
        type="button"
        onClick={() => onSelect(selectionOf(item))}
        className="col-start-[-2] flex w-28 items-center justify-between justify-self-start rounded-md border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 hover:border-slate-400 md:col-start-auto md:justify-self-end"
      >
        Lihat Detail
        <ChevronRight className="h-3 w-3" aria-hidden />
      </button>
    </li>
  )
}

/**
 * Kalender bulanan (Senin di kolom pertama) dengan titik warna untuk hari yang punya jadwal.
 * Setiap tanggal bisa diklik untuk melihat jadwal hari itu, termasuk yang sudah lewat.
 */
function Calendar({
  today,
  items,
  selectedDay,
  onSelectDay,
}: {
  today: Date
  items: ScheduleItem[]
  selectedDay: Date
  onSelectDay: (date: Date) => void
}) {
  const [month, setMonth] = useState(() => new Date(today.getFullYear(), today.getMonth(), 1))

  // Kalender ikut pindah ke bulan tanggal terpilih (mis. klik tanggal abu-abu bulan lain, atau "Kembali ke hari ini").
  useEffect(() => {
    setMonth(new Date(selectedDay.getFullYear(), selectedDay.getMonth(), 1))
  }, [selectedDay])

  const year = month.getFullYear()
  const monthIndex = month.getMonth()
  const leading = (month.getDay() + 6) % 7
  const daysInMonth = new Date(year, monthIndex + 1, 0).getDate()
  const cellCount = Math.ceil((leading + daysInMonth) / 7) * 7
  const cells = Array.from({ length: cellCount }, (_, index) => new Date(year, monthIndex, index - leading + 1))

  const typesByDay = new Map<string, Set<ScheduleType>>()
  for (const item of items) {
    const key = dayKey(new Date(item.start))
    typesByDay.set(key, (typesByDay.get(key) ?? new Set()).add(item.type))
  }

  return (
    <section className="h-fit rounded-2xl border-2 border-slate-200 bg-white px-4 pb-6 pt-5">
      <h2 className="flex items-center gap-3 text-xl text-slate-900">
        <CalendarDays className="h-8 w-8" strokeWidth={1.5} aria-hidden />
        Kalender
      </h2>

      <div className="mt-4 flex items-center justify-between px-2">
        <button type="button" onClick={() => setMonth(new Date(year, monthIndex - 1, 1))} className="rounded p-1 hover:bg-slate-100" aria-label="Bulan sebelumnya">
          <ChevronLeft className="h-5 w-5" strokeWidth={2.5} aria-hidden />
        </button>
        <p className="text-slate-900">{monthFormat.format(month)}</p>
        <button type="button" onClick={() => setMonth(new Date(year, monthIndex + 1, 1))} className="rounded p-1 hover:bg-slate-100" aria-label="Bulan berikutnya">
          <ChevronRight className="h-5 w-5" strokeWidth={2.5} aria-hidden />
        </button>
      </div>

      <div className="mt-5 grid grid-cols-7 gap-y-1 text-center">
        {['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((day) => (
          <span key={day} className="pb-3 text-slate-900">
            {day}
          </span>
        ))}
        {cells.map((date) => {
          const inMonth = date.getMonth() === monthIndex
          const isToday = dayKey(date) === dayKey(today)
          const isSelected = dayKey(date) === dayKey(selectedDay)
          const types = typesByDay.get(dayKey(date))
          return (
            <button
              key={date.toISOString()}
              type="button"
              onClick={() => onSelectDay(date)}
              aria-pressed={isSelected}
              aria-current={isToday ? 'date' : undefined}
              aria-label={`${fullDateFormat.format(date)}${types ? `, ada jadwal` : ''}`}
              className="group flex flex-col items-center rounded-full focus:outline-none"
            >
              <span
                className={`flex h-11 w-11 items-center justify-center rounded-full transition-colors group-focus-visible:ring-2 group-focus-visible:ring-blue-400 ${
                  isToday
                    ? 'bg-blue-600 text-white'
                    : isSelected
                      ? 'bg-blue-100 font-semibold text-blue-700 ring-2 ring-blue-600'
                      : inMonth
                        ? 'text-slate-900 group-hover:bg-slate-100'
                        : 'text-slate-300 group-hover:bg-slate-50'
                }`}
              >
                {date.getDate()}
              </span>
              <span className="-mt-1 flex h-2 gap-1">
                {types && [...types].map((type) => <span key={type} className={`h-2 w-2 rounded-full ${TYPE_STYLE[type].dot}`} />)}
              </span>
            </button>
          )
        })}
      </div>

      <div className="mt-4 flex flex-wrap justify-between gap-3 border-t border-slate-200 px-2 pt-5 text-xs text-slate-900">
        {(['bimbingan', 'tugas', 'materi'] as const).map((type) => (
          <span key={type} className="flex items-center gap-2">
            <span className={`h-2.5 w-2.5 rounded-full ${TYPE_STYLE[type].dot}`} aria-hidden />
            {TYPE_STYLE[type].legend}
          </span>
        ))}
      </div>
    </section>
  )
}

/** Detail sesi/tugas. "Gabung sesi" mencatat kehadiran lalu membuka tautan meeting (sesi online). */
function ScheduleDialog({ selected, onClose, onJoined }: { selected: NonNullable<Selected>; onClose: () => void; onJoined: () => void }) {
  const [joining, setJoining] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const session = selected.kind === 'session' ? selected.session : null
  const assignment = selected.kind === 'assignment' ? selected.assignment : null
  const past = selected.kind === 'past' ? selected.attendance : null

  const join = async () => {
    if (!session) return
    setJoining(true)
    setError(null)
    try {
      const result = await joinStudentSession(session.id)
      setNotice(result.meeting_url ? 'Kehadiran tercatat. Membuka tautan meeting…' : `Kehadiran tercatat. Lokasi: ${result.location ?? '-'}`)
      onJoined()
      if (result.meeting_url) window.open(result.meeting_url, '_blank', 'noopener')
      else if (result.location) window.open(`https://www.google.com/maps/search/${encodeURIComponent(result.location)}`, '_blank', 'noopener')
    } catch (err) {
      setError(apiErrorMessage(err))
    } finally {
      setJoining(false)
    }
  }

  return (
    <Modal
      open
      title={session ? session.title : assignment?.title ?? past?.title ?? 'Detail'}
      description={
        session ? `${session.course_title ?? ''} · ${session.mentor_name ?? ''}` : assignment ? assignment.kind_label : past?.course_title ?? undefined
      }
      onClose={onClose}
      size="md"
      footer={
        session && session.can_join ? (
          <Button onClick={join} disabled={joining}>
            {joining ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />Mencatat…</> : 'Gabung sesi'}
          </Button>
        ) : assignment ? (
          <Link to="/siswa/assignments" className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-800">
            Buka Tugas
          </Link>
        ) : (
          <Button variant="secondary" onClick={onClose}>Tutup</Button>
        )
      }
    >
      {session && (
        <div className="space-y-3 text-sm text-slate-700">
          <p className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-slate-400" aria-hidden />
            {formatDate(session.starts_at)} · {timeFormat.format(new Date(session.starts_at))}
            {session.ends_at && ` - ${timeFormat.format(new Date(session.ends_at))}`}
          </p>
          <p className="flex items-center gap-2">
            {session.mode === 'offline' ? <MapPin className="h-4 w-4 text-slate-400" aria-hidden /> : <Video className="h-4 w-4 text-slate-400" aria-hidden />}
            {session.mode === 'offline' ? session.location ?? 'Sesi tatap muka' : 'Sesi online'}
          </p>
          {session.description && <p>{session.description}</p>}
          {session.joined && <p className="text-emerald-600">Kehadiran Anda sudah tercatat.</p>}
          {!session.can_join && (
            <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
              Tombol gabung aktif 15 menit sebelum sesi dimulai sampai sesi selesai.
            </p>
          )}
        </div>
      )}

      {assignment && (
        <div className="space-y-3 text-sm text-slate-700">
          <p>Tenggat: {formatDate(assignment.due_at)} · {timeFormat.format(new Date(assignment.due_at))}</p>
          <p>Status: {TASK_STATUS[assignment.submission.status].label}</p>
          {assignment.submission.score !== null && <p>Nilai: {assignment.submission.score}</p>}
        </div>
      )}

      {past && (
        <div className="space-y-3 text-sm text-slate-700">
          <p className="flex items-center gap-2">
            <CalendarDays className="h-4 w-4 text-slate-400" aria-hidden />
            {formatDate(past.starts_at)} · {timeFormat.format(new Date(past.starts_at))}
          </p>
          <p className="flex items-center gap-2">
            Kehadiran:
            <span className={`rounded-lg px-2.5 py-1 text-xs ${attendanceBadge(past)}`}>{past.status_label}</span>
          </p>
          {past.note && <p>Catatan mentor: {past.note}</p>}
          <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">Sesi ini sudah selesai.</p>
        </div>
      )}

      {notice && <p className="mt-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700" role="status">{notice}</p>}
      {error && <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">{error}</p>}
    </Modal>
  )
}

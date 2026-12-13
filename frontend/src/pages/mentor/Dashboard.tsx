import {
  ArrowUpRight,
  BookOpen,
  CalendarDays,
  ClipboardList,
  UserPlus,
  Users,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ErrorState } from '../../components/ui/States'
import type { CourseType } from '../../features/courses/types'
import { api } from '../../lib/api'
import { useApiData } from '../../lib/useApiData'
import { courseAudience } from './courseData'

interface MentorSummaryCourse {
  id: number
  title: string
  type: CourseType
  status: string
  status_label: string
  modules_count: number
  sessions_count: number
  participants_count: number
}

interface StudentGroup {
  key: string
  label: string
  siswa: number
  karyawan: number
  total: number
}

interface WeeklyAssignmentItem {
  key: string
  label: string
  count: number
}

interface MentorSummary {
  courses_total: number
  courses_active: number
  students_total: number
  students_active: number
  new_students_this_month: number
  upcoming_sessions_total: number
  students_by_status?: StudentGroup[]
  weekly_assignments?: { total: number; items: WeeklyAssignmentItem[] }
  courses: MentorSummaryCourse[]
}

interface SummaryItem {
  label: string
  value: string
  hint: string
  Icon: LucideIcon
  color: 'blue' | 'green' | 'amber' | 'orange'
}

const EMPTY_STUDENT_GROUPS: StudentGroup[] = [
  { key: 'active', label: 'Aktif', siswa: 0, karyawan: 0, total: 0 },
  { key: 'at_risk', label: 'Berisiko', siswa: 0, karyawan: 0, total: 0 },
  { key: 'inactive', label: 'Tidak aktif', siswa: 0, karyawan: 0, total: 0 },
]

const EMPTY_WEEKLY: WeeklyAssignmentItem[] = [
  { key: 'not_submitted', label: 'Belum dikumpulkan', count: 0 },
  { key: 'pending_review', label: 'Menunggu penilaian', count: 0 },
  { key: 'graded', label: 'Sudah dinilai', count: 0 },
]

const WEEKLY_COLORS: Record<string, string> = {
  not_submitted: '#ff8985',
  pending_review: '#ffa83d',
  graded: '#36bfd2',
}

function summaryCards(summary: MentorSummary | null): SummaryItem[] {
  return [
    { label: 'Kelas aktif', value: summary ? String(summary.courses_active) : '—', hint: `${summary?.courses_total ?? 0} kelas total`, Icon: BookOpen, color: 'blue' },
    { label: 'Jumlah siswa', value: summary ? String(summary.students_total) : '—', hint: `${summary?.students_active ?? 0} siswa aktif`, Icon: Users, color: 'green' },
    { label: 'Kelas mendatang', value: summary ? String(summary.upcoming_sessions_total) : '—', hint: 'Sesi terjadwal', Icon: CalendarDays, color: 'amber' },
    { label: 'Pendaftar', value: summary ? String(summary.new_students_this_month) : '—', hint: 'Siswa baru bulan ini', Icon: UserPlus, color: 'orange' },
  ]
}

const QUICK_ACTIONS: { label: string; to: string; Icon: LucideIcon; tone: string }[] = [
  { label: 'Kelola Tugas', to: '/mentor/assignments', Icon: ClipboardList, tone: 'violet' },
  { label: 'Kelola Kurikulum', to: '/mentor/curriculum', Icon: BookOpen, tone: 'purple' },
  { label: 'Kelola Jadwal bimbingan', to: '/mentor/schedule', Icon: CalendarDays, tone: 'blue' },
]

function percentage(value: number, total: number): string {
  return `${(total > 0 ? (value / total) * 100 : 0).toFixed(1)}%`
}

function SummaryCard({ label, value, hint, Icon, color }: SummaryItem) {
  const colors = {
    blue: { icon: 'bg-blue-50 text-blue-500', bar: 'bg-blue-500' },
    green: { icon: 'bg-lime-50 text-lime-500', bar: 'bg-lime-500' },
    amber: { icon: 'bg-amber-50 text-amber-400', bar: 'bg-amber-400' },
    orange: { icon: 'bg-orange-50 text-orange-400', bar: 'bg-orange-400' },
  }

  return (
    <article className="relative overflow-hidden rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
      <div className="flex items-center gap-3">
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${colors[color].icon}`}>
          <Icon className="h-6 w-6" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-slate-700">{label}</p>
          <p className="mt-1 text-[10px] leading-4 text-slate-500">{hint}</p>
        </div>
        <strong className="text-2xl font-bold text-slate-900">{value}</strong>
      </div>
      <div className={`absolute inset-x-0 bottom-0 h-1.5 ${colors[color].bar}`} />
    </article>
  )
}

function StudentProgressChart({ groups }: { groups: StudentGroup[] }) {
  const [animated, setAnimated] = useState(false)
  const [activeBar, setActiveBar] = useState<{ group: string; audience: string; count: number } | null>(null)
  const width = 620
  const height = 220
  const plot = { left: 44, right: 12, top: 16, bottom: 34 }
  const plotHeight = height - plot.top - plot.bottom
  const total = groups.reduce((sum, group) => sum + group.total, 0)
  const max = Math.max(10, ...groups.map((group) => Math.max(group.siswa, group.karyawan)))
  const y = (value: number) => plot.top + plotHeight * (1 - value / max)
  const groupWidth = (width - plot.left - plot.right) / groups.length
  const barWidth = 62
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((ratio) => Math.round(max * ratio))

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setAnimated(true)
      return
    }

    const frame = window.requestAnimationFrame(() => setAnimated(true))
    return () => window.cancelAnimationFrame(frame)
  }, [])

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-2 flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-slate-900">Perkembangan peserta</h2>
        <div className="flex gap-4 text-[11px] text-slate-600" aria-label="Legenda grafik">
          <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm bg-violet-400" />Siswa</span>
          <span className="flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm bg-rose-300" />Karyawan</span>
        </div>
      </div>
      <div className="relative">
        {activeBar && (
          <div role="status" className="pointer-events-none absolute right-2 top-2 z-10 rounded-lg border border-slate-200 bg-white/95 px-3 py-2 text-xs shadow-md">
            <p className="font-semibold text-slate-800">{activeBar.group} · {activeBar.audience}</p>
            <p className="mt-0.5 text-slate-600">{activeBar.count} peserta ({percentage(activeBar.count, total)})</p>
          </div>
        )}
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="group" aria-label="Grafik jumlah peserta berdasarkan status aktivitas">
          {ticks.map((tick) => (
            <g key={tick}>
              <line x1={plot.left} x2={width - plot.right} y1={y(tick)} y2={y(tick)} stroke="#e8edf4" strokeDasharray={tick === 0 ? undefined : '3 3'} />
              <text x={plot.left - 10} y={y(tick) + 3} textAnchor="end" fill="#64748b" fontSize="10">{tick}</text>
            </g>
          ))}
          {groups.map((group, index) => {
            const center = plot.left + groupWidth * (index + 0.5)
            const bars = [
              { audience: 'Siswa', count: group.siswa, x: center - barWidth - 2, fill: '#9a87fa' },
              { audience: 'Karyawan', count: group.karyawan, x: center + 2, fill: '#ff9b96' },
            ]

            return (
              <g key={group.key}>
                {bars.map((bar) => (
                  <rect
                    key={bar.audience}
                    x={bar.x}
                    y={y(bar.count)}
                    width={barWidth}
                    height={Math.max(0, plotHeight * (bar.count / max))}
                    rx="2"
                    fill={bar.fill}
                    className={`mentor-chart-bar ${animated ? 'is-visible' : ''}`}
                    style={{ transitionDelay: `${index * 100}ms` }}
                    tabIndex={0}
                    role="img"
                    aria-label={`${group.label}, ${bar.audience}: ${bar.count} peserta, ${percentage(bar.count, total)}`}
                    onPointerEnter={() => setActiveBar({ group: group.label, audience: bar.audience, count: bar.count })}
                    onPointerLeave={() => setActiveBar(null)}
                    onFocus={() => setActiveBar({ group: group.label, audience: bar.audience, count: bar.count })}
                    onBlur={() => setActiveBar(null)}
                  />
                ))}
                <text x={center} y={height - 10} textAnchor="middle" fill="#64748b" fontSize="10">{group.label}</text>
              </g>
            )
          })}
        </svg>
      </div>
      {total === 0 && <p className="mt-2 text-center text-[11px] text-slate-500">Belum ada peserta terdaftar pada kursus yang Anda ampu.</p>}
    </section>
  )
}

function WeeklyProgressChart({ items, total }: { items: WeeklyAssignmentItem[]; total: number }) {
  const [animated, setAnimated] = useState(false)
  const [displayedTotal, setDisplayedTotal] = useState(0)
  const [activeStatus, setActiveStatus] = useState<WeeklyAssignmentItem | null>(null)
  const circumference = 2 * Math.PI * 58
  let offset = 0

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setAnimated(true)
      setDisplayedTotal(total)
      return
    }

    let frame = 0
    let startedAt: number | null = null

    const animateCount = (timestamp: number) => {
      if (startedAt === null) startedAt = timestamp
      const progress = Math.min((timestamp - startedAt) / 850, 1)
      const eased = 1 - (1 - progress) ** 3
      setAnimated(true)
      setDisplayedTotal(Math.round(total * eased))
      if (progress < 1) frame = window.requestAnimationFrame(animateCount)
    }

    frame = window.requestAnimationFrame(animateCount)
    return () => window.cancelAnimationFrame(frame)
  }, [total])

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="text-sm font-semibold text-slate-900">Progres mingguan</h2>
      <div className="relative mx-auto mt-3 aspect-square w-full max-w-[250px]">
        <svg viewBox="0 0 160 160" className="h-full w-full" role="group" aria-label={`Status ${total} tugas dalam minggu ini`}>
          <g transform="rotate(-90 80 80)">
            {items.map((item, index) => {
              const length = total > 0 ? (item.count / total) * circumference : 0
              const circle = (
                <circle
                  key={item.key}
                  cx="80"
                  cy="80"
                  r="58"
                  fill="none"
                  stroke={WEEKLY_COLORS[item.key] ?? '#cbd5e1'}
                  strokeWidth="28"
                  strokeDasharray={animated ? `${length} ${circumference - length}` : `0 ${circumference}`}
                  strokeDashoffset={-offset}
                  className="mentor-pie-segment"
                  style={{ transitionDelay: `${index * 150}ms` }}
                  tabIndex={0}
                  role="img"
                  aria-label={`${item.label}: ${item.count} tugas, ${percentage(item.count, total)}`}
                  onPointerEnter={() => setActiveStatus(item)}
                  onPointerLeave={() => setActiveStatus(null)}
                  onFocus={() => setActiveStatus(item)}
                  onBlur={() => setActiveStatus(null)}
                />
              )
              offset += length
              return circle
            })}
          </g>
        </svg>
        <div aria-live="polite" className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          {activeStatus ? (
            <>
              <span className="max-w-[7rem] text-[10px] font-medium leading-tight text-slate-600">{activeStatus.label}</span>
              <strong className="mt-0.5 text-xl font-bold text-slate-900">{percentage(activeStatus.count, total)}</strong>
              <span className="text-[9px] text-slate-500">{activeStatus.count} dari {total} tugas</span>
            </>
          ) : (
            <>
              <strong className="text-xl font-bold text-slate-900">{displayedTotal}</strong>
              <span className="text-[9px] text-slate-500">TUGAS MINGGU INI</span>
            </>
          )}
        </div>
      </div>
      <ul className="mt-3 space-y-3">
        {items.map((item) => (
          <li key={item.key}>
            <div className="mb-1 flex items-center justify-between gap-2 text-[10px]">
              <span className="text-slate-700">{item.label}</span>
              <span className="shrink-0 text-slate-500">{item.count}/{total} · {percentage(item.count, total)}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label={item.label} aria-valuenow={item.count} aria-valuemin={0} aria-valuemax={Math.max(total, 1)}>
              <div className="h-full rounded-full" style={{ width: `${total > 0 ? (item.count / total) * 100 : 0}%`, backgroundColor: WEEKLY_COLORS[item.key] ?? '#cbd5e1' }} />
            </div>
          </li>
        ))}
      </ul>
      {total === 0 && <p className="mt-2 text-center text-[11px] text-slate-500">Belum ada tugas pada minggu ini.</p>}
    </section>
  )
}

function QuickActions() {
  const toneClasses = {
    violet: 'bg-indigo-50 text-indigo-500',
    purple: 'bg-purple-50 text-purple-600',
    blue: 'bg-blue-50 text-blue-600',
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <h2 className="mb-3 text-sm font-semibold text-slate-900">Aksi cepat</h2>
      <div className="grid gap-3 sm:grid-cols-3">
        {QUICK_ACTIONS.map(({ label, to, Icon, tone }) => (
          <Link key={to} to={to} className={`flex min-h-14 items-center gap-3 rounded-xl px-4 py-3 text-xs font-medium transition hover:ring-2 hover:ring-brand-100 ${toneClasses[tone as keyof typeof toneClasses]}`}>
            <Icon className="h-5 w-5 shrink-0" aria-hidden />
            <span>{label}</span>
            <ArrowUpRight className="ml-auto h-4 w-4 shrink-0 opacity-60" aria-hidden />
          </Link>
        ))}
      </div>
    </section>
  )
}

function MyCourses({ courses }: { courses: MentorSummaryCourse[] }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-sm font-semibold text-slate-900">Kursus saya</h2>
        <Link to="/mentor/courses" className="text-xs font-medium text-brand-700 hover:underline">Lihat semua</Link>
      </div>
      <ul className="space-y-2">
        {courses.slice(0, 3).map((course) => (
          <li key={course.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2.5">
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-slate-800">{course.title}</p>
              <p className="mt-1 text-[10px] text-slate-500">{course.modules_count} modul <span className="mx-1">·</span>{course.sessions_count} sesi</p>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <span className={`rounded-full px-2.5 py-1 text-[10px] font-medium ${
                course.status === 'active' ? 'bg-emerald-50 text-emerald-700' : course.status === 'draft' ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-600'
              }`}>{course.status_label ?? (course.status === 'active' ? 'Aktif' : course.status === 'draft' ? 'Draft' : 'Nonaktif')}</span>
              <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-[10px] font-medium text-indigo-600">{course.participants_count} {courseAudience(course.type)}</span>
            </div>
          </li>
        ))}
        {courses.length === 0 && <li className="rounded-lg bg-slate-50 px-3 py-2.5 text-[10px] text-slate-500">Belum ada kursus yang diampu.</li>}
      </ul>
    </section>
  )
}

export default function MentorDashboard() {
  const summary = useApiData<MentorSummary>(
    async () => (await api.get<{ data: MentorSummary }>('/mentor/summary')).data.data,
    [],
  )

  const groups = summary.data?.students_by_status ?? EMPTY_STUDENT_GROUPS
  const weekly = summary.data?.weekly_assignments ?? { total: 0, items: EMPTY_WEEKLY }

  return (
    <div className="space-y-5">
      {summary.error && <ErrorState error={summary.error} onRetry={summary.reload} />}
      <section aria-label="Ringkasan Mentor" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {summaryCards(summary.data).map((item) => <SummaryCard key={item.label} {...item} />)}
      </section>

      <div className="grid items-start gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <StudentProgressChart groups={groups} />
          <QuickActions />
          <MyCourses courses={summary.data?.courses ?? []} />
        </div>
        <WeeklyProgressChart items={weekly.items} total={weekly.total} />
      </div>
    </div>
  )
}

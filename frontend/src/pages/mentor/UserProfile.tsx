import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  Clock3,
  FileText,
  Search,
  Star,
} from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { EmptyState, ErrorState, Spinner } from '../../components/ui/States'
import { useApiData } from '../../lib/useApiData'
import {
  fetchMentorLearnerProfile,
  type LearnerAssignmentReport,
  type LearnerAssignmentStatus,
  type LearnerCourseReport,
  type MentorLearnerProfile,
} from './mentorUsersApi'

const ASSIGNMENT_STATUS: Record<LearnerAssignmentStatus, { label: string; color: string }> = {
  not_started: { label: 'Belum dikerjakan', color: '#94a3b8' },
  pending_review: { label: 'Menunggu penilaian', color: '#f59e0b' },
  completed: { label: 'Sudah selesai', color: '#22c55e' },
  late: { label: 'Terlambat', color: '#f43f5e' },
}

const STATUS_STYLES: Record<LearnerAssignmentStatus, string> = {
  not_started: 'bg-slate-100 text-slate-600',
  pending_review: 'bg-amber-50 text-amber-700',
  completed: 'bg-green-50 text-green-700',
  late: 'bg-rose-50 text-rose-600',
}

const CATEGORY_ORDER: LearnerAssignmentStatus[] = ['not_started', 'pending_review', 'completed', 'late']

function initials(name: string): string {
  return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('')
}

function formatDate(value: string | null): string {
  if (!value) return '—'
  return new Date(value).toLocaleString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

function countStatuses(courses: LearnerCourseReport[]) {
  const counts: Record<LearnerAssignmentStatus, number> = {
    not_started: 0,
    pending_review: 0,
    completed: 0,
    late: 0,
  }
  for (const assignment of courses.flatMap((course) => course.assignments)) {
    counts[assignment.status] += 1
  }
  return counts
}

export default function MentorUserProfile() {
  const { userId } = useParams<{ userId: string }>()
  const numericUserId = Number(userId)
  const profileState = useApiData(
    () => fetchMentorLearnerProfile(numericUserId),
    [numericUserId],
  )
  const [activeTab, setActiveTab] = useState<'summary' | 'report'>('summary')

  if (profileState.error) {
    return (
      <div className="space-y-4">
        <BackLink />
        <section className="rounded-xl border border-slate-200 bg-white">
          <ErrorState error={profileState.error} onRetry={profileState.reload} />
        </section>
      </div>
    )
  }

  if (profileState.loading && !profileState.data) {
    return (
      <div className="space-y-4">
        <BackLink />
        <section className="rounded-xl border border-slate-200 bg-white">
          <Spinner label="Memuat profil peserta..." />
        </section>
      </div>
    )
  }

  const profile = profileState.data
  if (!profile) {
    return (
      <div className="space-y-4">
        <BackLink />
        <EmptyState title="Peserta tidak ditemukan" description="Peserta tidak terdaftar pada kursus yang Anda ampu." />
      </div>
    )
  }

  const learner = profile.learner
  const assignments = profile.courses.flatMap((course) => course.assignments)
  const counts = countStatuses(profile.courses)
  const gradedAssignments = assignments.filter((assignment) => assignment.score !== null)
  const averageScore = gradedAssignments.length
    ? Math.round(gradedAssignments.reduce((sum, assignment) => sum + (assignment.score ?? 0), 0) / gradedAssignments.length)
    : null
  const submittedCount = assignments.filter((assignment) => assignment.submittedAt !== null).length
  const profileLabel = learner.audience === 'Siswa' ? 'Profil siswa' : 'Profil karyawan'
  const attendanceRows = profile.courses.flatMap((course) => course.attendance)
  const presentSessions = attendanceRows.filter((row) => row.status === 'hadir').length
  const markedSessions = attendanceRows.filter((row) => row.status !== null).length
  const attendancePercent = markedSessions > 0 ? Math.round(presentSessions / markedSessions * 100) : null

  return (
    <div className="space-y-5">
      <BackLink />
      <h1 className="text-xl font-bold text-slate-900">{profileLabel}</h1>

      <section className="flex flex-col gap-5 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex min-w-0 items-center gap-4">
          <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-blue-100 to-indigo-200 text-lg font-bold text-blue-800" aria-hidden="true">
            {initials(learner.name)}
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-semibold text-slate-900">{learner.name}</h2>
              <span className={`rounded-full px-3 py-1 text-[10px] font-medium ${
                learner.accountStatus === 'active' ? 'bg-green-50 text-green-700' : 'bg-slate-100 text-slate-600'
              }`}>
                {learner.accountStatus === 'active' ? 'Aktif' : learner.accountStatus === 'suspended' ? 'Ditangguhkan' : 'Nonaktif'}
              </span>
            </div>
            <p className="mt-1 truncate text-sm text-slate-500">{learner.email}</p>
            <p className="mt-1 text-xs text-slate-400">{learner.audience}</p>
          </div>
        </div>
        <div className="flex gap-3 sm:shrink-0">
          <ProfileMetric icon={BookOpen} value={profile.courses.length} label="Kelas diikuti" />
          <ProfileMetric icon={FileText} value={assignments.length} label="Tugas/asesmen" />
        </div>
      </section>

      <nav aria-label="Tab profil peserta" className="flex gap-6 border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab('summary')}
          aria-current={activeTab === 'summary' ? 'page' : undefined}
          className={`border-b-2 px-1 py-3 text-sm font-semibold ${activeTab === 'summary' ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
        >
          Ringkasan
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('report')}
          aria-current={activeTab === 'report' ? 'page' : undefined}
          className={`border-b-2 px-1 py-3 text-sm font-semibold ${activeTab === 'report' ? 'border-brand-600 text-brand-700' : 'border-transparent text-slate-500 hover:text-slate-800'}`}
        >
          Laporan belajar
        </button>
      </nav>

      {activeTab === 'summary' ? (
        <div className="grid gap-4 lg:grid-cols-2">
          <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
            <h2 className="text-sm font-semibold text-slate-900">Tentang peserta</h2>
            <dl className="mt-4 space-y-3 text-xs sm:text-sm">
              <ProfileField label="Nama lengkap" value={learner.name} />
              <ProfileField label="Email" value={learner.email} />
              <ProfileField label="Kategori" value={learner.audience} />
              <ProfileField label="Status akun" value={learner.accountStatus === 'active' ? 'Aktif' : learner.accountStatus === 'suspended' ? 'Ditangguhkan' : 'Nonaktif'} />
              <ProfileField label="Kelas diikuti" value={profile.courses.map((course) => course.title).join(', ') || 'Belum ada kelas'} />
            </dl>
          </section>
          <AssignmentPieChart counts={counts} total={assignments.length} />
          <section className="lg:col-span-2">
            <CourseLearningProgressList courses={profile.courses} />
          </section>
          <section className="lg:col-span-2">
            <CourseAttendanceList courses={profile.courses} />
          </section>
          <section className="lg:col-span-2">
            <CourseAssignmentList courses={profile.courses} />
          </section>
        </div>
      ) : (
        <LearnerReport
          profile={profile}
          averageScore={averageScore}
          submittedCount={submittedCount}
          totalAssignments={assignments.length}
          attendancePercent={attendancePercent}
          presentSessions={presentSessions}
          markedSessions={markedSessions}
        />
      )}
      <p className="text-center text-[11px] text-slate-400">Progres materi dihitung dari status penyelesaian peserta, tugas dihitung selesai setelah dikumpulkan, dan kehadiran berasal dari absensi sesi yang diisi Mentor atau Admin.</p>
    </div>
  )
}

function BackLink() {
  return (
    <Link to="/mentor/users" className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-brand-700">
      <ArrowLeft className="h-4 w-4" aria-hidden />Kembali
    </Link>
  )
}

function AssignmentPieChart({
  counts,
  total,
}: {
  counts: Record<LearnerAssignmentStatus, number>
  total: number
}) {
  const [activeStatus, setActiveStatus] = useState<LearnerAssignmentStatus | null>(null)
  const slices = CATEGORY_ORDER.map((status) => ({
    status,
    ...ASSIGNMENT_STATUS[status],
    value: counts[status],
  })).filter((slice) => slice.value > 0)
  let offset = 0
  const paths = slices.map((slice) => {
    const start = offset
    const end = offset + slice.value / total * 360
    offset = end
    return { ...slice, start, end, percent: Math.round(slice.value / total * 100) }
  })

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <h2 className="text-sm font-semibold text-slate-900">Status tugas dan asesmen</h2>
      <p className="mt-1 text-xs text-slate-500">Ringkasan dari tugas, kuis, dan ujian aktif yang ditambahkan ke modul.</p>
      <div className="mt-5 flex flex-col items-center justify-center gap-5 sm:flex-row sm:justify-around">
        <ul className="w-full space-y-2 sm:w-auto">
          {CATEGORY_ORDER.map((status) => (
            <li key={status}>
              <button
                type="button"
                onMouseEnter={() => setActiveStatus(status)}
                onMouseLeave={() => setActiveStatus(null)}
                onFocus={() => setActiveStatus(status)}
                onBlur={() => setActiveStatus(null)}
                className="flex w-full items-center gap-2 rounded-md px-1 py-1 text-left text-xs text-slate-600 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand-500"
              >
                <span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: ASSIGNMENT_STATUS[status].color }} aria-hidden="true" />
                <span className="flex-1">{ASSIGNMENT_STATUS[status].label}</span>
                <span className="font-semibold text-slate-800">{counts[status]}</span>
              </button>
            </li>
          ))}
        </ul>
        <div className="relative h-40 w-40 shrink-0 transition-transform duration-300 hover:scale-105">
          <svg
            viewBox="0 0 100 100"
            role="img"
            aria-label={`Diagram status tugas: ${CATEGORY_ORDER.map((status) => `${ASSIGNMENT_STATUS[status].label} ${counts[status]}`).join(', ')}.`}
            className="h-full w-full overflow-visible"
          >
            {total === 0 ? (
              <circle cx="50" cy="50" r="48" fill="#e2e8f0" />
            ) : paths.length === 1 ? (
              <circle
                cx="50"
                cy="50"
                r="48"
                fill={paths[0].color}
                className="transition-opacity duration-200"
                onMouseEnter={() => setActiveStatus(paths[0].status)}
                onMouseLeave={() => setActiveStatus(null)}
                onFocus={() => setActiveStatus(paths[0].status)}
                tabIndex={0}
                aria-label={`${paths[0].label}: ${paths[0].value} (${paths[0].percent}%)`}
              />
            ) : paths.map((slice) => (
              <path
                key={slice.status}
                d={pieSlicePath(slice.start, slice.end)}
                fill={slice.color}
                className={`cursor-pointer transition-[opacity,transform] duration-200 ${activeStatus && activeStatus !== slice.status ? 'opacity-65' : 'hover:brightness-110'}`}
                style={{ transformOrigin: '50% 50%' }}
                onMouseEnter={() => setActiveStatus(slice.status)}
                onMouseLeave={() => setActiveStatus(null)}
                onFocus={() => setActiveStatus(slice.status)}
                onBlur={() => setActiveStatus(null)}
                tabIndex={0}
                role="graphics-symbol"
                aria-label={`${slice.label}: ${slice.value} (${slice.percent}%)`}
              />
            ))}
          </svg>
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center rounded-full">
            <span className="text-2xl font-bold text-slate-900">{activeStatus ? counts[activeStatus] : total}</span>
            <span className="text-[10px] text-slate-500">{activeStatus ? ASSIGNMENT_STATUS[activeStatus].label : 'asesmen'}</span>
          </div>
          {activeStatus && (
            <div role="tooltip" className="pointer-events-none absolute -top-3 left-1/2 z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg bg-slate-900 px-3 py-2 text-xs text-white shadow-lg">
              {ASSIGNMENT_STATUS[activeStatus].label}: {counts[activeStatus]} ({total ? Math.round(counts[activeStatus] / total * 100) : 0}%)
            </div>
          )}
        </div>
      </div>
      {total === 0 && <p className="mt-3 text-center text-xs text-slate-500">Belum ada tugas atau asesmen yang ditambahkan ke modul kurikulum.</p>}
    </section>
  )
}

function pieSlicePath(startDegrees: number, endDegrees: number): string {
  const toPoint = (degrees: number) => {
    const angle = (degrees - 90) * Math.PI / 180
    return { x: 50 + 48 * Math.cos(angle), y: 50 + 48 * Math.sin(angle) }
  }
  const start = toPoint(startDegrees)
  const end = toPoint(endDegrees)
  const largeArc = endDegrees - startDegrees > 180 ? 1 : 0
  return `M 50 50 L ${start.x} ${start.y} A 48 48 0 ${largeArc} 1 ${end.x} ${end.y} Z`
}

function CourseAssignmentList({ courses }: { courses: LearnerCourseReport[] }) {
  if (courses.length === 0) {
    return <EmptyState title="Belum mengikuti kelas" description="Peserta belum terdaftar pada kelas yang Anda ampu." />
  }

  return (
    <section className="space-y-3">
      <header>
        <h2 className="text-sm font-semibold text-slate-900">Kursus yang diikuti</h2>
        <p className="mt-1 text-xs text-slate-500">Status tugas, kuis, dan ujian yang aktif pada setiap kursus.</p>
      </header>
      {courses.map((course) => <CourseAssignmentCard key={course.id} course={course} />)}
    </section>
  )
}

const ATTENDANCE_STYLES: Record<string, string> = {
  hadir: 'bg-green-50 text-green-700',
  izin: 'bg-amber-50 text-amber-700',
  sakit: 'bg-blue-50 text-blue-700',
  alpa: 'bg-rose-50 text-rose-700',
}

function CourseAttendanceList({ courses }: { courses: LearnerCourseReport[] }) {
  if (courses.length === 0) return null

  return (
    <section className="space-y-3">
      <header>
        <h2 className="text-sm font-semibold text-slate-900">Kehadiran per sesi</h2>
        <p className="mt-1 text-xs text-slate-500">Diisi Mentor pengampu atau Admin pada setiap sesi kursus.</p>
      </header>
      {courses.map((course) => (
        <article key={course.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
            <h3 className="text-sm font-semibold text-slate-900">{course.title}</h3>
            <span className="text-xs text-slate-600">
              Hadir {course.attendanceSummary.hadir}/{course.attendanceSummary.marked || 0} sesi terisi
              {course.attendanceSummary.percent !== null && ` · ${course.attendanceSummary.percent}%`}
            </span>
          </header>
          {course.attendance.length === 0 ? (
            <p className="px-4 py-5 text-xs text-slate-500">Belum ada sesi pada kursus ini.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[34rem] text-left text-xs">
                <thead className="bg-slate-50 text-slate-500">
                  <tr>
                    <th scope="col" className="px-4 py-2.5 font-medium">Sesi</th>
                    <th scope="col" className="px-4 py-2.5 font-medium">Tanggal</th>
                    <th scope="col" className="px-4 py-2.5 font-medium">Kehadiran</th>
                    <th scope="col" className="px-4 py-2.5 font-medium">Catatan</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {course.attendance.map((row) => (
                    <tr key={row.sessionId}>
                      <td className="px-4 py-2.5 font-medium text-slate-800">{row.title}</td>
                      <td className="px-4 py-2.5 text-slate-600">{formatDate(row.startsAt)}</td>
                      <td className="px-4 py-2.5">
                        <span className={`inline-flex rounded-md px-2.5 py-1 text-[10px] font-medium ${row.status ? ATTENDANCE_STYLES[row.status] : 'bg-slate-100 text-slate-600'}`}>
                          {row.statusLabel}
                        </span>
                      </td>
                      <td className="px-4 py-2.5 text-slate-600">{row.note ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>
      ))}
    </section>
  )
}

function CourseLearningProgressList({ courses }: { courses: LearnerCourseReport[] }) {
  if (courses.length === 0) return null

  return (
    <section className="space-y-3">
      <header>
        <h2 className="text-sm font-semibold text-slate-900">Progres belajar per kursus</h2>
        <p className="mt-1 text-xs text-slate-500">Materi dihitung selesai setelah ditandai selesai; tugas dihitung setelah dikumpulkan.</p>
      </header>
      {courses.map((course) => (
        <article key={course.id} className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <div>
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-900">{course.title}</h3>
              <span className="text-xs font-semibold text-brand-700">{course.progress.percent}%</span>
            </div>
            <div className="mt-2 flex items-center gap-3">
              <ProgressBar percent={course.progress.percent} label={`Progres belajar kursus ${course.title}`} />
              <span className="shrink-0 text-xs text-slate-600">{course.progress.itemsDone}/{course.progress.itemsTotal} konten selesai</span>
            </div>
          </div>
          {course.progress.modules.length > 0 && (
            <div className="space-y-3 border-t border-slate-100 pt-3">
              {course.progress.modules.map((module) => (
                <div key={module.id}>
                  <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-xs font-medium text-slate-700">{module.title}</p>
                    <span className="text-[10px] text-slate-500">
                      {module.itemsTotal > 0
                        ? `${module.itemsDone}/${module.itemsTotal} selesai · ${module.percent}%`
                        : 'Belum ada konten'}
                    </span>
                  </div>
                  <ProgressBar percent={module.percent} label={`Progres modul ${module.title}`} />
                </div>
              ))}
            </div>
          )}
          {course.progress.itemsTotal === 0 && (
            <p className="text-xs text-slate-500">Belum ada materi atau tugas yang ditambahkan ke modul kursus ini.</p>
          )}
        </article>
      ))}
    </section>
  )
}

function ProgressBar({ percent, label }: { percent: number; label: string }) {
  const value = Math.max(0, Math.min(100, percent))

  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={value}
      className="h-2 w-full overflow-hidden rounded-full bg-slate-100"
    >
      <div className="h-full rounded-full bg-brand-600 transition-[width] duration-300" style={{ width: `${value}%` }} />
    </div>
  )
}

function CourseAssignmentCard({ course }: { course: LearnerCourseReport }) {
  const submittedCount = course.assignments.filter((assignment) => assignment.submittedAt).length
  return (
    <article className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-900">{course.title}</h3>
          <p className="mt-1 text-xs text-slate-500">{submittedCount}/{course.assignments.length} asesmen dikumpulkan</p>
        </div>
        <FileText className="h-5 w-5 text-brand-600" aria-hidden />
      </header>
      {course.assignments.length === 0 ? (
        <p className="px-4 py-5 text-xs text-slate-500">Belum ada tugas atau asesmen yang ditambahkan ke modul kurikulum.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[48rem] text-left text-xs">
            <thead className="bg-slate-50 text-slate-500">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">Tugas/asesmen</th>
                <th scope="col" className="px-4 py-3 font-medium">Jenis</th>
                <th scope="col" className="px-4 py-3 font-medium">Tenggat</th>
                <th scope="col" className="px-4 py-3 font-medium">Dikumpulkan</th>
                <th scope="col" className="px-4 py-3 font-medium">Status</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">Nilai</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {course.assignments.map((assignment) => <AssignmentRow key={assignment.id} assignment={assignment} />)}
            </tbody>
          </table>
        </div>
      )}
    </article>
  )
}

function AssignmentRow({ assignment }: { assignment: LearnerAssignmentReport }) {
  return (
    <tr>
      <td className="px-4 py-3 font-medium text-slate-800">{assignment.title}</td>
      <td className="px-4 py-3 capitalize text-slate-600">{assignment.kind === 'task' ? 'Tugas' : assignment.kind === 'quiz' ? 'Kuis' : 'Ujian'}</td>
      <td className="px-4 py-3 text-slate-600">{formatDate(assignment.dueAt)}</td>
      <td className="px-4 py-3 text-slate-600">{formatDate(assignment.submittedAt)}</td>
      <td className="px-4 py-3">
        <span className={`inline-flex whitespace-nowrap rounded-md px-2.5 py-1 text-[10px] font-medium ${STATUS_STYLES[assignment.status]}`}>
          {ASSIGNMENT_STATUS[assignment.status].label}
        </span>
      </td>
      <td className="px-4 py-3 text-right font-semibold text-slate-800">{assignment.score ?? '—'}</td>
    </tr>
  )
}

function LearnerReport({
  profile,
  averageScore,
  submittedCount,
  totalAssignments,
  attendancePercent,
  presentSessions,
  markedSessions,
}: {
  profile: MentorLearnerProfile
  averageScore: number | null
  submittedCount: number
  totalAssignments: number
  attendancePercent: number | null
  presentSessions: number
  markedSessions: number
}) {
  const [query, setQuery] = useState('')
  const filteredCourses = useMemo(
    () => profile.courses.filter((course) => course.title.toLowerCase().includes(query.trim().toLowerCase())),
    [profile.courses, query],
  )

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Laporan belajar</h2>
          <p className="mt-1 text-sm text-slate-500">Rangkuman pengumpulan dan nilai pada kursus yang diikuti.</p>
        </div>
      </header>

      <section aria-label="Ringkasan laporan belajar" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <ReportMetric icon={Star} label="Rata-rata nilai" value={averageScore === null ? '—' : `${averageScore}/100`} tone="blue" />
        <ReportMetric icon={CheckCircle2} label="Tugas dikumpulkan" value={`${submittedCount}/${totalAssignments}`} tone="green" />
        <ReportMetric icon={BookOpen} label="Kelas diikuti" value={String(profile.courses.length)} detail="Kelas terdaftar aktif" tone="orange" />
        <ReportMetric icon={Clock3} label="Kehadiran" value={attendancePercent === null ? '—' : `${attendancePercent}%`} detail={`${presentSessions} dari ${markedSessions} sesi terisi`} tone="purple" />
      </section>

      {profile.courses.length === 0 ? (
        <EmptyState title="Belum ada laporan" description="Kursus yang diikuti peserta akan tampil di sini." />
      ) : (
        <section className="space-y-3">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Rincian per kelas</h3>
              <p className="mt-1 text-xs text-slate-500">“Kelas diikuti” menghitung kelas tempat peserta terdaftar aktif.</p>
            </div>
            <label className="relative block sm:w-64">
              <span className="sr-only">Cari kelas dalam laporan</span>
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" aria-hidden />
              <input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Cari kelas"
                className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-xs outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
              />
            </label>
          </div>
          {filteredCourses.length === 0 ? (
            <EmptyState title="Kelas tidak ditemukan" description="Coba kata pencarian lain." />
          ) : (
            <CourseAssignmentList courses={filteredCourses} />
          )}
        </section>
      )}
    </div>
  )
}

function ReportMetric({
  icon: Icon,
  label,
  value,
  detail,
  tone,
}: {
  icon: typeof Star
  label: string
  value: string
  detail?: string
  tone: 'blue' | 'green' | 'purple' | 'orange'
}) {
  const tones = {
    blue: 'bg-blue-50 text-blue-600',
    green: 'bg-green-50 text-green-600',
    purple: 'bg-violet-50 text-violet-600',
    orange: 'bg-orange-50 text-orange-600',
  }
  return (
    <article className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
      <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${tones[tone]}`}>
        <Icon className="h-5 w-5" aria-hidden />
      </span>
      <div>
        <p className="text-xs text-slate-500">{label}</p>
        <p className="mt-0.5 text-lg font-bold text-slate-900">{value}</p>
        {detail && <p className="text-[10px] text-slate-400">{detail}</p>}
      </div>
    </article>
  )
}

function ProfileMetric({
  icon: Icon,
  value,
  label,
}: {
  icon: typeof BookOpen
  value: number
  label: string
}) {
  return (
    <div className="flex min-w-24 flex-col items-center rounded-lg border border-slate-200 px-3 py-2.5">
      <Icon className="h-5 w-5 text-blue-600" aria-hidden />
      <p className="mt-1 text-sm font-semibold text-slate-900">{value}</p>
      <p className="text-[10px] text-slate-500">{label}</p>
    </div>
  )
}

function ProfileField({ label, value }: { label: string; value: string }) {
  return (
    <div className="grid grid-cols-[7rem_1fr] gap-3">
      <dt className="text-slate-500">{label}</dt>
      <dd className="break-words font-medium text-slate-800">{value}</dd>
    </div>
  )
}

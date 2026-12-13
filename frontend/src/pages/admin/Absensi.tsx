import { CalendarClock, ClipboardCheck, Search, Users, Video } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { EmptyState, ErrorState, Spinner } from '../../components/ui/States'
import { AttendanceDialog } from '../../features/attendance/AttendanceDialog'
import type { ClassSession, Course } from '../../features/courses/types'
import { api } from '../../lib/api'
import { useApiData } from '../../lib/useApiData'
import type { Paginated } from '../../types'

/**
 * Absensi semua sesi (Admin): melihat dan mengisi absensi manual untuk sesi mana pun.
 * Dipakai untuk mengoreksi kesalahan Mentor. Izin backend: `attendance.view` / `attendance.manage`.
 */
export default function AdminAbsensi() {
  const courses = useApiData<Paginated<Course>>(
    async () => (await api.get<Paginated<Course>>('/courses', { params: { per_page: 100 } })).data,
    [],
  )
  const [courseId, setCourseId] = useState<string>('')
  const [sessions, setSessions] = useState<ClassSession[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [search, setSearch] = useState('')
  const [attendance, setAttendance] = useState<{ id: number; title: string } | null>(null)

  const courseList = useMemo(
    () => (courses.data?.data ?? []).filter((course) => course.type !== 'institution'),
    [courses.data],
  )

  useEffect(() => {
    if (courseId === '' && courseList.length > 0) {
      setCourseId(String(courseList[0].id))
    }
  }, [courseId, courseList])

  useEffect(() => {
    if (courseId === '') return

    let cancelled = false
    setLoading(true)
    setError('')
    setSessions([])

    api.get<{ data: ClassSession[] }>(`/courses/${courseId}/sessions`)
      .then((response) => {
        if (!cancelled) setSessions(response.data.data)
      })
      .catch((failure: unknown) => {
        if (!cancelled) setError(failure instanceof Error ? failure.message : 'Daftar sesi gagal dimuat.')
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [courseId])

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase()
    return sessions.filter((session) => term === '' || session.title.toLowerCase().includes(term))
  }, [search, sessions])

  const selectedCourse = courseList.find((course) => String(course.id) === courseId)

  return (
    <div className="space-y-5">
      <header>
        <h1 className="flex items-center gap-2 text-2xl font-semibold text-slate-900">
          <ClipboardCheck className="h-6 w-6 text-slate-700" aria-hidden /> Absensi Sesi
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          Lihat dan isi kehadiran peserta per sesi. Admin dapat mengoreksi absensi yang diisi Mentor.
        </p>
      </header>

      {courses.error && <ErrorState error={courses.error} onRetry={courses.reload} />}
      {courses.loading && !courses.data && <Spinner label="Memuat kursus…" />}

      <section className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:flex-row sm:items-end">
        <label className="flex-1">
          <span className="mb-1 block text-xs font-medium text-slate-600">Kursus</span>
          <select
            value={courseId}
            onChange={(event) => setCourseId(event.target.value)}
            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-700 focus:border-brand-500 focus:outline-none"
          >
            {courseList.length === 0 && <option value="">Belum ada kursus</option>}
            {courseList.map((course) => (
              <option key={course.id} value={course.id}>{course.title} · {course.type_label}</option>
            ))}
          </select>
        </label>
        <label className="relative sm:w-64">
          <span className="sr-only">Cari sesi</span>
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" aria-hidden />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Cari nama sesi"
            className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-xs focus:border-brand-500 focus:outline-none"
          />
        </label>
      </section>

      {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}
      {loading && <Spinner label="Memuat sesi…" />}

      {!loading && filtered.length === 0 && !error && (
        <EmptyState title="Belum ada sesi" description={selectedCourse ? `Kursus ${selectedCourse.title} belum punya sesi.` : 'Pilih kursus terlebih dahulu.'} />
      )}

      {filtered.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-600">
              <tr>
                <th scope="col" className="px-4 py-3 font-semibold">Sesi</th>
                <th scope="col" className="px-4 py-3 font-semibold">Jadwal</th>
                <th scope="col" className="px-4 py-3 font-semibold">Mode</th>
                <th scope="col" className="px-4 py-3 text-right font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((session) => (
                <tr key={session.id} className="hover:bg-slate-50/70">
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-800">{session.title}</p>
                    <p className="mt-0.5 flex items-center gap-1 text-[11px] text-slate-500">
                      <Users className="h-3 w-3" aria-hidden />{session.type_label} · {session.status === 'finished' ? 'Selesai' : session.status === 'ongoing' ? 'Berlangsung' : 'Akan datang'}
                    </p>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    <span className="flex items-center gap-1.5">
                      <CalendarClock className="h-3.5 w-3.5 text-slate-400" aria-hidden />
                      {new Date(session.starts_at).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-slate-600">
                    <span className="inline-flex items-center gap-1.5">
                      <Video className="h-3.5 w-3.5 text-slate-400" aria-hidden />
                      Sesi {session.type_label.toLowerCase()}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setAttendance({ id: session.id, title: `${session.title} · ${selectedCourse?.title ?? ''}` })}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-3 py-1.5 text-[11px] font-semibold text-brand-700 hover:bg-brand-100"
                    >
                      <ClipboardCheck className="h-3.5 w-3.5" aria-hidden />Isi absensi
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <AttendanceDialog
        sessionId={attendance?.id ?? null}
        title={attendance?.title}
        onClose={() => setAttendance(null)}
      />
    </div>
  )
}

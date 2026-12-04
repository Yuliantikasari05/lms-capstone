import { ArrowLeft, BookOpen, Circle, CircleCheck, CirclePlay, Star, User, Zap } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { EmptyState, ErrorState, Spinner } from '../../components/ui/States'
import { CourseDiscussions } from '../../features/discussions/CourseDiscussions'
import { useApiData } from '../../lib/useApiData'
import { MATERIAL_ICON, learnPath, materialMeta } from './shared'
import { fetchStudentCourse, type StudentMaterial } from './studentApi'

const STATUS_ICON = {
  done: { Icon: CircleCheck, className: 'bg-emerald-50 text-emerald-500', label: 'Selesai' },
  current: { Icon: CirclePlay, className: 'bg-blue-50 text-blue-600', label: 'Sedang dikerjakan' },
  todo: { Icon: Circle, className: 'bg-slate-100 text-slate-400', label: 'Belum dimulai' },
}

type MaterialStatus = keyof typeof STATUS_ICON

/** Detail kursus (/siswa/materials/:courseId). Biru untuk kursus reguler, merah untuk program Lembaga Bimbingan. */
export default function SiswaMateriDetail() {
  const { courseId } = useParams()
  const detail = useApiData(() => fetchStudentCourse(courseId ?? ''), [courseId])

  const course = detail.data

  if (detail.loading && !course) {
    return (
      <>
        <BackLink />
        <Spinner label="Memuat materi…" />
      </>
    )
  }

  if (detail.error) {
    return (
      <>
        <BackLink />
        <div className="mt-6 rounded-2xl border border-slate-200 bg-white">
          {detail.error.kind === 'not_found' ? (
            <EmptyState title="Materi tidak ditemukan" description="Kursus yang Anda buka tidak tersedia." />
          ) : (
            <ErrorState error={detail.error} onRetry={detail.reload} />
          )}
        </div>
      </>
    )
  }

  if (!course) return null

  const isLembaga = course.source === 'lembaga'
  const locked = false // Program Lembaga yang belum dibeli tidak muncul di daftar (belum ada alur pembelian).
  const progress = course.progress
  // Materi yang belum selesai pertama ditandai "Mulai"; materi baru dipelajari dan ditandai selesai di halaman Konten Materi.
  const nextId = course.modules.flatMap((module) => module.materials).find((material) => !material.completed)?.id
  const statusOf = (material: StudentMaterial): MaterialStatus => (material.completed ? 'done' : material.id === nextId ? 'current' : 'todo')
  const hasMaterials = course.modules.some((module) => module.materials.length > 0)

  return (
    <>
      <section className="relative px-6 pb-7 pt-6 text-white">
        <div className={`absolute inset-0 -rotate-[0.5deg] rounded-[2rem] ${isLembaga ? 'bg-red-600' : 'bg-blue-600'}`} aria-hidden />

        <div className="relative flex flex-wrap items-center justify-between gap-8">
          <div className="min-w-0">
            <BackLink light />
            <span className="mt-4 block w-fit rounded-md bg-white/20 px-3.5 py-1.5 text-xs font-semibold">Materi</span>
            <h1 className="mt-3 text-5xl font-extrabold">{course.title}</h1>
            <p className="mt-1 text-2xl">{course.description ?? ''}</p>
            <div className="mt-8 flex flex-wrap items-center gap-x-12 gap-y-2 text-xl">
              <span className="flex items-center gap-3">
                <User className="h-6 w-6" aria-hidden />
                {course.owner}
              </span>
              <span className="flex items-center gap-2">
                <Star className="h-6 w-6 fill-current" aria-hidden />
                {/* Ulasan belum tersedia dari API: tampilkan keadaan kosong, bukan angka contoh. */}
                Belum ada ulasan
              </span>
            </div>
          </div>

          {locked ? (
            <div className="flex items-center gap-2">
              <BalloonIllustration />
              <button type="button" className="rounded-2xl bg-white px-6 py-6 font-extrabold text-red-600 hover:bg-red-50">
                BELI MODUL INI SEKARANG &nbsp;&gt;
              </button>
            </div>
          ) : (
            <div className="w-full max-w-sm rounded-xl border border-white/30 bg-white/15 p-5">
              <div className="flex items-center justify-between text-2xl font-semibold">
                <span>Progres</span>
                <span>{progress}%</span>
              </div>
              <div
                className="mt-4 h-4 overflow-hidden rounded-full bg-slate-500/60"
                role="progressbar"
                aria-label="Progres kursus"
                aria-valuenow={progress}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div className="h-full rounded-full bg-green-500" style={{ width: `${progress}%` }} />
              </div>
            </div>
          )}
        </div>
      </section>

      <div className="mt-8 flex items-end justify-between gap-4 border-b border-slate-200">
        <span className="inline-block border-b-[3px] border-blue-600 px-7 pb-1 text-2xl text-blue-600">Materi</span>
        {!locked && hasMaterials && (
          <Link to={learnPath(course.id)} className="mb-2 rounded-md bg-blue-600 px-4 py-1.5 text-sm font-semibold text-white hover:bg-blue-700">
            Lihat semua materi
          </Link>
        )}
      </div>

      <div className="mt-6 space-y-6">
        {course.modules.map((module, index) => {
          const done = module.materials.filter((material) => material.completed).length
          return (
            <section key={module.id} aria-labelledby={`modul-${module.id}`}>
              <div className="flex items-baseline justify-between gap-3 border-b border-slate-200 px-5 pb-2">
                <h2 id={`modul-${module.id}`} className="text-sm font-semibold uppercase tracking-wide text-slate-500">
                  Materi {index + 1} : {module.title}
                </h2>
                <span className="shrink-0 text-xs text-slate-500">
                  {done}/{module.materials.length} selesai
                </span>
              </div>
              <ul>
                {module.materials.map((material) => (
                  <MaterialRow key={material.id} courseId={course.id} material={material} status={statusOf(material)} locked={locked} />
                ))}
                {module.materials.length === 0 && <li className="px-5 py-4 text-sm text-slate-500">Belum ada materi pada modul ini.</li>}
              </ul>
            </section>
          )
        })}
        {course.modules.length === 0 && (
          <p className="border-b border-slate-200 px-5 py-6 text-center text-slate-500">Belum ada modul pada kursus ini.</p>
        )}
      </div>

      <section className="mt-24 px-2 sm:px-8">
        <h2 className="font-semibold text-slate-900">Statistik Materi</h2>
        <div className="mt-3 flex items-center gap-6 rounded-xl border border-slate-200 bg-white px-4 py-3">
          <span className="flex h-11 w-11 items-center justify-center rounded-lg bg-blue-50 text-blue-600">
            <BookOpen className="h-5 w-5" aria-hidden />
          </span>
          <span className="flex-1 text-slate-900">Total Modul</span>
          <span className="text-3xl font-semibold text-slate-900">{course.modules_total}</span>
        </div>
        <div className="mt-6 flex items-center gap-6 rounded-xl border border-slate-200 bg-white px-4 py-3">
          <span className="flex h-11 w-11 items-center justify-center text-amber-500">
            <Zap className="h-8 w-8 fill-current" aria-hidden />
          </span>
          <span className="flex-1 text-slate-900">Total XP</span>
          <span className="text-3xl font-semibold text-slate-900">{course.total_xp} XP</span>
        </div>
      </section>

      <section className="mt-10 px-2 sm:px-8">
        <CourseDiscussions courseId={Number(courseId)} />
      </section>
    </>
  )
}

function BackLink({ light = false }: { light?: boolean }) {
  return (
    <Link
      to="/siswa/materials"
      className={`inline-flex items-center gap-2 ${light ? 'text-white/90 hover:text-white' : 'text-slate-600 hover:text-slate-900'}`}
    >
      <ArrowLeft className="h-4 w-4" aria-hidden />
      Kembali
    </Link>
  )
}

const ROW_ACTION: Record<MaterialStatus, { label: string; className: string }> = {
  done: { label: 'Ulas', className: 'bg-slate-200 text-slate-900 hover:bg-slate-300' },
  current: { label: 'Mulai', className: 'bg-blue-600 text-white hover:bg-blue-700' },
  todo: { label: 'Buka materi', className: 'bg-slate-200 text-slate-900 hover:bg-slate-300' },
}

function MaterialRow({ courseId, material, status, locked }: { courseId: number; material: StudentMaterial; status: MaterialStatus; locked: boolean }) {
  const icon = STATUS_ICON[status]
  const TypeIcon = MATERIAL_ICON[material.type]
  const action = ROW_ACTION[status]

  return (
    <li className="flex items-center gap-5 border-b border-slate-200 px-5 py-3 last:border-b-0">
      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${icon.className}`} title={icon.label}>
        <icon.Icon className="h-4 w-4" aria-label={icon.label} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-xl font-semibold text-slate-900">{material.title}</p>
        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-600">
          <TypeIcon className="h-3.5 w-3.5" aria-hidden />
          {materialMeta(material)}
        </p>
      </div>
      {!locked && (
        <Link to={learnPath(courseId, material.id)} className={`rounded-md px-5 py-1.5 text-xs font-semibold ${action.className}`}>
          {action.label}
        </Link>
      )}
    </li>
  )
}

/** Ilustrasi dekoratif program Lembaga: orang bermain balon. */
function BalloonIllustration() {
  const ink = '#1F2937'
  return (
    <svg viewBox="0 0 260 240" className="-mb-7 hidden h-60 self-end lg:block" aria-hidden>
      <path d="M8 58c14-14 30-12 36 0 4 8-6 10-6 2 0-8 14-6 22 2" fill="none" stroke="white" strokeWidth="1.5" />
      <path d="M176 44c10 12 22 14 30 6 6-6-4-10-6-2-2 8 12 14 26 4" fill="none" stroke="white" strokeWidth="1.5" />
      <ellipse cx="130" cy="32" rx="19" ry="23" fill="white" />
      <path d="M126 56h8l-4 6z" fill="white" />
      <ellipse cx="46" cy="110" rx="20" ry="22" fill="#CBD5E1" stroke={ink} strokeWidth="1.2" />
      <path d="M36 100c2-6 6-9 10-10" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" />
      <ellipse cx="224" cy="104" rx="20" ry="22" fill="#CBD5E1" stroke={ink} strokeWidth="1.2" />
      <path d="M232 92c3 3 5 7 4 12" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" />
      <path d="M100 168 66 146M160 168l34-22" stroke="white" strokeWidth="9" strokeLinecap="round" />
      <path d="M104 160c0-14 12-22 26-22s26 8 26 22l4 42c0 12-14 18-30 18s-30-6-30-18z" fill="#2B2D42" />
      <circle cx="130" cy="124" r="20" fill="white" stroke={ink} strokeWidth="1.5" />
      <path d="M114 112c6-14 30-16 38-2 6 10 0 22-4 24" fill="none" stroke={ink} strokeWidth="1.5" />
      <path d="M122 124h6M134 122l5 3M128 132c2 1 4 1 6 0" fill="none" stroke={ink} strokeWidth="1.2" strokeLinecap="round" />
      <rect x="118" y="218" width="9" height="24" fill="white" />
      <rect x="133" y="218" width="9" height="24" fill="white" />
      <rect x="127" y="218" width="6" height="24" fill="#E11D48" />
    </svg>
  )
}

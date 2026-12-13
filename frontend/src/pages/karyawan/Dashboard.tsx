import { Award, BarChart3, ChevronRight, MonitorPlay, Presentation, Timer, Video, type LucideIcon } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import { ErrorState, Spinner } from '../../components/ui/States'
import { useApiData } from '../../lib/useApiData'
import { fetchKaryawanSummary } from './api'

const SHORTCUTS: { label: string; to: string; Icon: LucideIcon }[] = [
  { label: 'Pelatihan', to: '/karyawan/trainings', Icon: Presentation },
  { label: 'Webinar', to: '/karyawan/webinars', Icon: MonitorPlay },
  { label: 'Katalog', to: '/karyawan/catalog', Icon: Award },
  { label: 'Pembayaran', to: '/karyawan/payments', Icon: BarChart3 },
  { label: 'Sertifikat', to: '/karyawan/certificates', Icon: Award },
  { label: 'Laporan', to: '/karyawan/reports', Icon: BarChart3 },
]

const CARD = 'rounded-3xl bg-white p-8 shadow-md'

const weekday = new Intl.DateTimeFormat('id-ID', { weekday: 'long', timeZone: 'Asia/Jakarta' })
const time = new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Asia/Jakarta' })

/** Contoh: "Senin, 09.00-10.00". */
function scheduleLabel(start: string | null, end: string | null): string {
  if (!start) return 'Jadwal menyusul'

  const from = new Date(start)
  const to = end ? new Date(end) : null

  return `${weekday.format(from)}, ${time.format(from).replace(':', '.')}${to ? `-${time.format(to).replace(':', '.')}` : ''}`
}

export default function KaryawanDashboard() {
  const { user } = useAuth()
  const summary = useApiData(() => fetchKaryawanSummary(), [])

  if (summary.loading && !summary.data) return <Spinner label="Memuat dashboard…" />
  if (summary.error) return <ErrorState error={summary.error} onRetry={summary.reload} />
  if (!summary.data) return null

  const data = summary.data
  const active = data.active_training
  const trainingPercent = active?.percent ?? 0
  const completion = [
    { key: 'selesai', label: 'Selesai', value: data.completion.done, className: 'stroke-blue-600', dot: 'bg-blue-600' },
    { key: 'berjalan', label: 'Berjalan', value: data.completion.running, className: 'stroke-blue-300', dot: 'bg-blue-300' },
    { key: 'belum', label: 'Belum Dimulai', value: data.completion.not_started, className: 'stroke-blue-100', dot: 'bg-blue-100' },
  ]

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-6">
        <div>
          <h1 className="text-4xl font-extrabold uppercase text-slate-800">Halo, {user?.name ?? ''}! 👋</h1>
          <p className="mt-2 max-w-sm italic text-slate-500">Senang melihatmu kembali, Mari lanjutkan kemajuan belajarmu</p>
        </div>
        <div className="w-full rounded-2xl bg-white px-7 py-5 shadow-md sm:w-80">
          <p className="text-sm font-bold text-slate-800">Target Mingguan</p>
          <ProgressBar percent={data.weekly.percent} label="Target mingguan" className="mt-3" />
        </div>
      </div>

      <div className="mt-8 grid grid-cols-2 gap-6 lg:grid-cols-4">
        {SHORTCUTS.map(({ label, to, Icon }) => (
          <Link
            key={to}
            to={to}
            className="flex items-center justify-center gap-3 rounded-2xl bg-white px-4 py-5 text-xl font-bold text-slate-800 shadow-md transition-shadow hover:shadow-lg"
          >
            <Icon className="h-7 w-7 shrink-0" strokeWidth={2.25} aria-hidden />
            {label}
          </Link>
        ))}
      </div>

      <div className="mt-8 grid gap-8 lg:grid-cols-3">
        <section className={`flex min-h-64 flex-col ${CARD}`}>
          <h2 className="text-2xl font-bold text-slate-800">Pelatihan Aktif</h2>
          <p className="mt-1 font-semibold text-slate-400">Kemajuan Kursus</p>
          <p className="mt-3 text-xl font-bold text-slate-800">{active?.title ?? 'Belum ada pelatihan aktif'}</p>
          <ProgressBar percent={trainingPercent} label="Kemajuan kursus" className="mt-5" />
          <p className="mt-auto pt-6 text-xs font-semibold text-slate-400">
            {active?.modules_done ?? 0} dari {active?.modules_total ?? 0} modul selesai
          </p>
        </section>

        <section className={CARD}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-2xl font-bold text-slate-800">Tugas &amp; Evaluasi</h2>
            <span className="rounded-full bg-sky-200 px-3 py-1 text-[10px] font-semibold text-slate-800">{data.tasks.remaining} Tugas Tersisa</span>
          </div>
          <ul className="mt-6 space-y-2">
            {data.tasks.nearest.map((task) => {
              const day = task.due_at ? new Date(task.due_at).getDate() : '—'
              return (
                <li key={task.id} className="flex items-center gap-3 font-semibold text-slate-800">
                  <span className="ml-4 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-800" aria-hidden />
                  <span className="min-w-0 flex-1">{task.title}</span>
                  <span
                    className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-slate-200 text-sm"
                    title={`Tenggat tanggal ${day}`}
                    aria-label={`Tenggat tanggal ${day}`}
                  >
                    {day}
                  </span>
                </li>
              )
            })}
            {data.tasks.nearest.length === 0 && <li className="text-sm text-slate-500">Tidak ada tugas mendatang.</li>}
          </ul>
        </section>

        <CompletionCard items={completion} />
      </div>

      <div className="mt-10 grid gap-8 lg:grid-cols-3">
        <section className="lg:col-span-2">
          <h2 className="mb-6 text-2xl font-bold text-slate-800">Jadwal Webinar Mendatang</h2>
          <ul className="space-y-6">
            {data.upcoming_webinars.map((webinar) => (
              <li key={webinar.id} className="flex flex-wrap items-center gap-5 rounded-2xl bg-white px-6 py-6 shadow-md">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-slate-200 text-slate-800">
                  <Timer className="h-6 w-6" aria-hidden />
                </span>
                <div className="min-w-[17rem] flex-1">
                  <p className="text-lg font-bold text-slate-800">{webinar.title}</p>
                  <p className="text-xs font-semibold text-slate-400">{webinar.speaker}</p>
                </div>
                <p className="text-sm font-semibold text-slate-500">{scheduleLabel(webinar.starts_at, webinar.ends_at)}</p>
                <span className="rounded-lg bg-sky-200 px-3.5 py-1.5 text-xs font-semibold text-slate-600">Mendatang</span>
                <Link
                  to="/karyawan/webinars"
                  className="flex h-7 w-9 items-center justify-center rounded-lg bg-slate-200 text-slate-700 hover:bg-slate-300"
                  aria-label={`Lihat ${webinar.title}`}
                >
                  <ChevronRight className="h-4 w-4" aria-hidden />
                </Link>
              </li>
            ))}
            {data.upcoming_webinars.length === 0 && (
              <li className="rounded-2xl bg-white px-6 py-6 text-sm text-slate-500 shadow-md">Belum ada webinar mendatang.</li>
            )}
          </ul>
        </section>

        <section className="flex flex-col">
          <h2 className="mb-6 text-2xl font-bold text-slate-800">Materi Terbaru</h2>
          <ul className="flex-1 space-y-5 rounded-2xl bg-white px-10 py-8 shadow-md">
            {data.latest_materials.map((material) => (
              <li key={material.id} className="flex items-center gap-4 text-sm font-bold text-slate-800">
                <MaterialIcon type={material.type} />
                {material.title}
              </li>
            ))}
            {data.latest_materials.length === 0 && <li className="text-sm text-slate-500">Belum ada materi.</li>}
          </ul>
        </section>
      </div>
    </>
  )
}

function ProgressBar({ percent, label, className = '' }: { percent: number; label: string; className?: string }) {
  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <div
        className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-300"
        role="progressbar"
        aria-label={label}
        aria-valuenow={percent}
        aria-valuemin={0}
        aria-valuemax={100}
      >
        <div className="h-full rounded-full bg-yellow-400" style={{ width: `${percent}%` }} />
      </div>
      <span className="font-semibold text-yellow-500">{percent}%</span>
    </div>
  )
}

interface CompletionItem {
  key: string
  label: string
  value: number
  className: string
  dot: string
}

/** Kartu Ringkasan Laporan: donut penyelesaian kursus. Menyorot potongan menampilkan jumlahnya di tengah. */
function CompletionCard({ items }: { items: CompletionItem[] }) {
  const [hoverKey, setHoverKey] = useState<string | null>(null)
  const total = items.reduce((sum, item) => sum + item.value, 0)
  const hovered = items.find((item) => item.key === hoverKey)
  const radius = 38
  const circumference = 2 * Math.PI * radius
  const gap = 2

  let offset = 0
  const segments = items.map((item) => {
    const length = total === 0 ? 0 : (item.value / total) * circumference
    const segment = { ...item, length, offset }
    offset += length
    return segment
  })

  return (
    <section className={CARD}>
      <h2 className="text-2xl font-bold text-slate-800">Ringkasan Laporan</h2>
      <div className="mt-4 flex flex-wrap items-start gap-x-8 gap-y-4">
        <div className="w-28 shrink-0">
          <svg viewBox="0 0 120 120" className="w-full" role="img" aria-label="Diagram penyelesaian kursus" onMouseLeave={() => setHoverKey(null)}>
            <g transform="rotate(-90 60 60)">
              <circle cx="60" cy="60" r={radius} fill="none" strokeWidth="24" className="stroke-slate-200" />
              {segments.filter((segment) => segment.length > 0).map((segment) => (
                <circle
                  key={segment.key}
                  cx="60"
                  cy="60"
                  r={radius}
                  fill="none"
                  strokeWidth="24"
                  className={segment.className}
                  strokeDasharray={`${segment.length - gap} ${circumference - segment.length + gap}`}
                  strokeDashoffset={-segment.offset}
                  onMouseEnter={() => setHoverKey(segment.key)}
                />
              ))}
            </g>
            {hovered && (
              <text x="60" y="66" textAnchor="middle" className="fill-slate-800 text-lg font-bold">
                {hovered.value}
              </text>
            )}
          </svg>
          <table className="sr-only">
            <caption>Penyelesaian kursus</caption>
            <tbody>
              {items.map((item) => (
                <tr key={item.key}>
                  <th scope="row">{item.label}</th>
                  <td>{item.value}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="min-w-0 flex-1">
          <p className="whitespace-nowrap text-lg font-bold text-slate-800">Penyelesaian Kursus</p>
          <ul className="mt-2 space-y-1.5 text-xs font-semibold text-slate-800">
            {items.map((item) => (
              <li key={item.key} className={`flex items-center gap-3 ${hoverKey === item.key ? 'underline' : ''}`}>
                <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${item.dot}`} aria-hidden />
                {item.label} {item.value}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <p className="mt-4 max-w-[10rem] text-xs text-slate-400">Penyelesaian kursus dari semua pelatihan Anda</p>
    </section>
  )
}

/** Ikon jenis materi: Word, PDF, atau video. */
function MaterialIcon({ type }: { type: 'word' | 'pdf' | 'video' }) {
  if (type === 'video') return <Video className="h-6 w-6 shrink-0 fill-current text-slate-900" aria-label="Video" />
  return (
    <span className="flex h-7 w-6 shrink-0 items-center justify-center rounded-sm bg-slate-900 text-[9px] font-bold text-white">
      {type === 'word' ? 'W' : 'PDF'}
    </span>
  )
}

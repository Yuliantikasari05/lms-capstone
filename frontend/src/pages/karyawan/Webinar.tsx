import { ArrowLeft, CalendarDays, Clock, History, Loader2, MonitorPlay, User } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Notice } from '../../components/ui/Notice'
import { EmptyState, ErrorState, Spinner } from '../../components/ui/States'
import { toApiError } from '../../lib/api'
import { useApiData } from '../../lib/useApiData'
import { fetchKaryawanCourses, joinKaryawanSession } from './api'
import { canJoin, timeRange, toWebinar, type Webinar } from './webinarData'

const fullDate = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' })
const shortMonth = new Intl.DateTimeFormat('id-ID', { month: 'short', timeZone: 'Asia/Jakarta' })
const dayOfMonth = new Intl.DateTimeFormat('id-ID', { day: 'numeric', timeZone: 'Asia/Jakarta' })
const shortDate = new Intl.DateTimeFormat('id-ID', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' })

/** Contoh: "Besok", "Hari ini", atau "Sen, 9 Nov". */
function dayLabel(iso: string): string {
  const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  const date = new Date(iso)
  const days = Math.round((startOfDay(date) - startOfDay(new Date())) / 86_400_000)
  if (days === 0) return 'Hari ini'
  if (days === 1) return 'Besok'
  return shortDate.format(date)
}

/** Webinar Saya: hanya webinar yang SUDAH dibeli. Webinar lain ada di halaman Katalog. */
export default function KaryawanWebinar() {
  const catalog = useApiData(() => fetchKaryawanCourses('webinar'), [])
  const [busy, setBusy] = useState<number | null>(null)
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)

  const webinars = (catalog.data ?? []).map(toWebinar)
  const [nearest, ...others] = [...webinars].sort((a, b) => a.start.localeCompare(b.start))

  async function join(webinar: Webinar) {
    if (webinar.sessionId === null) {
      setNotice({ tone: 'error', text: 'Jadwal sesi webinar ini belum tersedia.' })
      return
    }

    setBusy(webinar.id)
    setNotice(null)
    try {
      const data = await joinKaryawanSession(webinar.sessionId)
      if (data.meeting_url) {
        window.open(data.meeting_url, '_blank', 'noopener')
      } else {
        setNotice({ tone: 'success', text: `Kehadiran tercatat. Sesi ini diadakan di ${data.location ?? 'lokasi yang ditentukan'}.` })
      }
    } catch (error) {
      setNotice({ tone: 'error', text: toApiError(error).message })
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <Link to="/karyawan" className="inline-flex items-center gap-2 text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Kembali ke Dashboard
      </Link>
      <div className="mt-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-4xl font-extrabold text-slate-800">Webinar Saya</h1>
          <p className="mt-2 text-xl italic text-slate-500">Webinar yang sudah Anda ikuti dan miliki</p>
        </div>
        <Link
          to="/karyawan/catalog?tab=webinar"
          className="inline-flex items-center gap-2 rounded-full border border-[#0085FF] px-5 py-2 text-sm font-bold text-[#0085FF] hover:bg-blue-50"
        >
          <MonitorPlay className="h-4 w-4" aria-hidden />
          Jelajahi Katalog Webinar
        </Link>
      </div>

      {notice && (
        <div className="mt-6">
          <Notice tone={notice.tone} onDismiss={() => setNotice(null)}>
            {notice.text}
          </Notice>
        </div>
      )}

      {catalog.loading && !catalog.data && <Spinner label="Memuat webinar…" />}
      {catalog.error && <ErrorState error={catalog.error} onRetry={catalog.reload} />}

      {catalog.data && webinars.length === 0 && (
        <div className="mt-8 rounded-3xl bg-white shadow-md">
          <EmptyState title="Belum ada webinar" description="Beli webinar dari katalog agar jadwal dan ruang pertemuannya muncul di sini.">
            <Link to="/karyawan/catalog?tab=webinar" className="mt-4 rounded-full bg-[#0085FF] px-6 py-2 text-sm font-bold text-white hover:bg-blue-600">
              Buka Katalog Webinar
            </Link>
          </EmptyState>
        </div>
      )}

      <div className="mt-8 flex flex-wrap items-center justify-between gap-4">
        <h2 className="flex items-center gap-5 text-3xl font-bold text-slate-800">
          <CalendarDays className="h-10 w-10 text-[#0085FF]" aria-hidden />
          Jadwal Webinar Anda
        </h2>
      </div>

      {webinars.length > 0 && (
        <div className="mt-6 grid gap-4 xl:grid-cols-[1.1fr_1fr]">
          {nearest && <FeaturedCard webinar={nearest} busy={busy === nearest.id} onJoin={() => void join(nearest)} />}
          {others.map((webinar) => (
            <WebinarCard key={webinar.id} webinar={webinar} busy={busy === webinar.id} onJoin={() => void join(webinar)} />
          ))}
        </div>
      )}
    </>
  )
}

/** Judul dengan area klik seluas kartu; tombol di dalam kartu berada di atasnya. */
function CardTitle({ webinar }: { webinar: Webinar }) {
  return (
    <h3 className="text-3xl font-bold text-slate-800">
      <Link to={`/karyawan/webinars/${webinar.id}`} className="after:absolute after:inset-0 after:rounded-3xl">
        {webinar.title}
      </Link>
    </h3>
  )
}

function Speaker({ webinar }: { webinar: Webinar }) {
  return (
    <div className="flex min-w-0 items-center gap-6">
      <span className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full bg-slate-900 text-white">
        <User className="h-9 w-9 fill-current" aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-xl text-slate-800">{webinar.speaker}</p>
        <p className="text-slate-500">{webinar.speakerTitle}</p>
      </div>
    </div>
  )
}

/** Aktif mulai 15 menit sebelum sesi sampai sesi selesai. */
function JoinButton({ webinar, busy, className, onJoin }: { webinar: Webinar; busy: boolean; className: string; onJoin: () => void }) {
  const active = canJoin(webinar)
  return (
    <button
      type="button"
      onClick={onJoin}
      disabled={!active || busy}
      title={active ? undefined : 'Aktif mulai 15 menit sebelum sesi dimulai'}
      className={`relative z-10 inline-flex items-center justify-center gap-2 font-bold text-slate-900 disabled:cursor-not-allowed disabled:opacity-40 ${className}`}
    >
      {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      Bergabung
    </button>
  )
}

/** Kartu webinar terdekat: blok biru di kiri. */
function FeaturedCard({ webinar, busy, onJoin }: { webinar: Webinar; busy: boolean; onJoin: () => void }) {
  return (
    <article className="relative flex rounded-3xl bg-white shadow-md transition-shadow hover:shadow-lg">
      <div className="hidden w-36 shrink-0 rounded-3xl bg-[#0085FF] sm:block" aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col p-5">
        <p className="flex items-center gap-4 text-sm font-medium text-[#0085FF]">
          <Clock className="h-5 w-5 shrink-0" aria-hidden />
          {dayLabel(webinar.start)}, {timeRange(webinar)}
        </p>
        <div className="mt-8">
          <CardTitle webinar={webinar} />
        </div>
        <p className="mt-8 max-w-sm text-xl text-slate-500">
          Join Live Webinar {webinar.title} tanggal {fullDate.format(new Date(webinar.start))}
        </p>
        <div className="mt-auto flex flex-col pt-5">
          <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
            <Speaker webinar={webinar} />
            <JoinButton webinar={webinar} busy={busy} onJoin={onJoin} className="rounded-2xl bg-blue-200 px-7 py-4 hover:bg-blue-300" />
          </div>
        </div>
      </div>
    </article>
  )
}

function WebinarCard({ webinar, busy, onJoin }: { webinar: Webinar; busy: boolean; onJoin: () => void }) {
  const date = new Date(webinar.start)

  return (
    <article className="relative flex flex-col rounded-3xl bg-white p-8 shadow-md transition-shadow hover:shadow-lg sm:px-12">
      <div className="flex items-start justify-between gap-4">
        <span className="flex w-28 flex-col items-center rounded-2xl bg-blue-200 py-1 leading-none text-slate-900">
          <span className="text-sm">{shortMonth.format(date)}</span>
          <span className="text-3xl font-extrabold">{dayOfMonth.format(date)}</span>
        </span>
        <span className="rounded-full bg-blue-200 px-10 py-2 text-slate-900">{webinar.category}</span>
      </div>
      <div className="mt-7">
        <CardTitle webinar={webinar} />
      </div>
      <p className="mt-7 flex items-center gap-5 text-xl text-slate-500">
        <History className="h-8 w-8 shrink-0 text-slate-500" strokeWidth={1.5} aria-hidden />
        {timeRange(webinar)}
      </p>
      <div className="mt-auto pt-3">
        <div className="mt-1">
          <Speaker webinar={webinar} />
        </div>
        <div className="mt-3 flex">
          <JoinButton webinar={webinar} busy={busy} onJoin={onJoin} className="w-full rounded-2xl border border-slate-900 bg-white py-4 hover:bg-slate-50" />
        </div>
      </div>
    </article>
  )
}

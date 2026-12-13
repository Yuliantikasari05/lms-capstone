import { ArrowLeft, CalendarDays, ChevronRight, Clock, History, Loader2, Presentation, Search, User } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Notice } from '../../components/ui/Notice'
import { EmptyState, ErrorState, Spinner } from '../../components/ui/States'
import { buyCourse } from '../../features/payments/checkout'
import { toApiError, type ApiError } from '../../lib/api'
import { useApiData } from '../../lib/useApiData'
import { fetchKaryawanCatalog, fetchKaryawanCourses, joinKaryawanSession, type KaryawanCourseCard } from './api'
import { CourseTabs, useCourseTab } from './CourseTabs'
import { canJoin, isFinished, timeRange, toWebinar, type Webinar } from './webinarData'

const fullDate = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' })
const shortMonth = new Intl.DateTimeFormat('id-ID', { month: 'short', timeZone: 'Asia/Jakarta' })
const dayOfMonth = new Intl.DateTimeFormat('id-ID', { day: 'numeric', timeZone: 'Asia/Jakarta' })
const shortDate = new Intl.DateTimeFormat('id-ID', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Asia/Jakarta' })

type NoticeState = { tone: 'success' | 'error'; text: string } | null

/** Contoh: "Besok", "Hari ini", atau "Sen, 9 Nov". */
function dayLabel(iso: string): string {
  const startOfDay = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime()
  const date = new Date(iso)
  const days = Math.round((startOfDay(date) - startOfDay(new Date())) / 86_400_000)
  if (days === 0) return 'Hari ini'
  if (days === 1) return 'Besok'
  return shortDate.format(date)
}

/** Yang sudah terjadwal lebih dulu (paling dekat di depan), yang jadwalnya menyusul di belakang. */
function byStart(a: Webinar, b: Webinar): number {
  if (a.scheduled !== b.scheduled) return a.scheduled ? -1 : 1
  return a.start.localeCompare(b.start)
}

/**
 * Webinar (/karyawan/webinars): tab "Webinar Saya" berisi webinar yang sudah dibeli,
 * tab "Jelajahi Webinar" berisi webinar yang belum dibeli dan bisa didaftarkan.
 */
export default function KaryawanWebinar() {
  const [tab, setTab] = useCourseTab()
  const mine = useApiData(() => fetchKaryawanCourses('webinar'), [])
  const catalog = useApiData(() => fetchKaryawanCatalog('webinar'), [])
  const [busy, setBusy] = useState<number | null>(null)
  const [notice, setNotice] = useState<NoticeState>(null)

  function changeTab(next: typeof tab) {
    setNotice(null)
    setTab(next)
  }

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

  async function register(webinar: Webinar) {
    if (busy !== null) return
    setBusy(webinar.id)
    setNotice(null)
    try {
      const outcome = await buyCourse(webinar.id)
      if (outcome === 'paid') {
        mine.reload()
        catalog.reload()
        setTab('saya')
        setNotice({ tone: 'success', text: `Pendaftaran berhasil. ${webinar.title} sudah ada di Webinar Saya.` })
      } else if (outcome === 'pending') {
        catalog.reload()
        setNotice({ tone: 'success', text: 'Pembayaran menunggu penyelesaian. Statusnya dapat dilihat di halaman Pembayaran.' })
      } else {
        setNotice({ tone: 'error', text: 'Pembayaran belum selesai. Anda dapat mencoba lagi.' })
      }
    } catch (error) {
      setNotice({ tone: 'error', text: toApiError(error).message })
    } finally {
      setBusy(null)
    }
  }

  return (
    <>
      <Link to="/karyawan" className="inline-flex items-center gap-2 text-sm text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Kembali ke Dashboard
      </Link>
      <h1 className="mt-5 text-4xl font-extrabold text-slate-800">Webinar</h1>
      <CourseTabs tab={tab} onChange={changeTab} mine="Webinar Saya" explore="Jelajahi Webinar" />

      {notice && (
        <div className="mt-6">
          <Notice tone={notice.tone} onDismiss={() => setNotice(null)}>
            {notice.text}
          </Notice>
        </div>
      )}

      {tab === 'saya' ? (
        <MyWebinars state={mine} busy={busy} onJoin={(webinar) => void join(webinar)} onExplore={() => changeTab('jelajahi')} />
      ) : (
        <ExploreWebinars state={catalog} busy={busy} onRegister={(webinar) => void register(webinar)} />
      )}
    </>
  )
}

interface ListState {
  data: KaryawanCourseCard[] | null
  error: ApiError | null
  loading: boolean
  reload: () => void
}

function MyWebinars({ state, busy, onJoin, onExplore }: { state: ListState; busy: number | null; onJoin: (webinar: Webinar) => void; onExplore: () => void }) {
  if (state.loading && !state.data) return <Spinner label="Memuat webinar…" />
  if (state.error) return <ErrorState error={state.error} onRetry={state.reload} />

  const webinars = (state.data ?? []).map(toWebinar)
  const upcoming = webinars.filter((webinar) => !isFinished(webinar)).sort(byStart)
  const finished = webinars.filter((webinar) => isFinished(webinar)).sort((a, b) => b.start.localeCompare(a.start))
  const [nearest, ...others] = upcoming

  return (
    <>
      <h2 className="mt-6 flex items-center gap-5 text-3xl font-bold text-slate-800">
        <CalendarDays className="h-10 w-10 shrink-0 text-[#0085FF]" aria-hidden />
        Upcoming Live Sessions
      </h2>

      {nearest ? (
        <div className="mt-6 grid gap-4 xl:grid-cols-[1.1fr_1fr]">
          <FeaturedCard
            webinar={nearest}
            badge={<RegisteredBadge />}
            action={<JoinButton webinar={nearest} busy={busy === nearest.id} onJoin={() => onJoin(nearest)} className="rounded-2xl bg-blue-200 px-7 py-4 hover:bg-blue-300" />}
            inlineAction
          />
          {others.map((webinar) => (
            <WebinarCard
              key={webinar.id}
              webinar={webinar}
              badge={<RegisteredBadge />}
              action={
                <JoinButton webinar={webinar} busy={busy === webinar.id} onJoin={() => onJoin(webinar)} className="w-full rounded-2xl border border-slate-900 bg-white py-4 hover:bg-slate-50" />
              }
            />
          ))}
        </div>
      ) : (
        <p className="mt-6 rounded-3xl bg-white px-6 py-10 text-center text-slate-500 shadow-md">Belum ada sesi webinar mendatang.</p>
      )}

      <ExploreBanner onExplore={onExplore} />

      {finished.length > 0 && (
        <section aria-labelledby="webinar-selesai" className="mt-10">
          <h2 id="webinar-selesai" className="text-xl font-bold text-slate-800">
            Webinar Selesai
          </h2>
          <ul className="mt-4 divide-y divide-slate-100 rounded-3xl bg-white shadow-md">
            {finished.map((webinar) => (
              <li key={webinar.id} className="relative flex flex-wrap items-center justify-between gap-3 px-6 py-4 hover:bg-slate-50">
                <div className="min-w-0">
                  <Link to={`/karyawan/webinars/${webinar.id}`} className="font-bold text-slate-800 after:absolute after:inset-0">
                    {webinar.title}
                  </Link>
                  <p className="text-sm text-slate-500">
                    {fullDate.format(new Date(webinar.start))} · {timeRange(webinar)} · {webinar.speaker}
                  </p>
                </div>
                <span className="rounded-full bg-slate-100 px-4 py-1 text-xs font-semibold text-slate-600">Selesai</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}

function ExploreWebinars({ state, busy, onRegister }: { state: ListState; busy: number | null; onRegister: (webinar: Webinar) => void }) {
  const [query, setQuery] = useState('')

  const keyword = query.trim().toLowerCase()
  // Webinar yang sesinya sudah lewat tidak ditawarkan lagi.
  const available = (state.data ?? [])
    .filter((card) => !card.is_enrolled)
    .map(toWebinar)
    .filter((webinar) => !isFinished(webinar))
    .sort(byStart)
  const webinars = available.filter((webinar) => webinar.title.toLowerCase().includes(keyword))
  const [first, ...others] = webinars

  const registerButton = (webinar: Webinar) => (
    <button
      type="button"
      onClick={() => onRegister(webinar)}
      disabled={busy !== null}
      className="relative z-10 inline-flex w-full items-center justify-center gap-2 rounded-2xl bg-blue-200 py-4 font-bold text-slate-900 hover:bg-blue-300 disabled:cursor-not-allowed disabled:opacity-60"
    >
      {busy === webinar.id && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
      Daftar Sekarang
    </button>
  )

  return (
    <>
      <label className="mt-5 flex max-w-md items-center gap-4 px-6">
        <Search className="h-6 w-6 shrink-0 text-slate-400" aria-hidden />
        <span className="sr-only">Cari webinar</span>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Cari Webinar"
          className="w-full border-b border-transparent bg-transparent py-1 text-xl font-bold text-slate-800 placeholder:text-slate-400 focus:border-[#0085FF] focus:outline-none"
        />
      </label>

      {state.loading && !state.data && <Spinner label="Memuat webinar…" />}
      {state.error && <ErrorState error={state.error} onRetry={state.reload} />}

      {state.data && available.length === 0 && (
        <div className="mt-6 rounded-3xl bg-white shadow-md">
          <EmptyState title="Belum ada webinar baru" description="Semua webinar sudah Anda ikuti, atau belum ada webinar yang dibuka." />
        </div>
      )}
      {state.data && available.length > 0 && webinars.length === 0 && (
        <p className="mt-6 rounded-3xl bg-white px-6 py-10 text-center text-slate-500 shadow-md">Tidak ada webinar yang cocok.</p>
      )}

      {first && (
        <div className="mt-6 grid gap-4 xl:grid-cols-[1.1fr_1fr]">
          <FeaturedCard webinar={first} badge={<PriceBadge webinar={first} />} action={registerButton(first)} />
          {others.map((webinar) => (
            <WebinarCard key={webinar.id} webinar={webinar} badge={<PriceBadge webinar={webinar} />} action={registerButton(webinar)} />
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

function RegisteredBadge() {
  return <span className="shrink-0 rounded-full border border-emerald-500 bg-emerald-50 px-6 py-0.5 text-[11px] font-medium text-emerald-700">Terdaftar</span>
}

function PriceBadge({ webinar }: { webinar: Webinar }) {
  return <span className="shrink-0 rounded-full border border-[#0085FF] px-6 py-0.5 text-[11px] font-medium text-[#0085FF]">{webinar.priceLabel}</span>
}

/** Aktif mulai 15 menit sebelum sesi sampai sesi selesai. */
function JoinButton({ webinar, busy, className, onJoin }: { webinar: Webinar; busy: boolean; className: string; onJoin: () => void }) {
  const active = webinar.scheduled && canJoin(webinar)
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

/**
 * Kartu webinar paling dekat: blok biru di kiri.
 * inlineAction: tombol sejajar pembicara (Webinar Saya); selain itu tombol selebar kartu di bawahnya (Jelajahi).
 */
function FeaturedCard({ webinar, badge, action, inlineAction = false }: { webinar: Webinar; badge: ReactNode; action: ReactNode; inlineAction?: boolean }) {
  const description = webinar.scheduled
    ? `Join Live Webinar ${webinar.title} tanggal ${fullDate.format(new Date(webinar.start))}`
    : webinar.tagline || 'Jadwal webinar akan diumumkan.'

  return (
    <article className="relative flex rounded-3xl bg-white shadow-md transition-shadow hover:shadow-lg">
      <div className="hidden w-36 shrink-0 rounded-3xl bg-[#0085FF] sm:block" aria-hidden />
      <div className="flex min-w-0 flex-1 flex-col p-5">
        <p className="flex items-center gap-4 text-sm font-medium text-[#0085FF]">
          <Clock className="h-5 w-5 shrink-0" aria-hidden />
          {webinar.scheduled ? `${dayLabel(webinar.start)}, ${timeRange(webinar)}` : 'Jadwal menyusul'}
        </p>
        <div className="mt-8">
          <CardTitle webinar={webinar} />
        </div>
        <p className="mt-6 max-w-sm text-xl text-slate-500">{description}</p>
        <div className="mt-auto pt-5">
          {inlineAction ? (
            <>
              <div className="flex justify-end">{badge}</div>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-4">
                <Speaker webinar={webinar} />
                {action}
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <Speaker webinar={webinar} />
                {badge}
              </div>
              <div className="mt-4">{action}</div>
            </>
          )}
        </div>
      </div>
    </article>
  )
}

function WebinarCard({ webinar, badge, action }: { webinar: Webinar; badge: ReactNode; action: ReactNode }) {
  const date = new Date(webinar.start)

  return (
    <article className="relative flex flex-col rounded-3xl bg-white p-8 shadow-md transition-shadow hover:shadow-lg sm:px-12">
      <div className="flex items-start justify-between gap-4">
        <span className="flex w-28 flex-col items-center justify-center rounded-2xl bg-blue-200 py-1 leading-none text-slate-900">
          {webinar.scheduled ? (
            <>
              <span className="text-sm">{shortMonth.format(date)}</span>
              <span className="text-3xl font-extrabold">{dayOfMonth.format(date)}</span>
            </>
          ) : (
            <span className="py-3 text-xs font-semibold">Segera</span>
          )}
        </span>
        <span className="rounded-full bg-blue-200 px-10 py-2 text-slate-900">{webinar.category}</span>
      </div>
      <div className="mt-7">
        <CardTitle webinar={webinar} />
      </div>
      <p className="mt-5 flex items-center gap-5 text-xl text-slate-500">
        <History className="h-8 w-8 shrink-0 text-slate-500" strokeWidth={1.5} aria-hidden />
        {webinar.scheduled ? timeRange(webinar) : 'Jadwal menyusul'}
      </p>
      <div className="mt-auto pt-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <Speaker webinar={webinar} />
          {badge}
        </div>
        <div className="mt-4 flex">{action}</div>
      </div>
    </article>
  )
}

function ExploreBanner({ onExplore }: { onExplore: () => void }) {
  return (
    <div className="mt-6 flex flex-wrap items-center gap-6 rounded-3xl bg-white px-8 py-6 shadow-md sm:px-14">
      <Presentation className="h-10 w-10 shrink-0 text-slate-900" aria-hidden />
      <div className="min-w-0 flex-1">
        <p className="font-bold text-slate-900">Belum ada webinar lain?</p>
        <p className="text-xs text-slate-500">Jelajahi berbagai webinar menarik yang tersedia untuk Anda</p>
      </div>
      <button type="button" onClick={onExplore} className="group flex items-center gap-6">
        <span className="rounded-full bg-blue-200 px-6 py-1.5 text-xs font-bold text-slate-700 group-hover:bg-blue-300">Jelajahi Webinar</span>
        <span className="rounded-full bg-slate-200 px-4 py-1 text-slate-700 group-hover:bg-slate-300" aria-hidden>
          <ChevronRight className="h-4 w-4" />
        </span>
      </button>
    </div>
  )
}

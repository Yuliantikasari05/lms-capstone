import { ArrowLeft, BookOpen, CalendarDays, Loader2, Search, ShoppingBag, User } from 'lucide-react'
import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { Notice } from '../../components/ui/Notice'
import { EmptyState, ErrorState, Spinner } from '../../components/ui/States'
import { buyCourse } from '../../features/payments/checkout'
import { toApiError } from '../../lib/api'
import { useApiData } from '../../lib/useApiData'
import { fetchKaryawanCatalog, type KaryawanCourseCard, type KaryawanCourseType } from './api'

type Tab = KaryawanCourseType

const TABS: { key: Tab; label: string }[] = [
  { key: 'training', label: 'Pelatihan' },
  { key: 'webinar', label: 'Webinar' },
]

const dateFormat = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' })

/**
 * Katalog pelatihan & webinar yang BELUM dibeli — dipisah dari halaman Pelatihan/Webinar Saya
 * agar berfungsi seperti katalog e-commerce: jelajah, lihat harga, lalu beli.
 */
export default function KaryawanKatalog() {
  const [params, setParams] = useSearchParams()
  const initial = params.get('tab')
  const [tab, setTab] = useState<Tab>(initial === 'webinar' ? 'webinar' : 'training')
  const [query, setQuery] = useState('')
  const [buying, setBuying] = useState<number | null>(null)
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const catalog = useApiData(fetchKaryawanCatalog, [])

  const keyword = query.trim().toLowerCase()
  const items = (catalog.data ?? [])
    .filter((item) => item.type === tab && !item.is_enrolled)
    .filter((item) => item.title.toLowerCase().includes(keyword))

  function changeTab(next: Tab) {
    setTab(next)
    const search = new URLSearchParams(params)
    search.set('tab', next)
    setParams(search, { replace: true })
  }

  async function buy(item: KaryawanCourseCard) {
    if (buying !== null) return
    setBuying(item.id)
    setNotice(null)
    try {
      const outcome = await buyCourse(item.id)
      if (outcome === 'paid') {
        setNotice({ tone: 'success', text: `Pembayaran berhasil. ${item.title} sudah ada di daftar Pelatihan/Webinar Anda.` })
        catalog.reload()
      } else if (outcome === 'pending') {
        setNotice({ tone: 'success', text: 'Pembayaran menunggu penyelesaian. Statusnya dapat dilihat di halaman Pembayaran.' })
        catalog.reload()
      } else {
        setNotice({ tone: 'error', text: 'Pembayaran belum selesai. Anda dapat mencoba lagi.' })
      }
    } catch (error) {
      setNotice({ tone: 'error', text: toApiError(error).message })
    } finally {
      setBuying(null)
    }
  }

  return (
    <>
      <Link to="/karyawan" className="inline-flex items-center gap-2 text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Kembali ke Dashboard
      </Link>

      <div className="mt-5 flex flex-wrap items-start justify-between gap-6">
        <div>
          <h1 className="text-4xl font-extrabold text-slate-800">Katalog Pelatihan</h1>
          <p className="mt-2 text-2xl italic text-slate-500">Temukan pelatihan dan webinar baru untuk dikembangkan</p>
        </div>
        <label className="relative w-full max-w-sm">
          <span className="sr-only">Cari di katalog</span>
          <Search className="pointer-events-none absolute left-8 top-1/2 h-6 w-6 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Cari pelatihan atau webinar..."
            className="w-full rounded-full border border-slate-200 bg-white py-4 pl-20 pr-6 font-semibold italic text-slate-800 shadow-md placeholder:text-slate-400 focus:border-[#0085FF] focus:outline-none"
          />
        </label>
      </div>

      <div className="mt-6 flex flex-wrap gap-3" role="tablist" aria-label="Jenis katalog">
        {TABS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => changeTab(key)}
            className={`rounded-full px-8 py-2.5 text-sm font-bold transition-colors ${
              tab === key ? 'bg-[#0085FF] text-white' : 'border border-slate-300 bg-white text-slate-700 hover:border-slate-400'
            }`}
          >
            {label}
          </button>
        ))}
        <span className="ml-auto flex items-center gap-2 text-sm text-slate-500">
          <ShoppingBag className="h-4 w-4" aria-hidden />
          {items.length} item belum dimiliki
        </span>
      </div>

      {notice && (
        <div className="mt-6">
          <Notice tone={notice.tone} onDismiss={() => setNotice(null)}>
            {notice.text}
          </Notice>
        </div>
      )}

      {catalog.loading && !catalog.data && <Spinner label="Memuat katalog…" />}
      {catalog.error && <ErrorState error={catalog.error} onRetry={catalog.reload} />}

      {catalog.data && items.length === 0 && (
        <div className="mt-8 rounded-3xl bg-white shadow-md">
          <EmptyState
            title={tab === 'training' ? 'Katalog pelatihan kosong' : 'Katalog webinar kosong'}
            description="Semua pelatihan pada jenis ini sudah Anda miliki, atau belum ada yang diterbitkan."
          />
        </div>
      )}

      {items.length > 0 && (
        <div className="mt-8 grid gap-7 md:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <CatalogCard key={item.id} item={item} buying={buying === item.id} onBuy={() => void buy(item)} />
          ))}
        </div>
      )}
    </>
  )
}

function CatalogCard({ item, buying, onBuy }: { item: KaryawanCourseCard; buying: boolean; onBuy: () => void }) {
  const isWebinar = item.type === 'webinar'
  const session = item.next_session?.starts_at ? dateFormat.format(new Date(item.next_session.starts_at)) : null

  return (
    <article className="relative flex flex-col overflow-hidden rounded-3xl bg-white shadow-md transition-shadow hover:shadow-lg">
      <div className={`relative h-40 ${isWebinar ? 'bg-slate-800' : 'bg-[#0085FF]'}`}>
        <span className="absolute left-5 top-4 rounded-full bg-white/25 px-4 py-1 text-xs font-bold text-white">
          {item.modules_count} modul
        </span>
        <span className="absolute right-5 top-4 rounded-full bg-white px-4 py-1 text-xs font-bold text-slate-800">
          {item.is_free ? 'Gratis' : item.price_label}
        </span>
        <span className="absolute bottom-4 left-5 inline-flex items-center gap-2 rounded-full bg-white/20 px-3 py-1 text-xs font-semibold text-white">
          {isWebinar ? <CalendarDays className="h-3.5 w-3.5" aria-hidden /> : <BookOpen className="h-3.5 w-3.5" aria-hidden />}
          {item.type_label}
        </span>
      </div>

      <div className="flex flex-1 flex-col p-7">
        <h2 className="text-xl font-extrabold text-slate-800">
          <Link to={isWebinar ? `/karyawan/webinars/${item.id}` : `/karyawan/trainings/${item.id}`} className="after:absolute after:inset-0 after:rounded-3xl">
            {item.title}
          </Link>
        </h2>
        <p className="mt-2 line-clamp-3 flex-1 text-sm italic text-slate-500">{item.description ?? 'Deskripsi menyusul.'}</p>

        <p className="mt-4 flex items-center gap-2 text-xs text-slate-500">
          <User className="h-4 w-4 text-slate-400" aria-hidden />
          {item.mentor ?? 'Mentor'}
        </p>
        <p className="mt-1 flex items-center gap-2 text-xs text-slate-500">
          <CalendarDays className="h-4 w-4 text-slate-400" aria-hidden />
          {session ? `Sesi berikutnya: ${session}` : item.duration_minutes > 0 ? `Durasi ${Math.round(item.duration_minutes / 60)} jam` : 'Jadwal menyusul'}
        </p>

        <div className="relative z-10 mt-5 flex items-center justify-between gap-3 border-t border-slate-100 pt-4">
          <span className="text-lg font-extrabold text-slate-800">{item.is_free ? 'Gratis' : item.price_label}</span>
          <button
            type="button"
            onClick={onBuy}
            disabled={buying}
            className="flex items-center gap-2 rounded-full bg-[#0085FF] px-6 py-2.5 text-sm font-bold text-white hover:bg-blue-600 disabled:opacity-60"
          >
            {buying && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
            {item.is_free ? 'Ikuti Gratis' : 'Beli'}
          </button>
        </div>
      </div>
    </article>
  )
}

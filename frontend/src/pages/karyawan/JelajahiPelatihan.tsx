import { BookOpen, CalendarDays, Loader2, Search, User } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Notice } from '../../components/ui/Notice'
import { EmptyState, ErrorState, Spinner } from '../../components/ui/States'
import { buyCourse } from '../../features/payments/checkout'
import { toApiError } from '../../lib/api'
import { useApiData } from '../../lib/useApiData'
import { fetchKaryawanCatalog, type KaryawanCourseCard } from './api'

const dateFormat = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' })

/**
 * Tab "Jelajahi Pelatihan": pelatihan yang BELUM dibeli, lengkap dengan harga dan tombol beli.
 * onPurchased dipanggil setelah pembayaran lunas agar daftar Pelatihan Saya dimuat ulang.
 */
export function JelajahiPelatihan({ onPurchased }: { onPurchased: (title: string) => void }) {
  const [query, setQuery] = useState('')
  const [buying, setBuying] = useState<number | null>(null)
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const catalog = useApiData(() => fetchKaryawanCatalog('training'), [])

  const keyword = query.trim().toLowerCase()
  const available = (catalog.data ?? []).filter((item) => !item.is_enrolled)
  const items = available.filter((item) => item.title.toLowerCase().includes(keyword))

  async function buy(item: KaryawanCourseCard) {
    if (buying !== null) return
    setBuying(item.id)
    setNotice(null)
    try {
      const outcome = await buyCourse(item.id)
      if (outcome === 'paid') {
        onPurchased(item.title)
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
      <label className="mt-5 flex max-w-md items-center gap-4 px-6">
        <Search className="h-6 w-6 shrink-0 text-slate-400" aria-hidden />
        <span className="sr-only">Cari pelatihan</span>
        <input
          type="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Cari Pelatihan"
          className="w-full border-b border-transparent bg-transparent py-1 text-xl font-bold text-slate-800 placeholder:text-slate-400 focus:border-[#0085FF] focus:outline-none"
        />
      </label>

      {notice && (
        <div className="mt-6">
          <Notice tone={notice.tone} onDismiss={() => setNotice(null)}>
            {notice.text}
          </Notice>
        </div>
      )}

      {catalog.loading && !catalog.data && <Spinner label="Memuat pelatihan…" />}
      {catalog.error && <ErrorState error={catalog.error} onRetry={catalog.reload} />}

      {catalog.data && available.length === 0 && (
        <div className="mt-8 rounded-3xl bg-white shadow-md">
          <EmptyState title="Belum ada pelatihan baru" description="Semua pelatihan sudah Anda miliki, atau belum ada pelatihan yang diterbitkan." />
        </div>
      )}
      {catalog.data && available.length > 0 && items.length === 0 && (
        <p className="mt-8 rounded-3xl bg-white px-6 py-12 text-center text-slate-500 shadow-md">Tidak ada pelatihan yang cocok.</p>
      )}

      {items.length > 0 && (
        <div className="mt-8 grid gap-7 md:grid-cols-2 xl:grid-cols-3">
          {items.map((item) => (
            <CatalogCard key={item.id} item={item} buying={buying === item.id} disabled={buying !== null} onBuy={() => void buy(item)} />
          ))}
        </div>
      )}
    </>
  )
}

function CatalogCard({ item, buying, disabled, onBuy }: { item: KaryawanCourseCard; buying: boolean; disabled: boolean; onBuy: () => void }) {
  const session = item.next_session?.starts_at ? dateFormat.format(new Date(item.next_session.starts_at)) : null

  return (
    <article className="relative flex flex-col overflow-hidden rounded-3xl bg-white shadow-md transition-shadow hover:shadow-lg">
      <div className="relative h-40 bg-[#0085FF]">
        <span className="absolute left-5 top-4 rounded-full bg-white/25 px-4 py-1 text-xs font-bold text-white">{item.modules_count} modul</span>
        <span className="absolute right-5 top-4 rounded-full bg-white px-4 py-1 text-xs font-bold text-slate-800">{item.is_free ? 'Gratis' : item.price_label}</span>
        <span className="absolute bottom-4 left-5 inline-flex items-center gap-2 rounded-full bg-white/20 px-3 py-1 text-xs font-semibold text-white">
          <BookOpen className="h-3.5 w-3.5" aria-hidden />
          {item.type_label}
        </span>
      </div>

      <div className="flex flex-1 flex-col p-7">
        <h2 className="text-xl font-extrabold text-slate-800">
          <Link to={`/karyawan/trainings/${item.id}`} className="after:absolute after:inset-0 after:rounded-3xl">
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
            disabled={disabled}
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

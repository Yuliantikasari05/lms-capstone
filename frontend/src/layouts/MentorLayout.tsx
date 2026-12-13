import { useEffect, useRef, useState } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { AccountControls } from '../components/AccountControls'
import { useAuth } from '../auth/AuthContext'
import { BRAND_ICON, ROLE_CONFIG, itemHref } from '../config/navigation'

const config = ROLE_CONFIG.mentor

/** Tinggi header: h-16 (64px) + garis bawah 1px. */
const HEADER_HEIGHT = 65

/** Jari-jari lengkungan sudut atas tab (px). */
const FLARE_RADIUS = 20

/**
 * Lengkungan cekung di sudut atas tab: garis bawah header melengkung turun menyambung ke sisi tab.
 * Sisi kanan = cermin sisi kiri. Isi putih, garis slate-200 (sama dengan garis header).
 */
function Flare({ side }: { side: 'left' | 'right' }) {
  const r = FLARE_RADIUS
  return (
    // Lebar r+1: kolom 1px terakhir menutup garis tepi tab di bagian atas agar lengkungan menyambung mulus.
    <svg
      aria-hidden
      width={r + 1}
      height={r}
      viewBox={`0 0 ${r + 1} ${r}`}
      className={`absolute top-0 ${side === 'left' ? '' : '-scale-x-100'}`}
      style={{ [side]: -r }}
    >
      <path d={`M0 0H${r + 1}V${r}H${r}A${r} ${r} 0 0 0 0 0Z`} fill="#fff" />
      <path d={`M0 0.5A${r + 0.5} ${r - 0.5} 0 0 1 ${r + 0.5} ${r}`} fill="none" stroke="#e2e8f0" />
    </svg>
  )
}

function MenuLinks({ centered = false }: { centered?: boolean }) {
  return (
    <ul className={`flex min-w-max gap-1 ${centered ? 'justify-center' : ''}`}>
      {config.items.map((item) => (
        <li key={item.key}>
          <NavLink
            to={itemHref('mentor', item)}
            end={item.path === ''}
            className={({ isActive }) =>
              `flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-medium transition-colors ${
                isActive ? 'bg-brand-500 text-white' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
              }`
            }
          >
            <item.icon className="h-4 w-4" aria-hidden />
            {item.label}
          </NavLink>
        </li>
      ))}
    </ul>
  )
}

/**
 * true saat navigasi sudah tergulir sampai menyentuh header.
 * Diamati dengan IntersectionObserver: navigasi tidak lagi utuh di bawah header dan posisinya di atas garis header.
 */
function useTouchesHeader(enabled: boolean) {
  const ref = useRef<HTMLElement>(null)
  const [touching, setTouching] = useState(false)

  useEffect(() => {
    const element = ref.current
    if (!enabled || !element) {
      setTouching(false)
      return
    }
    const observer = new IntersectionObserver(
      ([entry]) => setTouching(entry.intersectionRatio < 1 && entry.boundingClientRect.top < HEADER_HEIGHT),
      { rootMargin: `-${HEADER_HEIGHT}px 0px 0px 0px`, threshold: [0, 1] },
    )
    observer.observe(element)
    return () => observer.disconnect()
  }, [enabled])

  return { ref, touching }
}

/** Layout Mentor untuk navigasi utama dan halaman role. */
export function MentorLayout() {
  const BrandIcon = BRAND_ICON
  const { user } = useAuth()
  const { pathname } = useLocation()
  const isNestedDetail = /^\/mentor\/(courses\/[^/]+|users\/[^/]+)\/?$/.test(pathname)
  const { ref: navRef, touching } = useTouchesHeader(!isNestedDetail)

  return (
    <div className="flex min-h-screen flex-col">
      {/*
        Header menempel di atas saat digulir. Begitu navigasi menu menyentuh header, menu tampil sebagai
        tab di tengah yang menggantung dari header (sudut atas melengkung, sudut bawah membulat).
        Tab berada di dalam header agar menu akun (dropdown) tetap tampil di atasnya.
      */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white text-slate-900 shadow-sm">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6">
          <Link to="/mentor" className="flex items-center gap-3" aria-label="Kembali ke dashboard">
            <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-500 text-white">
              <BrandIcon className="h-5 w-5" aria-hidden />
            </span>
            <span className="hidden text-lg font-semibold sm:inline">Learnify LMS</span>
          </Link>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">{config.label}</span>
          <div className="flex-1" />
          <AccountControls />
        </div>

        {touching && (
          <nav
            aria-label={`Navigasi ${config.label}`}
            className="absolute left-1/2 top-full z-10 -mt-px w-max max-w-[calc(100vw-4rem)] -translate-x-1/2"
          >
            <Flare side="left" />
            <Flare side="right" />
            <div className="overflow-x-auto rounded-b-2xl border border-t-0 border-slate-200 bg-white px-3 pb-2 pt-1.5 shadow-md">
              <MenuLinks centered />
            </div>
          </nav>
        )}
      </header>

      <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
        {!isNestedDetail && (
          <>
            <section className="mb-3 rounded-xl border border-slate-200 bg-white p-5 shadow-sm sm:p-6">
              <h1 className="text-xl font-bold text-slate-900 sm:text-2xl">Selamat datang, {user?.name ?? ''}! 👋</h1>
              <p className="mt-1 max-w-xl text-sm text-slate-600">Kelola jadwal bimbingan, kelas dan berinteraksilah dengan siswa Anda.</p>
            </section>
            {/* Navigasi biasa; disembunyikan (ruangnya tetap) selama versi tab tampil di header. */}
            <nav
              ref={navRef}
              aria-label={`Navigasi ${config.label}`}
              aria-hidden={touching || undefined}
              className={`mb-5 overflow-x-auto rounded-xl border border-slate-200 bg-white p-2 shadow-md ${touching ? 'invisible' : ''}`}
            >
              <MenuLinks />
            </nav>
          </>
        )}
        <Outlet />
      </main>
    </div>
  )
}

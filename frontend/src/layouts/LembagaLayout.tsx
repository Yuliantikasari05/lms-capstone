import { Building2, Menu, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { AccountControls } from '../components/AccountControls'
import { BRAND_ICON, ROLE_CONFIG, itemHref } from '../config/navigation'

const config = ROLE_CONFIG.lembaga

/** Layout Lembaga Bimbingan: header + navigasi horizontal di atas. */
export function LembagaLayout() {
  const [open, setOpen] = useState(false)
  const { pathname } = useLocation()
  const BrandIcon = BRAND_ICON
  const isDashboard = pathname.replace(/\/$/, '') === '/lembaga'
  const isModulesPage = pathname.startsWith('/lembaga/modules')
  const isExplorePage = pathname.replace(/\/$/, '') === '/lembaga/explore'
  const isStudentsPage = pathname.startsWith('/lembaga/students')
  const isVouchersPage = pathname.replace(/\/$/, '') === '/lembaga/vouchers'
  const isSettingsPage = pathname.replace(/\/$/, '') === '/lembaga/settings'
  const hasPageNavigation = isDashboard || isModulesPage || isExplorePage || isStudentsPage || isVouchersPage || isSettingsPage

  useEffect(() => setOpen(false), [pathname])

  return (
    <div className="flex min-h-screen flex-col font-poppins">
      <header className="border-b border-slate-200 bg-white text-slate-900 shadow-sm">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-brand-500 text-white">
            <BrandIcon className="h-5 w-5" aria-hidden />
          </span>
          <span className="hidden text-lg font-semibold sm:inline">Learnify LMS</span>
          <span className="inline-flex h-8 items-center gap-1.5 rounded-full border border-brand-100 bg-brand-50 px-3 text-xs font-semibold tracking-wide text-brand-700 shadow-sm">
            <Building2 className="h-4 w-4" aria-hidden />
            {config.label}
          </span>
          <div className="flex-1" />
          <AccountControls />
          {!hasPageNavigation && (
            <button
              type="button"
              className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 md:hidden"
              onClick={() => setOpen(!open)}
              aria-expanded={open}
              aria-label={open ? 'Tutup menu' : 'Buka menu'}
            >
              {open ? <X className="h-5 w-5" aria-hidden /> : <Menu className="h-5 w-5" aria-hidden />}
            </button>
          )}
        </div>
      </header>

      {!hasPageNavigation && (
        <nav aria-label={`Navigasi ${config.label}`} className="border-b border-slate-200 bg-white">
          <ul
            className={`mx-auto max-w-7xl px-2 sm:px-4 md:flex md:overflow-x-auto ${open ? 'flex flex-col py-2' : 'hidden'}`}
          >
            {config.items.filter((item) => item.key !== 'profile').map((item) => (
              <li key={item.key} className="md:shrink-0">
                <NavLink
                  to={itemHref('lembaga', item)}
                  end={item.path === ''}
                  className={({ isActive }) =>
                    `flex items-center gap-2 whitespace-nowrap px-3 py-3 text-sm font-medium transition-colors md:border-b-2 ${
                      isActive
                        ? 'text-brand-700 md:border-gold-500'
                        : 'text-slate-600 hover:text-ink-900 md:border-transparent'
                    }`
                  }
                >
                  <item.icon className="h-4 w-4" aria-hidden />
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
      )}

      <main className="mx-auto w-full max-w-7xl flex-1 p-4 sm:p-6">
        <Outlet />
      </main>
    </div>
  )
}

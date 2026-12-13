import { Search } from 'lucide-react'
import { useSearchParams } from 'react-router-dom'

export type CourseTab = 'saya' | 'jelajahi'

/** Tab aktif dari alamat (?tab=jelajahi), agar tautan "Jelajahi" bisa langsung membuka tab kedua. */
export function useCourseTab(): [CourseTab, (tab: CourseTab) => void] {
  const [params, setParams] = useSearchParams()
  const tab: CourseTab = params.get('tab') === 'jelajahi' ? 'jelajahi' : 'saya'

  function change(next: CourseTab) {
    const search = new URLSearchParams(params)
    if (next === 'jelajahi') search.set('tab', 'jelajahi')
    else search.delete('tab')
    setParams(search, { replace: true })
  }

  return [tab, change]
}

/** Dua tab berdampingan: "<Jenis> Saya" (yang sudah dimiliki) dan "Jelajahi <Jenis>" (yang bisa dibeli). */
export function CourseTabs({ tab, onChange, mine, explore }: { tab: CourseTab; onChange: (tab: CourseTab) => void; mine: string; explore: string }) {
  const tabs: { key: CourseTab; label: string; search: boolean }[] = [
    { key: 'saya', label: mine, search: false },
    { key: 'jelajahi', label: explore, search: true },
  ]

  return (
    <div className="mt-3 flex w-full max-w-xl rounded-2xl bg-slate-100" role="tablist" aria-label={`${mine} atau ${explore}`}>
      {tabs.map(({ key, label, search }) => {
        const active = tab === key
        return (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(key)}
            className={`flex flex-1 items-center justify-center gap-3 rounded-2xl px-5 py-3 text-lg font-extrabold transition-colors sm:text-xl ${
              active ? 'bg-[#0085FF] text-white' : 'text-slate-500 hover:text-slate-700'
            }`}
          >
            {search && <Search className="h-5 w-5 shrink-0" aria-hidden />}
            {label}
          </button>
        )
      })}
    </div>
  )
}

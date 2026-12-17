import { MessageSquareText, Star } from 'lucide-react'
import { useMemo, useState } from 'react'
import { EmptyState, ErrorState, Spinner } from '../../components/ui/States'
import { api } from '../../lib/api'
import { useApiData } from '../../lib/useApiData'

/*
 * Rating & komentar materi untuk pengelola kursus (Mentor pengampu, Lembaga pemilik program, Admin).
 * Sumber: GET /courses/{course}/material-ratings (backend menegakkan kepemilikan kursus).
 */

interface RatingSummary {
  average: number | null
  count: number
  comments: number
  raters: number
  materials_total: number
  materials_rated: number
  distribution: Record<string, number>
}

interface MaterialRow {
  id: number
  title: string
  type: string
  module_title: string
  average: number | null
  count: number
}

interface RatingEntry {
  id: number
  rating: number
  comment: string | null
  material: { id: number; title: string }
  user: { id: number; name: string; role: string | null }
  created_at: string | null
  updated_at: string | null
}

interface CourseRatings {
  summary: RatingSummary
  materials: MaterialRow[]
  ratings: RatingEntry[]
}

async function fetchCourseRatings(courseId: number | string): Promise<CourseRatings> {
  return (await api.get<{ data: CourseRatings }>(`/courses/${courseId}/material-ratings`)).data.data
}

const dateFormat = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' })

function formatAverage(value: number | null): string {
  return value === null ? '—' : value.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
}

function Stars({ value, size = 'h-4 w-4' }: { value: number; size?: string }) {
  return (
    <span className="inline-flex items-center gap-0.5" aria-label={`${formatAverage(value)} dari 5 bintang`}>
      {[1, 2, 3, 4, 5].map((star) => (
        <Star key={star} className={`${size} ${star <= Math.round(value) ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} aria-hidden />
      ))}
    </span>
  )
}

function initials(name: string): string {
  return name.split(/\s+/).map((part) => part[0]).slice(0, 2).join('').toUpperCase()
}

/** Panel lengkap: ringkasan, rating per materi, dan daftar komentar dengan nama peserta. */
export function MaterialRatingsPanel({ courseId }: { courseId: number | string }) {
  const data = useApiData(() => fetchCourseRatings(courseId), [courseId])
  const [materialFilter, setMaterialFilter] = useState<number | 'all'>('all')
  const [commentsOnly, setCommentsOnly] = useState(false)

  const visible = useMemo(
    () =>
      (data.data?.ratings ?? []).filter(
        (entry) => (materialFilter === 'all' || entry.material.id === materialFilter) && (!commentsOnly || entry.comment),
      ),
    [data.data, materialFilter, commentsOnly],
  )

  if (data.loading && !data.data) return <Spinner label="Memuat rating materi…" />
  if (data.error) return <ErrorState error={data.error} onRetry={data.reload} />
  if (!data.data) return null

  const { summary, materials } = data.data
  const maxBar = Math.max(1, ...Object.values(summary.distribution))

  if (summary.count === 0) {
    return (
      <section className="rounded-xl border border-slate-200 bg-white">
        <EmptyState
          title="Belum ada rating materi"
          description="Rating dan komentar muncul setelah peserta menandai materi selesai dan memberi bintang."
        />
      </section>
    )
  }

  return (
    <div className="space-y-5">
      <section className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)]">
        <div className="grid grid-cols-2 gap-3">
          <div className="col-span-2 flex items-center gap-4 rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-4xl font-bold text-slate-900">{formatAverage(summary.average)}</p>
            <div>
              <Stars value={summary.average ?? 0} size="h-5 w-5" />
              <p className="mt-1 text-xs text-slate-500">Rata-rata dari {summary.count} rating oleh {summary.raters} peserta</p>
            </div>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">Komentar</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">{summary.comments}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">Materi dinilai</p>
            <p className="mt-1 text-2xl font-semibold text-slate-900">
              {summary.materials_rated}
              <span className="text-sm font-normal text-slate-400">/{summary.materials_total}</span>
            </p>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <h3 className="text-sm font-semibold text-slate-900">Sebaran bintang</h3>
          <ul className="mt-3 space-y-2">
            {[5, 4, 3, 2, 1].map((star) => {
              const count = summary.distribution[String(star)] ?? 0
              return (
                <li key={star} className="flex items-center gap-3 text-xs text-slate-600">
                  <span className="flex w-8 items-center gap-1 font-medium">
                    {star}
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden />
                  </span>
                  <span className="h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                    <span className="block h-full rounded-full bg-amber-400" style={{ width: `${(count / maxBar) * 100}%` }} />
                  </span>
                  <span className="w-8 text-right tabular-nums">{count}</span>
                </li>
              )
            })}
          </ul>
        </div>
      </section>

      <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
        <header className="border-b border-slate-100 px-4 py-3">
          <h3 className="text-sm font-semibold text-slate-900">Rating per materi</h3>
          <p className="mt-0.5 text-xs text-slate-500">Klik materi untuk melihat komentarnya saja.</p>
        </header>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[32rem] text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className="px-4 py-2 font-medium">Materi</th>
                <th className="px-4 py-2 font-medium">Rata-rata</th>
                <th className="px-4 py-2 text-right font-medium">Jumlah</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {materials.map((material) => (
                <tr key={material.id} className={materialFilter === material.id ? 'bg-blue-50' : 'hover:bg-slate-50'}>
                  <td className="px-4 py-2.5">
                    <button
                      type="button"
                      onClick={() => setMaterialFilter(materialFilter === material.id ? 'all' : material.id)}
                      disabled={material.count === 0}
                      className="text-left disabled:cursor-default"
                    >
                      <span className="block font-medium text-slate-800">{material.title}</span>
                      <span className="block text-xs text-slate-500">{material.module_title}</span>
                    </button>
                  </td>
                  <td className="px-4 py-2.5">
                    {material.average === null ? (
                      <span className="text-xs text-slate-400">Belum ada rating</span>
                    ) : (
                      <span className="flex items-center gap-2">
                        <Stars value={material.average} size="h-3.5 w-3.5" />
                        <span className="text-xs font-semibold text-slate-700">{formatAverage(material.average)}</span>
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-slate-600">{material.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="rounded-xl border border-slate-200 bg-white">
        <header className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-4 py-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Rating & komentar peserta</h3>
            <p className="mt-0.5 text-xs text-slate-500">{visible.length} dari {summary.count} rating</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-xs text-slate-600">
              <input type="checkbox" checked={commentsOnly} onChange={(event) => setCommentsOnly(event.target.checked)} className="rounded border-slate-300" />
              Hanya yang berkomentar
            </label>
            <label className="sr-only" htmlFor="rating-material-filter">
              Filter materi
            </label>
            <select
              id="rating-material-filter"
              value={materialFilter}
              onChange={(event) => setMaterialFilter(event.target.value === 'all' ? 'all' : Number(event.target.value))}
              className="max-w-[14rem] rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
            >
              <option value="all">Semua materi</option>
              {materials
                .filter((material) => material.count > 0)
                .map((material) => (
                  <option key={material.id} value={material.id}>
                    {material.title}
                  </option>
                ))}
            </select>
          </div>
        </header>

        {visible.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-slate-500">Tidak ada rating yang cocok dengan filter.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {visible.map((entry) => (
              <li key={entry.id} className="flex gap-3 p-4">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-blue-50 text-xs font-semibold text-blue-700">
                  {initials(entry.user.name)}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-800">
                      {entry.user.name}
                      {entry.user.role && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-600">{entry.user.role}</span>}
                    </p>
                    <span className="text-xs text-slate-500">
                      {entry.updated_at ? dateFormat.format(new Date(entry.updated_at)) : '—'}
                      {entry.created_at && entry.updated_at && entry.created_at !== entry.updated_at ? ' · diubah' : ''}
                    </span>
                  </div>
                  <p className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <Stars value={entry.rating} size="h-3.5 w-3.5" />
                    <span>{entry.material.title}</span>
                  </p>
                  {entry.comment ? (
                    <p className="mt-2 flex gap-2 text-sm leading-6 text-slate-700">
                      <MessageSquareText className="mt-1 h-4 w-4 shrink-0 text-slate-400" aria-hidden />
                      <span className="whitespace-pre-line break-words">{entry.comment}</span>
                    </p>
                  ) : (
                    <p className="mt-2 text-xs italic text-slate-400">Tanpa komentar</p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}

import { Check, ChevronDown, CircleCheck, Clock3, Lock } from 'lucide-react'
import { useEffect, useState } from 'react'
import { MaterialRatingDialog, RateMaterialButton, RatingSummaryText } from '../../components/MaterialRating'
import { EmptyState } from '../../components/ui/States'
import { MaterialContent } from '../siswa/MateriBelajar'
import { MATERIAL_ICON } from '../siswa/shared'
import type { StudentMaterial } from '../siswa/studentApi'
import { completeKaryawanMaterial, rateKaryawanMaterial, recordKaryawanStudy, type KaryawanCourseDetail, type KaryawanMaterial, type KaryawanModule } from './api'

interface Entry {
  module: KaryawanModule
  moduleIndex: number
  material: KaryawanMaterial
}

function durationLabel(minutes: number | null): string {
  if (!minutes) return 'Durasi belum ditentukan'
  return minutes < 60 ? `${minutes} menit` : `${Math.floor(minutes / 60)} jam${minutes % 60 ? ` ${minutes % 60} menit` : ''}`
}

/** Penampil materi Siswa dipakai ulang: bentuk data materi Karyawan disesuaikan. */
function asViewerMaterial(material: KaryawanMaterial): StudentMaterial {
  return { ...material, description: null, xp_points: 0, completed_at: null }
}

/**
 * Tab Kurikulum Pelatihan, mengikuti pratinjau kursus Mentor: isi materi tampil langsung di kiri
 * (video, PDF, Word, YouTube, Google Docs/Drive), daftar seluruh modul dan materi di kanan.
 */
export function TrainingCurriculum({
  detail,
  selectedId,
  onSelect,
  onProgress,
}: {
  detail: KaryawanCourseDetail
  selectedId: number | null
  onSelect: (materialId: number) => void
  onProgress: () => void
}) {
  const entries: Entry[] = detail.modules.flatMap((module, moduleIndex) => module.materials.map((material) => ({ module, moduleIndex, material })))
  const active =
    entries.find((entry) => entry.material.id === selectedId) ??
    entries.find((entry) => !entry.material.completed) ??
    entries[0]
  const activeIndex = active ? entries.indexOf(active) : -1
  const locked = !detail.is_enrolled
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  // Pop-up rating: dibuka otomatis setelah "Tandai selesai" (justCompleted) atau dari tombol "Beri rating".
  const [rating, setRating] = useState<{ materialId: number; justCompleted: boolean } | null>(null)
  const activeId = active?.material.id
  const ratingTarget = rating ? entries.find((entry) => entry.material.id === rating.materialId)?.material : undefined

  useEffect(() => {
    setError(null)
    setNotice(null)
  }, [activeId])

  // Waktu belajar: satu sinyal per menit selama materi terbuka dan tab sedang dilihat.
  useEffect(() => {
    if (!activeId || locked) return
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') recordKaryawanStudy(activeId).catch(() => undefined)
    }, 60_000)
    return () => window.clearInterval(timer)
  }, [activeId, locked])

  async function markDone(material: KaryawanMaterial) {
    setBusy(true)
    setError(null)
    try {
      await completeKaryawanMaterial(material.id)
      setRating({ materialId: material.id, justCompleted: true })
      onProgress()
    } catch {
      setError('Progres gagal disimpan. Coba lagi.')
    } finally {
      setBusy(false)
    }
  }

  async function submitRating(materialId: number, stars: number, comment: string | null) {
    await rateKaryawanMaterial(materialId, stars, comment)
    setRating(null)
    setNotice('Terima kasih, rating Anda tersimpan.')
    onProgress()
  }

  const ratingDialog = ratingTarget && (
    <MaterialRatingDialog
      open
      materialTitle={ratingTarget.title}
      summary={ratingTarget.rating}
      justCompleted={rating?.justCompleted}
      onSubmit={(stars, comment) => submitRating(ratingTarget.id, stars, comment)}
      onClose={() => setRating(null)}
    />
  )

  const outline = <ContentOutline detail={detail} activeId={activeId ?? null} locked={locked} onSelect={onSelect} />

  if (!active) {
    return (
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(18rem,0.9fr)]">
        <section className="rounded-xl border border-slate-200 bg-white">
          <EmptyState title="Materi belum tersedia" description="Mentor belum menambahkan materi pada pelatihan ini." />
        </section>
        {outline}
      </div>
    )
  }

  const { material, module } = active
  const Icon = MATERIAL_ICON[material.type]

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(18rem,0.9fr)]">
      <div className="space-y-4">
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          {locked ? (
            <div className="flex aspect-video flex-col items-center justify-center gap-3 bg-slate-100 px-6 text-center">
              <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white text-slate-400">
                <Lock className="h-7 w-7" aria-hidden />
              </span>
              <p className="text-sm font-semibold text-slate-700">Materi terkunci</p>
              <p className="text-xs text-slate-500">Bayar pelatihan ini untuk membuka seluruh materi.</p>
            </div>
          ) : (
            <MaterialContent key={material.id} material={asViewerMaterial(material)} />
          )}

          <div className="flex flex-wrap items-start justify-between gap-4 p-4 sm:p-5">
            <div className="min-w-0">
              <p className="text-xs font-medium text-[#0070E0]">Modul {active.moduleIndex + 1}: {module.title}</p>
              <h2 className="mt-1 text-lg font-semibold text-slate-900">{material.title}</h2>
              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500">
                <span className="flex items-center gap-1.5"><Icon className="h-4 w-4" aria-hidden />{material.type_label}</span>
                <span className="flex items-center gap-1.5"><Clock3 className="h-4 w-4" aria-hidden />{durationLabel(material.duration_minutes)}</span>
                <RatingSummaryText summary={material.rating} />
              </div>
            </div>
            {!locked && (material.completed ? (
              <div className="flex flex-col items-stretch gap-2">
                <span className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-700">
                  <CircleCheck className="h-4 w-4" aria-hidden />
                  Sudah selesai
                </span>
                <RateMaterialButton
                  summary={material.rating}
                  onClick={() => setRating({ materialId: material.id, justCompleted: false })}
                  className="justify-center px-3 py-2 text-xs"
                />
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void markDone(material)}
                disabled={busy}
                className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-[#0070E0] hover:bg-blue-50 disabled:opacity-60"
              >
                <Check className="h-4 w-4" aria-hidden />
                {busy ? 'Menyimpan…' : 'Tandai selesai'}
              </button>
            ))}
          </div>
          {module.description && (
            <div className="border-t border-slate-100 px-4 py-4 sm:px-5">
              <h3 className="text-sm font-semibold text-slate-900">Tentang modul ini</h3>
              <p className="mt-2 text-sm leading-6 text-slate-600">{module.description}</p>
            </div>
          )}
          {error && <p className="mx-4 mb-4 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700 sm:mx-5" role="alert">{error}</p>}
          {notice && <p className="mx-4 mb-4 rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-700 sm:mx-5" role="status">{notice}</p>}
        </section>

        <section className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <button
            type="button"
            onClick={() => onSelect(entries[activeIndex - 1].material.id)}
            disabled={activeIndex <= 0}
            className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Materi sebelumnya
          </button>
          <p className="text-center text-xs text-slate-500">{activeIndex + 1} dari {entries.length} materi</p>
          <button
            type="button"
            onClick={() => onSelect(entries[activeIndex + 1].material.id)}
            disabled={activeIndex >= entries.length - 1}
            className="rounded-lg bg-[#0085FF] px-3 py-2 text-xs font-medium text-white hover:bg-blue-600 disabled:cursor-not-allowed disabled:opacity-40"
          >
            Materi berikutnya
          </button>
        </section>
      </div>

      {outline}
      {ratingDialog}
    </div>
  )
}

/** Daftar modul dan materi. Awalnya hanya modul materi aktif yang terbuka; "Tampilkan semua" membuka semuanya. */
function ContentOutline({
  detail,
  activeId,
  locked,
  onSelect,
}: {
  detail: KaryawanCourseDetail
  activeId: number | null
  locked: boolean
  onSelect: (materialId: number) => void
}) {
  const activeModuleId = detail.modules.find((module) => module.materials.some((material) => material.id === activeId))?.id
  const [expanded, setExpanded] = useState<number[]>(() => (activeModuleId ? [activeModuleId] : detail.modules.slice(0, 1).map((module) => module.id)))
  const allExpanded = detail.modules.length > 0 && detail.modules.every((module) => expanded.includes(module.id))
  const materialCount = detail.modules.reduce((sum, module) => sum + module.materials.length, 0)

  // Materi aktif berpindah ke modul lain (mis. lewat "Materi berikutnya"): modul itu ikut dibuka.
  useEffect(() => {
    if (activeModuleId) setExpanded((current) => (current.includes(activeModuleId) ? current : [...current, activeModuleId]))
  }, [activeModuleId])

  const toggle = (id: number) => setExpanded((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]))

  return (
    <aside className="overflow-hidden rounded-xl border border-slate-200 bg-white lg:sticky lg:top-24">
      <header className="flex items-start justify-between gap-3 border-b border-slate-200 bg-slate-50 px-4 py-3">
        <div>
          <h2 className="text-sm font-semibold text-slate-900">Konten pelatihan</h2>
          <p className="mt-1 text-xs text-slate-500">
            {materialCount} materi · {detail.modules.length} modul · {detail.materials_done}/{detail.materials_total} selesai
          </p>
        </div>
        {detail.modules.length > 0 && (
          <button
            type="button"
            onClick={() => setExpanded(allExpanded ? [] : detail.modules.map((module) => module.id))}
            className="shrink-0 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-[#0070E0] hover:bg-blue-50"
          >
            {allExpanded ? 'Ciutkan semua' : 'Tampilkan semua'}
          </button>
        )}
      </header>

      <div className="max-h-[70vh] overflow-y-auto">
        {detail.modules.length === 0 && <p className="px-4 py-6 text-center text-xs text-slate-500">Modul belum tersedia.</p>}
        {detail.modules.map((module, index) => {
          const open = expanded.includes(module.id)
          const done = module.materials.filter((material) => material.completed).length
          return (
            <section key={module.id} className="border-b border-slate-200 last:border-b-0">
              <button
                type="button"
                aria-expanded={open}
                onClick={() => toggle(module.id)}
                className="flex w-full items-center justify-between gap-3 bg-white px-4 py-3 text-left hover:bg-slate-50"
              >
                <span>
                  <span className="block text-[10px] font-bold uppercase text-slate-700">Modul {index + 1}: {module.title}</span>
                  <span className="mt-1 block text-[10px] text-slate-500">
                    {module.materials.length} submateri{detail.is_enrolled ? ` · ${done}/${module.materials.length} selesai` : ''}
                  </span>
                </span>
                <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${open ? '' : '-rotate-90'}`} aria-hidden />
              </button>
              {open && module.materials.length === 0 && <p className="border-t border-slate-100 px-4 py-3 text-[10px] text-slate-400">Belum ada materi pada modul ini.</p>}
              {open &&
                module.materials.map((material) => {
                  const Icon = MATERIAL_ICON[material.type]
                  const current = material.id === activeId
                  return (
                    <button
                      type="button"
                      key={material.id}
                      onClick={() => onSelect(material.id)}
                      aria-current={current ? 'true' : undefined}
                      className={`flex w-full items-center gap-3 border-t border-slate-100 px-4 py-3 text-left transition-colors ${
                        current ? 'border-l-4 border-l-[#0085FF] bg-blue-50' : 'hover:bg-slate-50'
                      }`}
                    >
                      <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${current ? 'bg-[#0085FF] text-white' : 'bg-slate-100 text-slate-500'}`}>
                        {locked ? <Lock className="h-3.5 w-3.5" aria-hidden /> : <Icon className="h-4 w-4" aria-hidden />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={`block text-xs font-medium ${current ? 'text-[#0070E0]' : 'text-slate-700'}`}>{material.title}</span>
                        <span className="mt-1 flex items-center gap-2 text-[10px] text-slate-500">
                          {durationLabel(material.duration_minutes)}
                          <RatingSummaryText summary={material.rating} compact />
                        </span>
                      </span>
                      {material.completed && <CircleCheck className="h-4 w-4 shrink-0 text-emerald-500" aria-label="Selesai" />}
                    </button>
                  )
                })}
            </section>
          )
        })}
      </div>
    </aside>
  )
}

import { BookOpen, Check, ChevronRight, Edit3, FileText, FolderOpen, Plus, Power, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '../../components/ui/Button'
import { Field, inputClass } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { ErrorState, Spinner } from '../../components/ui/States'
import type { Course, CourseStatus } from '../../features/courses/types'
import { toApiError } from '../../lib/api'
import { useApiData } from '../../lib/useApiData'
import { LembagaPageHeader } from './LembagaPageHeader'
import { ChapterMaterials } from './ChapterMaterials'
import { createModule, fetchPrograms, listModules, updateProgram } from './api'

export default function LembagaKelolaModul() {
  const navigate = useNavigate()
  const programs = useApiData(fetchPrograms, [])
  const [expanded, setExpanded] = useState<number[]>([])
  const [moduleDialog, setModuleDialog] = useState(false)
  const [reportDialogOpen, setReportDialogOpen] = useState(false)
  const [editing, setEditing] = useState<Course | null>(null)
  const [chapterProgram, setChapterProgram] = useState<Course | null>(null)
  const [statusProgram, setStatusProgram] = useState<Course | null>(null)
  const [moduleTitle, setModuleTitle] = useState('')
  const [chapterTitle, setChapterTitle] = useState('')
  const [chapterRevisions, setChapterRevisions] = useState<Record<number, number>>({})
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  const list = programs.data ?? []

  function openEditDialog(program: Course) {
    setEditing(program)
    setModuleTitle(program.title)
    setModuleDialog(true)
  }

  async function saveModule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const title = moduleTitle.trim()
    if (!title || !editing) return

    setBusy(true)
    try {
      await updateProgram(editing.id, { title })
      setNotice(`Nama program diperbarui menjadi "${title}".`)
      setModuleDialog(false)
      setEditing(null)
      setModuleTitle('')
      programs.reload()
    } catch (error) {
      setNotice(toApiError(error).message)
    } finally {
      setBusy(false)
    }
  }

  async function addChapter(program: Course) {
    const title = chapterTitle.trim()
    if (!title) return

    setBusy(true)
    try {
      await createModule(program.id, title)
      setNotice(`"${title}" ditambahkan ke program "${program.title}".`)
      setChapterProgram(null)
      setChapterTitle('')
      setChapterRevisions((current) => ({ ...current, [program.id]: (current[program.id] ?? 0) + 1 }))
      programs.reload()
    } catch (error) {
      setNotice(toApiError(error).message)
    } finally {
      setBusy(false)
    }
  }

  async function changeProgramStatus() {
    if (!statusProgram) return
    const nextStatus: CourseStatus = statusProgram.status === 'active' ? 'inactive' : 'active'

    setBusy(true)
    try {
      await updateProgram(statusProgram.id, { status: nextStatus })
      setNotice(`Status program "${statusProgram.title}" berhasil diubah menjadi ${nextStatus === 'active' ? 'Aktif' : 'Nonaktif'}.`)
      setStatusProgram(null)
      programs.reload()
    } catch (error) {
      setNotice(toApiError(error).message)
    } finally {
      setBusy(false)
    }
  }

  function openChapterDialog(program: Course) {
    setChapterProgram(program)
    setChapterTitle(`Bab ${(program.modules_count ?? 0) + 1}`)
  }

  function toggleExpanded(id: number) {
    setExpanded((current) => (current.includes(id) ? current.filter((value) => value !== id) : [...current, id]))
  }

  return (
    <div className="space-y-6">
      <LembagaPageHeader onReportClick={() => setReportDialogOpen(true)} />

      {notice && (
        <div
          role="status"
          className="flex items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800"
        >
          <span>{notice}</span>
          <button type="button" className="font-semibold hover:underline" onClick={() => setNotice('')}>
            Tutup
          </button>
        </div>
      )}

      {programs.error && <ErrorState error={programs.error} onRetry={programs.reload} />}

      <section aria-labelledby="manage-modules-title">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 id="manage-modules-title" className="text-2xl font-bold tracking-tight text-slate-900">
              Kelola Program
            </h1>
            <p className="mt-1 text-sm text-slate-500">Kelola program, bab, dan materi pembelajaran Anda.</p>
          </div>
          <Button
            onClick={() => navigate('/lembaga/modules/new')}
            icon={<Plus className="h-3.5 w-3.5" aria-hidden />}
            className="shrink-0 self-start px-3 py-1.5 text-sm sm:self-auto"
          >
            Tambah Program
          </Button>
        </div>

        <div className="mt-5 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-4 sm:px-5">
            <div>
              <h2 className="font-semibold text-slate-900">Daftar Program</h2>
              <p className="mt-0.5 text-xs text-slate-500">{list.length} program dikelola</p>
            </div>
            <BookOpen className="h-5 w-5 text-brand-600" aria-hidden />
          </div>

          {programs.loading && !programs.data && <div className="p-6"><Spinner label="Memuat program…" /></div>}

          <ul className="divide-y divide-slate-100">
            {list.map((program) => {
              const isExpanded = expanded.includes(program.id)
              const chapters = program.modules_count ?? 0

              return (
                <li key={program.id}>
                  <div className="flex items-center gap-2 px-3 py-3 sm:gap-4 sm:px-5">
                    <button
                      type="button"
                      onClick={() => toggleExpanded(program.id)}
                      aria-label={`${isExpanded ? 'Tutup' : 'Buka'} detail ${program.title}`}
                      aria-expanded={isExpanded}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:border-brand-200 hover:bg-blue-50 hover:text-brand-700 focus-visible:outline"
                    >
                      <ChevronRight className={`h-5 w-5 transition-transform ${isExpanded ? 'rotate-90' : ''}`} aria-hidden />
                    </button>

                    <button
                      type="button"
                      onClick={() => navigate(`/lembaga/modules/${program.id}/sessions`)}
                      className="min-w-0 flex-1 text-left focus-visible:outline"
                    >
                      <span className="block truncate text-sm font-semibold leading-5 text-slate-900">{program.title}</span>
                      <span className="mt-1.5 flex flex-wrap items-center gap-2">
                        <StatusBadge status={program.status_label} />
                        <span className="text-xs font-medium leading-4 text-slate-500">{chapters} Bab Utama</span>
                      </span>
                    </button>

                    <div className="flex shrink-0 items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setStatusProgram(program)}
                        disabled={busy}
                        aria-label={`${program.status === 'active' ? 'Nonaktifkan' : 'Aktifkan'} program ${program.title}`}
                        title={program.status === 'active' ? 'Nonaktifkan program' : 'Aktifkan program'}
                        className={`flex h-9 items-center justify-center gap-1.5 rounded-lg border px-2 text-xs font-semibold transition focus-visible:outline disabled:opacity-50 ${
                          program.status === 'active'
                            ? 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                            : 'border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100'
                        }`}
                      >
                        <Power className="h-4 w-4" aria-hidden />
                        <span className="hidden lg:inline">{program.status === 'active' ? 'Nonaktifkan' : 'Aktifkan'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openChapterDialog(program)}
                        disabled={busy}
                        aria-label={`Tambah bab utama ke ${program.title}`}
                        title="Tambah bab utama"
                        className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-brand-700 transition hover:border-brand-200 hover:bg-blue-50 focus-visible:outline disabled:opacity-50"
                      >
                        <Plus className="h-4 w-4" aria-hidden />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditDialog(program)}
                        disabled={busy}
                        aria-label={`Edit ${program.title}`}
                        title="Edit program"
                        className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:border-slate-300 hover:bg-slate-50 hover:text-slate-900 focus-visible:outline"
                      >
                        <Edit3 className="h-4 w-4" aria-hidden />
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="ml-12 mr-3 mb-3 rounded-lg bg-slate-50 px-4 py-3 text-sm text-slate-600 sm:ml-16 sm:mr-5">
                      <ProgramChapterList
                        courseId={program.id}
                        refreshKey={chapterRevisions[program.id] ?? 0}
                        onAddChapter={() => openChapterDialog(program)}
                      />
                    </div>
                  )}
                </li>
              )
            })}
          </ul>

          {programs.data && list.length === 0 && (
            <p className="px-5 py-10 text-center text-sm text-slate-500">
              Belum ada program. Klik "Tambah Program" untuk mulai.
            </p>
          )}
        </div>
      </section>

      <Modal
        open={moduleDialog}
        title="Edit Program"
        description="Ubah nama program pembelajaran."
        onClose={() => setModuleDialog(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setModuleDialog(false)}>
              Batal
            </Button>
            <Button type="submit" form="module-form" disabled={busy} icon={<Check className="h-4 w-4" aria-hidden />}>
              {busy ? 'Menyimpan…' : 'Simpan'}
            </Button>
          </>
        }
      >
        <form id="module-form" onSubmit={saveModule}>
          <Field id="module-title" label="Nama program">
            <input
              id="module-title"
              className={inputClass()}
              value={moduleTitle}
              onChange={(event) => setModuleTitle(event.target.value)}
              placeholder="Contoh: UI/UX Design"
              maxLength={100}
              required
              data-autofocus
            />
          </Field>
        </form>
      </Modal>

      <Modal
        open={chapterProgram !== null}
        title="Tambah Bab Utama"
        description={`Tambahkan bab ke program "${chapterProgram?.title ?? ''}".`}
        onClose={() => {
          setChapterProgram(null)
          setChapterTitle('')
        }}
        footer={
          <>
            <Button
              variant="secondary"
              onClick={() => {
                setChapterProgram(null)
                setChapterTitle('')
              }}
            >
              Batal
            </Button>
            <Button type="submit" form="chapter-form" disabled={busy} icon={<Plus className="h-4 w-4" aria-hidden />}>
              {busy ? 'Menyimpan…' : 'Tambah Bab'}
            </Button>
          </>
        }
      >
        <form
          id="chapter-form"
          onSubmit={(event) => {
            event.preventDefault()
            if (chapterProgram) void addChapter(chapterProgram)
          }}
        >
          <Field id="chapter-title" label="Nama bab utama">
            <input
              id="chapter-title"
              className={inputClass()}
              value={chapterTitle}
              onChange={(event) => setChapterTitle(event.target.value)}
              placeholder="Contoh: Pengenalan Dasar"
              maxLength={150}
              required
              data-autofocus
            />
          </Field>
        </form>
      </Modal>

      <Modal
        open={statusProgram !== null}
        title={statusProgram?.status === 'active' ? 'Nonaktifkan Program?' : 'Aktifkan Program?'}
        description={
          statusProgram?.status === 'active'
            ? `Program "${statusProgram.title}" tidak akan tersedia untuk pembelian baru.`
            : `Program "${statusProgram?.title ?? ''}" akan tersedia bagi Siswa di katalog setelah diaktifkan.`
        }
        onClose={() => setStatusProgram(null)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setStatusProgram(null)}>Batal</Button>
            <Button
              variant={statusProgram?.status === 'active' ? 'secondary' : 'primary'}
              onClick={() => void changeProgramStatus()}
              disabled={busy}
              icon={<Power className="h-4 w-4" aria-hidden />}
            >
              {busy ? 'Memproses…' : statusProgram?.status === 'active' ? 'Nonaktifkan' : 'Aktifkan'}
            </Button>
          </>
        }
      >
        {statusProgram?.status !== 'active' && (
          <p className="text-sm text-slate-600">
            Persetujuan XP materi oleh Admin tetap merupakan proses terpisah.
          </p>
        )}
      </Modal>

      <Modal
        open={reportDialogOpen}
        title="Laporan Lembaga"
        description="Ringkasan laporan program lembaga Anda."
        onClose={() => setReportDialogOpen(false)}
        footer={
          <Button variant="secondary" onClick={() => setReportDialogOpen(false)} icon={<X className="h-4 w-4" aria-hidden />}>
            Tutup
          </Button>
        }
      >
        <p className="text-sm leading-6 text-slate-600">
          Laporan pendapatan, enrollment, dan harga tiap program tersedia di halaman Jelajahi.
        </p>
        <button
          type="button"
          onClick={() => {
            setReportDialogOpen(false)
            navigate('/lembaga/explore')
          }}
          className="mt-4 w-full rounded-lg bg-slate-50 px-3 py-2 text-xs font-semibold text-brand-700 hover:bg-blue-50"
        >
          Buka laporan
        </button>
      </Modal>
    </div>
  )
}

function StatusBadge({ status }: { status: string }) {
  const active = status === 'Aktif'
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold leading-4 ${
        active ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-600'
      }`}
    >
      {status}
    </span>
  )
}

function ProgramChapterList({
  courseId,
  refreshKey,
  onAddChapter,
}: {
  courseId: number
  refreshKey: number
  onAddChapter: () => void
}) {
  const modules = useApiData(() => listModules(courseId), [courseId, refreshKey])
  const [expandedChapters, setExpandedChapters] = useState<number[]>([])

  if (modules.loading && !modules.data) return <Spinner label="Memuat daftar bab…" />
  if (modules.error) return <ErrorState error={modules.error} onRetry={modules.reload} />

  const chapters = modules.data ?? []

  function toggleChapter(chapterId: number) {
    setExpandedChapters((current) =>
      current.includes(chapterId)
        ? current.filter((id) => id !== chapterId)
        : [...current, chapterId],
    )
  }

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Daftar Bab Utama</h3>
        <button
          type="button"
          onClick={onAddChapter}
          className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-900"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden /> Tambah Bab
        </button>
      </div>
      {chapters.length > 0 ? (
        <ol className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
          {chapters.map((chapter, index) => {
            const materialsCount = chapter.materials?.length ?? chapter.materials_count ?? 0
            const expanded = expandedChapters.includes(chapter.id)
            return (
              <li key={chapter.id}>
                <button
                  type="button"
                  aria-expanded={expanded}
                  onClick={() => toggleChapter(chapter.id)}
                  className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-slate-50"
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <ChevronRight className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${expanded ? 'rotate-90' : ''}`} aria-hidden />
                    <FolderOpen className="h-4 w-4 shrink-0 text-brand-600" aria-hidden />
                    <span className="truncate text-sm font-medium text-slate-800">
                      {chapter.title || `Bab ${index + 1}`}
                    </span>
                  </span>
                  <span className="inline-flex shrink-0 items-center gap-1 text-xs text-slate-500">
                    <FileText className="h-3.5 w-3.5" aria-hidden />
                    {materialsCount} materi
                  </span>
                </button>
                {expanded && <ChapterMaterials chapter={chapter} onChanged={modules.reload} />}
              </li>
            )
          })}
        </ol>
      ) : (
        <p className="rounded-lg border border-dashed border-slate-300 bg-white px-3 py-4 text-center text-sm text-slate-500">
          Belum ada bab utama pada program ini.
        </p>
      )}
    </div>
  )
}

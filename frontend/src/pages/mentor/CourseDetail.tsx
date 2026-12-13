import {
  ArrowLeft,
  BookOpen,
  CalendarDays,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Clock3,
  Download,
  FileText,
  Layers3,
  Link2,
  Play,
  Star,
  ThumbsUp,
  Video,
  Zap,
} from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { EmptyState, ErrorState, Spinner } from '../../components/ui/States'
import type { Course, CourseModule } from '../../features/courses/types'
import { api, toApiError } from '../../lib/api'
import { useApiData } from '../../lib/useApiData'
import { CourseDiscussions } from '../../features/discussions/CourseDiscussions'
import type { CourseActivityPreview, CourseMaterialPreview, CourseModulePreview, CourseReviewPreview, MentorCoursePreview } from './courseData'
import { fetchAssignmentDetail } from './assignmentApi'
import { googleDriveEmbedUrl, isDirectVideoUrl, videoEmbedUrl } from './materialPreview'
import {
  courseAudience,
  courseDurationMinutes,
  courseMaterialCount,
  courseAllowsXp,
  courseXpBreakdown,
  courseTypeLabel,
  moduleXpTotal,
} from './courseData'
import { toCoursePreview } from './courseApi'

type DetailTab = 'curriculum' | 'discussions' | 'reviews' | 'modules'

const TABS: { key: DetailTab; label: string }[] = [
  { key: 'curriculum', label: 'Kurikulum' },
  { key: 'discussions', label: 'Diskusi' },
  { key: 'reviews', label: 'Ulasan siswa' },
  { key: 'modules', label: 'Modul' },
]

function durationLabel(minutes: number | null): string {
  if (minutes === null) return 'Durasi belum ditentukan'
  return minutes < 60 ? `${minutes} menit` : `${Math.floor(minutes / 60)} jam${minutes % 60 ? ` ${minutes % 60} menit` : ''}`
}

function materialIcon(type: CourseMaterialPreview['type']) {
  switch (type) {
    case 'video':
      return Video
    case 'pdf':
    case 'document':
      return FileText
    case 'link':
      return Link2
  }
}

function allMaterials(modules: CourseModulePreview[]) {
  return modules.flatMap((module) => module.materials.map((material) => ({ module, material })))
}

function allActivities(modules: CourseModulePreview[]) {
  return modules.flatMap((module) => (module.activities ?? []).map((activity) => ({ module, activity })))
}

type CourseContentEntry =
  | { key: string; kind: 'material'; module: CourseModulePreview; material: CourseMaterialPreview }
  | { key: string; kind: 'activity'; module: CourseModulePreview; activity: CourseActivityPreview }

function allCourseContent(modules: CourseModulePreview[]): CourseContentEntry[] {
  return modules.flatMap((module) => [
    ...module.materials.map((material) => ({
      key: `material:${material.id}`,
      kind: 'material' as const,
      module,
      material,
    })),
    ...(module.activities ?? []).map((activity) => ({
      key: `activity:${activity.id}`,
      kind: 'activity' as const,
      module,
      activity,
    })),
  ])
}

function activityTypeLabel(type: CourseActivityPreview['type']): string {
  switch (type) {
    case 'kuis':
      return 'Kuis'
    case 'tugas':
      return 'Tugas'
    case 'ujian':
      return 'Ujian'
  }
}

function CurriculumTab({
  modules,
  selectedMaterialId,
  selectedActivityId,
  onSelectMaterial,
  onSelectActivity,
}: {
  modules: CourseModulePreview[]
  selectedMaterialId: string
  selectedActivityId: string
  onSelectMaterial: (id: string) => void
  onSelectActivity: (id: string) => void
}) {
  const contents = allCourseContent(modules)
  const requestedContent = selectedActivityId
    ? contents.find((item) => item.kind === 'activity' && item.activity.id === selectedActivityId)
    : contents.find((item) => item.kind === 'material' && item.material.id === selectedMaterialId)
  const selected = requestedContent ?? contents[0]
  const selectedIndex = selected ? contents.findIndex((item) => item.key === selected.key) : -1
  const selectedMaterial = selected?.kind === 'material' ? selected.material : undefined
  const [filePreviewUrl, setFilePreviewUrl] = useState<string | null>(null)
  const [filePreviewLoading, setFilePreviewLoading] = useState(false)
  const [filePreviewError, setFilePreviewError] = useState<string | null>(null)
  const [fileDownloadError, setFileDownloadError] = useState<string | null>(null)
  const [fileDownloading, setFileDownloading] = useState(false)

  useEffect(() => {
    let cancelled = false
    let objectUrl: string | null = null

    setFilePreviewUrl(null)
    setFilePreviewError(null)
    setFilePreviewLoading(false)
    setFileDownloadError(null)

    if (
      !selectedMaterial?.fileUrl
      || (selectedMaterial.type !== 'pdf' && selectedMaterial.type !== 'video')
    ) {
      return () => {
        cancelled = true
      }
    }

    setFilePreviewLoading(true)
    api.get<Blob>(`/materials/${selectedMaterial.id}/file`, { responseType: 'blob' })
      .then(({ data }) => {
        objectUrl = URL.createObjectURL(data)
        if (cancelled) {
          URL.revokeObjectURL(objectUrl)
          return
        }
        setFilePreviewUrl(objectUrl)
      })
      .catch((error: unknown) => {
        if (!cancelled) setFilePreviewError(toApiError(error).message)
      })
      .finally(() => {
        if (!cancelled) setFilePreviewLoading(false)
      })

    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [selectedMaterial?.fileUrl, selectedMaterial?.id, selectedMaterial?.type])

  const selectContent = (item: CourseContentEntry) => {
    if (item.kind === 'material') onSelectMaterial(item.material.id)
    else onSelectActivity(item.activity.id)
  }

  const selectRelative = (offset: number) => {
    const next = contents[selectedIndex + offset]
    if (next) selectContent(next)
  }

  if (!selected) {
    return (
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(18rem,0.9fr)]">
        <section className="rounded-xl border border-slate-200 bg-white">
          <EmptyState title="Belum ada konten untuk dipratinjau" description="Materi atau tugas yang ditambahkan ke modul akan muncul di sini." />
        </section>
        <CourseContentOutline
          modules={modules}
          selectedContentKey={null}
          onSelectMaterial={onSelectMaterial}
          onSelectActivity={onSelectActivity}
        />
      </div>
    )
  }

  if (selected.kind === 'activity') {
    return (
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(18rem,0.9fr)]">
        <div className="space-y-4">
          <AssignmentContentPanel activity={selected.activity} moduleTitle={selected.module.title} />
          <ContentNavigation
            current={selectedIndex}
            total={contents.length}
            onNavigate={selectRelative}
          />
        </div>
        <CourseContentOutline
          modules={modules}
          selectedContentKey={selected.key}
          onSelectMaterial={onSelectMaterial}
          onSelectActivity={onSelectActivity}
        />
      </div>
    )
  }

  const downloadFile = async () => {
    setFileDownloadError(null)
    setFileDownloading(true)
    try {
      const { data } = await api.get<Blob>(`/materials/${selected.material.id}/file`, { responseType: 'blob' })
      const objectUrl = URL.createObjectURL(data)
      const anchor = document.createElement('a')
      anchor.href = objectUrl
      anchor.download = (selected.material.fileName ?? selected.material.title).replace(/[\\/:*?"<>|]+/g, '_')
      document.body.appendChild(anchor)
      anchor.click()
      anchor.remove()
      window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000)
    } catch (error: unknown) {
      setFileDownloadError(toApiError(error).message)
    } finally {
      setFileDownloading(false)
    }
  }

  const MediaIcon = materialIcon(selected.material.type)
  const mediaUrl = selected.material.fileUrl ?? selected.material.externalUrl ?? null
  const externalVideoEmbed = selected.material.type === 'video' && selected.material.externalUrl
    ? videoEmbedUrl(selected.material.externalUrl)
    : null
  const driveEmbed = selected.material.externalUrl
    ? googleDriveEmbedUrl(selected.material.externalUrl)
    : null

  return (
    <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1.7fr)_minmax(18rem,0.9fr)]">
      <div className="space-y-4">
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <div className="overflow-hidden bg-slate-950">
            {filePreviewLoading ? (
              <div role="status" className="flex aspect-video items-center justify-center text-sm text-white/80">Memuat pratinjau materi…</div>
            ) : filePreviewError ? (
              <div role="alert" className="flex aspect-video flex-col items-center justify-center gap-2 p-6 text-center text-sm text-white">
                <p>Pratinjau gagal dimuat: {filePreviewError}</p>
              </div>
            ) : filePreviewUrl && selected.material.type === 'pdf' ? (
              <iframe title={`Pratinjau ${selected.material.title}`} src={filePreviewUrl} className="h-[65vh] min-h-[24rem] w-full bg-white" />
            ) : filePreviewUrl && selected.material.type === 'video' ? (
              <video controls playsInline src={filePreviewUrl} className="aspect-video w-full">
                Browser Anda tidak mendukung pemutaran video.
              </video>
            ) : externalVideoEmbed ? (
              <iframe
                title={`Pratinjau ${selected.material.title}`}
                src={externalVideoEmbed}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
                className="aspect-video w-full"
              />
            ) : driveEmbed && selected.material.type === 'video' ? (
              <iframe
                title={`Pratinjau ${selected.material.title}`}
                src={driveEmbed}
                allow="autoplay; fullscreen"
                allowFullScreen
                className="aspect-video w-full bg-white"
              />
            ) : selected.material.type === 'video' && selected.material.externalUrl && isDirectVideoUrl(selected.material.externalUrl) ? (
              <video controls playsInline src={selected.material.externalUrl} className="aspect-video w-full">
                Browser Anda tidak mendukung pemutaran video.
              </video>
            ) : selected.material.type === 'link' && selected.material.externalUrl ? (
              <iframe
                title={`Pratinjau tautan ${selected.material.title}`}
                src={driveEmbed ?? selected.material.externalUrl}
                sandbox={driveEmbed ? undefined : 'allow-forms allow-scripts allow-popups'}
                referrerPolicy="no-referrer"
                className="h-[65vh] min-h-[24rem] w-full bg-white"
              />
            ) : (
              <div className="flex aspect-video flex-col items-center justify-center gap-3 p-6 text-center text-white">
                <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white/15">
                  <MediaIcon className="h-8 w-8" aria-hidden />
                </span>
                <div>
                  <p className="text-sm font-semibold">
                    {selected.material.type === 'document' ? 'Dokumen siap diunduh' : 'Pratinjau materi belum tersedia'}
                  </p>
                  <p className="mt-1 text-xs text-white/70">
                    {mediaUrl ? 'Materi ini tidak dapat disematkan di browser. Gunakan tombol di bawah untuk membukanya.' : 'Materi ini belum memiliki berkas atau tautan.'}
                  </p>
                </div>
              </div>
            )}
          </div>
          {(selected.material.fileUrl || selected.material.externalUrl) && (
            <div className="flex flex-wrap items-center gap-3 border-t border-slate-100 px-4 py-3">
              {selected.material.fileUrl && (
                <button
                  type="button"
                  disabled={fileDownloading}
                  onClick={downloadFile}
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                >
                  <Download className="h-4 w-4" aria-hidden />
                  {fileDownloading ? 'Mengunduh…' : 'Unduh berkas'}
                </button>
              )}
              {selected.material.externalUrl && (
                <a
                  href={selected.material.externalUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <Play className="h-4 w-4 fill-current" aria-hidden />
                  Buka sumber
                </a>
              )}
              {fileDownloadError && <p role="alert" className="text-xs text-red-700">{fileDownloadError}</p>}
            </div>
          )}
          <div className="p-4 sm:p-5">
            <p className="text-xs font-medium text-brand-700">{selected.module.title}</p>
            <h2 className="mt-1 text-lg font-semibold text-slate-900">{selected.material.title}</h2>
            <p className="mt-2 text-sm text-slate-600">{selected.material.description}</p>
            <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-slate-100 pt-3 text-xs text-slate-500">
              <span className="flex items-center gap-1.5"><MediaIcon className="h-4 w-4" aria-hidden />{selected.material.type.toUpperCase()}</span>
              <span className="flex items-center gap-1.5"><Clock3 className="h-4 w-4" aria-hidden />{durationLabel(selected.material.durationMinutes)}</span>
              {selected.material.xpPoints > 0 && <span className="flex items-center gap-1.5"><Zap className="h-4 w-4 text-amber-500" aria-hidden />{selected.material.xpPoints} XP</span>}
            </div>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
          <h3 className="text-sm font-semibold text-slate-900">Tentang materi ini</h3>
          <p className="mt-2 text-sm leading-6 text-slate-600">{selected.material.description}</p>
        </section>
        <ContentNavigation
          current={selectedIndex}
          total={contents.length}
          onNavigate={selectRelative}
        />
      </div>

      <CourseContentOutline
        modules={modules}
        selectedContentKey={selected.key}
        onSelectMaterial={onSelectMaterial}
        onSelectActivity={onSelectActivity}
      />
    </div>
  )
}

function ContentNavigation({
  current,
  total,
  onNavigate,
}: {
  current: number
  total: number
  onNavigate: (offset: number) => void
}) {
  return (
    <section className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <button
        type="button"
        onClick={() => onNavigate(-1)}
        disabled={current <= 0}
        className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
      >
        Konten sebelumnya
      </button>
      <p className="text-center text-xs text-slate-500">{current + 1} dari {total} konten</p>
      <button
        type="button"
        onClick={() => onNavigate(1)}
        disabled={current >= total - 1}
        className="rounded-lg bg-brand-600 px-3 py-2 text-xs font-medium text-white hover:bg-brand-700 disabled:cursor-not-allowed disabled:opacity-40"
      >
        Konten berikutnya
      </button>
    </section>
  )
}

function AssignmentContentPanel({
  activity,
  moduleTitle,
}: {
  activity: CourseActivityPreview
  moduleTitle: string
}) {
  const detail = useApiData(
    () => activity.assignmentId ? fetchAssignmentDetail(activity.assignmentId) : Promise.resolve(null),
    [activity.assignmentId],
  )

  if (detail.loading) {
    return <section className="rounded-xl border border-slate-200 bg-white p-8"><Spinner label="Memuat detail tugas…" /></section>
  }
  if (detail.error) {
    return <section className="rounded-xl border border-slate-200 bg-white p-4"><ErrorState error={detail.error} onRetry={detail.reload} /></section>
  }

  const assignment = detail.data
  const dateLabel = (value: string | null) => value
    ? new Date(value).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })
    : 'Tidak ditentukan'

  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <div className="flex items-start gap-3 border-b border-slate-100 p-4 sm:p-5">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
          <ClipboardList className="h-5 w-5" aria-hidden />
        </span>
        <div className="min-w-0">
          <p className="text-xs font-medium text-brand-700">{moduleTitle}</p>
          <h2 className="mt-1 text-lg font-semibold text-slate-900">{assignment?.title ?? activity.title}</h2>
          <p className="mt-1 text-xs text-slate-500">{assignment?.kind ?? activityTypeLabel(activity.type)}</p>
        </div>
      </div>
      {!assignment ? (
        <p className="p-5 text-sm text-slate-600">Detail tugas belum tersedia dari API.</p>
      ) : (
        <div className="space-y-5 p-4 sm:p-5">
          <p className="whitespace-pre-wrap text-sm leading-6 text-slate-600">
            {assignment.description || 'Belum ada instruksi tambahan untuk tugas ini.'}
          </p>
          <dl className="grid gap-3 rounded-lg bg-slate-50 p-4 text-xs sm:grid-cols-2">
            <div><dt className="text-slate-500">Batas pengumpulan</dt><dd className="mt-1 font-medium text-slate-800">{dateLabel(assignment.dueAt)}</dd></div>
            <div><dt className="text-slate-500">Dapat dikumpulkan terlambat</dt><dd className="mt-1 font-medium text-slate-800">{assignment.allowLate ? 'Ya' : 'Tidak'}</dd></div>
            <div><dt className="text-slate-500">Nilai maksimal</dt><dd className="mt-1 font-medium text-slate-800">{assignment.maxScore ?? 'Tidak ditentukan'}</dd></div>
            <div><dt className="text-slate-500">Poin XP</dt><dd className="mt-1 font-medium text-slate-800">{assignment.xpPoints} XP</dd></div>
          </dl>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Soal ({assignment.questions.length})</h3>
            {assignment.questions.length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">Belum ada soal pada tugas ini.</p>
            ) : (
              <ol className="mt-3 space-y-3">
                {assignment.questions.map((question, index) => (
                  <li key={question.id} className="rounded-lg border border-slate-200 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-slate-500">
                      <span>Soal {index + 1} · {question.type}</span>
                      <span>{question.points} poin</span>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-slate-800">{question.prompt}</p>
                    {question.options.length > 0 && (
                      <ul className="mt-3 space-y-2">
                        {question.options.map((option) => (
                          <li key={option.id} className="rounded-md bg-slate-50 px-3 py-2 text-xs text-slate-600">{option.text}</li>
                        ))}
                      </ul>
                    )}
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      )}
    </section>
  )
}

function CourseContentOutline({
  modules,
  selectedContentKey,
  onSelectMaterial,
  onSelectActivity,
}: {
  modules: CourseModulePreview[]
  selectedContentKey: string | null
  onSelectMaterial: (id: string) => void
  onSelectActivity: (id: string) => void
}) {
  const [expandedModules, setExpandedModules] = useState<number[]>(() => modules.map((module) => module.id))

  return (
    <aside className="overflow-hidden rounded-xl border border-slate-200 bg-white">
      <header className="border-b border-slate-200 bg-slate-50 px-4 py-3">
        <h2 className="text-sm font-semibold text-slate-900">Konten kursus</h2>
        <p className="mt-1 text-xs text-slate-500">{allMaterials(modules).length} materi · {allActivities(modules).length} tugas/asesmen · {modules.length} modul</p>
      </header>
      <div className="max-h-[70vh] overflow-y-auto">
        {modules.map((module, moduleIndex) => {
          const expanded = expandedModules.includes(module.id)
          return (
            <section key={module.id} className="border-b border-slate-200 last:border-b-0">
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setExpandedModules((current) => expanded ? current.filter((id) => id !== module.id) : [...current, module.id])}
                className="flex w-full items-center justify-between gap-3 bg-white px-4 py-3 text-left hover:bg-slate-50"
              >
                <span>
                  <span className="block text-[10px] font-bold uppercase text-slate-700">Modul {moduleIndex + 1}: {module.title}</span>
                  <span className="mt-1 block text-[10px] text-slate-500">{module.materials.length} submateri · {module.activities?.length ?? 0} tugas/asesmen</span>
                </span>
                <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${expanded ? '' : '-rotate-90'}`} aria-hidden />
              </button>
              {expanded && module.materials.map((material) => {
                const Icon = materialIcon(material.type)
                const active = selectedContentKey === `material:${material.id}`
                return (
                  <button
                    type="button"
                    key={material.id}
                    onClick={() => onSelectMaterial(material.id)}
                    aria-current={active ? 'true' : undefined}
                    className={`flex w-full items-center gap-3 border-t border-slate-100 px-4 py-3 text-left transition-colors ${
                      active ? 'border-l-4 border-l-brand-500 bg-brand-50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${active ? 'bg-brand-500 text-white' : 'bg-slate-100 text-slate-500'}`}>
                      <Icon className="h-4 w-4" aria-hidden />
                    </span>
                    <span className="min-w-0">
                      <span className={`block text-xs font-medium ${active ? 'text-brand-700' : 'text-slate-700'}`}>{material.title}</span>
                      <span className="mt-1 block text-[10px] text-slate-500">{durationLabel(material.durationMinutes)}</span>
                    </span>
                  </button>
                )
              })}
              {expanded && (
                <ActivityRows
                  activities={module.activities ?? []}
                  selectedId={selectedContentKey?.startsWith('activity:') ? selectedContentKey.slice('activity:'.length) : null}
                  onSelect={onSelectActivity}
                />
              )}
            </section>
          )
        })}
      </div>
    </aside>
  )
}

function ActivityRows({
  activities,
  selectedId = null,
  onSelect,
}: {
  activities: CourseActivityPreview[]
  selectedId?: string | null
  onSelect?: (id: string) => void
}) {
  if (activities.length === 0) {
    return <p className="mt-2 text-[10px] text-slate-400">Belum ada tugas atau asesmen pada modul ini.</p>
  }

  return (
    <ul className="mt-2 divide-y divide-slate-100">
      {activities.map((activity) => {
        const active = selectedId === activity.id
        const content = (
          <>
            <ClipboardList className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden />
            <span className="min-w-0 flex-1">
              <span className="block text-xs font-medium text-slate-800">{activity.title}</span>
              <span className="mt-1 block text-[10px] text-slate-500">
                {activityTypeLabel(activity.type)}{activity.xpPoints > 0 ? ` · ${activity.xpPoints} XP` : ''}
              </span>
            </span>
          </>
        )
        return (
          <li key={activity.id}>
            {onSelect ? (
              <button
                type="button"
                onClick={() => onSelect(activity.id)}
                aria-current={active ? 'true' : undefined}
                className={`flex w-full items-start gap-2 px-4 py-3 text-left transition-colors ${active ? 'bg-brand-50' : 'hover:bg-slate-50'}`}
              >
                {content}
              </button>
            ) : (
              <div className="flex items-start gap-2 px-4 py-3">{content}</div>
            )}
          </li>
        )
      })}
    </ul>
  )
}

function ReviewsTab({ reviews }: { reviews: CourseReviewPreview[] }) {
  const [likedReviews, setLikedReviews] = useState<number[]>([])
  const [likeCounts, setLikeCounts] = useState(() => Object.fromEntries(reviews.map((review) => [review.id, review.likes])))

  if (reviews.length === 0) {
    return <EmptyState title="Belum ada ulasan siswa" description="Ulasan kursus akan tampil di sini setelah siswa mengirimkan ulasan." />
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white">
      <header className="border-b border-slate-100 p-4">
        <h2 className="font-semibold text-slate-900">Ulasan siswa</h2>
        <p className="mt-1 text-xs text-slate-500">Baca masukan siswa dan beri apresiasi pada ulasan yang membantu.</p>
      </header>
      <ul className="divide-y divide-slate-100">
        {reviews.map((review) => {
          const liked = likedReviews.includes(review.id)
          return (
            <li key={review.id} className="p-4 sm:p-5">
              <div className="flex items-start gap-3">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700">
                  {review.name.split(/\s+/).map((part) => part[0]).slice(0, 2).join('')}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-slate-800">{review.name}</p>
                    <span className="text-xs text-slate-500">{review.date}</span>
                  </div>
                  <p className="mt-1 flex items-center gap-1 text-xs font-medium text-amber-600">
                    <Star className="h-3.5 w-3.5 fill-current" aria-hidden />{review.rating}/5
                  </p>
                  <p className="mt-2 text-sm leading-6 text-slate-600">{review.message}</p>
                  <button
                    type="button"
                    aria-pressed={liked}
                    onClick={() => {
                      setLikedReviews((current) => liked ? current.filter((id) => id !== review.id) : [...current, review.id])
                      setLikeCounts((current) => ({ ...current, [review.id]: (current[review.id] ?? 0) + (liked ? -1 : 1) }))
                    }}
                    className={`mt-3 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium ${liked ? 'bg-blue-50 text-blue-700' : 'text-slate-500 hover:bg-slate-100'}`}
                  >
                    <ThumbsUp className={`h-4 w-4 ${liked ? 'fill-current' : ''}`} aria-hidden />
                    Suka · {likeCounts[review.id] ?? review.likes}
                  </button>
                </div>
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

function ModulesTab({
  modules,
  onSelectMaterial,
  onSelectActivity,
}: {
  modules: CourseModulePreview[]
  onSelectMaterial: (id: string) => void
  onSelectActivity: (id: string) => void
}) {
  const [expandedModules, setExpandedModules] = useState<number[]>([])

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {modules.map((module, index) => {
        const totalXp = moduleXpTotal(module)
        const expanded = expandedModules.includes(module.id)
        return (
          <article key={module.id} className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
            <div className="flex items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                <Layers3 className="h-5 w-5" aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-brand-700">Modul {index + 1}</p>
                <h2 className="mt-1 font-semibold text-slate-900">{module.title}</h2>
              </div>
            </div>
            {module.description && <p className="mt-3 text-sm leading-6 text-slate-600">{module.description}</p>}
            <div className="mt-4 flex flex-wrap gap-3 text-xs text-slate-500">
              <span className="flex items-center gap-1"><BookOpen className="h-4 w-4" aria-hidden />{module.materials.length} submateri</span>
              <span className="flex items-center gap-1"><ClipboardList className="h-4 w-4" aria-hidden />{module.activities?.length ?? 0} tugas/asesmen</span>
              {totalXp > 0 && <span className="flex items-center gap-1"><Zap className="h-4 w-4 text-amber-500" aria-hidden />Potensi {totalXp} XP</span>}
            </div>
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpandedModules((current) => expanded ? current.filter((id) => id !== module.id) : [...current, module.id])}
              className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:underline"
            >
              {expanded ? 'Tutup isi modul' : 'Lihat isi modul'}
              <ChevronRight className={`h-4 w-4 transition-transform ${expanded ? 'rotate-90' : ''}`} aria-hidden />
            </button>
            {expanded && (
              <div className="mt-4 space-y-4 border-t border-slate-100 pt-4">
                <section>
                  <h3 className="text-xs font-semibold text-slate-800">Submateri</h3>
                  <ul className="mt-2 divide-y divide-slate-100">
                    {module.materials.map((material) => {
                      const Icon = materialIcon(material.type)
                      return (
                        <li key={material.id} className="flex items-start gap-2 py-2">
                          <Icon className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" aria-hidden />
                          <div className="min-w-0">
                            <p className="text-xs font-medium text-slate-800">{material.title}</p>
                            <p className="mt-1 text-[10px] text-slate-500">{material.type.toUpperCase()} · {durationLabel(material.durationMinutes)}{material.xpPoints > 0 ? ` · ${material.xpPoints} XP` : ''}</p>
                          </div>
                        </li>
                      )
                    })}
                  </ul>
                </section>
                <section className="border-t border-slate-100 pt-3">
                  <h3 className="text-xs font-semibold text-slate-800">Tugas dan asesmen</h3>
                  <ActivityRows activities={module.activities ?? []} onSelect={onSelectActivity} />
                </section>
                <section className="border-t border-slate-100 pt-3">
                  <h3 className="text-xs font-semibold text-slate-800">Materi pendukung</h3>
                  {module.supportingMaterials?.length ? (
                    <ul className="mt-2 space-y-2">
                      {module.supportingMaterials.map((material) => {
                        const Icon = material.type ? materialIcon(material.type) : FileText
                        return (
                          <li key={material.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 p-3">
                            <div className="flex min-w-0 items-center gap-2">
                              <Icon className="h-4 w-4 shrink-0 text-brand-600" aria-hidden />
                              <div className="min-w-0">
                                <p className="truncate text-xs font-medium text-slate-800">{material.name}</p>
                                <p className="mt-1 text-[10px] text-slate-500">{material.format} · {material.size}</p>
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={() => onSelectMaterial(material.id)}
                              className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
                            >
                              <Play className="h-3.5 w-3.5 fill-current" aria-hidden />Buka materi
                            </button>
                          </li>
                        )
                      })}
                    </ul>
                  ) : (
                    <p className="mt-2 text-xs text-slate-500">Belum ada materi pendukung untuk modul ini.</p>
                  )}
                </section>
              </div>
            )}
          </article>
        )
      })}
    </div>
  )
}

export default function MentorCourseDetail() {
  const { courseId } = useParams<{ courseId: string }>()
  const [searchParams, setSearchParams] = useSearchParams()

  // Kursus dan isi kurikulumnya diambil langsung dari API yang sama dengan halaman Admin.
  const detail = useApiData<MentorCoursePreview>(async () => {
    const [courseRes, modulesRes] = await Promise.all([
      api.get<{ data: Course }>(`/courses/${courseId}`),
      api.get<{ data: CourseModule[] }>(`/courses/${courseId}/modules`),
    ])
    return toCoursePreview(courseRes.data.data, modulesRes.data.data)
  }, [courseId])

  const course = detail.data
  const requestedTab = searchParams.get('tab') as DetailTab | null
  const tab = TABS.some((item) => item.key === requestedTab) ? requestedTab! : 'curriculum'
  const firstMaterialId = course ? allMaterials(course.modules)[0]?.material.id : undefined
  const selectedMaterialId = searchParams.get('material') ?? firstMaterialId ?? ''
  const selectedActivityId = searchParams.get('activity') ?? ''
  const durationMinutes = useMemo(() => course ? courseDurationMinutes(course) : 0, [course])

  if (detail.loading && !course) return <Spinner label="Memuat kursus…" />
  if (detail.error) {
    return (
      <div className="space-y-4">
        <Link to="/mentor/courses" className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-brand-700">
          <ArrowLeft className="h-4 w-4" aria-hidden /> Kembali ke Kursus Saya
        </Link>
        {detail.error.kind === 'not_found' ? (
          <EmptyState title="Kursus tidak ditemukan" description="Kursus mungkin sudah dihapus atau bukan kursus yang Anda ampu." />
        ) : (
          <ErrorState error={detail.error} onRetry={detail.reload} />
        )}
      </div>
    )
  }
  if (!course) return null

  const setTab = (nextTab: DetailTab) => {
    const next = new URLSearchParams(searchParams)
    next.set('tab', nextTab)
    setSearchParams(next, { replace: true })
  }

  const selectMaterial = (materialId: string) => {
    const next = new URLSearchParams(searchParams)
    next.set('tab', 'curriculum')
    next.set('material', materialId)
    next.delete('activity')
    setSearchParams(next)
  }

  const selectActivity = (activityId: string) => {
    const next = new URLSearchParams(searchParams)
    next.set('tab', 'curriculum')
    next.set('activity', activityId)
    next.delete('material')
    setSearchParams(next)
  }

  const xpBreakdown = courseXpBreakdown(course)
  const visibleTabs = TABS.filter((item) => item.key !== 'reviews' || (course.reviews?.length ?? 0) > 0)

  return (
    <div className="space-y-5">
      <Link to="/mentor/courses" className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-brand-700">
        <ArrowLeft className="h-4 w-4" aria-hidden /> Kembali ke Kursus Saya
      </Link>

      <header className="rounded-2xl bg-gradient-to-r from-orange-700 to-orange-600 p-6 text-white shadow-md sm:p-8">
        <span className="inline-flex rounded-md bg-white/25 px-3 py-1 text-xs font-medium">{courseTypeLabel(course.type)}</span>
        <h1 className="mt-3 text-2xl font-bold sm:text-3xl">{course.title}</h1>
        <p className="mt-2 max-w-3xl text-sm text-white/80 sm:text-base">{course.description}</p>
        <div className="mt-5 flex flex-wrap gap-x-6 gap-y-3 text-sm">
          <span className="flex items-center gap-2"><span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/20 text-xs font-bold">{course.modules.length}</span>{course.modules.length} modul</span>
          <span className="flex items-center gap-2"><Star className="h-4 w-4 fill-current" aria-hidden />{course.rating === null ? 'Belum ada ulasan' : `${course.rating.toFixed(1)}/5.0`}</span>
          <span className="flex items-center gap-2"><Clock3 className="h-4 w-4" aria-hidden />{Math.ceil(durationMinutes / 60)} jam</span>
          <span className="flex items-center gap-2"><CalendarDays className="h-4 w-4" aria-hidden />{course.sessions} sesi</span>
          <span className="flex items-center gap-2"><BookOpen className="h-4 w-4" aria-hidden />{course.students} {courseAudience(course.type)}</span>
        </div>
      </header>

      <div className="flex items-center justify-between gap-3">
        <nav aria-label="Bagian detail kursus" className="flex gap-1 overflow-x-auto border-b border-slate-200">
          {visibleTabs.map((item) => (
            <button
              type="button"
              key={item.key}
              onClick={() => setTab(item.key)}
              aria-current={tab === item.key ? 'page' : undefined}
              className={`whitespace-nowrap border-b-2 px-4 py-3 text-sm font-semibold ${
                tab === item.key ? 'border-brand-500 text-brand-600' : 'border-transparent text-slate-500 hover:text-slate-800'
              }`}
            >
              {item.label}
            </button>
          ))}
        </nav>
      </div>

      {tab === 'curriculum' && (
        <CurriculumTab
          modules={course.modules}
          selectedMaterialId={selectedMaterialId}
          selectedActivityId={selectedActivityId}
          onSelectMaterial={selectMaterial}
          onSelectActivity={selectActivity}
        />
      )}
      <div className={tab === 'discussions' ? '' : 'hidden'}>
        <CourseDiscussions courseId={course.id} />
      </div>
      {tab === 'reviews' && <ReviewsTab key={course.id} reviews={course.reviews ?? []} />}
      {tab === 'modules' && (
        <div className="space-y-4">
          <section className="grid gap-3 sm:grid-cols-3">
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
              <BookOpen className="h-5 w-5 text-brand-600" aria-hidden />
              <div><p className="text-xs text-slate-500">Total modul</p><p className="font-semibold text-slate-900">{course.modules.length}</p></div>
            </div>
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
              <Layers3 className="h-5 w-5 text-brand-600" aria-hidden />
              <div><p className="text-xs text-slate-500">Total materi</p><p className="font-semibold text-slate-900">{courseMaterialCount(course)}</p></div>
            </div>
            <div className="flex items-center gap-3 rounded-xl border border-slate-200 bg-white p-4">
              <Zap className="h-5 w-5 text-amber-500" aria-hidden />
              <div>
                <p className="text-xs text-slate-500">Potensi XP siswa</p>
                <p className="font-semibold text-slate-900">{courseAllowsXp(course) ? `${xpBreakdown.total} XP` : 'Tidak berlaku'}</p>
              </div>
            </div>
          </section>
          {courseAllowsXp(course) ? (
            <p className="rounded-lg bg-amber-50 px-4 py-3 text-xs leading-5 text-amber-800">
              Total merupakan akumulasi potensi XP dari materi ({xpBreakdown.materials}), kuis ({xpBreakdown.quizzes}), dan tugas ({xpBreakdown.assignments}). Angka ini hanya contoh pratinjau; XP berlaku untuk kursus siswa, bukan pelatihan/webinar karyawan.
            </p>
          ) : (
            <p className="rounded-lg bg-slate-100 px-4 py-3 text-xs leading-5 text-slate-600">
              XP tidak diterapkan pada pelatihan atau webinar karyawan sesuai aturan kursus saat ini.
            </p>
          )}
          <ModulesTab
            modules={course.modules}
            onSelectMaterial={(materialId) => selectMaterial(materialId)}
            onSelectActivity={selectActivity}
          />
        </div>
      )}
    </div>
  )
}

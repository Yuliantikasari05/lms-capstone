import { ArrowLeft, Check, CircleCheck, Download, ExternalLink, FileX, Loader2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { MaterialRatingDialog, RateMaterialButton, RatingSummaryText } from '../../components/MaterialRating'
import { EmptyState, ErrorState, Spinner } from '../../components/ui/States'
import { useApiData } from '../../lib/useApiData'
import { MATERIAL_ICON, learnPath, materialMeta } from './shared'
import { completeMaterial, fetchMaterialFile, rateMaterial, fetchMaterialFileType, fetchStudentCourse, recordStudyMinute, studentMaterialFileUrl, type StudentMaterial } from './studentApi'

/** Konten Materi (/siswa/materials/:courseId/learn/:materialId?): isi materi di kiri, daftar materi kursus di kanan. */
export default function SiswaMateriBelajar() {
  const { courseId = '', materialId } = useParams()
  const detail = useApiData(() => fetchStudentCourse(courseId), [courseId])
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  // Pop-up rating: dibuka otomatis setelah "Tandai Selesai" (justCompleted) atau dari tombol "Beri rating".
  const [rating, setRating] = useState<{ materialId: number; justCompleted: boolean } | null>(null)

  const course = detail.data
  const materials = course?.modules.flatMap((module) => module.materials) ?? []
  // Tanpa materialId (tombol "Lihat semua materi"): buka materi pertama yang belum selesai.
  const active =
    materials.find((material) => String(material.id) === materialId) ??
    materials.find((material) => !material.completed) ??
    materials[0]
  const activeId = active?.id
  const ratingTarget = rating ? materials.find((material) => material.id === rating.materialId) : undefined

  useEffect(() => setNotice(null), [activeId])

  // Waktu belajar: satu sinyal per menit selama materi terbuka dan tab sedang dilihat (aturan 2 Nov 2026).
  useEffect(() => {
    if (!activeId) return
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') recordStudyMinute(activeId).catch(() => undefined)
    }, 60_000)
    return () => window.clearInterval(timer)
  }, [activeId])

  const markDone = async (material: StudentMaterial) => {
    setBusy(true)
    setNotice(null)
    try {
      const result = await completeMaterial(material.id)
      setNotice(result.xp_awarded > 0 ? `Materi selesai. Anda mendapat ${result.xp_awarded} XP.` : 'Materi selesai.')
      setRating({ materialId: material.id, justCompleted: true })
      detail.reload()
    } catch {
      setNotice('Progres gagal disimpan. Coba lagi.')
    } finally {
      setBusy(false)
    }
  }

  const submitRating = async (materialId: number, stars: number, comment: string | null) => {
    await rateMaterial(materialId, stars, comment)
    setRating(null)
    setNotice('Terima kasih, rating Anda tersimpan.')
    detail.reload()
  }

  const backTo = `/siswa/materials/${courseId}`

  if (detail.loading && !course) return <Spinner label="Memuat materi…" />

  if (detail.error || !course) {
    return (
      <>
        <TitleBar backTo={backTo} title="Konten Materi" />
        <div className="mt-6 rounded-2xl border border-slate-200 bg-white">
          {detail.error && detail.error.kind !== 'not_found' ? (
            <ErrorState error={detail.error} onRetry={detail.reload} />
          ) : (
            <EmptyState title="Materi tidak ditemukan" description="Kursus yang Anda buka tidak tersedia." />
          )}
        </div>
      </>
    )
  }

  // Kunci alamat ke materi yang dibuka, agar setelah "Tandai Selesai" halaman tidak melompat ke materi lain.
  if (active && String(active.id) !== materialId) return <Navigate to={learnPath(courseId, active.id)} replace />

  return (
    <>
      <TitleBar backTo={backTo} title={course.title} />

      <div className="grid lg:grid-cols-[minmax(0,1fr)_24rem]">
        <div className="py-8 lg:pr-10">
          {active ? (
            <article className="mx-auto max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-white">
              <div className="p-1">
                <MaterialContent key={active.id} material={active} />
              </div>
              <div className="flex flex-wrap items-start justify-between gap-4 px-7 pb-6 pt-5">
                <div className="min-w-0">
                  <h2 className="text-3xl font-semibold text-slate-900">{active.title}</h2>
                  {active.description && <p className="mt-2 text-lg text-slate-700">{active.description}</p>}
                  <p className="mt-2 flex flex-wrap items-center gap-x-1.5 text-xs text-slate-500">
                    <span>
                      {materialMeta(active)} · {active.xp_points} XP ·
                    </span>
                    <RatingSummaryText summary={active.rating} />
                  </p>
                </div>
                {active.completed ? (
                  <div className="flex flex-col items-stretch gap-2">
                    <span className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 font-semibold text-emerald-700">
                      <CircleCheck className="h-5 w-5" aria-hidden />
                      Sudah Selesai
                    </span>
                    <RateMaterialButton
                      summary={active.rating}
                      onClick={() => setRating({ materialId: active.id, justCompleted: false })}
                      className="justify-center px-4 py-2 text-sm"
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => markDone(active)}
                    disabled={busy}
                    className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 font-semibold text-blue-600 hover:bg-blue-50 disabled:opacity-60"
                  >
                    <Check className="h-5 w-5" aria-hidden />
                    {busy ? 'Menyimpan…' : 'Tandai Selesai'}
                  </button>
                )}
              </div>
              {notice && (
                <p className="mx-7 mb-6 rounded-xl bg-blue-50 px-4 py-3 text-sm text-blue-700" role="status">
                  {notice}
                </p>
              )}
            </article>
          ) : (
            <div className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white">
              <EmptyState title="Belum ada materi" description="Mentor belum menambahkan materi pada kursus ini." />
            </div>
          )}
        </div>

        <aside aria-labelledby="konten-materi" className="-mx-4 border-t border-slate-200 bg-white sm:-mx-6 lg:mx-0 lg:border-l lg:border-t-0">
          <div className="border-b border-slate-200 px-6 py-4">
            <h2 id="konten-materi" className="text-2xl font-medium text-slate-900">
              Konten Materi
            </h2>
            <p className="text-xs text-slate-500">{materials.length} materi pembelajaran</p>
          </div>
          {course.modules.map((module, index) => (
            <section key={module.id} aria-label={`Materi ${index + 1}: ${module.title}`} className="border-b border-slate-200 pb-3">
              <h3 className="px-7 pb-3 pt-4 text-base uppercase text-slate-500">
                Materi {index + 1} : {module.title}
              </h3>
              {module.materials.length === 0 && <p className="px-7 pb-2 text-xs text-slate-400">Belum ada materi.</p>}
              <ul>
                {module.materials.map((material) => {
                  const Icon = MATERIAL_ICON[material.type]
                  const current = material.id === activeId
                  return (
                    <li key={material.id}>
                      <Link
                        to={learnPath(courseId, material.id)}
                        aria-current={current ? 'page' : undefined}
                        className={`flex items-center gap-3 border-l-2 px-7 py-3.5 text-xs font-medium ${
                          current ? 'border-blue-600 bg-blue-50 text-blue-600' : 'border-transparent text-slate-600 hover:bg-slate-50'
                        }`}
                      >
                        <Icon className="h-5 w-5 shrink-0" strokeWidth={1.5} aria-hidden />
                        <span className="min-w-0 flex-1">{material.title}</span>
                        <RatingSummaryText summary={material.rating} compact />
                        {material.completed && <CircleCheck className="h-4 w-4 shrink-0 text-emerald-500" aria-label="Selesai" />}
                      </Link>
                    </li>
                  )
                })}
              </ul>
            </section>
          ))}
        </aside>
      </div>

      {ratingTarget && (
        <MaterialRatingDialog
          open
          materialTitle={ratingTarget.title}
          summary={ratingTarget.rating}
          justCompleted={rating?.justCompleted}
          onSubmit={(stars, comment) => submitRating(ratingTarget.id, stars, comment)}
          onClose={() => setRating(null)}
        />
      )}
    </>
  )
}

function TitleBar({ backTo, title }: { backTo: string; title: string }) {
  return (
    <div className="-mx-4 -mt-4 flex items-center border-b border-slate-200 bg-white sm:-mx-6 sm:-mt-6">
      <Link to={backTo} className="px-5 py-4 text-slate-700 hover:text-slate-900" aria-label="Kembali ke daftar materi">
        <ArrowLeft className="h-7 w-7" strokeWidth={1.5} aria-hidden />
      </Link>
      <span className="h-12 w-px bg-slate-200" aria-hidden />
      <h1 className="min-w-0 truncate px-7 text-2xl text-slate-900">{title}</h1>
    </div>
  )
}

/**
 * Isi materi sesuai jenisnya: video diputar, PDF/Word/teks ditampilkan, tautan YouTube dan Google Docs/Drive disematkan.
 * Selebihnya (PowerPoint, Excel, .doc lama, situs lain) memakai tombol unduh atau buka di tab baru.
 */
export function MaterialContent({ material }: { material: StudentMaterial }) {
  const fileUrl = material.has_file ? studentMaterialFileUrl(material.id) : null
  const link = safeUrl(material.external_url)
  const youtube = link ? youtubeEmbedUrl(link) : null

  if (material.type === 'video' && fileUrl) {
    return <video src={fileUrl} controls controlsList="nodownload" className="aspect-video w-full rounded-t-xl bg-black" />
  }
  if (youtube) {
    return (
      <iframe
        src={youtube}
        title={material.title}
        allow="accelerometer; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
        allowFullScreen
        className="aspect-video w-full rounded-t-xl bg-black"
      />
    )
  }
  if (material.type === 'pdf' && fileUrl) return <PdfViewer material={material} downloadUrl={fileUrl} />
  if (material.type === 'document' && fileUrl) return <DocumentViewer material={material} downloadUrl={fileUrl} />
  const google = link ? googleEmbedUrl(link) : null
  if (link && google) {
    return (
      <div>
        <iframe src={google} title={material.title} allow="autoplay; fullscreen" allowFullScreen className="h-[75vh] w-full rounded-t-xl bg-slate-100" />
        <p className="flex flex-wrap items-center justify-end gap-x-2 px-3 pt-2 text-xs text-slate-500">
          Tidak tampil?
          <a href={link} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-semibold text-blue-600 hover:underline">
            <ExternalLink className="h-3.5 w-3.5" aria-hidden />
            Buka materi di tab baru
          </a>
        </p>
      </div>
    )
  }

  const Icon = MATERIAL_ICON[material.type]
  return (
    <div className="flex aspect-video w-full flex-col items-center justify-center gap-4 rounded-t-xl bg-slate-100 px-6 text-center">
      {fileUrl || link ? <Icon className="h-14 w-14 text-slate-400" strokeWidth={1.25} aria-hidden /> : <FileX className="h-14 w-14 text-slate-400" strokeWidth={1.25} aria-hidden />}
      {fileUrl ? (
        <a href={fileUrl} className="flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700">
          <Download className="h-4 w-4" aria-hidden />
          Unduh {material.type_label}
        </a>
      ) : link ? (
        <a
          href={link}
          target="_blank"
          rel="noreferrer"
          className="flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
        >
          <ExternalLink className="h-4 w-4" aria-hidden />
          Buka materi di tab baru
        </a>
      ) : (
        <p className="text-sm text-slate-500">Berkas materi belum tersedia.</p>
      )}
    </div>
  )
}

/** PDF diunduh lewat API lalu ditampilkan dari salinan lokal (blob), agar penampil PDF tidak meminta ulang ke backend. */
function PdfViewer({ material, downloadUrl }: { material: StudentMaterial; downloadUrl: string }) {
  const [blobUrl, setBlobUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let url: string | null = null
    let cancelled = false
    fetchMaterialFile(material.id)
      .then((blob) => {
        if (cancelled) return
        url = URL.createObjectURL(new Blob([blob], { type: 'application/pdf' }))
        setBlobUrl(url)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [material.id])

  if (blobUrl) return <iframe src={blobUrl} title={material.title} className="h-[75vh] w-full rounded-t-xl bg-slate-100" />

  return (
    <div className="flex aspect-video w-full flex-col items-center justify-center gap-4 rounded-t-xl bg-slate-100 px-6 text-center text-sm text-slate-500">
      {failed ? (
        <>
          <p>PDF gagal dimuat.</p>
          <a href={downloadUrl} className="flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 font-semibold text-white hover:bg-blue-700">
            <Download className="h-4 w-4" aria-hidden />
            Unduh PDF
          </a>
        </>
      ) : (
        <p className="flex items-center gap-2" role="status">
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden />
          Memuat PDF…
        </p>
      )}
    </div>
  )
}

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const TEXT_MIMES = ['text/plain', 'text/csv']
/** Batas teks yang ditampilkan agar berkas teks besar tidak membuat halaman berat. */
const TEXT_LIMIT = 200_000

type DocumentState =
  | { kind: 'loading' }
  | { kind: 'docx'; blob: Blob }
  | { kind: 'text'; text: string; truncated: boolean }
  | { kind: 'unsupported' }
  | { kind: 'failed' }

/**
 * Berkas dokumen: jenisnya dicek dulu (tanpa mengunduh isi). Word .docx dan teks (.txt/.csv) ditampilkan di halaman;
 * jenis lain (.doc, PowerPoint, Excel) belum bisa ditampilkan browser sehingga tetap diunduh.
 */
function DocumentViewer({ material, downloadUrl }: { material: StudentMaterial; downloadUrl: string }) {
  const [state, setState] = useState<DocumentState>({ kind: 'loading' })

  useEffect(() => {
    let cancelled = false
    const load = async (): Promise<DocumentState> => {
      const type = await fetchMaterialFileType(material.id)
      if (type === DOCX_MIME) return { kind: 'docx', blob: await fetchMaterialFile(material.id) }
      if (TEXT_MIMES.includes(type)) {
        const text = await (await fetchMaterialFile(material.id)).text()
        return { kind: 'text', text: text.slice(0, TEXT_LIMIT), truncated: text.length > TEXT_LIMIT }
      }
      return { kind: 'unsupported' }
    }
    setState({ kind: 'loading' })
    load()
      .then((next) => !cancelled && setState(next))
      .catch(() => !cancelled && setState({ kind: 'failed' }))
    return () => {
      cancelled = true
    }
  }, [material.id])

  if (state.kind === 'docx') return <DocxView blob={state.blob} material={material} downloadUrl={downloadUrl} />
  if (state.kind === 'text') {
    return (
      <div className="h-[75vh] overflow-auto rounded-t-xl bg-slate-50 p-6">
        <pre className="whitespace-pre-wrap break-words font-mono text-sm text-slate-800">{state.text}</pre>
        {state.truncated && <p className="mt-4 text-xs text-slate-500">Berkas terlalu panjang, hanya sebagian yang ditampilkan. Unduh untuk melihat semuanya.</p>}
      </div>
    )
  }
  if (state.kind === 'loading') return <ContentStatus>Memuat dokumen…</ContentStatus>
  return (
    <DownloadFallback
      downloadUrl={downloadUrl}
      label={`Unduh ${material.type_label}`}
      message={state.kind === 'failed' ? 'Dokumen gagal dimuat.' : 'Pratinjau belum tersedia untuk jenis berkas ini.'}
    />
  )
}

/** Dokumen Word digambar di browser dengan docx-preview; pustakanya baru dimuat saat dibutuhkan. */
function DocxView({ blob, material, downloadUrl }: { blob: Blob; material: StudentMaterial; downloadUrl: string }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [status, setStatus] = useState<'rendering' | 'ready' | 'failed'>('rendering')

  useEffect(() => {
    let cancelled = false
    // Digambar ke elemen sementara lalu dipindahkan, agar render yang dibatalkan tidak menimpa hasil render terbaru.
    const target = document.createElement('div')
    setStatus('rendering')
    import('docx-preview')
      .then(({ renderAsync }) =>
        renderAsync(blob, target, undefined, {
          ignoreWidth: true,
          ignoreLastRenderedPageBreak: true,
          useBase64URL: true,
          renderComments: false,
        }),
      )
      .then(() => {
        if (cancelled || !containerRef.current) return
        containerRef.current.replaceChildren(...Array.from(target.childNodes))
        setStatus('ready')
      })
      .catch(() => !cancelled && setStatus('failed'))
    return () => {
      cancelled = true
    }
  }, [blob])

  if (status === 'failed') return <DownloadFallback downloadUrl={downloadUrl} label={`Unduh ${material.type_label}`} message="Dokumen gagal ditampilkan." />

  return (
    <div className="relative">
      <div
        ref={containerRef}
        aria-label={material.title}
        className="h-[75vh] overflow-auto rounded-t-xl bg-slate-100 [&_.docx-wrapper>section]:w-full [&_.docx-wrapper>section]:max-w-full [&_.docx-wrapper]:!bg-slate-100 [&_.docx-wrapper]:!p-4"
      />
      {status === 'rendering' && (
        <div className="absolute inset-0">
          <ContentStatus>Memuat dokumen…</ContentStatus>
        </div>
      )}
    </div>
  )
}

function ContentStatus({ children }: { children: string }) {
  return (
    <div className="flex aspect-video w-full items-center justify-center rounded-t-xl bg-slate-100 text-sm text-slate-500" role="status">
      <Loader2 className="mr-2 h-5 w-5 animate-spin" aria-hidden />
      {children}
    </div>
  )
}

function DownloadFallback({ downloadUrl, label, message }: { downloadUrl: string; label: string; message: string }) {
  return (
    <div className="flex aspect-video w-full flex-col items-center justify-center gap-4 rounded-t-xl bg-slate-100 px-6 text-center text-sm text-slate-500">
      <p>{message}</p>
      <a href={downloadUrl} className="flex items-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 font-semibold text-white hover:bg-blue-700">
        <Download className="h-4 w-4" aria-hidden />
        {label}
      </a>
    </div>
  )
}

/** Hanya tautan http/https yang boleh dibuka (mencegah tautan javascript: dan sejenisnya). */
function safeUrl(url: string | null): string | null {
  if (!url) return null
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.href : null
  } catch {
    return null
  }
}

/** Tautan YouTube (watch, youtu.be, shorts, embed) diubah ke alamat embed agar bisa diputar di halaman. */
function youtubeEmbedUrl(url: string): string | null {
  const { hostname, pathname, searchParams } = new URL(url)
  const host = hostname.replace(/^(www|m)\./, '')
  let id: string | null = null
  if (host === 'youtu.be') id = pathname.slice(1)
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    id = pathname === '/watch' ? searchParams.get('v') : (pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/)?.[1] ?? null)
  }
  return id && /^[\w-]{6,20}$/.test(id) ? `https://www.youtube-nocookie.com/embed/${id}` : null
}

/**
 * Tautan Google Docs/Sheets/Slides/Drive diubah ke alamat /preview, satu-satunya bentuk yang boleh disematkan.
 * Dokumen harus dibagikan "Siapa saja yang memiliki link" agar terlihat oleh siswa.
 */
function googleEmbedUrl(url: string): string | null {
  const { hostname, pathname } = new URL(url)
  if (hostname === 'docs.google.com') {
    const match = pathname.match(/^\/(document|spreadsheets|presentation)\/(?:u\/\d+\/)?d\/([\w-]{20,})/)
    if (match) return `https://docs.google.com/${match[1]}/d/${match[2]}/preview`
  }
  if (hostname === 'drive.google.com') {
    const match = pathname.match(/^\/file\/(?:u\/\d+\/)?d\/([\w-]{20,})/)
    if (match) return `https://drive.google.com/file/d/${match[1]}/preview`
  }
  return null
}

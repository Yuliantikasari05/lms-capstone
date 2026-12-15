import { BookOpen, Download, Eye, FileText, Link2, Plus, Upload } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Button } from '../../components/ui/Button'
import { Field, inputClass } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import type { CourseModule, Material } from '../../features/courses/types'
import { toApiError, api } from '../../lib/api'
import { createMaterial, materialFileUrl } from './api'

const MAX_FILE_BYTES = 50 * 1024 * 1024

export function ChapterMaterials({
  chapter,
  onChanged,
}: {
  chapter: CourseModule
  onChanged: () => void
}) {
  const [dialogOpen, setDialogOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const [previewMaterial, setPreviewMaterial] = useState<Material | null>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [previewError, setPreviewError] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)

  useEffect(() => {
    let cancelled = false
    let objectUrl: string | null = null

    setPreviewUrl(null)
    setPreviewError('')
    setPreviewLoading(false)
    if (
      !previewMaterial?.has_file ||
      (previewMaterial.type !== 'pdf' && previewMaterial.type !== 'video')
    ) return

    setPreviewLoading(true)
    api
      .get<Blob>(materialFileUrl(previewMaterial.id), { responseType: 'blob' })
      .then(({ data }) => {
        if (cancelled) return
        objectUrl = URL.createObjectURL(data)
        setPreviewUrl(objectUrl)
      })
      .catch((error: unknown) => {
        if (!cancelled) setPreviewError(toApiError(error).message)
      })
      .finally(() => {
        if (!cancelled) setPreviewLoading(false)
      })

    return () => {
      cancelled = true
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [previewMaterial])

  function openUploadDialog() {
    setTitle('')
    setDescription('')
    setSelectedFile(null)
    setFileError('')
    setDialogOpen(true)
  }

  function selectFile(file: File | undefined) {
    if (!file) return
    const extension = file.name.split('.').pop()?.toLowerCase()
    if (!['pdf', 'docx', 'mp4'].includes(extension ?? '')) {
      setFileError('Format file tidak didukung. Pilih PDF, DOCX, atau MP4.')
      return
    }
    if (file.size > MAX_FILE_BYTES) {
      setFileError('Ukuran file melebihi batas maksimal 50 MB.')
      return
    }

    setFileError('')
    setSelectedFile(file)
    setTitle((current) => current || file.name.replace(/\.[^.]+$/, ''))
  }

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    selectFile(event.currentTarget.files?.[0])
    event.currentTarget.value = ''
  }

  async function saveMaterial(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const cleanTitle = title.trim()
    if (!cleanTitle || !selectedFile || busy) return

    const extension = selectedFile.name.split('.').pop()?.toLowerCase()
    const type = extension === 'pdf' ? 'pdf' : extension === 'mp4' ? 'video' : 'document'
    setBusy(true)
    setNotice('')
    try {
      await createMaterial(chapter.id, {
        title: cleanTitle,
        type,
        description: description.trim() || null,
        file: selectedFile,
      })
      setNotice(`Materi "${cleanTitle}" berhasil ditambahkan.`)
      setDialogOpen(false)
      onChanged()
    } catch (error) {
      setFileError(toApiError(error).message)
    } finally {
      setBusy(false)
    }
  }

  const materials = chapter.materials ?? []

  return (
    <div className="space-y-3 border-t border-slate-200 px-3 py-3">
      {notice && (
        <p role="status" className="text-xs font-medium text-emerald-700">
          {notice}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-semibold uppercase tracking-wide text-slate-500">Materi Bab</h4>
          <p className="mt-0.5 text-xs text-slate-500">{materials.length} materi</p>
        </div>
        <Button
          onClick={openUploadDialog}
          icon={<Plus className="h-3.5 w-3.5" aria-hidden />}
          className="px-2.5 py-1.5 text-xs"
        >
          Tambah Materi
        </Button>
      </div>

      {materials.length > 0 ? (
        <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
          {materials.map((material) => (
            <li key={material.id} className="flex flex-wrap items-center gap-2 px-3 py-2.5">
              <FileText className="h-4 w-4 shrink-0 text-brand-600" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-800">{material.title}</p>
                <p className="text-xs text-slate-500">{material.type_label}</p>
              </div>
              {material.external_url && !material.has_file ? (
                <a
                  href={material.external_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-brand-700 hover:bg-blue-50"
                >
                  <Link2 className="h-3.5 w-3.5" aria-hidden /> Buka tautan
                </a>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setPreviewMaterial(material)}
                    className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-brand-700 hover:bg-blue-50"
                  >
                    <Eye className="h-3.5 w-3.5" aria-hidden /> Pratinjau
                  </button>
                  {material.has_file && (
                    <a
                      href={materialFileUrl(material.id)}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden /> Unduh
                    </a>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <div className="rounded-lg border border-dashed border-slate-300 bg-white px-3 py-4 text-center">
          <BookOpen className="mx-auto h-5 w-5 text-slate-400" aria-hidden />
          <p className="mt-1 text-xs text-slate-500">Belum ada materi di bab ini.</p>
        </div>
      )}

      <Modal
        open={dialogOpen}
        title="Tambah Materi ke Bab"
        description={`Materi akan masuk ke "${chapter.title}".`}
        onClose={() => setDialogOpen(false)}
        dismissible={!busy}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDialogOpen(false)} disabled={busy}>
              Batal
            </Button>
            <Button
              type="submit"
              form={`material-form-${chapter.id}`}
              disabled={busy || !selectedFile}
              icon={<Upload className="h-4 w-4" aria-hidden />}
            >
              {busy ? 'Mengunggah…' : 'Simpan Materi'}
            </Button>
          </>
        }
      >
        <form id={`material-form-${chapter.id}`} className="space-y-4" onSubmit={saveMaterial}>
          <Field id={`material-file-${chapter.id}`} label="File Materi" hint="PDF, DOCX, atau MP4. Maksimal 50 MB.">
            <input
              ref={fileInput}
              id={`material-file-${chapter.id}`}
              type="file"
              accept=".pdf,.docx,.mp4"
              className="sr-only"
              onChange={onFileChange}
            />
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              className="w-full rounded-lg border-2 border-dashed border-slate-300 bg-slate-50 px-3 py-4 text-sm text-slate-600 hover:border-brand-400 hover:bg-blue-50"
            >
              {selectedFile ? selectedFile.name : 'Pilih file untuk diunggah'}
            </button>
          </Field>
          <Field id={`material-title-${chapter.id}`} label="Nama materi">
            <input
              id={`material-title-${chapter.id}`}
              className={inputClass()}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              required
              maxLength={120}
              data-autofocus
            />
          </Field>
          <Field id={`material-description-${chapter.id}`} label="Deskripsi (opsional)">
            <textarea
              id={`material-description-${chapter.id}`}
              className={`${inputClass()} min-h-[72px] resize-y`}
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              maxLength={500}
              rows={3}
            />
          </Field>
          {fileError && <p role="alert" className="text-sm text-red-600">{fileError}</p>}
        </form>
      </Modal>

      <Modal
        open={previewMaterial !== null}
        title={previewMaterial?.title ?? 'Pratinjau Materi'}
        description={previewMaterial?.description ?? undefined}
        onClose={() => setPreviewMaterial(null)}
        size="xl"
        centered
      >
        {previewLoading ? (
          <p className="py-12 text-center text-sm text-slate-500">Memuat pratinjau…</p>
        ) : previewError ? (
          <p role="alert" className="py-8 text-center text-sm text-red-600">{previewError}</p>
        ) : previewMaterial?.type === 'pdf' && previewUrl ? (
          <iframe title={`Pratinjau ${previewMaterial.title}`} src={previewUrl} className="h-[65vh] w-full rounded-lg border border-slate-200" />
        ) : previewMaterial?.type === 'video' && previewUrl ? (
          <video controls src={previewUrl} className="max-h-[65vh] w-full rounded-lg bg-black" />
        ) : previewMaterial?.has_file ? (
          <p className="py-8 text-center text-sm text-slate-600">
            Pratinjau langsung belum tersedia untuk format ini. Unduh file untuk membukanya.
          </p>
        ) : (
          <p className="py-8 text-center text-sm text-slate-600">Materi ini tidak memiliki file untuk dipratinjau.</p>
        )}
      </Modal>
    </div>
  )
}

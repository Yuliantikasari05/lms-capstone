import { type FormEvent, useState } from 'react'
import { Button } from '../../../components/ui/Button'
import { Field, inputClass } from '../../../components/ui/Field'
import { Modal } from '../../../components/ui/Modal'
import { api, toApiError } from '../../../lib/api'
import type { ApiMessage } from '../../../types'
import type { Course } from '../types'
import { CREATABLE_TYPES } from '../utils'
import { useMentors } from './MentorSelect'

interface Props {
  mode: 'create' | 'edit'
  /** Wajib saat mode "edit". */
  course?: Course
  onClose: () => void
  onSaved: (message: string, course: Course) => void
}

type FieldErrors = Record<string, string[]>
type Step = 'info' | 'price'

/** Pelatihan dan Webinar dijual ke Karyawan, jadi punya langkah tambahan untuk harga. */
function needsPrice(type: string): boolean {
  return type === 'training' || type === 'webinar'
}

/**
 * Form tambah/ubah kursus. Jenis dan Mentor tidak diubah dari form ubah:
 * jenis tetap seumur kursus, Mentor diganti lewat "Ganti Mentor".
 *
 * Untuk Pelatihan/Webinar, pembuatan kursus dibagi dua langkah: informasi kursus,
 * lalu harga (Gratis atau Berbayar). Harga dapat diubah lagi lewat menu Ubah.
 */
export function CourseFormModal({ mode, course, onClose, onSaved }: Props) {
  const isEdit = mode === 'edit'
  const mentors = useMentors(!isEdit)

  const [step, setStep] = useState<Step>('info')
  const [type, setType] = useState<string>(course?.type ?? '')
  const [title, setTitle] = useState(course?.title ?? '')
  const [description, setDescription] = useState(course?.description ?? '')
  const [status, setStatus] = useState<string>(course?.status ?? 'draft')
  const [mentorId, setMentorId] = useState<string>('')
  // Pelatihan/Webinar defaultnya berbayar; gratis adalah kasus khusus.
  const [priceMode, setPriceMode] = useState<'free' | 'paid'>(course && (course.price ?? 0) <= 0 ? 'free' : 'paid')
  const [price, setPrice] = useState<string>(course && (course.price ?? 0) > 0 ? String(course.price) : '')
  const [errors, setErrors] = useState<FieldErrors>({})
  const [general, setGeneral] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  const priced = needsPrice(type)
  const showPriceStep = !isEdit && priced
  const onPriceStep = showPriceStep && step === 'price'

  const firstError = (field: string) => errors[field]?.[0]
  const describedBy = (field: string) => (firstError(field) ? `${field}-help` : undefined)

  /** Pemeriksaan cepat di browser; server tetap yang menentukan. */
  const validate = (current: Step): FieldErrors => {
    const local: FieldErrors = {}
    if (!isEdit && !type) local.type = ['Jenis kursus wajib dipilih.']
    if (current === 'info') {
      if (!title.trim()) local.title = ['Judul kursus wajib diisi.']
      if (status === 'active' && !isEdit && !mentorId) local.mentor_id = ['Kursus harus memiliki Mentor sebelum diaktifkan.']
    }
    if (!isEdit && priced && current === 'price' && priceMode === 'paid' && Number(price) <= 0) {
      local.price = ['Harga wajib diisi lebih dari 0 untuk kursus berbayar.']
    }
    return local
  }

  const submit = async () => {
    setSubmitting(true)
    try {
      const priceValue = priced ? (priceMode === 'paid' ? Number(price) : 0) : undefined
      if (isEdit) {
        const payload: Record<string, unknown> = { title: title.trim(), description: description.trim() || null, status }
        if (priceValue !== undefined) payload.price = priceValue
        const res = await api.patch<ApiMessage<Course>>(`/courses/${course!.id}`, payload)
        onSaved(res.data.message ?? 'Kursus berhasil diperbarui.', res.data.data)
      } else {
        const payload: Record<string, unknown> = { type, title: title.trim(), description: description.trim() || null, status }
        if (mentorId) payload.mentor_id = Number(mentorId)
        if (priceValue !== undefined) payload.price = priceValue
        const res = await api.post<ApiMessage<Course>>('/courses', payload)
        onSaved(res.data.message ?? 'Kursus berhasil dibuat.', res.data.data)
      }
    } catch (error) {
      const apiError = toApiError(error)
      if (apiError.kind === 'validation' && Object.keys(apiError.fieldErrors).length > 0) {
        setErrors(apiError.fieldErrors)
        // Kesalahan harga tampil di langkah harga.
        if (apiError.fieldErrors.price) setStep('price')
      } else setGeneral(apiError.message)
    } finally {
      setSubmitting(false)
    }
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    setGeneral(null)

    const local = validate(onPriceStep ? 'price' : 'info')
    setErrors(local)
    if (Object.keys(local).length > 0) return

    if (showPriceStep && step === 'info') {
      setStep('price')
      return
    }

    void submit()
  }

  const footer = onPriceStep ? (
    <>
      <Button variant="secondary" onClick={() => setStep('info')} disabled={submitting}>
        Kembali
      </Button>
      <Button type="submit" form="course-form" loading={submitting}>
        Buat Kursus
      </Button>
    </>
  ) : (
    <>
      <Button variant="secondary" onClick={onClose} disabled={submitting}>
        Batal
      </Button>
      <Button type="submit" form="course-form" loading={submitting}>
        {showPriceStep ? 'Lanjut: Atur Harga' : isEdit ? 'Simpan Perubahan' : 'Buat Kursus'}
      </Button>
    </>
  )

  const descriptionText = isEdit
    ? `Jenis: ${course?.type_label}`
    : showPriceStep
      ? `Langkah ${step === 'info' ? '1' : '2'} dari 2 · ${step === 'info' ? 'Informasi kursus' : 'Harga kursus'}`
      : 'Kursus baru dapat disimpan sebagai draf lebih dulu.'

  return (
    <Modal
      open
      title={isEdit ? 'Ubah Kursus' : 'Tambah Kursus'}
      description={descriptionText}
      onClose={onClose}
      dismissible={!submitting}
      footer={footer}
    >
      <form id="course-form" onSubmit={onSubmit} noValidate className="space-y-4">
        {general && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {general}
          </p>
        )}

        {!onPriceStep && (
          <>
            {isEdit && (
              <div>
                <p className="mb-1 text-sm font-medium text-slate-700">Jenis kursus</p>
                <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">{course?.type_label}</p>
                <p className="mt-1 text-xs text-slate-500">Jenis tidak dapat diubah setelah kursus dibuat.</p>
              </div>
            )}

            {!isEdit && (
              <Field id="type" label="Jenis kursus" error={firstError('type')} hint="Jenis tidak dapat diubah setelah kursus dibuat.">
                <select
                  id="type"
                  data-autofocus
                  value={type}
                  onChange={(e) => setType(e.target.value)}
                  aria-invalid={!!firstError('type')}
                  aria-describedby="type-help"
                  className={inputClass(!!firstError('type'))}
                >
                  <option value="">Pilih jenis…</option>
                  {CREATABLE_TYPES.map((t) => (
                    <option key={t.value} value={t.value}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </Field>
            )}

            <Field id="title" label="Judul kursus" error={firstError('title')}>
              <input
                id="title"
                data-autofocus={isEdit ? true : undefined}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                maxLength={150}
                autoComplete="off"
                aria-invalid={!!firstError('title')}
                aria-describedby={describedBy('title')}
                className={inputClass(!!firstError('title'))}
              />
            </Field>

            <Field id="description" label="Deskripsi (opsional)" error={firstError('description')}>
              <textarea
                id="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
                maxLength={5000}
                aria-describedby={describedBy('description')}
                className={inputClass(!!firstError('description'))}
              />
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="status" label="Status" error={firstError('status')} hint="Hanya kursus Aktif yang terlihat oleh peserta.">
                <select id="status" value={status} onChange={(e) => setStatus(e.target.value)} aria-describedby="status-help" className={inputClass(!!firstError('status'))}>
                  <option value="draft">Draf</option>
                  <option value="active">Aktif</option>
                  {isEdit && <option value="inactive">Nonaktif</option>}
                </select>
              </Field>

              {!isEdit ? (
                <Field id="mentor_id" label="Mentor" error={firstError('mentor_id')} hint="Wajib bila kursus langsung Aktif.">
                  <select
                    id="mentor_id"
                    value={mentorId}
                    onChange={(e) => setMentorId(e.target.value)}
                    disabled={mentors.loading && !mentors.data}
                    aria-invalid={!!firstError('mentor_id')}
                    aria-describedby="mentor_id-help"
                    className={inputClass(!!firstError('mentor_id'))}
                  >
                    <option value="">{mentors.loading && !mentors.data ? 'Memuat Mentor…' : '— Belum ada Mentor —'}</option>
                    {(mentors.data ?? []).map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.name}
                      </option>
                    ))}
                  </select>
                </Field>
              ) : (
                <div>
                  <p className="mb-1 text-sm font-medium text-slate-700">Mentor</p>
                  <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">{course?.mentor?.name ?? 'Belum ada Mentor'}</p>
                  <p className="mt-1 text-xs text-slate-500">Ganti lewat tombol &quot;Ganti Mentor&quot; di halaman detail.</p>
                </div>
              )}
            </div>
          </>
        )}

        {/* Harga Pelatihan/Webinar: langkah lanjutan saat membuat, atau bagian di form ubah. */}
        {(!isEdit && onPriceStep) || (isEdit && priced) ? (
          <fieldset className="space-y-3">
            <legend className="text-sm font-medium text-slate-700">Harga kursus</legend>
            <p className="text-xs text-slate-500">
              Karyawan membeli kursus ini lewat halaman pembayaran. Pilih Gratis hanya untuk kursus khusus tanpa biaya.
            </p>

            <div role="radiogroup" aria-label="Jenis harga" className="grid gap-2 sm:grid-cols-2">
              <label
                className={`flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2.5 text-sm ${
                  priceMode === 'paid' ? 'border-brand-500 bg-brand-50 text-ink-900' : 'border-slate-300 text-slate-700'
                }`}
              >
                <input type="radio" name="price_mode" value="paid" checked={priceMode === 'paid'} onChange={() => setPriceMode('paid')} className="mt-0.5" />
                <span>
                  <span className="block font-medium">Berbayar</span>
                  <span className="block text-xs text-slate-500">Karyawan membayar sebelum bisa belajar.</span>
                </span>
              </label>
              <label
                className={`flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2.5 text-sm ${
                  priceMode === 'free' ? 'border-brand-500 bg-brand-50 text-ink-900' : 'border-slate-300 text-slate-700'
                }`}
              >
                <input type="radio" name="price_mode" value="free" checked={priceMode === 'free'} onChange={() => setPriceMode('free')} className="mt-0.5" />
                <span>
                  <span className="block font-medium">Gratis</span>
                  <span className="block text-xs text-slate-500">Kursus khusus tanpa biaya.</span>
                </span>
              </label>
            </div>

            {priceMode === 'paid' && (
              <Field id="price" label="Harga (Rp)" error={firstError('price')} hint="Contoh: 250000 untuk Rp 250.000.">
                <input
                  id="price"
                  data-autofocus={onPriceStep ? true : undefined}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  step={1000}
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  aria-invalid={!!firstError('price')}
                  aria-describedby="price-help"
                  className={inputClass(!!firstError('price'))}
                  placeholder="250000"
                />
              </Field>
            )}
          </fieldset>
        ) : null}
      </form>
    </Modal>
  )
}

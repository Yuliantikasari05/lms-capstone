import { Camera, Check, LockKeyhole, Pencil, ShieldCheck } from 'lucide-react'
import { useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ProfileAvatar } from '../../components/ProfileAvatar'
import { Button } from '../../components/ui/Button'
import { Field, inputClass } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { SYSTEM_AVATARS } from '../../pages/mentor/profileData'
import { toApiError } from '../../lib/api'
import { AVATAR_MAX_BYTES, AVATAR_TYPES } from './profileApi'
import type { ProfilePreview } from './profileStore'

/*
 * Potongan tampilan profil yang dipakai Siswa, Karyawan, dan Lembaga.
 * Tampilannya mengikuti profil Mentor (pages/mentor/MentorProfile.tsx).
 */

export interface Fact {
  icon: ReactNode
  value: string
  label: string
}

export function joinedDate(value: string | null | undefined): string {
  if (!value) return 'Belum tersedia'
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? 'Belum tersedia' : date.toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
}

export function statusLabel(status: string | null | undefined): string {
  return status === 'active' ? 'Aktif' : status === 'inactive' ? 'Nonaktif' : (status ?? '—')
}

/** Kartu atas: foto, nama, peran, keterangan singkat, tombol Edit profil & Keamanan, lalu baris info. */
export function ProfileHero({
  name,
  avatar,
  role,
  subtitle,
  onEdit,
  securityHref,
  facts,
}: {
  name: string
  avatar?: string
  /** Contoh: "Siswa · Aktif". */
  role: string
  subtitle: string
  onEdit: () => void
  securityHref: string
  facts: Fact[]
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="bg-gradient-to-r from-sky-100 via-blue-50 to-indigo-100 p-5 sm:p-7">
        <div className="flex flex-col gap-5 md:flex-row md:items-center">
          <ProfileAvatar name={name} avatar={avatar} className="h-28 w-28 border-4 border-white text-4xl shadow-sm" />
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl font-bold text-slate-800">{name}</h1>
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-600 text-white" title="Akun terverifikasi">
                <Check className="h-3.5 w-3.5" aria-hidden />
              </span>
            </div>
            <p className="mt-1 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700">
              <ShieldCheck className="h-4 w-4" aria-hidden />
              {role}
            </p>
            <p className="mt-2 text-sm font-medium text-slate-600">{subtitle}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button onClick={onEdit} icon={<Pencil className="h-4 w-4" aria-hidden />}>
                Edit profil
              </Button>
              <Link
                to={securityHref}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
              >
                <LockKeyhole className="h-4 w-4" aria-hidden />
                Keamanan
              </Link>
            </div>
          </div>
        </div>

        <div className="mt-6 grid gap-3 border-t border-white/70 pt-4 sm:grid-cols-2 xl:grid-cols-4">
          {facts.map((fact) => (
            <div key={fact.label} className="flex min-w-0 items-center gap-2 text-slate-600">
              <span className="text-slate-500">{fact.icon}</span>
              <span className="min-w-0">
                <span className="block truncate text-xs font-medium">{fact.value}</span>
                <span className="block text-[10px] text-slate-500">{fact.label}</span>
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

const METRIC_COLORS = {
  blue: { icon: 'bg-blue-50 text-blue-500', bar: 'bg-blue-500' },
  green: { icon: 'bg-lime-50 text-lime-500', bar: 'bg-lime-500' },
  amber: { icon: 'bg-amber-50 text-amber-400', bar: 'bg-amber-400' },
}

export function ProfileMetric({ icon, value, label, hint, color }: { icon: ReactNode; value: string; label: string; hint: string; color: keyof typeof METRIC_COLORS }) {
  return (
    <article className="relative overflow-hidden rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm">
      <div className="flex items-center gap-3">
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${METRIC_COLORS[color].icon}`}>{icon}</span>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-slate-700">{label}</p>
          <p className="mt-1 text-[10px] leading-4 text-slate-500">{hint}</p>
        </div>
        <strong className="text-2xl font-bold text-slate-900">{value}</strong>
      </div>
      <div className={`absolute inset-x-0 bottom-0 h-1.5 ${METRIC_COLORS[color].bar}`} />
    </article>
  )
}

export function ProfilePanel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
      {children}
    </section>
  )
}

/** Grafik batang sederhana (sama dengan "Distribusi kursus" di profil Mentor). */
export function ProfileBarChart({ items, label }: { items: { label: string; count: number; color: string }[]; label: string }) {
  const width = 520
  const height = 220
  const plot = { left: 40, right: 12, top: 16, bottom: 42 }
  const plotHeight = height - plot.top - plot.bottom
  const max = Math.max(4, ...items.map((item) => item.count))
  const ticks = [0, 1, 2, 3, 4].map((step) => Math.round((max / 4) * step))
  const y = (value: number) => plot.top + plotHeight * (1 - value / max)
  const groupWidth = (width - plot.left - plot.right) / Math.max(1, items.length)
  const barWidth = Math.min(64, groupWidth * 0.48)

  return (
    <svg viewBox={`0 0 ${width} ${height}`} className="mt-3 w-full" role="img" aria-label={label}>
      {ticks.map((tick, index) => (
        <g key={index}>
          <line x1={plot.left} x2={width - plot.right} y1={y(tick)} y2={y(tick)} stroke="#e8edf4" strokeDasharray={index === 0 ? undefined : '3 3'} />
          <text x={plot.left - 10} y={y(tick) + 3} textAnchor="end" fill="#64748b" fontSize="10">
            {tick}
          </text>
        </g>
      ))}
      {items.map((item, index) => {
        const center = plot.left + groupWidth * (index + 0.5)
        return (
          <g key={item.label}>
            <rect x={center - barWidth / 2} y={y(item.count)} width={barWidth} height={plotHeight * (item.count / max)} rx="4" fill={item.color} />
            <text x={center} y={y(item.count) - 6} textAnchor="middle" fill="#334155" fontSize="11" fontWeight="600">
              {item.count}
            </text>
            <text x={center} y={height - 13} textAnchor="middle" fill="#64748b" fontSize="10">
              {item.label.length > 22 ? `${item.label.slice(0, 21)}…` : item.label}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

/**
 * Edit profil (Siswa, Karyawan, Mentor): foto atau avatar sistem, nama, pekerjaan/sekolah, lokasi.
 * `onSave` menyimpan ke server; foto unggahan dikirim sebagai File (JPG/PNG/WebP, maks 2 MB).
 * Pasang hanya saat dibuka (`{open && <PreviewEditModal open … />}`) agar isian selalu mulai dari data terbaru.
 */
export function PreviewEditModal({
  open,
  onClose,
  initial,
  email,
  jobLabel,
  jobPlaceholder,
  onSave,
}: {
  open: boolean
  onClose: () => void
  initial: ProfilePreview
  email: string
  jobLabel: string
  jobPlaceholder: string
  onSave: (profile: ProfilePreview, photo: File | null) => Promise<void>
}) {
  const [draft, setDraft] = useState<ProfilePreview>(initial)
  const [photo, setPhoto] = useState<File | null>(null)
  const [error, setError] = useState('')
  const [reading, setReading] = useState(false)
  const [saving, setSaving] = useState(false)

  function choosePhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    if (!AVATAR_TYPES.includes(file.type)) {
      setError('Pilih foto berformat PNG, JPG, atau WEBP.')
      return
    }
    if (file.size > AVATAR_MAX_BYTES) {
      setError('Ukuran foto maksimal 2 MB.')
      return
    }
    const reader = new FileReader()
    setReading(true)
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const avatar = reader.result
        setDraft((current) => ({ ...current, avatar }))
        setPhoto(file)
        setError('')
      } else {
        setError('Foto tidak dapat dibaca. Coba pilih file lain.')
      }
      setReading(false)
    }
    reader.onerror = () => {
      setError('Foto gagal dibaca. Coba pilih file lain.')
      setReading(false)
    }
    reader.readAsDataURL(file)
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (saving) return
    const name = draft.name.trim()
    if (!name) {
      setError('Nama harus diisi.')
      return
    }
    setSaving(true)
    setError('')
    try {
      await onSave({ ...draft, name, jobTitle: draft.jobTitle.trim(), location: draft.location.trim() }, photo)
    } catch (saveError) {
      setError(toApiError(saveError).message)
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      title="Edit profil"
      onClose={onClose}
      size="lg"
      dismissible={!saving}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Batal
          </Button>
          <Button type="submit" form="profile-preview-form" disabled={reading || saving} icon={<Check className="h-4 w-4" aria-hidden />}>
            {saving ? 'Menyimpan…' : 'Simpan perubahan'}
          </Button>
        </>
      }
    >
      <form id="profile-preview-form" onSubmit={submit} className="space-y-5">
        <div>
          <p className="mb-3 text-sm font-medium text-slate-700">Foto profil</p>
          <div className="flex flex-col items-center">
            <div className="relative">
              <ProfileAvatar name={draft.name} avatar={draft.avatar} className="h-24 w-24 border-2 border-slate-100 text-4xl" />
              <button
                type="button"
                onClick={() => document.getElementById('profile-preview-photo')?.click()}
                aria-label="Pilih foto profil"
                className="absolute bottom-0 right-0 flex h-8 w-8 items-center justify-center rounded-full border-2 border-white bg-slate-200 text-slate-700 hover:bg-slate-300"
              >
                <Camera className="h-4 w-4" aria-hidden />
              </button>
            </div>
            <label htmlFor="profile-preview-photo" className="mt-2 cursor-pointer text-xs font-medium text-brand-700 hover:underline">
              {reading ? 'Memuat foto…' : 'Unggah foto dari perangkat'}
            </label>
            <input id="profile-preview-photo" type="file" accept="image/png,image/jpeg,image/webp" onChange={choosePhoto} className="sr-only" />
            <p className="mt-1 text-[10px] text-slate-500">PNG, JPG, atau WEBP · maksimal 2 MB</p>
            {draft.avatar && (
              <button
                type="button"
                onClick={() => {
                  setDraft((current) => ({ ...current, avatar: '' }))
                  setPhoto(null)
                }}
                className="mt-1 text-[11px] text-slate-500 hover:text-rose-600 hover:underline"
              >
                Hapus foto (pakai inisial)
              </button>
            )}
          </div>

          <div className="mt-4">
            <p className="mb-2 text-xs font-medium text-slate-700">Atau pilih avatar dari sistem</p>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {SYSTEM_AVATARS.map((avatar) => (
                <button
                  key={avatar.id}
                  type="button"
                  onClick={() => {
                    setDraft((current) => ({ ...current, avatar: avatar.id }))
                    setPhoto(null)
                    setError('')
                  }}
                  aria-pressed={draft.avatar === avatar.id}
                  className={`flex flex-col items-center gap-1.5 rounded-lg border p-2 text-[9px] text-slate-600 ${
                    draft.avatar === avatar.id ? 'border-brand-500 bg-brand-50 ring-1 ring-brand-200' : 'border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <ProfileAvatar name={avatar.label} avatar={avatar.id} className="h-11 w-11 text-2xl" />
                  {avatar.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <Field id="profile-preview-name" label="Nama lengkap">
          <input
            id="profile-preview-name"
            value={draft.name}
            onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
            className={inputClass()}
            maxLength={100}
            required
            data-autofocus
          />
        </Field>
        <Field id="profile-preview-job" label={jobLabel}>
          <input
            id="profile-preview-job"
            value={draft.jobTitle}
            onChange={(event) => setDraft((current) => ({ ...current, jobTitle: event.target.value }))}
            className={inputClass()}
            placeholder={jobPlaceholder}
            maxLength={100}
          />
        </Field>
        <Field id="profile-preview-location" label="Lokasi (opsional)">
          <input
            id="profile-preview-location"
            value={draft.location}
            onChange={(event) => setDraft((current) => ({ ...current, location: event.target.value }))}
            className={inputClass()}
            placeholder="Contoh: Jakarta, Indonesia"
            maxLength={100}
          />
        </Field>
        <Field id="profile-preview-email" label="Email">
          <input id="profile-preview-email" value={email} className={`${inputClass()} bg-slate-100 text-slate-500`} readOnly />
        </Field>
        {error && (
          <p role="alert" className="text-xs text-rose-700">
            {error}
          </p>
        )}
      </form>
    </Modal>
  )
}

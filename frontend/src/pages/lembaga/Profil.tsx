import { Building2, CalendarDays, Check, Landmark, Mail, MapPin, Percent, Phone, Star, Users } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import { Button } from '../../components/ui/Button'
import { Field, inputClass } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { ErrorState, Spinner } from '../../components/ui/States'
import { ProfileBarChart, ProfileHero, ProfileMetric, ProfilePanel, joinedDate, statusLabel } from '../../features/profile/ProfileParts'
import { toApiError } from '../../lib/api'
import { useApiData } from '../../lib/useApiData'
import { fetchProfile, fetchSummary, updateProfile, type LembagaProfile } from './api'

const CHART_COLORS = ['#3b82f6', '#fbbf24', '#a3e635', '#cbd5e1']

/** Profil Lembaga: data lembaga dari server (bisa diubah), statistik program, siswa per program, dan rekening. */
export default function LembagaProfil() {
  const { user } = useAuth()
  const profile = useApiData(fetchProfile, [])
  const summary = useApiData(fetchSummary, [])
  const [editOpen, setEditOpen] = useState(false)
  const [notice, setNotice] = useState('')

  if (!user) return null
  if (profile.loading && !profile.data) return <Spinner label="Memuat profil lembaga…" />
  if (profile.error) return <ErrorState error={profile.error} onRetry={profile.reload} />
  if (!profile.data) return null

  const data = profile.data
  const topPrograms = [...(summary.data?.programs ?? [])].sort((a, b) => b.students_count - a.students_count).slice(0, 4)

  return (
    <div className="space-y-5">
      {notice && (
        <div role="status" className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="font-semibold hover:underline">
            Tutup
          </button>
        </div>
      )}

      <ProfileHero
        name={data.name}
        role={`Lembaga Bimbingan · ${statusLabel(data.account.status)}`}
        subtitle={data.description || 'Belum ada deskripsi lembaga.'}
        onEdit={() => setEditOpen(true)}
        securityHref="/lembaga/security"
        facts={[
          { icon: <Mail className="h-4 w-4" aria-hidden />, value: data.account.email, label: 'Email' },
          { icon: <Phone className="h-4 w-4" aria-hidden />, value: data.phone || 'Belum diatur', label: 'Telepon' },
          { icon: <CalendarDays className="h-4 w-4" aria-hidden />, value: joinedDate(user.created_at), label: 'Bergabung sejak' },
          { icon: <MapPin className="h-4 w-4" aria-hidden />, value: data.address || 'Belum diatur', label: 'Alamat' },
        ]}
      />

      <section aria-label="Ringkasan lembaga" className="grid gap-4 sm:grid-cols-3">
        <ProfileMetric icon={<Building2 className="h-6 w-6" aria-hidden />} value={String(data.stats.total_programs)} label="Program" hint="Program bimbingan milik lembaga" color="blue" />
        <ProfileMetric icon={<Users className="h-6 w-6" aria-hidden />} value={String(data.stats.total_students)} label="Siswa" hint="Siswa yang terdaftar di program Anda" color="green" />
        <ProfileMetric
          icon={<Star className="h-6 w-6 fill-current" aria-hidden />}
          value={data.stats.rating === null ? '—' : data.stats.rating.toFixed(1).replace('.', ',')}
          label="Rating rata-rata"
          hint="Berdasarkan ulasan siswa"
          color="amber"
        />
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <ProfilePanel title="Siswa per program">
          {summary.loading && !summary.data && <p className="mt-3 text-xs text-slate-500">Memuat program…</p>}
          {summary.data && topPrograms.length === 0 && <p className="mt-3 text-xs text-slate-500">Belum ada program.</p>}
          {topPrograms.length > 0 && (
            <ProfileBarChart
              label="Grafik jumlah siswa pada program dengan siswa terbanyak"
              items={topPrograms.map((program, index) => ({ label: program.title, count: program.students_count, color: CHART_COLORS[index % CHART_COLORS.length] }))}
            />
          )}
        </ProfilePanel>

        <ProfilePanel title="Rekening & bagi hasil">
          <ul className="mt-3 space-y-3">
            <li className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-500">
                <Landmark className="h-5 w-5" aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] text-slate-500">Rekening pencairan</p>
                <p className="truncate text-sm font-semibold text-slate-800">{data.bank.configured ? (data.bank.label ?? 'Sudah diatur') : 'Belum diatur'}</p>
              </div>
            </li>
            <li className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-500">
                <Percent className="h-5 w-5" aria-hidden />
              </span>
              <div className="min-w-0">
                <p className="text-[11px] text-slate-500">Bagian lembaga dari setiap penjualan</p>
                <p className="text-sm font-semibold text-slate-800">{data.revenue_share_percent === null ? 'Belum ditentukan' : `${data.revenue_share_percent}%`}</p>
              </div>
            </li>
          </ul>
          <Link to="/lembaga/settings" className="mt-4 inline-block text-xs font-semibold text-brand-700 hover:underline">
            Atur di Pengaturan
          </Link>
        </ProfilePanel>
      </div>

      {editOpen && (
        <EditLembagaModal
          profile={data}
          onClose={() => setEditOpen(false)}
          onSaved={() => {
            setEditOpen(false)
            setNotice('Profil lembaga berhasil disimpan.')
            profile.reload()
          }}
        />
      )}
    </div>
  )
}

/** Edit profil lembaga: tersimpan ke server lewat PATCH /lembaga/profile. */
function EditLembagaModal({ profile, onClose, onSaved }: { profile: LembagaProfile; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({
    name: profile.name,
    description: profile.description ?? '',
    phone: profile.phone ?? '',
    address: profile.address ?? '',
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const set = (key: keyof typeof form) => (value: string) => setForm((current) => ({ ...current, [key]: value }))

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = form.name.trim()
    if (!name) {
      setError('Nama lembaga harus diisi.')
      return
    }
    setSaving(true)
    setError('')
    try {
      await updateProfile({
        name,
        description: form.description.trim() || null,
        phone: form.phone.trim() || null,
        address: form.address.trim() || null,
      })
      onSaved()
    } catch (err) {
      setError(toApiError(err).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open
      title="Edit profil lembaga"
      onClose={onClose}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Batal
          </Button>
          <Button type="submit" form="lembaga-profile-form" disabled={saving} icon={<Check className="h-4 w-4" aria-hidden />}>
            {saving ? 'Menyimpan…' : 'Simpan perubahan'}
          </Button>
        </>
      }
    >
      <form id="lembaga-profile-form" onSubmit={submit} className="space-y-5">
        <Field id="lembaga-profile-name" label="Nama lembaga">
          <input id="lembaga-profile-name" value={form.name} onChange={(event) => set('name')(event.target.value)} className={inputClass()} maxLength={150} required data-autofocus />
        </Field>
        <Field id="lembaga-profile-description" label="Deskripsi (opsional)">
          <textarea
            id="lembaga-profile-description"
            value={form.description}
            onChange={(event) => set('description')(event.target.value)}
            className={`${inputClass()} min-h-24`}
            maxLength={1000}
            placeholder="Ceritakan singkat tentang lembaga Anda"
          />
        </Field>
        <Field id="lembaga-profile-phone" label="Telepon (opsional)">
          <input id="lembaga-profile-phone" value={form.phone} onChange={(event) => set('phone')(event.target.value)} className={inputClass()} maxLength={30} inputMode="tel" placeholder="Contoh: 0812 3456 7890" />
        </Field>
        <Field id="lembaga-profile-address" label="Alamat (opsional)">
          <input id="lembaga-profile-address" value={form.address} onChange={(event) => set('address')(event.target.value)} className={inputClass()} maxLength={255} placeholder="Contoh: Jl. Malioboro No. 1, Yogyakarta" />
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

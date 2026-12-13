import { Award, BookOpen, Briefcase, CalendarDays, CheckCircle2, Mail, MapPin } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import { ErrorState, Spinner } from '../../components/ui/States'
import { PreviewEditModal, ProfileBarChart, ProfileHero, ProfileMetric, ProfilePanel, joinedDate, statusLabel } from '../../features/profile/ProfileParts'
import { previewDefaults, saveProfilePreview, useProfilePreview } from '../../features/profile/profileStore'
import { useApiData } from '../../lib/useApiData'
import { fetchKaryawanCertificates, fetchKaryawanSummary, type KaryawanCertificate } from './api'

const STATUS_STYLE: Record<KaryawanCertificate['status'], string> = {
  approved: 'bg-emerald-50 text-emerald-700',
  pending: 'bg-amber-50 text-amber-700',
  rejected: 'bg-rose-50 text-rose-700',
}

/** Profil Karyawan: kartu profil seperti Mentor, ringkasan pelatihan, penyelesaian, dan sertifikat terbaru. */
export default function KaryawanProfil() {
  const { user } = useAuth()
  const profile = useProfilePreview(user?.id ?? -1, previewDefaults(user?.name ?? '', 'Karyawan'))
  const summary = useApiData(fetchKaryawanSummary, [])
  const certificates = useApiData(fetchKaryawanCertificates, [])
  const [editOpen, setEditOpen] = useState(false)
  const [notice, setNotice] = useState('')

  if (!user) return null

  const data = summary.data
  const certs = certificates.data ?? []
  const approved = certs.filter((certificate) => certificate.status === 'approved').length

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
        name={profile.name}
        avatar={profile.avatar}
        role={`Karyawan · ${statusLabel(user.status)}`}
        subtitle={profile.jobTitle || 'Karyawan'}
        onEdit={() => setEditOpen(true)}
        securityHref="/karyawan/security"
        facts={[
          { icon: <Mail className="h-4 w-4" aria-hidden />, value: user.email, label: 'Email' },
          { icon: <Briefcase className="h-4 w-4" aria-hidden />, value: profile.jobTitle || 'Belum diatur', label: 'Pekerjaan' },
          { icon: <CalendarDays className="h-4 w-4" aria-hidden />, value: joinedDate(user.created_at), label: 'Bergabung sejak' },
          { icon: <MapPin className="h-4 w-4" aria-hidden />, value: profile.location || 'Belum diatur', label: 'Lokasi' },
        ]}
      />

      {summary.loading && !data && <Spinner label="Memuat ringkasan pelatihan…" />}
      {summary.error && <ErrorState error={summary.error} onRetry={summary.reload} />}

      {data && (
        <>
          <section aria-label="Ringkasan pelatihan" className="grid gap-4 sm:grid-cols-3">
            <ProfileMetric icon={<BookOpen className="h-6 w-6" aria-hidden />} value={String(data.courses_total)} label="Pelatihan & webinar" hint="Yang sudah Anda miliki" color="blue" />
            <ProfileMetric icon={<CheckCircle2 className="h-6 w-6" aria-hidden />} value={String(data.completion.done)} label="Selesai" hint="Semua materinya sudah Anda selesaikan" color="green" />
            <ProfileMetric icon={<Award className="h-6 w-6" aria-hidden />} value={certificates.data ? String(approved) : '—'} label="Sertifikat disetujui" hint="Sertifikat yang sudah diterbitkan Admin" color="amber" />
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <ProfilePanel title="Penyelesaian pelatihan">
              <ProfileBarChart
                label="Grafik jumlah pelatihan dan webinar menurut status penyelesaian"
                items={[
                  { label: 'Selesai', count: data.completion.done, color: '#3b82f6' },
                  { label: 'Berjalan', count: data.completion.running, color: '#fbbf24' },
                  { label: 'Belum dimulai', count: data.completion.not_started, color: '#cbd5e1' },
                ]}
              />
            </ProfilePanel>

            <ProfilePanel title="Sertifikat terbaru">
              {certificates.loading && !certificates.data && <p className="mt-3 text-xs text-slate-500">Memuat sertifikat…</p>}
              {certificates.error && <p className="mt-3 text-xs text-rose-700">Sertifikat gagal dimuat.</p>}
              {certificates.data && certs.length === 0 && <p className="mt-3 text-xs text-slate-500">Belum ada pengajuan sertifikat.</p>}
              <ul className="mt-3 space-y-3">
                {certs.slice(0, 3).map((certificate) => (
                  <li key={certificate.id} className="flex items-center gap-3 border-b border-slate-100 pb-3 last:border-0 last:pb-0">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-blue-50 text-blue-500">
                      <Award className="h-5 w-5" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-xs font-semibold text-slate-800">{certificate.title}</p>
                      <p className="text-[11px] text-slate-500">
                        {certificate.kind}
                        {certificate.number ? ` · ${certificate.number}` : ''}
                      </p>
                    </div>
                    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-[10px] font-semibold ${STATUS_STYLE[certificate.status]}`}>{certificate.status_label}</span>
                  </li>
                ))}
              </ul>
              {certs.length > 0 && (
                <Link to="/karyawan/certificates" className="mt-4 inline-block text-xs font-semibold text-brand-700 hover:underline">
                  Lihat semua sertifikat
                </Link>
              )}
            </ProfilePanel>
          </div>
        </>
      )}

      <p className="text-center text-[10px] text-slate-400">Perubahan foto, pekerjaan, dan lokasi masih pratinjau frontend.</p>

      {editOpen && (
        <PreviewEditModal
          open
          onClose={() => setEditOpen(false)}
          initial={profile}
          email={user.email}
          jobLabel="Jabatan / pekerjaan"
          jobPlaceholder="Contoh: Staf Keuangan"
          onSave={(next) => {
            saveProfilePreview(user.id, next)
            setEditOpen(false)
            setNotice('Perubahan profil tersimpan pada pratinjau ini.')
          }}
        />
      )}
    </div>
  )
}

import { Award, Check, FileSearch, Search, X } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Field, inputClass } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { Notice } from '../../components/ui/Notice'
import { EmptyState, ErrorState, Spinner } from '../../components/ui/States'
import { toApiError } from '../../lib/api'
import { useApiData } from '../../lib/useApiData'
import {
  fetchAdminCertificates,
  reviewAdminCertificate,
  type AdminCertificate,
  type AdminCertificateStatus,
} from './certificateApi'

type Filter = AdminCertificateStatus | 'all'

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'pending', label: 'Menunggu Review' },
  { key: 'approved', label: 'Disetujui' },
  { key: 'rejected', label: 'Ditolak' },
  { key: 'all', label: 'Semua' },
]

const TONE: Record<AdminCertificateStatus, 'warning' | 'success' | 'danger'> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
}

const dateFormat = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })

function formatDate(value: string | null): string {
  return value ? dateFormat.format(new Date(value)) : '—'
}

/**
 * Manajemen Sertifikasi Karyawan (FR-12): Admin memeriksa pengajuan, melihat syarat nilai &
 * kehadiran yang disalin saat pengajuan, lalu menyetujui (nomor terbit otomatis) atau menolak
 * dengan alasan. Izin backend: `certificates.review`.
 */
export default function AdminSertifikat() {
  const [status, setStatus] = useState<Filter>('pending')
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [reviewing, setReviewing] = useState<AdminCertificate | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [noteError, setNoteError] = useState('')
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const certificates = useApiData(() => fetchAdminCertificates(status, query), [status, query])

  const counts = certificates.data?.counts

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setQuery(search.trim())
  }

  function openReview(certificate: AdminCertificate) {
    setReviewing(certificate)
    setNote('')
    setNoteError('')
    setNotice(null)
  }

  async function decide(decision: 'approved' | 'rejected') {
    if (!reviewing || busy) return
    // Pesan wajib muncul di dalam modal review, bukan di halaman utama daftar sertifikat.
    if (decision === 'rejected' && note.trim().length < 3) {
      setNoteError('Isi alasan penolakan minimal 3 karakter sebelum menekan Tolak.')
      return
    }

    setBusy(true)
    setNoteError('')
    setNotice(null)
    try {
      await reviewAdminCertificate(reviewing.id, decision, note.trim() || undefined)
      setReviewing(null)
      setNotice({
        tone: 'success',
        text: decision === 'approved'
          ? 'Sertifikat diterbitkan. Karyawan dapat mengunduhnya di halaman Sertifikat.'
          : 'Pengajuan ditolak dan Karyawan sudah diberi tahu alasannya.',
      })
      certificates.reload()
    } catch (error) {
      const message = toApiError(error).message
      if (decision === 'rejected') {
        setNoteError(message)
      } else {
        setNotice({ tone: 'error', text: message })
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-semibold text-slate-900">
            <Award className="h-6 w-6 text-slate-700" aria-hidden /> Sertifikasi Karyawan
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Periksa pengajuan sertifikat pelatihan/webinar. Syarat nilai dan kehadiran diperiksa sistem; keputusan tetap manual.
          </p>
        </div>
        {counts && (
          <div className="flex gap-2 text-xs">
            <span className="rounded-full bg-amber-50 px-3 py-1 font-semibold text-amber-700">{counts.pending} menunggu</span>
            <span className="rounded-full bg-emerald-50 px-3 py-1 font-semibold text-emerald-700">{counts.approved} disetujui</span>
            <span className="rounded-full bg-red-50 px-3 py-1 font-semibold text-red-700">{counts.rejected} ditolak</span>
          </div>
        )}
      </header>

      {notice && (
        <Notice tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </Notice>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Saring status sertifikat">
          {FILTERS.map((filter) => (
            <button
              key={filter.key}
              type="button"
              onClick={() => setStatus(filter.key)}
              aria-pressed={status === filter.key}
              className={`rounded-lg px-3 py-2 text-xs font-semibold transition-colors ${
                status === filter.key ? 'bg-brand-600 text-white' : 'bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50'
              }`}
            >
              {filter.label}
            </button>
          ))}
        </div>

        <form onSubmit={submitSearch} className="flex w-full max-w-sm gap-2">
          <label className="relative flex-1">
            <span className="sr-only">Cari pengajuan sertifikat</span>
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" aria-hidden />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Cari nama atau pelatihan"
              className={`${inputClass()} pl-9`}
            />
          </label>
          <Button type="submit" variant="secondary">
            Cari
          </Button>
        </form>
      </div>

      {certificates.loading && !certificates.data && <Spinner label="Memuat pengajuan…" />}
      {certificates.error && <ErrorState error={certificates.error} onRetry={certificates.reload} />}

      {certificates.data && certificates.data.items.length === 0 && (
        <EmptyState title="Tidak ada pengajuan" description="Belum ada pengajuan sertifikat pada filter ini." />
      )}

      {certificates.data && certificates.data.items.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[52rem] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Karyawan</th>
                <th className="px-4 py-3 font-semibold">Pelatihan</th>
                <th className="px-4 py-3 font-semibold">Syarat</th>
                <th className="px-4 py-3 font-semibold">Diajukan</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 text-right font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {certificates.data.items.map((certificate) => (
                <tr key={certificate.id} className="align-top hover:bg-slate-50/60">
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900">{certificate.user?.name ?? 'Akun dihapus'}</p>
                    <p className="text-xs text-slate-500">{certificate.user?.email}</p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-800">{certificate.title}</p>
                    <p className="text-xs text-slate-500">{certificate.course?.type_label ?? certificate.kind}</p>
                    {certificate.number && <p className="mt-1 text-[11px] font-mono text-slate-500">{certificate.number}</p>}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">
                    <p>Nilai: {certificate.eligibility?.score.average ?? '—'} (min {certificate.eligibility?.score.minimum ?? '—'})</p>
                    <p>Hadir: {certificate.eligibility?.attendance.percent === null || certificate.eligibility?.attendance.percent === undefined ? '—' : `${certificate.eligibility.attendance.percent}%`} (min {certificate.eligibility?.attendance.minimum ?? '—'})</p>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">{formatDate(certificate.submitted_at)}</td>
                  <td className="px-4 py-3">
                    <Badge tone={TONE[certificate.status]}>{certificate.status_label}</Badge>
                    {certificate.review_note && <p className="mt-1 max-w-[14rem] text-[11px] text-red-600">{certificate.review_note}</p>}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {certificate.status === 'pending' ? (
                      <Button variant="secondary" onClick={() => openReview(certificate)} icon={<FileSearch className="h-4 w-4" aria-hidden />}>
                        Review
                      </Button>
                    ) : (
                      <span className="text-xs text-slate-500">
                        {certificate.status === 'approved' ? `Terbit ${formatDate(certificate.issued_at)}` : `Diputuskan ${formatDate(certificate.reviewed_at)}`}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Modal
        open={reviewing !== null}
        title="Review pengajuan sertifikat"
        description={reviewing ? `${reviewing.user?.name ?? 'Karyawan'} · ${reviewing.title}` : undefined}
        onClose={() => setReviewing(null)}
        dismissible={!busy}
        footer={
          <>
            <Button variant="secondary" onClick={() => setReviewing(null)} disabled={busy}>
              Batal
            </Button>
            <Button
              variant="danger"
              onClick={() => void decide('rejected')}
              disabled={busy}
              icon={<X className="h-4 w-4" aria-hidden />}
            >
              Tolak
            </Button>
            <Button
              onClick={() => void decide('approved')}
              loading={busy}
              icon={<Check className="h-4 w-4" aria-hidden />}
            >
              Setujui &amp; Terbitkan
            </Button>
          </>
        }
      >
        {reviewing && (
          <div className="space-y-4">
            <dl className="grid gap-3 sm:grid-cols-2">
              <Detail label="Pelatihan" value={reviewing.title} />
              <Detail label="Jenis" value={reviewing.course?.type_label ?? reviewing.kind ?? '—'} />
              <Detail label="Mentor" value={reviewing.mentor ?? '—'} />
              <Detail label="Tanggal selesai" value={reviewing.held_at ? formatDate(reviewing.held_at) : '—'} />
              <Detail
                label="Rata-rata nilai"
                value={`${reviewing.eligibility?.score.average ?? '—'} / ${reviewing.eligibility && reviewing.eligibility.score.minimum === null ? 'bukan syarat (webinar)' : `minimum ${reviewing.eligibility?.score.minimum ?? '—'}`}`}
              />
              <Detail
                label="Kehadiran"
                value={`${reviewing.eligibility?.attendance.percent ?? '—'}% / ${reviewing.eligibility && reviewing.eligibility.attendance.minimum === null ? 'cukup hadir (webinar)' : `minimum ${reviewing.eligibility?.attendance.minimum ?? '—'}%`}`}
              />
              <Detail
                label="Materi selesai"
                value={`${reviewing.eligibility?.materials.done ?? 0}/${reviewing.eligibility?.materials.total ?? 0}`}
              />
              <Detail
                label="Sesi selesai"
                value={`${reviewing.eligibility?.sessions.finished ?? 0}/${reviewing.eligibility?.sessions.total ?? 0}`}
              />
              <Detail label="Dinilai" value={`${reviewing.eligibility?.score.graded ?? 0}/${reviewing.eligibility?.score.total ?? 0} evaluasi`} />
            </dl>

            {reviewing.skills && (
              <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs leading-5 text-slate-600">
                Ringkasan kemampuan pada sertifikat: {reviewing.skills}
              </p>
            )}

            <Field id="certificate-note" label="Alasan penolakan (wajib bila menolak)">
              <textarea
                id="certificate-note"
                className={`${inputClass()} min-h-24 resize-y${noteError ? ' border-rose-400 focus:border-rose-500' : ''}`}
                value={note}
                onChange={(event) => { setNote(event.target.value); if (noteError) setNoteError('') }}
                maxLength={1000}
                aria-invalid={noteError ? true : undefined}
                aria-describedby={noteError ? 'certificate-note-error' : undefined}
                placeholder="Contoh: Data kehadiran belum lengkap."
              />
              {noteError && (
                <p id="certificate-note-error" role="alert" className="mt-1.5 flex items-start gap-1.5 rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                  <X className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden />{noteError}
                </p>
              )}
            </Field>
          </div>
        )}
      </Modal>
    </div>
  )
}

function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-slate-200 px-3 py-2">
      <dt className="text-[11px] uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium text-slate-900">{value}</dd>
    </div>
  )
}

import { Award } from 'lucide-react'
import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { Modal } from '../../components/ui/Modal'
import { Notice } from '../../components/ui/Notice'
import { EmptyState, ErrorState, Spinner } from '../../components/ui/States'
import { CourseDiscussions } from '../../features/discussions/CourseDiscussions'
import { toApiError } from '../../lib/api'
import { useApiData } from '../../lib/useApiData'
import { buyCourse } from '../../features/payments/checkout'
import { fetchKaryawanCourse, requestKaryawanCertificate } from './api'
import { AskQuestionButton, BackLink, CourseHero, MaterialRow, ModuleRow, ModuleStats } from './detailParts'
import { toWebinarDetail } from './webinarData'

type Tab = 'kurikulum' | 'modul'

const TABS: { key: Tab; label: string }[] = [
  { key: 'kurikulum', label: 'Kurikulum' },
  { key: 'modul', label: 'Modul' },
]

const LIST_PATH = '/karyawan/webinars'

/** Detail webinar (/karyawan/webinars/:webinarId). */
export default function KaryawanWebinarDetail() {
  const { webinarId } = useParams()
  const [tab, setTab] = useState<Tab>('kurikulum')
  const [busy, setBusy] = useState(false)
  const [discussionOpen, setDiscussionOpen] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const course = useApiData(() => fetchKaryawanCourse(webinarId ?? ''), [webinarId])

  if (course.loading && !course.data) return <Spinner label="Memuat webinar…" />
  if (course.error) {
    return (
      <>
        <BackLink to={LIST_PATH} />
        <div className="mt-6">
          <ErrorState error={course.error} onRetry={course.reload} />
        </div>
      </>
    )
  }
  if (!course.data) {
    return (
      <>
        <BackLink to={LIST_PATH} />
        <div className="mt-6 rounded-3xl bg-white shadow-md">
          <EmptyState title="Webinar tidak ditemukan" description="Webinar yang Anda buka tidak tersedia." />
        </div>
      </>
    )
  }

  const detail = course.data
  const webinar = toWebinarDetail(detail)
  const hours = (Date.parse(webinar.end) - Date.parse(webinar.start)) / 3_600_000

  async function buy() {
    if (busy) return
    setBusy(true)
    setNotice(null)
    try {
      const outcome = await buyCourse(detail.id)
      if (outcome === 'paid') {
        setNotice({ tone: 'success', text: 'Pembayaran berhasil. Materi dan sesi webinar sudah terbuka.' })
        course.reload()
      } else if (outcome === 'pending') {
        setNotice({ tone: 'success', text: 'Pembayaran belum diselesaikan. Statusnya dapat dilihat di halaman Pembayaran.' })
        course.reload()
      } else if (outcome === 'closed') {
        setNotice({ tone: 'error', text: 'Jendela pembayaran ditutup sebelum pembayaran selesai.' })
      } else {
        setNotice({ tone: 'error', text: 'Pembayaran gagal. Silakan coba lagi.' })
      }
    } catch (error) {
      setNotice({ tone: 'error', text: toApiError(error).message })
    } finally {
      setBusy(false)
    }
  }

  async function requestCertificate() {
    if (busy) return
    setBusy(true)
    setNotice(null)
    try {
      await requestKaryawanCertificate(detail.id)
      setNotice({ tone: 'success', text: 'Pengajuan sertifikat terkirim. Admin akan mereview pengajuan Anda.' })
      course.reload()
    } catch (error) {
      setNotice({ tone: 'error', text: toApiError(error).message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <CourseHero
        backTo={LIST_PATH}
        label={webinar.category}
        title={webinar.title}
        tagline={webinar.tagline}
        owner={webinar.speaker}
        rating={webinar.rating}
        duration={`${hours.toLocaleString('id-ID', { maximumFractionDigits: 1 })} jam`}
        purchased={webinar.purchased}
        certificateEligible={webinar.certificateEligible}
        price={webinar.price}
        onPurchase={() => void buy()}
        purchasing={busy}
        onRequestCertificate={() => void requestCertificate()}
        requestingCertificate={busy}
        certificateStatus={detail.certificate.status}
      />

      {notice && (
        <div className="mt-6">
          <Notice tone={notice.tone} onDismiss={() => setNotice(null)}>
            {notice.text}
          </Notice>
        </div>
      )}

      {/* Alasan sertifikat belum bisa diajukan (webinar: harus sudah selesai dan peserta tercatat hadir). */}
      {detail.certificate.eligibility && detail.certificate.eligibility.reasons.length > 0 && (
        <div className="mt-6 flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 px-5 py-4 text-sm text-amber-800">
          <Award className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
          <ul className="space-y-1">
            {detail.certificate.eligibility.reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-8 flex border-b border-slate-800" role="tablist" aria-label="Isi webinar">
        {TABS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => setTab(key)}
            className={`-mb-px border-b-4 px-9 pb-3 text-2xl font-bold ${
              tab === key ? 'border-[#0085FF] text-[#0085FF]' : 'border-transparent text-slate-800 hover:text-slate-500'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-6 grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        {tab === 'kurikulum' ? (
          <div className="rounded-2xl border border-slate-300 bg-white p-5">
            <ul className="space-y-5">
              {webinar.modules.length === 0 && <li className="py-6 text-center text-slate-500">Modul belum tersedia.</li>}
              {webinar.modules.map((module) => (
                <ModuleRow key={module.id} module={module} />
              ))}
            </ul>
          </div>
        ) : (
          <div className="min-w-0">
            <h2 className="px-6 text-xl font-bold text-slate-900">Materi Pendukung</h2>
            <ul className="mt-2 space-y-4">
              {webinar.materials.length === 0 && <li className="px-6 text-slate-500">Belum ada materi.</li>}
              {webinar.materials.map((material) => (
                <MaterialRow key={material.id} material={material} locked={!webinar.purchased} />
              ))}
            </ul>
          </div>
        )}

        <div className="space-y-8">
          {tab === 'modul' && webinar.purchased && (
            <AskQuestionButton className="ml-auto" onClick={() => setDiscussionOpen(true)} />
          )}
          <ModuleStats total={webinar.modulesCount} />
        </div>
      </div>

      <Modal
        open={discussionOpen}
        title="Diskusi Webinar"
        description={webinar.title}
        onClose={() => setDiscussionOpen(false)}
        size="lg"
      >
        <CourseDiscussions courseId={detail.id} />
      </Modal>
    </>
  )
}

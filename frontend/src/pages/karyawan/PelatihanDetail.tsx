import { ArrowLeft, Award, BookOpen, Clock3, Layers3, Star, User } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { Notice } from '../../components/ui/Notice'
import { EmptyState, ErrorState, Spinner } from '../../components/ui/States'
import { CourseDiscussions } from '../../features/discussions/CourseDiscussions'
import { toApiError } from '../../lib/api'
import { useApiData } from '../../lib/useApiData'
import { buyCourse } from '../../features/payments/checkout'
import { fetchKaryawanCourse, requestKaryawanCertificate } from './api'
import { BackLink, CompactCourseHero, MaterialRow } from './detailParts'
import { formatRating, toTrainingDetail } from './pelatihanData'
import { TrainingCurriculum } from './TrainingCurriculum'

type Tab = 'kurikulum' | 'diskusi' | 'resource'

const TABS: { key: Tab; label: string }[] = [
  { key: 'kurikulum', label: 'Kurikulum' },
  { key: 'diskusi', label: 'Diskusi' },
  { key: 'resource', label: 'Resource' },
]

const LIST_PATH = '/karyawan/trainings'

/** Detail pelatihan (/karyawan/trainings/:courseId). */
export default function KaryawanPelatihanDetail() {
  const { courseId } = useParams()
  const [params, setParams] = useSearchParams()
  const requestedTab = params.get('tab') as Tab | null
  const [tab, setTab] = useState<Tab>(requestedTab && TABS.some((item) => item.key === requestedTab) ? requestedTab : 'kurikulum')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)
  const course = useApiData(() => fetchKaryawanCourse(courseId ?? ''), [courseId])

  if (course.loading && !course.data) return <Spinner label="Memuat pelatihan…" />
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
          <EmptyState title="Pelatihan tidak ditemukan" description="Pelatihan yang Anda buka tidak tersedia." />
        </div>
      </>
    )
  }

  const detail = course.data
  const training = toTrainingDetail(detail)

  function changeTab(next: Tab) {
    setTab(next)
    const search = new URLSearchParams(params)
    search.set('tab', next)
    setParams(search, { replace: true })
  }

  async function buy() {
    if (busy) return
    setBusy(true)
    setNotice(null)
    try {
      const outcome = await buyCourse(detail.id)
      if (outcome === 'paid') {
        setNotice({ tone: 'success', text: 'Pembayaran berhasil. Materi pelatihan sudah terbuka.' })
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

  // Materi yang dibuka disimpan di alamat (?materi=) agar tetap sama setelah dimuat ulang.
  const selectedMaterial = Number(params.get('materi')) || null
  function selectMaterial(materialId: number) {
    const search = new URLSearchParams(params)
    search.set('materi', String(materialId))
    setParams(search, { replace: true })
  }

  const facts = [
    { Icon: User, text: training.mentor },
    { Icon: Star, text: training.rating === null ? 'Belum ada ulasan' : `${formatRating(training.rating)}/5,0` },
    { Icon: Clock3, text: `${training.hours} jam` },
    { Icon: Layers3, text: `${training.modulesCount} modul` },
    ...(training.purchased ? [{ Icon: BookOpen, text: `${detail.materials_done}/${detail.materials_total} materi selesai` }] : []),
  ]

  return (
    <>
      <Link to={LIST_PATH} className="inline-flex items-center gap-2 text-sm text-slate-600 hover:text-slate-900">
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Kembali ke Pelatihan Saya
      </Link>

      <div className="mt-4">
        <CompactCourseHero
          label={training.level}
          title={training.title}
          facts={facts}
          purchased={training.purchased}
          certificateEligible={training.certificateEligible}
          certificateStatus={detail.certificate.status}
          price={training.price}
          busy={busy}
          onPurchase={() => void buy()}
          onRequestCertificate={() => void requestCertificate()}
        />
      </div>

      {notice && (
        <div className="mt-4">
          <Notice tone={notice.tone} onDismiss={() => setNotice(null)}>
            {notice.text}
          </Notice>
        </div>
      )}

      {detail.certificate.eligibility && detail.certificate.eligibility.reasons.length > 0 && (
        <div className="mt-4 flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <Award className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <ul className="space-y-1">
            {detail.certificate.eligibility.reasons.map((reason) => (
              <li key={reason}>{reason}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-6 flex border-b border-slate-200" role="tablist" aria-label="Isi pelatihan">
        {TABS.map(({ key, label }) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            onClick={() => changeTab(key)}
            className={`-mb-px border-b-2 px-4 py-2.5 text-sm font-medium transition-colors ${
              tab === key ? 'border-[#0085FF] text-[#0070E0]' : 'border-transparent text-slate-500 hover:text-slate-800'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="mt-5">
        {tab === 'kurikulum' && (
          <TrainingCurriculum detail={detail} selectedId={selectedMaterial} onSelect={selectMaterial} onProgress={course.reload} />
        )}
        {tab === 'diskusi' && (
          training.purchased ? (
            <CourseDiscussions courseId={detail.id} />
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white">
              <EmptyState title="Diskusi terkunci" description="Bayar pelatihan ini untuk mengikuti diskusi." />
            </div>
          )
        )}
        {tab === 'resource' && (
          <section className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
            <h2 className="text-sm font-semibold text-slate-900">Materi pendukung</h2>
            <ul className="mt-3 space-y-3">
              {training.materials.length === 0 && <li className="text-sm text-slate-500">Belum ada materi.</li>}
              {training.materials.map((material) => (
                <MaterialRow key={material.id} material={material} locked={!training.purchased} />
              ))}
            </ul>
          </section>
        )}
      </div>
    </>
  )
}

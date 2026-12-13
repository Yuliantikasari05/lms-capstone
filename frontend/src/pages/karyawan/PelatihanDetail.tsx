import { Award } from 'lucide-react'
import { useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { Notice } from '../../components/ui/Notice'
import { EmptyState, ErrorState, Spinner } from '../../components/ui/States'
import { CourseDiscussions } from '../../features/discussions/CourseDiscussions'
import { toApiError } from '../../lib/api'
import { openMaterialFile } from '../../features/courses/materialFile'
import { useApiData } from '../../lib/useApiData'
import { buyCourse } from '../../features/payments/checkout'
import { completeKaryawanMaterial, fetchKaryawanCourse, requestKaryawanCertificate } from './api'
import { BackLink, CourseHero, MaterialRow, ModuleRow, ModuleStats } from './detailParts'
import { toTrainingDetail, type CourseMaterial } from './pelatihanData'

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

  function openMaterial(material: CourseMaterial | undefined, markComplete = false) {
    if (!material) return

    if (markComplete) {
      void completeKaryawanMaterial(material.id).then(() => course.reload()).catch(() => undefined)
    }

    if (material.hasFile) {
      void openMaterialFile(material.id).catch(() => window.alert('Materi tidak dapat dibuka. Coba lagi.'))
    } else if (material.externalUrl) {
      window.open(material.externalUrl, '_blank', 'noopener')
    }
  }

  return (
    <>
      <CourseHero
        backTo={LIST_PATH}
        label={training.level}
        title={training.title}
        tagline={training.tagline}
        owner={training.mentor}
        rating={training.rating}
        duration={`${training.hours} jam`}
        purchased={training.purchased}
        certificateEligible={training.certificateEligible}
        price={training.price}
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

      <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="flex border-b border-slate-800" role="tablist" aria-label="Isi pelatihan">
          {TABS.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => changeTab(key)}
              className={`-mb-px border-b-4 px-4 pb-3 text-xl font-bold sm:px-9 sm:text-2xl ${
                tab === key ? 'border-[#0085FF] text-[#0085FF]' : 'border-transparent text-slate-800 hover:text-slate-500'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex min-w-0 flex-col lg:col-start-1">
          {tab === 'kurikulum' && (
            <div className="flex-1 rounded-2xl border border-slate-300 bg-white p-5">
              {training.modules.length === 0 ? (
                <p className="py-8 text-center text-slate-500">Modul belum tersedia.</p>
              ) : (
                <ul className="space-y-5">
                  {training.modules.map((module) => {
                    const firstMaterial = detail.modules.find((item) => item.id === module.id)?.materials[0]
                    return (
                      <ModuleRow
                        key={module.id}
                        module={module}
                        onOpen={firstMaterial ? () => openMaterial({
                          id: firstMaterial.id,
                          name: firstMaterial.title,
                          sizeMb: 0,
                          type: firstMaterial.type,
                          hasFile: firstMaterial.has_file,
                          externalUrl: firstMaterial.external_url,
                        }, true) : undefined}
                      />
                    )
                  })}
                </ul>
              )}
            </div>
          )}
          {tab === 'diskusi' && (
            training.purchased ? (
              <CourseDiscussions courseId={detail.id} />
            ) : (
              <div className="rounded-2xl border border-slate-300 bg-white">
                <EmptyState title="Diskusi terkunci" description="Bayar pelatihan ini untuk mengikuti diskusi." />
              </div>
            )
          )}
          {tab === 'resource' && (
            <>
              <h2 className="px-5 text-xl font-bold text-slate-900">Materi Pendukung</h2>
              <ul className="mt-3 space-y-4">
                {training.materials.length === 0 && <li className="px-5 text-slate-500">Belum ada materi.</li>}
                {training.materials.map((material) => (
                  <MaterialRow key={material.id} material={material} locked={!training.purchased} />
                ))}
              </ul>
            </>
          )}
        </div>

        <div className="lg:col-start-2 lg:row-start-2">
          <ModuleStats total={training.modulesCount} />
        </div>
      </div>
    </>
  )
}

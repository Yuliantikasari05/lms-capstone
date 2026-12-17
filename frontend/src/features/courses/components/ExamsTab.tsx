import { Check, Clock3, Eye, FileText, User, X } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../../../auth/AuthContext'
import { Badge } from '../../../components/ui/Badge'
import { Button } from '../../../components/ui/Button'
import { Modal } from '../../../components/ui/Modal'
import { Notice } from '../../../components/ui/Notice'
import { EmptyState, ErrorState, Spinner } from '../../../components/ui/States'
import { api, toApiError } from '../../../lib/api'
import { useApiData } from '../../../lib/useApiData'
import type { Paginated } from '../../../types'
import type { Course } from '../types'

interface ExamQuestion {
  id: number
  type: 'multiple_choice' | 'essay' | 'file_upload'
  type_label: string
  prompt: string
  options: { id: number; text: string }[]
  correct_option_ids: number[]
  points: number
  max_words: number | null
  allowed_file_types: string[]
  max_files: number | null
  max_file_size_mb: number | null
}

interface ExamAssignment {
  id: number
  title: string
  description: string | null
  status: 'draft' | 'pending' | 'approved' | 'rejected'
  status_label: string
  is_active: boolean
  starts_at: string | null
  due_at: string | null
  max_score: number | null
  review_note: string | null
  reviewed_at: string | null
  creator: { id: number; name: string } | null
  reviewer: { id: number; name: string } | null
  questions?: ExamQuestion[]
}

type ExamFilter = 'all' | 'pending' | 'approved' | 'rejected'
type ReviewAction = 'approve' | 'reject'

const STATUS_TONE: Record<ExamAssignment['status'], 'neutral' | 'success' | 'warning' | 'danger'> = {
  pending: 'warning',
  approved: 'success',
  rejected: 'danger',
  draft: 'neutral',
}

const FILTERS: { key: ExamFilter; label: string }[] = [
  { key: 'all', label: 'Semua' },
  { key: 'pending', label: 'Menunggu persetujuan' },
  { key: 'approved', label: 'Disetujui' },
  { key: 'rejected', label: 'Ditolak' },
]

function formatDate(iso: string | null): string {
  if (!iso) return '—'
  return new Date(iso).toLocaleDateString('id-ID', { day: '2-digit', month: 'short', year: 'numeric' })
}

/** Tab Ujian pada detail kursus Admin: melihat pengajuan ujian Mentor, mereview soal, lalu menyetujui/menolak. */
export function ExamsTab({ course, readOnly }: { course: Course; readOnly: boolean }) {
  const { user } = useAuth()
  const canReview = !readOnly && (user?.permissions.includes('assignments.review') ?? false)

  const exams = useApiData<ExamAssignment[]>(
    async () =>
      (
        await api.get<Paginated<ExamAssignment>>('/assignments', {
          params: { course_id: course.id, kind: 'exam', per_page: 100 },
        })
      ).data.data,
    [course.id],
  )

  const [filter, setFilter] = useState<ExamFilter>('all')
  const [preview, setPreview] = useState<ExamAssignment | null>(null)
  const [decision, setDecision] = useState<{ exam: ExamAssignment; action: ReviewAction } | null>(null)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [dialogError, setDialogError] = useState<string | null>(null)
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)

  useEffect(() => {
    if (notice?.tone !== 'success') return
    const timer = window.setTimeout(() => setNotice(null), 6000)
    return () => window.clearTimeout(timer)
  }, [notice])

  const list = useMemo(() => exams.data ?? [], [exams.data])
  const visible = useMemo(() => (filter === 'all' ? list : list.filter((exam) => exam.status === filter)), [filter, list])

  const countOf = (key: ExamFilter) => (key === 'all' ? list.length : list.filter((exam) => exam.status === key).length)

  const startDecision = (exam: ExamAssignment, action: ReviewAction) => {
    setDecision({ exam, action })
    setNote('')
    setDialogError(null)
  }

  const closeDecision = () => {
    if (busy) return
    setDecision(null)
    setDialogError(null)
  }

  const submitDecision = async () => {
    if (!decision) return
    const trimmed = note.trim()

    if (decision.action === 'reject' && trimmed === '') {
      setDialogError('Catatan untuk Mentor wajib diisi saat menolak ujian.')
      return
    }

    setBusy(true)
    setDialogError(null)
    try {
      const res = await api.post<{ message?: string }>(`/assignments/${decision.exam.id}/review`, {
        decision: decision.action,
        note: trimmed || null,
      })
      const title = decision.exam.title
      setDecision(null)
      setNotice({
        tone: 'success',
        text: res.data.message ?? (decision.action === 'approve' ? `Ujian "${title}" disetujui.` : `Ujian "${title}" ditolak.`),
      })
      exams.reload()
    } catch (error) {
      setDialogError(toApiError(error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      {notice && (
        <Notice tone={notice.tone} onDismiss={() => setNotice(null)}>
          {notice.text}
        </Notice>
      )}

      {!canReview && list.length > 0 && (
        <p className="mb-4 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
          Anda hanya dapat melihat pengajuan ujian. Persetujuan memerlukan izin Review Soal Ujian.
        </p>
      )}

      <div className="mb-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Filter status ujian">
        {FILTERS.map((item) => (
          <button
            key={item.key}
            type="button"
            role="tab"
            aria-selected={filter === item.key}
            onClick={() => setFilter(item.key)}
            className={`rounded-full px-3 py-1.5 text-xs font-medium transition-colors ${
              filter === item.key ? 'bg-ink-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            {item.label} ({countOf(item.key)})
          </button>
        ))}
      </div>

      {exams.loading && !exams.data && <Spinner label="Memuat ujian…" />}
      {exams.error && <ErrorState error={exams.error} onRetry={exams.reload} />}
      {exams.data && list.length === 0 && (
        <EmptyState title="Belum ada ujian" description="Ujian yang diajukan Mentor untuk kursus ini akan tampil di sini." />
      )}
      {exams.data && list.length > 0 && visible.length === 0 && (
        <EmptyState title="Tidak ada ujian" description="Tidak ada ujian dengan status tersebut." />
      )}

      <ul className="space-y-3">
        {visible.map((exam) => (
          <li key={exam.id} className="rounded-xl border border-slate-200 bg-white px-4 py-3">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-medium text-slate-900">{exam.title}</h3>
                  <Badge tone={STATUS_TONE[exam.status]}>{exam.status_label}</Badge>
                </div>
                {exam.description && <p className="mt-1 text-sm text-slate-600">{exam.description}</p>}
                <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
                  <span className="inline-flex items-center gap-1">
                    <User className="h-3.5 w-3.5" aria-hidden /> Diajukan oleh {exam.creator?.name ?? 'Mentor'}
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <FileText className="h-3.5 w-3.5" aria-hidden /> {exam.questions?.length ?? 0} soal · {exam.max_score ?? 0} poin
                  </span>
                  <span className="inline-flex items-center gap-1">
                    <Clock3 className="h-3.5 w-3.5" aria-hidden /> Tenggat {formatDate(exam.due_at)}
                  </span>
                </div>
                {exam.reviewed_at && (
                  <p className="mt-1 text-xs text-slate-500">
                    Direview oleh {exam.reviewer?.name ?? 'Admin'} pada {formatDate(exam.reviewed_at)}
                  </p>
                )}
                {exam.status === 'rejected' && exam.review_note && (
                  <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">
                    Catatan Admin: {exam.review_note}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button variant="secondary" onClick={() => setPreview(exam)} icon={<Eye className="h-4 w-4" aria-hidden />}>
                  Lihat soal
                </Button>
                {canReview && exam.status !== 'approved' && (
                  <Button onClick={() => startDecision(exam, 'approve')} icon={<Check className="h-4 w-4" aria-hidden />}>
                    Setujui
                  </Button>
                )}
                {canReview && exam.status !== 'rejected' && (
                  <Button variant="danger" onClick={() => startDecision(exam, 'reject')} icon={<X className="h-4 w-4" aria-hidden />}>
                    Tolak
                  </Button>
                )}
              </div>
            </div>
          </li>
        ))}
      </ul>

      <Modal
        open={preview !== null}
        title={preview?.title ?? 'Soal ujian'}
        description={preview ? `Diajukan oleh ${preview.creator?.name ?? 'Mentor'} · ${preview.questions?.length ?? 0} soal` : undefined}
        onClose={() => setPreview(null)}
        size="lg"
        footer={
          <Button variant="secondary" onClick={() => setPreview(null)}>
            Tutup
          </Button>
        }
      >
        <ExamQuestions exam={preview} />
      </Modal>

      <Modal
        open={decision !== null}
        title={decision?.action === 'reject' ? 'Tolak pengajuan ujian' : 'Setujui pengajuan ujian'}
        description={decision?.exam.title}
        onClose={closeDecision}
        dismissible={!busy}
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={closeDecision} disabled={busy}>
              Batal
            </Button>
            <Button
              variant={decision?.action === 'reject' ? 'danger' : 'primary'}
              onClick={() => void submitDecision()}
              loading={busy}
            >
              {decision?.action === 'reject' ? 'Tolak ujian' : 'Setujui ujian'}
            </Button>
          </>
        }
      >
        {dialogError && <Notice tone="error">{dialogError}</Notice>}
        <p className="text-sm text-slate-600">
          {decision?.action === 'reject'
            ? 'Ujian dikembalikan ke Mentor untuk diperbaiki. Tuliskan catatan agar Mentor tahu bagian yang perlu diubah.'
            : 'Ujian yang disetujui langsung aktif dan dapat dikerjakan peserta.'}
        </p>
        <label className="mt-3 block text-sm font-medium text-slate-700" htmlFor="exam-review-note">
          Catatan Admin {decision?.action === 'reject' ? '(wajib)' : '(opsional)'}
        </label>
        <textarea
          id="exam-review-note"
          data-autofocus
          rows={4}
          maxLength={500}
          value={note}
          onChange={(event) => setNote(event.target.value)}
          placeholder={decision?.action === 'reject' ? 'Contoh: Perbaiki soal nomor 3, kunci jawaban belum sesuai materi.' : 'Tambahkan catatan untuk Mentor bila perlu.'}
          className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700 outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-100"
        />
      </Modal>
    </div>
  )
}

function ExamQuestions({ exam }: { exam: ExamAssignment | null }) {
  const questions = exam?.questions ?? []

  if (questions.length === 0) {
    return <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-500">Belum ada soal pada ujian ini.</p>
  }

  return (
    <div className="space-y-3">
      {exam?.description && <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">{exam.description}</p>}
      {questions.map((question, index) => (
        <article key={question.id} className="rounded-xl border border-slate-200 p-4">
          <header className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-slate-900">
              Soal {index + 1} · {question.type_label}
            </h3>
            <span className="text-xs text-slate-500">{question.points} poin</span>
          </header>
          <p className="mt-2 text-sm leading-6 text-slate-700">{question.prompt}</p>
          {question.type === 'multiple_choice' && question.options.length > 0 && (
            <ul className="mt-3 space-y-2">
              {question.options.map((option, optionIndex) => {
                const correct = question.correct_option_ids.includes(option.id)
                return (
                  <li
                    key={option.id}
                    className={`flex items-start gap-2 rounded-lg border px-3 py-2 text-sm ${
                      correct ? 'border-emerald-200 bg-emerald-50 text-emerald-800' : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    <strong>{String.fromCharCode(65 + optionIndex)}.</strong>
                    <span className="flex-1">{option.text}</span>
                    {correct && <Badge tone="success">Kunci</Badge>}
                  </li>
                )
              })}
            </ul>
          )}
          {question.type === 'essay' && (
            <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
              Jawaban essay{question.max_words ? ` · maksimal ${question.max_words} kata` : ''}.
            </p>
          )}
          {question.type === 'file_upload' && (
            <p className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-500">
              Unggah berkas
              {question.allowed_file_types.length > 0 ? ` · ${question.allowed_file_types.join(', ')}` : ''}
              {question.max_files ? ` · maksimal ${question.max_files} berkas` : ''}
              {question.max_file_size_mb ? ` · maksimal ${question.max_file_size_mb} MB` : ''}.
            </p>
          )}
        </article>
      ))}
    </div>
  )
}

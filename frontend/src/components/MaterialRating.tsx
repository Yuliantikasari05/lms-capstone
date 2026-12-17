import { Star } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Modal } from './ui/Modal'

/** Ringkasan rating satu materi dari backend: rata-rata & jumlah (semua peserta), plus rating milik sendiri. */
export interface MaterialRatingSummary {
  average: number | null
  count: number
  mine: number | null
  my_comment: string | null
}

const LABELS = ['', 'Kurang', 'Cukup', 'Baik', 'Sangat baik', 'Luar biasa']
const COMMENT_MAX = 500

function formatAverage(average: number): string {
  return average.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
}

/** "★ 4,5 (12 rating)" atau "Belum ada rating". */
export function RatingSummaryText({ summary, compact = false }: { summary?: MaterialRatingSummary | null; compact?: boolean }) {
  if (!summary || summary.count === 0 || summary.average === null) {
    return compact ? null : <span className="text-slate-400">Belum ada rating</span>
  }
  return (
    <span className="inline-flex items-center gap-1" aria-label={`Rating ${formatAverage(summary.average)} dari 5, ${summary.count} penilaian`}>
      <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" aria-hidden />
      <span className="font-medium text-slate-700">{formatAverage(summary.average)}</span>
      {!compact && <span>({summary.count} rating)</span>}
    </span>
  )
}

/** Tombol kecil di materi yang sudah selesai: "Beri rating" atau "Rating Anda ★4 · Ubah". */
export function RateMaterialButton({ summary, onClick, className = '' }: { summary?: MaterialRatingSummary | null; onClick: () => void; className?: string }) {
  const mine = summary?.mine ?? null
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center gap-1.5 rounded-lg border border-amber-200 bg-amber-50 font-semibold text-amber-700 hover:bg-amber-100 ${className}`}
    >
      <Star className={`h-4 w-4 ${mine ? 'fill-amber-400 text-amber-400' : ''}`} aria-hidden />
      {mine ? `Rating Anda ${mine} · Ubah` : 'Beri rating'}
    </button>
  )
}

/**
 * Pop-up rating materi: muncul setelah "Tandai Selesai" dan dari tombol "Beri rating".
 * Boleh dilewati ("Nanti saja"); mengirim ulang akan mengubah rating sebelumnya.
 */
export function MaterialRatingDialog({
  open,
  materialTitle,
  summary,
  justCompleted = false,
  onSubmit,
  onClose,
}: {
  open: boolean
  materialTitle: string
  summary?: MaterialRatingSummary | null
  /** true saat dibuka otomatis tepat setelah materi ditandai selesai. */
  justCompleted?: boolean
  onSubmit: (rating: number, comment: string | null) => Promise<void>
  onClose: () => void
}) {
  const [rating, setRating] = useState(0)
  const [hover, setHover] = useState(0)
  const [comment, setComment] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Setiap kali dibuka: isi dengan rating milik sendiri (kalau ada).
  useEffect(() => {
    if (!open) return
    setRating(summary?.mine ?? 0)
    setHover(0)
    setComment(summary?.my_comment ?? '')
    setError(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const shown = hover || rating

  async function submit() {
    if (rating < 1) return
    setSaving(true)
    setError(null)
    try {
      await onSubmit(rating, comment.trim() === '' ? null : comment.trim())
    } catch {
      setError('Rating gagal disimpan. Coba lagi.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={open}
      centered
      size="sm"
      title={summary?.mine ? 'Ubah rating materi' : 'Beri rating materi'}
      description={materialTitle}
      onClose={onClose}
      dismissible={!saving}
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
          >
            Nanti saja
          </button>
          <button
            type="button"
            onClick={() => void submit()}
            disabled={saving || rating < 1}
            className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {saving ? 'Menyimpan…' : 'Kirim rating'}
          </button>
        </>
      }
    >
      {justCompleted && <p className="mb-3 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">Materi selesai. Bagaimana pendapat Anda tentang materi ini?</p>}

      <div className="flex flex-col items-center gap-2 py-2">
        <div role="radiogroup" aria-label="Rating bintang" className="flex gap-1" onMouseLeave={() => setHover(0)}>
          {[1, 2, 3, 4, 5].map((value) => (
            <button
              key={value}
              type="button"
              role="radio"
              aria-checked={rating === value}
              aria-label={`${value} bintang, ${LABELS[value]}`}
              onClick={() => setRating(value)}
              onMouseEnter={() => setHover(value)}
              className="rounded-md p-1 transition-transform hover:scale-110 focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
            >
              <Star className={`h-9 w-9 ${value <= shown ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} strokeWidth={1.5} aria-hidden />
            </button>
          ))}
        </div>
        <p className="h-5 text-sm font-medium text-slate-600" aria-live="polite">
          {shown ? `${shown}/5 · ${LABELS[shown]}` : 'Pilih jumlah bintang'}
        </p>
      </div>

      <label htmlFor="material-rating-comment" className="mt-2 block text-sm font-medium text-slate-700">
        Komentar <span className="font-normal text-slate-400">(opsional)</span>
      </label>
      <textarea
        id="material-rating-comment"
        value={comment}
        onChange={(event) => setComment(event.target.value.slice(0, COMMENT_MAX))}
        rows={3}
        placeholder="Apa yang paling membantu, atau yang perlu diperbaiki?"
        className="mt-1 w-full resize-none rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
      />
      <p className="mt-1 flex justify-between text-xs text-slate-400">
        <span>Peserta lain hanya melihat rata-rata bintang, bukan komentar Anda.</span>
        <span>
          {comment.length}/{COMMENT_MAX}
        </span>
      </p>

      {error && (
        <p className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
          {error}
        </p>
      )}
    </Modal>
  )
}

import { ArrowLeft, CreditCard, Loader2, ReceiptText, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Badge } from '../../components/ui/Badge'
import { Notice } from '../../components/ui/Notice'
import { EmptyState, ErrorState, Spinner } from '../../components/ui/States'
import { fetchPayments, syncPayment, type PaymentRecord, type PaymentStatus } from '../../features/payments/api'
import { buyCourse } from '../../features/payments/checkout'
import { toApiError } from '../../lib/api'
import { useApiData } from '../../lib/useApiData'

const TONE: Record<PaymentStatus, 'success' | 'warning' | 'danger' | 'neutral'> = {
  paid: 'success',
  pending: 'warning',
  expired: 'danger',
  failed: 'danger',
  canceled: 'neutral',
  refunded: 'neutral',
}

const dateFormat = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' })

function formatDate(value: string | null): string {
  return value ? dateFormat.format(new Date(value)) : '—'
}

/** Riwayat pembayaran Karyawan: status tagihan Midtrans dan tautan ke kelas yang dibeli. */
export default function KaryawanPembayaran() {
  const history = useApiData(fetchPayments, [])
  const [busy, setBusy] = useState<number | null>(null)
  const [notice, setNotice] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)

  async function continuePayment(payment: PaymentRecord) {
    if (!payment.course || busy !== null) return
    setBusy(payment.id)
    setNotice(null)
    try {
      const outcome = await buyCourse(payment.course.id)
      if (outcome === 'paid') {
        setNotice({ tone: 'success', text: `Pembayaran ${payment.course.title} berhasil. Materinya sudah terbuka.` })
        history.reload()
      } else if (outcome === 'pending') {
        setNotice({ tone: 'success', text: 'Pembayaran masih menunggu penyelesaian. Silakan selesaikan sesuai instruksi Midtrans.' })
        history.reload()
      } else {
        setNotice({ tone: 'error', text: 'Pembayaran belum selesai.' })
      }
    } catch (error) {
      setNotice({ tone: 'error', text: toApiError(error).message })
    } finally {
      setBusy(null)
    }
  }

  async function checkStatus(payment: PaymentRecord) {
    if (busy !== null) return
    setBusy(payment.id)
    setNotice(null)
    try {
      const synced = await syncPayment(payment.id)
      setNotice({ tone: 'success', text: `Status tagihan: ${synced.status_label}.` })
      history.reload()
    } catch (error) {
      setNotice({ tone: 'error', text: toApiError(error).message })
    } finally {
      setBusy(null)
    }
  }

  const summary = history.data?.summary

  return (
    <>
      <Link to="/karyawan" className="inline-flex items-center gap-2 text-slate-500 hover:text-slate-800">
        <ArrowLeft className="h-4 w-4" aria-hidden />
        Kembali ke Dashboard
      </Link>

      <div className="mt-5">
        <h1 className="text-4xl font-extrabold text-slate-800">Pembayaran</h1>
        <p className="mt-2 text-2xl italic text-slate-500">Riwayat pembayaran pelatihan dan webinar Anda</p>
      </div>

      {notice && (
        <div className="mt-6">
          <Notice tone={notice.tone} onDismiss={() => setNotice(null)}>
            {notice.text}
          </Notice>
        </div>
      )}

      {history.loading && !history.data && <Spinner label="Memuat pembayaran…" />}
      {history.error && <ErrorState error={history.error} onRetry={history.reload} />}

      {summary && (
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl bg-white p-6 shadow-md">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Total Transaksi</p>
            <p className="mt-2 text-3xl font-extrabold text-slate-800">{summary.total}</p>
          </div>
          <div className="rounded-2xl bg-white p-6 shadow-md">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Lunas</p>
            <p className="mt-2 text-3xl font-extrabold text-emerald-600">{summary.paid}</p>
            <p className="mt-1 text-xs text-slate-500">{summary.paid_amount_label}</p>
          </div>
          <div className="rounded-2xl bg-white p-6 shadow-md">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Menunggu</p>
            <p className="mt-2 text-3xl font-extrabold text-amber-600">{summary.pending}</p>
          </div>
        </div>
      )}

      {history.data && history.data.items.length === 0 && (
        <div className="mt-8 rounded-3xl bg-white shadow-md">
          <EmptyState title="Belum ada pembayaran" description="Pembelian pelatihan atau webinar Anda akan tercatat di sini.">
            <div className="mt-4 flex flex-wrap justify-center gap-3">
              <Link to="/karyawan/trainings?tab=jelajahi" className="rounded-full bg-[#0085FF] px-6 py-2 text-sm font-bold text-white hover:bg-blue-600">
                Jelajahi Pelatihan
              </Link>
              <Link to="/karyawan/webinars?tab=jelajahi" className="rounded-full border border-[#0085FF] px-6 py-2 text-sm font-bold text-[#0085FF] hover:bg-blue-50">
                Jelajahi Webinar
              </Link>
            </div>
          </EmptyState>
        </div>
      )}

      {history.data && history.data.items.length > 0 && (
        <div className="mt-8 overflow-x-auto rounded-3xl bg-white shadow-md">
          <table className="w-full min-w-[46rem] text-left text-sm">
            <thead className="border-b border-slate-200 text-xs uppercase tracking-wide text-slate-400">
              <tr>
                <th className="px-6 py-4 font-semibold">Kelas</th>
                <th className="px-4 py-4 font-semibold">Tanggal</th>
                <th className="px-4 py-4 font-semibold">Nominal</th>
                <th className="px-4 py-4 font-semibold">Status</th>
                <th className="px-6 py-4 text-right font-semibold">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {history.data.items.map((payment) => (
                <tr key={payment.id} className="align-top hover:bg-slate-50/60">
                  <td className="px-6 py-4">
                    <p className="font-semibold text-slate-800">{payment.course?.title ?? 'Kelas dihapus'}</p>
                    <p className="text-xs text-slate-500">
                      {payment.course?.type_label ?? '—'} · <span className="font-mono">{payment.order_id}</span>
                    </p>
                  </td>
                  <td className="px-4 py-4 text-xs text-slate-600">{formatDate(payment.paid_at ?? payment.created_at)}</td>
                  <td className="px-4 py-4 font-semibold text-slate-800">{payment.amount_label}</td>
                  <td className="px-4 py-4">
                    <Badge tone={TONE[payment.status]}>{payment.status_label}</Badge>
                    {payment.payment_type && <p className="mt-1 text-[11px] uppercase text-slate-400">{payment.payment_type.replace(/_/g, ' ')}</p>}
                  </td>
                  <td className="px-6 py-4 text-right">
                    {payment.is_pending ? (
                      <div className="flex flex-wrap justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => void continuePayment(payment)}
                          disabled={busy !== null}
                          className="inline-flex items-center gap-2 rounded-full bg-[#0085FF] px-4 py-2 text-xs font-bold text-white hover:bg-blue-600 disabled:opacity-60"
                        >
                          {busy === payment.id && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />}
                          <CreditCard className="h-3.5 w-3.5" aria-hidden />
                          Lanjutkan
                        </button>
                        <button
                          type="button"
                          onClick={() => void checkStatus(payment)}
                          disabled={busy !== null}
                          className="inline-flex items-center gap-2 rounded-full border border-slate-300 px-4 py-2 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
                        >
                          <RefreshCw className="h-3.5 w-3.5" aria-hidden />
                          Periksa Status
                        </button>
                      </div>
                    ) : payment.url ? (
                      <Link to={payment.url} className="inline-flex items-center gap-2 text-xs font-bold text-[#0085FF] hover:underline">
                        <ReceiptText className="h-3.5 w-3.5" aria-hidden />
                        Buka Kelas
                      </Link>
                    ) : (
                      <span className="text-xs text-slate-400">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {history.data && history.data.items.length > 0 && (
        <p className="mt-4 text-xs text-slate-400">
          Pembayaran diproses Midtrans dan diterima platform. Pembagian ke lembaga bimbingan dilakukan sesuai jadwal internal.
        </p>
      )}
    </>
  )
}

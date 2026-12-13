import { CreditCard, Search, Wallet } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { StatCard } from '../../components/ui/Card'
import { inputClass } from '../../components/ui/Field'
import { PageHeader } from '../../components/ui/PageHeader'
import { EmptyState, ErrorState, Spinner } from '../../components/ui/States'
import { fetchAdminPayments, type PaymentStatus } from '../../features/payments/api'
import { useApiData } from '../../lib/useApiData'

type Filter = PaymentStatus | 'all'

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'Semua' },
  { key: 'paid', label: 'Lunas' },
  { key: 'pending', label: 'Menunggu' },
  { key: 'expired', label: 'Kedaluwarsa' },
  { key: 'failed', label: 'Gagal' },
]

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

/**
 * Pembayaran platform (Admin, izin `payments.view`): seluruh transaksi Midtrans Siswa dan Karyawan,
 * beserta pembagian dana platform vs lembaga bimbingan. Uang diterima platform lalu dicairkan
 * ke lembaga lewat modul Pencairan Dana sesuai jadwal internal.
 */
export default function AdminPembayaran() {
  const [status, setStatus] = useState<Filter>('all')
  const [search, setSearch] = useState('')
  const [query, setQuery] = useState('')
  const [page, setPage] = useState(1)
  const payments = useApiData(() => fetchAdminPayments(status, query, page), [status, query, page])

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPage(1)
    setQuery(search.trim())
  }

  const meta = payments.data?.meta
  const revenue = meta?.revenue

  return (
    <div className="space-y-5">
      <PageHeader
        title="Pembayaran Platform"
        description="Transaksi Midtrans dari Siswa dan Karyawan, termasuk pembagian dana platform dan lembaga bimbingan."
      />

      {meta && revenue && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard label="Total Pembayaran Lunas" value={revenue.gross_label} hint={`${meta.counts.paid} transaksi lunas`} />
          <StatCard label="Dana Platform" value={revenue.platform_label} hint="Diterima platform, dibagikan internal" />
          <StatCard label="Bagian Lembaga" value={revenue.institution_label} hint="Dicairkan lewat Pencairan Dana" />
          <StatCard label="Menunggu Pembayaran" value={meta.counts.pending} hint="Belum diselesaikan pengguna" />
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1" role="group" aria-label="Saring status pembayaran">
          {FILTERS.map((filter) => (
            <button
              key={filter.key}
              type="button"
              onClick={() => {
                setPage(1)
                setStatus(filter.key)
              }}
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
            <span className="sr-only">Cari pembayaran</span>
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" aria-hidden />
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Cari order, pengguna, atau kelas"
              className={`${inputClass()} pl-9`}
            />
          </label>
          <Button type="submit" variant="secondary">
            Cari
          </Button>
        </form>
      </div>

      {payments.loading && !payments.data && <Spinner label="Memuat pembayaran…" />}
      {payments.error && <ErrorState error={payments.error} onRetry={payments.reload} />}

      {payments.data && payments.data.items.length === 0 && (
        <EmptyState title="Belum ada pembayaran" description="Transaksi dari checkout Siswa dan Karyawan akan tampil di sini." />
      )}

      {payments.data && payments.data.items.length > 0 && (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="w-full min-w-[60rem] text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3 font-semibold">Order</th>
                <th className="px-4 py-3 font-semibold">Pembeli</th>
                <th className="px-4 py-3 font-semibold">Kelas</th>
                <th className="px-4 py-3 font-semibold">Nominal</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Tanggal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payments.data.items.map((payment) => (
                <tr key={payment.id} className="align-top hover:bg-slate-50/60">
                  <td className="px-4 py-3">
                    <p className="font-mono text-xs text-slate-700">{payment.order_id}</p>
                    {payment.payment_type && <p className="mt-1 text-[11px] uppercase text-slate-400">{payment.payment_type.replace(/_/g, ' ')}</p>}
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-semibold text-slate-900">{payment.buyer?.name ?? 'Akun dihapus'}</p>
                    <p className="text-xs text-slate-500">{payment.buyer?.email}</p>
                    {payment.buyer?.role && <p className="mt-0.5 text-[11px] text-slate-400">{payment.buyer.role}</p>}
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium text-slate-800">{payment.course?.title ?? 'Kelas dihapus'}</p>
                    <p className="text-xs text-slate-500">
                      {payment.course?.type_label ?? '—'}
                      {payment.institution ? ` · ${payment.institution}` : ''}
                    </p>
                  </td>
                  <td className="px-4 py-3 font-semibold text-slate-800">{payment.amount_label}</td>
                  <td className="px-4 py-3">
                    <Badge tone={TONE[payment.status]}>{payment.status_label}</Badge>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-600">{formatDate(payment.paid_at ?? payment.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {meta && meta.last_page > 1 && (
        <div className="flex items-center justify-between text-sm text-slate-500">
          <span>
            Halaman {meta.current_page} dari {meta.last_page} · {meta.total} transaksi
          </span>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => setPage((current) => Math.max(1, current - 1))} disabled={meta.current_page <= 1}>
              Sebelumnya
            </Button>
            <Button
              variant="secondary"
              onClick={() => setPage((current) => Math.min(meta.last_page, current + 1))}
              disabled={meta.current_page >= meta.last_page}
            >
              Berikutnya
            </Button>
          </div>
        </div>
      )}

      <div className="flex items-start gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs text-slate-500">
        <Wallet className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" aria-hidden />
        <p>
          <CreditCard className="mr-1 inline h-3.5 w-3.5" aria-hidden />
          Pembayaran masuk ke platform. Bagian lembaga bimbingan dihitung saat transaksi dan dicairkan berkala lewat menu
          Lembaga Bimbingan &gt; Pencairan Dana sesuai tanggal yang disepakati.
        </p>
      </div>
    </div>
  )
}

import { Link } from 'react-router-dom'
import { PaymentHistoryPage } from '../../features/payments/PaymentHistoryPage'

/** Riwayat pembayaran Siswa untuk program Lembaga Bimbingan (Midtrans), sama seperti halaman Karyawan. */
export default function SiswaPembayaran() {
  return (
    <PaymentHistoryPage
      backTo="/siswa"
      subtitle="Riwayat pembayaran program Lembaga Bimbingan Anda"
      itemLabel="Program"
      emptyDescription="Pembelian program Lembaga Bimbingan Anda akan tercatat di sini."
      emptyActions={
        <Link to="/siswa/materials?filter=lembaga" className="rounded-full bg-[#0085FF] px-6 py-2 text-sm font-bold text-white hover:bg-blue-600">
          Jelajahi Program Lembaga
        </Link>
      }
    />
  )
}

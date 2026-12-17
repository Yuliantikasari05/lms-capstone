import { Link } from 'react-router-dom'
import { PaymentHistoryPage } from '../../features/payments/PaymentHistoryPage'

/** Riwayat pembayaran Karyawan: status tagihan Midtrans dan tautan ke kelas yang dibeli. */
export default function KaryawanPembayaran() {
  return (
    <PaymentHistoryPage
      backTo="/karyawan"
      subtitle="Riwayat pembayaran pelatihan dan webinar Anda"
      itemLabel="Kelas"
      emptyDescription="Pembelian pelatihan atau webinar Anda akan tercatat di sini."
      emptyActions={
        <>
          <Link to="/karyawan/trainings?tab=jelajahi" className="rounded-full bg-[#0085FF] px-6 py-2 text-sm font-bold text-white hover:bg-blue-600">
            Jelajahi Pelatihan
          </Link>
          <Link to="/karyawan/webinars?tab=jelajahi" className="rounded-full border border-[#0085FF] px-6 py-2 text-sm font-bold text-[#0085FF] hover:bg-blue-50">
            Jelajahi Webinar
          </Link>
        </>
      }
    />
  )
}

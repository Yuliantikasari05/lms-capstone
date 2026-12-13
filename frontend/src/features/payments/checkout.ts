import { ApiError } from '../../lib/api'
import { checkoutCourse, syncPayment } from './api'
import { loadSnap, payWithSnap } from './snap'

/*
 * Alur beli satu kursus: buat tagihan -> tampilkan Snap -> selaraskan status dengan Midtrans.
 * Tidak ada pelunasan otomatis: status "paid" hanya muncul setelah Midtrans menyatakan lunas.
 */

export type CheckoutOutcome = 'paid' | 'pending' | 'closed' | 'failed'

export async function buyCourse(courseId: number): Promise<CheckoutOutcome> {
  const { payment, gateway } = await checkoutCourse(courseId)

  if (payment.status === 'paid') return 'paid'
  if (!payment.snap_token) {
    throw new ApiError('Tagihan tidak memiliki token pembayaran. Coba lagi beberapa saat lagi.', 'unknown')
  }

  if (!gateway.ready || !gateway.client_key) {
    throw new ApiError('Pembayaran belum siap: kunci Midtrans belum diatur di server.', 'server')
  }

  try {
    await loadSnap(gateway.snap_script_url, gateway.client_key)
  } catch (error) {
    throw new ApiError(error instanceof Error ? error.message : 'Pembayaran tidak dapat dibuka.', 'network')
  }

  const outcome = await payWithSnap(payment.snap_token)
  if (outcome === 'closed') return 'closed'
  if (outcome === 'error') return 'failed'

  // Popup sudah selesai; status resmi diambil dari Midtrans agar tidak bergantung webhook di localhost.
  const synced = await syncPayment(payment.id)

  return synced.status === 'paid' ? 'paid' : 'pending'
}

import { api } from '../../lib/api'

/*
 * Penghubung modul pembayaran (backend/routes/api/payments.php).
 * Harga, status, dan token Snap selalu berasal dari backend; browser tidak pernah mengirim nominal.
 */

export type PaymentStatus = 'pending' | 'paid' | 'expired' | 'failed' | 'canceled' | 'refunded'

export interface PaymentCourseRef {
  id: number
  title: string
  type: string
  type_label: string
}

export interface PaymentRecord {
  id: number
  order_id: string
  status: PaymentStatus
  status_label: string
  amount: number
  amount_label: string
  payment_type: string | null
  snap_token: string | null
  redirect_url: string | null
  course: PaymentCourseRef | null
  institution: string | null
  buyer: { id: number; name: string; email: string; role: string | null } | null
  paid_at: string | null
  created_at: string | null
  is_pending: boolean
  is_paid: boolean
  url: string | null
}

export interface GatewayMeta {
  client_key: string | null
  is_production: boolean
  snap_script_url: string
  /** true bila server key + client key Midtrans sudah diatur. */
  ready: boolean
}

export interface PaymentHistory {
  items: PaymentRecord[]
  summary: {
    total: number
    paid: number
    pending: number
    paid_amount: number
    paid_amount_label: string
  }
  gateway: GatewayMeta
}

export interface AdminPaymentList {
  items: PaymentRecord[]
  meta: {
    current_page: number
    last_page: number
    per_page: number
    total: number
    counts: { all: number; paid: number; pending: number; failed: number }
    revenue: {
      gross: number
      gross_label: string
      institution_amount: number
      institution_label: string
      platform_amount: number
      platform_label: string
    }
  }
}

const unwrap = <T>(response: { data: { data: T } }): T => response.data.data

export async function fetchPayments(): Promise<PaymentHistory> {
  const response = await api.get<{
    data: PaymentRecord[]
    meta: PaymentHistory['summary'] & { gateway: GatewayMeta }
  }>('/payments')

  const { gateway, ...summary } = response.data.meta

  return { items: response.data.data, summary, gateway }
}

export async function checkoutCourse(courseId: number): Promise<{ payment: PaymentRecord; gateway: GatewayMeta }> {
  const response = await api.post<{ data: PaymentRecord; meta: GatewayMeta }>(`/payments/courses/${courseId}`)

  return { payment: response.data.data, gateway: response.data.meta }
}

export async function fetchPayment(id: number, sync = false): Promise<PaymentRecord> {
  const response = await api.get<{ data: PaymentRecord }>(`/payments/${id}`, { params: sync ? { sync: 1 } : undefined })
  return response.data.data
}

export async function syncPayment(id: number): Promise<PaymentRecord> {
  return unwrap(await api.post<{ data: PaymentRecord }>(`/payments/${id}/sync`))
}

export async function fetchAdminPayments(
  status: PaymentStatus | 'all',
  q = '',
  page = 1,
): Promise<AdminPaymentList> {
  const response = await api.get<{ data: PaymentRecord[]; meta: AdminPaymentList['meta'] }>('/admin/payments', {
    params: { status, page, ...(q.trim() ? { q: q.trim() } : {}) },
  })

  return { items: response.data.data, meta: response.data.meta }
}

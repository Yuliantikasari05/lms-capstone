/*
 * Pemuat snap.js dan pembungkus snap.pay(). Skrip hanya dimuat sekali per halaman; client key
 * berasal dari backend (/payments) sehingga tidak ditulis di kode frontend.
 */

interface SnapCallbacks {
  onSuccess?: () => void
  onPending?: () => void
  onError?: () => void
  onClose?: () => void
}

interface SnapGlobal {
  pay: (token: string, options: SnapCallbacks) => void
}

declare global {
  interface Window {
    snap?: SnapGlobal
  }
}

export type SnapOutcome = 'success' | 'pending' | 'error' | 'closed'

const scriptPromises = new Map<string, Promise<void>>()

export function loadSnap(scriptUrl: string, clientKey: string): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('Snap hanya tersedia di browser.'))
  if (window.snap) return Promise.resolve()

  const existing = scriptPromises.get(scriptUrl)
  if (existing) return existing

  const promise = new Promise<void>((resolve, reject) => {
    const script = document.createElement('script')
    script.src = scriptUrl
    script.async = true
    script.dataset.clientKey = clientKey
    script.onload = () => resolve()
    script.onerror = () => {
      scriptPromises.delete(scriptUrl)
      reject(new Error('Skrip pembayaran Midtrans gagal dimuat. Periksa koneksi internet Anda.'))
    }
    document.body.appendChild(script)
  })

  scriptPromises.set(scriptUrl, promise)

  return promise
}

export function payWithSnap(token: string, callbacks: SnapCallbacks = {}): Promise<SnapOutcome> {
  return new Promise((resolve) => {
    if (!window.snap) {
      resolve('error')
      return
    }

    window.snap.pay(token, {
      onSuccess: () => {
        callbacks.onSuccess?.()
        resolve('success')
      },
      onPending: () => {
        callbacks.onPending?.()
        resolve('pending')
      },
      onError: () => {
        callbacks.onError?.()
        resolve('error')
      },
      onClose: () => {
        callbacks.onClose?.()
        resolve('closed')
      },
    })
  })
}

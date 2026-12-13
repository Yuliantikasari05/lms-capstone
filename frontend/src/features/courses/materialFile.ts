import { api } from '../../lib/api'

/**
 * File materi bersifat privat: endpoint `/materials/{id}/file` butuh token login.
 * Membuka URL-nya langsung di tab baru hanya menghasilkan JSON error, jadi berkas diambil
 * lewat API (blob) lalu dibuka dari object URL.
 */
export async function materialFileObjectUrl(materialId: number): Promise<string> {
  const response = await api.get<Blob>(`/materials/${materialId}/file`, { responseType: 'blob' })

  return URL.createObjectURL(response.data)
}

export async function openMaterialFile(materialId: number): Promise<void> {
  const url = await materialFileObjectUrl(materialId)
  window.open(url, '_blank', 'noopener,noreferrer')
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000)
}

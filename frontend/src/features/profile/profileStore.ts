import { useSyncExternalStore } from 'react'

/**
 * Pratinjau profil Siswa/Karyawan (foto, nama tampilan, pekerjaan/sekolah, lokasi).
 * Belum ada API ubah profil untuk kedua role ini, jadi perubahan hanya disimpan di memori browser
 * (hilang saat halaman dimuat ulang), sama seperti profil Mentor (pages/mentor/profileData.ts).
 */
export interface ProfilePreview {
  name: string
  jobTitle: string
  location: string
  avatar: string
}

const profiles = new Map<number, ProfilePreview>()
const listeners = new Set<() => void>()

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getProfilePreview(userId: number, defaults: ProfilePreview): ProfilePreview {
  const saved = profiles.get(userId)
  if (saved) return saved
  profiles.set(userId, defaults)
  return defaults
}

export function saveProfilePreview(userId: number, profile: ProfilePreview) {
  profiles.set(userId, profile)
  listeners.forEach((listener) => listener())
}

/** Profil pratinjau milik pengguna; ikut berubah saat disimpan (misalnya nama di menu akun). */
export function useProfilePreview(userId: number, defaults: ProfilePreview): ProfilePreview {
  return useSyncExternalStore(subscribe, () => getProfilePreview(userId, defaults))
}

/** Nilai awal pratinjau: nama dari akun, pekerjaan/sekolah dan lokasi belum diatur, foto berupa inisial. */
export function previewDefaults(name: string, jobTitle = ''): ProfilePreview {
  return { name, jobTitle, location: '', avatar: '' }
}

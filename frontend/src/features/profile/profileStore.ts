import type { User } from '../../types'
import { avatarSource, chooseSystemAvatar, removeMyAvatar, updateMyProfile, uploadMyAvatar } from './profileApi'

/**
 * Profil yang ditampilkan dan disunting (Siswa, Karyawan, Mentor): nama, pekerjaan/sekolah, lokasi, dan foto.
 * Sumbernya data akun dari server (auth/me), bukan memori browser, sehingga tetap ada setelah dimuat ulang.
 * `avatar` = sumber gambar untuk <ProfileAvatar>: URL foto, id avatar sistem, data URL pratinjau, atau '' (inisial).
 */
export interface ProfilePreview {
  name: string
  jobTitle: string
  location: string
  avatar: string
}

export function profileOf(user: User | null): ProfilePreview {
  return {
    name: user?.name ?? '',
    jobTitle: user?.job_title ?? '',
    location: user?.location ?? '',
    avatar: avatarSource(user) ?? '',
  }
}

/**
 * Simpan perubahan ke server: data profil, lalu foto (unggahan baru, avatar sistem, atau dihapus).
 * Mengembalikan data akun terbaru untuk AuthContext.updateUser().
 */
export async function saveMyProfile(user: User, next: ProfilePreview, photo: File | null): Promise<User> {
  let updated = await updateMyProfile({ name: next.name, job_title: next.jobTitle || null, location: next.location || null })

  const current = avatarSource(user) ?? ''
  if (photo) {
    updated = await uploadMyAvatar(photo)
  } else if (next.avatar.startsWith('system:') && next.avatar !== current) {
    updated = await chooseSystemAvatar(next.avatar)
  } else if (next.avatar === '' && current !== '') {
    updated = await removeMyAvatar()
  }

  return updated
}

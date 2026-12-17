import { API_BASE_URL, api } from '../../lib/api'
import type { User } from '../../types'

/*
 * Profil milik sendiri yang tersimpan di server (backend/routes/api/profile.php):
 * nama, pekerjaan/sekolah, lokasi, dan foto (unggahan JPG/PNG/WebP maks 2 MB atau avatar sistem).
 */

export const AVATAR_MAX_BYTES = 2 * 1024 * 1024
export const AVATAR_TYPES = ['image/png', 'image/jpeg', 'image/webp']

/** Sumber gambar untuk <ProfileAvatar>: avatar sistem, URL foto, atau undefined (inisial). */
export function avatarSource(owner: { avatar_url?: string | null; avatar_system?: string | null } | null | undefined): string | undefined {
  if (!owner) return undefined
  if (owner.avatar_url) return `${API_BASE_URL}${owner.avatar_url}`
  return owner.avatar_system ?? undefined
}

export async function updateMyProfile(data: { name?: string; job_title?: string | null; location?: string | null }): Promise<User> {
  return (await api.patch<{ data: User }>('/profile', data)).data.data
}

export async function uploadMyAvatar(photo: File): Promise<User> {
  const form = new FormData()
  form.append('photo', photo)
  return (await api.post<{ data: User }>('/profile/avatar', form)).data.data
}

export async function chooseSystemAvatar(avatar: string): Promise<User> {
  return (await api.put<{ data: User }>('/profile/avatar', { avatar })).data.data
}

export async function removeMyAvatar(): Promise<User> {
  return (await api.delete<{ data: User }>('/profile/avatar')).data.data
}

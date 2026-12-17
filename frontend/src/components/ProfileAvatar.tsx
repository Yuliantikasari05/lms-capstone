import { useState } from 'react'
import { initials } from '../lib/format'
import { SYSTEM_AVATARS } from '../pages/mentor/profileData'

/**
 * Foto profil: gambar (URL foto dari server atau data URL pratinjau), avatar sistem ("system:…"),
 * atau inisial nama. Bila foto gagal dimuat, kembali ke inisial.
 */
export function ProfileAvatar({
  name,
  avatar,
  className = 'h-10 w-10 text-base',
}: {
  name: string
  avatar?: string
  className?: string
}) {
  const [failed, setFailed] = useState<string | null>(null)
  const systemAvatar = SYSTEM_AVATARS.find((item) => item.id === avatar)
  const baseClass = `flex shrink-0 items-center justify-center overflow-hidden rounded-full ${className}`
  const isImage = !!avatar && (avatar.startsWith('data:image/') || avatar.startsWith('http') || avatar.startsWith('/'))

  if (isImage && failed !== avatar) {
    return <img src={avatar} alt={`Foto profil ${name}`} onError={() => setFailed(avatar)} className={`${baseClass} object-cover`} />
  }

  if (systemAvatar) {
    return (
      <span role="img" aria-label={`Avatar ${systemAvatar.label}`} className={`${baseClass} ${systemAvatar.background}`}>
        <span aria-hidden className="leading-none">{systemAvatar.emoji}</span>
      </span>
    )
  }

  return <span aria-label={`Inisial ${name}`} className={`${baseClass} bg-gold-400 font-bold text-ink-900`}>{initials(name)}</span>
}

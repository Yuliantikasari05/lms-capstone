export function videoEmbedUrl(value: string): string | null {
  try {
    const url = new URL(value)
    const host = url.hostname.toLowerCase().replace(/^www\./, '')
    let videoId: string | null = null

    if (host === 'youtu.be') {
      videoId = url.pathname.split('/').filter(Boolean)[0] ?? null
    } else if (host === 'youtube.com' || host === 'm.youtube.com') {
      videoId = url.searchParams.get('v')
        ?? url.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/)?.[1]
        ?? null
    } else if (host === 'vimeo.com' || host === 'player.vimeo.com') {
      videoId = url.pathname.match(/\/(?:video\/)?(\d+)/)?.[1] ?? null
      if (videoId) return `https://player.vimeo.com/video/${videoId}`
    }

    return videoId && /^[\w-]+$/.test(videoId)
      ? `https://www.youtube-nocookie.com/embed/${videoId}`
      : null
  } catch {
    return null
  }
}

export function googleDriveEmbedUrl(value: string): string | null {
  try {
    const url = new URL(value)
    const host = url.hostname.toLowerCase()

    if (host === 'drive.google.com') {
      const fileId = url.pathname.match(/\/file\/d\/([\w-]+)/)?.[1]
        ?? url.searchParams.get('id')
      return fileId && /^[\w-]+$/.test(fileId)
        ? `https://drive.google.com/file/d/${fileId}/preview`
        : null
    }

    if (host !== 'docs.google.com') return null

    const match = url.pathname.match(/\/(document|spreadsheets|presentation)\/(?:u\/\d+\/)?d\/([\w-]+)/)
    if (!match) return null

    const [, kind, fileId] = match
    const view = kind === 'presentation' ? 'embed' : 'preview'
    return `https://docs.google.com/${kind}/d/${fileId}/${view}`
  } catch {
    return null
  }
}

export function isDirectVideoUrl(value: string): boolean {
  return /\.(mp4|webm)(?:$|[?#])/i.test(value)
}

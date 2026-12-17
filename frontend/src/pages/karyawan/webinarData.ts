import type { KaryawanCourseCard, KaryawanCourseDetail } from './api'
import type { CourseMaterial, TrainingModule } from './pelatihanData'

/*
 * Bentuk data yang dipakai tampilan Webinar. Tanggal sesi berasal dari sesi terdekat
 * pada data kursus (bukan tanggal contoh), sehingga tombol Bergabung mengikuti jadwal nyata.
 */

export interface Webinar {
  id: number
  title: string
  tagline: string
  /** Kategori, tampil sebagai label di kartu dan halaman detail. */
  category: string
  speaker: string
  speakerTitle: string
  price: number
  /** Contoh: "Rp 100.000" atau "Gratis". */
  priceLabel: string
  isFree: boolean
  rating: number | null
  purchased: boolean
  certificateEligible: boolean
  start: string
  end: string
  /** false bila belum ada sesi: start/end hanya perkiraan, tampilkan "Jadwal menyusul". */
  scheduled: boolean
  /** Sesi terdekat untuk tombol "Bergabung". */
  sessionId: number | null
  modulesCount: number
  modules: TrainingModule[]
  materials: CourseMaterial[]
}

/** Sesi dari data kursus; bila belum ada, dipakai tanggal terbit agar kartu tetap lengkap. */
function schedule(card: KaryawanCourseCard): { start: string; end: string } {
  const start = card.next_session?.starts_at ?? (card.published_at ? `${card.published_at}T09:00:00+07:00` : new Date().toISOString())
  const end = card.next_session?.ends_at ?? new Date(Date.parse(start) + 60 * 60 * 1000).toISOString()

  return { start, end }
}

export function toWebinar(card: KaryawanCourseCard): Webinar {
  const { start, end } = schedule(card)

  return {
    id: card.id,
    title: card.title,
    tagline: card.description ?? '',
    category: card.category || card.type_label,
    speaker: card.mentor ?? 'Mentor',
    speakerTitle: 'Mentor',
    price: card.price,
    priceLabel: card.is_free ? 'Gratis' : card.price_label,
    isFree: card.is_free,
    rating: card.rating,
    purchased: card.is_enrolled,
    certificateEligible: false,
    start,
    end,
    scheduled: Boolean(card.next_session?.starts_at),
    sessionId: card.next_session?.id ?? null,
    modulesCount: card.modules_count,
    modules: [],
    materials: [],
  }
}

export function toWebinarDetail(detail: KaryawanCourseDetail): Webinar {
  const start = detail.sessions[0]?.starts_at ?? new Date().toISOString()
  const end = detail.sessions[0]?.ends_at ?? new Date(Date.parse(start) + 60 * 60 * 1000).toISOString()

  return {
    id: detail.id,
    title: detail.title,
    tagline: detail.description ?? '',
    category: detail.category || detail.type_label,
    speaker: detail.mentor?.name ?? 'Mentor',
    speakerTitle: 'Mentor',
    price: detail.price,
    priceLabel: detail.is_free ? 'Gratis' : detail.price_label,
    isFree: detail.is_free,
    rating: detail.rating,
    purchased: detail.is_enrolled,
    certificateEligible: detail.certificate.eligibility?.eligible ?? false,
    start,
    end,
    scheduled: Boolean(detail.sessions[0]?.starts_at),
    sessionId: detail.sessions[0]?.id ?? null,
    modulesCount: detail.modules.length,
    modules: detail.modules.map((module, index) => ({
      id: module.id,
      title: module.title,
      durationMinutes: module.materials.reduce((sum, material) => sum + (material.duration_minutes ?? 0), 0),
      status: !detail.is_enrolled ? 'locked' : module.completed ? 'done' : index === 0 ? 'current' : 'locked',
    })),
    materials: detail.modules.flatMap((module) =>
      module.materials.map((material) => ({
        id: material.id,
        name: material.title,
        sizeMb: 0,
        type: material.type,
        hasFile: material.has_file,
        externalUrl: material.external_url,
      })),
    ),
  }
}

/** Sesi sudah lewat (hanya untuk webinar yang jadwalnya sudah ada). */
export function isFinished(webinar: Webinar, now = Date.now()): boolean {
  return webinar.scheduled && Date.parse(webinar.end) < now
}

/** Tombol Bergabung aktif mulai 15 menit sebelum sesi dimulai sampai sesi selesai. */
export function canJoin(webinar: Webinar, now = Date.now()): boolean {
  return now >= Date.parse(webinar.start) - 15 * 60 * 1000 && now <= Date.parse(webinar.end)
}

const wibTime = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' })

/** Contoh: "10:00 - 11:30 WIB". */
export function timeRange(webinar: Webinar): string {
  return `${wibTime.format(new Date(webinar.start))} - ${wibTime.format(new Date(webinar.end))} WIB`
}

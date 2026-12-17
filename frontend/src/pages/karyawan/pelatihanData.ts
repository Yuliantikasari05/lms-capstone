import type { KaryawanCourseCard, KaryawanCourseDetail, KaryawanMaterial } from './api'

/*
 * Bentuk data yang dipakai tampilan Pelatihan. Isinya selalu berasal dari API
 * (fetchKaryawanCatalog / fetchKaryawanCourse), bukan data contoh statis.
 */

export interface TrainingModule {
  id: number
  title: string
  durationMinutes: number
  /** done = sudah selesai, current = siap dikerjakan, locked = belum terbuka. */
  status: 'done' | 'current' | 'locked'
}

export interface CourseMaterial {
  id: number
  name: string
  /** Ukuran berkas (MB) tidak tersedia dari API; dipakai 0 agar baris tetap sama. */
  sizeMb: number
  type: 'video' | 'pdf' | 'document' | 'link'
  hasFile: boolean
  externalUrl: string | null
}

export interface Training {
  id: number
  title: string
  description: string
  tagline: string
  level: string
  mentor: string
  price: number
  /** Belum ada penilaian bintang di data; null ditampilkan sebagai "—". */
  rating: number | null
  hours: number
  purchased: boolean
  /** Dihitung backend dari nilai dan kehadiran; tombol Ajukan sertifikat baru aktif bila true. */
  certificateEligible: boolean
  /** Persentase kemajuan; 0 bila belum dibayar. */
  progress: number
  publishedAt: string
  modulesCount: number
  modules: TrainingModule[]
  studyMinutes: number
  tasksDone: number
  tasksTotal: number
  averageScore?: number
  materials: CourseMaterial[]
}

const toMaterials = (detail: KaryawanCourseDetail): CourseMaterial[] =>
  detail.modules.flatMap((module) =>
    module.materials.map((material: KaryawanMaterial) => ({
      id: material.id,
      name: material.title,
      sizeMb: 0,
      type: material.type,
      hasFile: material.has_file,
      externalUrl: material.external_url,
    })),
  )

/** Kartu katalog (belum tentu dibeli). */
export function toTraining(card: KaryawanCourseCard): Training {
  return {
    id: card.id,
    title: card.title,
    description: card.description ?? '',
    tagline: card.description ?? '',
    level: card.category || card.type_label,
    mentor: card.mentor ?? 'Mentor',
    price: card.price,
    rating: card.rating,
    hours: Math.round((card.duration_minutes / 60) * 10) / 10,
    purchased: card.is_enrolled,
    certificateEligible: false,
    progress: card.progress,
    publishedAt: card.published_at ?? '',
    modulesCount: card.modules_count,
    modules: [],
    studyMinutes: card.study_minutes_this_month,
    tasksDone: 0,
    tasksTotal: 0,
    materials: [],
  }
}

/** Detail pelatihan (modul & materi). */
export function toTrainingDetail(detail: KaryawanCourseDetail): Training {
  let currentTaken = false

  const modules: TrainingModule[] = detail.modules.map((module) => {
    let status: TrainingModule['status'] = 'locked'
    if (detail.is_enrolled) {
      if (module.completed) {
        status = 'done'
      } else if (!currentTaken) {
        status = 'current'
        currentTaken = true
      }
    }

    return {
      id: module.id,
      title: module.title,
      durationMinutes: module.materials.reduce((sum, material) => sum + (material.duration_minutes ?? 0), 0),
      status,
    }
  })

  return {
    id: detail.id,
    title: detail.title,
    description: detail.description ?? '',
    tagline: detail.description ?? '',
    level: detail.category || detail.type_label,
    mentor: detail.mentor?.name ?? 'Mentor',
    price: detail.price,
    rating: detail.rating,
    hours: Math.round((detail.duration_minutes / 60) * 10) / 10,
    purchased: detail.is_enrolled,
    certificateEligible: detail.certificate.eligibility?.eligible ?? false,
    progress: detail.progress,
    publishedAt: '',
    modulesCount: detail.modules.length,
    modules,
    studyMinutes: detail.study_minutes_this_month,
    tasksDone: 0,
    tasksTotal: 0,
    materials: toMaterials(detail),
  }
}

/** Format rating Indonesia: 4.9 → "4,9"; null → "—" (belum ada penilaian). */
export function formatRating(rating: number | null): string {
  if (rating === null) return '—'

  return rating.toLocaleString('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
}

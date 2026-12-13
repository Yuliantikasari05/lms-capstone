import type { Course, CourseModule, CourseType, Material } from '../../features/courses/types'
import { API_BASE_URL } from '../../lib/api'
import type { CourseMaterialPreview, CourseModulePreview, MentorCoursePreview } from './courseData'

/** Ringkasan kursus untuk kartu di halaman Kursus Saya. */
export interface MentorCourseCard {
  id: number
  title: string
  description: string
  type: CourseType
  students: number
  sessions: number
  modules: number
  durationMinutes: number
}

/**
 * Menyesuaikan response API kursus (docs/api-kursus.md) ke bentuk yang sudah dipakai
 * komponen mentor, tanpa mengubah tampilan. Data yang belum tersedia (rating/ulasan/diskusi)
 * dikosongkan agar komponen menampilkan keadaan kosongnya, bukan angka contoh.
 */
export function toCourseCard(course: Course): MentorCourseCard {
  return {
    id: course.id,
    title: course.title,
    description: course.description ?? '',
    type: course.type,
    students: course.participants_count ?? 0,
    sessions: course.sessions_count ?? 0,
    modules: course.modules_count ?? 0,
    durationMinutes: course.duration_minutes ?? 0,
  }
}

function toMaterialPreview(material: Material): CourseMaterialPreview {
  return {
    id: String(material.id),
    title: material.title,
    description: material.description ?? '',
    type: material.type,
    durationMinutes: material.duration_minutes,
    xpPoints: material.xp_points,
    externalUrl: material.external_url,
    // File materi bersifat privat: hanya bisa diambil lewat endpoint ber-otorisasi ini.
    fileUrl: material.has_file ? `${API_BASE_URL}/materials/${material.id}/file` : null,
    fileName: material.file?.name ?? null,
    fileSize: material.file?.size ?? null,
  }
}

function formatFileSize(size: number | null): string {
  if (!size || size < 0) return 'Ukuran tidak tersedia'
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / (1024 * 1024)).toFixed(1)} MB`
}

export function toCoursePreview(course: Course, modules: CourseModule[]): MentorCoursePreview {
  return {
    id: course.id,
    title: course.title,
    description: course.description ?? '',
    type: course.type,
    rating: null,
    students: course.participants_count ?? 0,
    sessions: course.sessions_count ?? 0,
    modules: modules.map((module): CourseModulePreview => {
      const materials = (module.materials ?? []).map(toMaterialPreview)
      return {
        id: module.id,
        title: module.title,
        description: module.description ?? '',
        materials,
        activities: (module.assignments ?? []).map((assignment) => ({
          id: `assignment-${assignment.id}`,
          assignmentId: assignment.id,
          title: assignment.title,
          type: assignment.kind === 'exam' ? 'ujian' : assignment.kind === 'quiz' ? 'kuis' : 'tugas',
          xpPoints: assignment.xp_points,
        })),
        supportingMaterials: materials
          .filter((material) => material.fileUrl || material.externalUrl)
          .map((material) => ({
            id: material.id,
            name: material.fileName ?? material.title,
            format: material.type.toUpperCase(),
            size: material.fileUrl ? formatFileSize(material.fileSize ?? null) : 'Tautan eksternal',
            type: material.type,
            fileUrl: material.fileUrl,
            externalUrl: material.externalUrl,
          })),
      }
    }),
    discussions: [],
    reviews: [],
  }
}

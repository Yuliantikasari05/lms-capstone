import { ArrowLeft } from 'lucide-react'
import { Link, useParams } from 'react-router-dom'
import { ErrorState, Spinner } from '../../components/ui/States'
import { CourseDiscussions } from '../../features/discussions/CourseDiscussions'
import type { Course } from '../../features/courses/types'
import { api } from '../../lib/api'
import { useApiData } from '../../lib/useApiData'

export default function CurriculumDiscussions() {
  const { courseId: routeCourseId } = useParams<{ courseId: string }>()
  const courseId = Number(routeCourseId)
  const validCourseId = Number.isSafeInteger(courseId) && courseId > 0
  const course = useApiData(async () => {
    if (!validCourseId) throw new Error('ID kursus tidak valid.')
    const response = await api.get<{ data: Course }>(`/courses/${courseId}`)
    return response.data.data
  }, [courseId, validCourseId])

  return (
    <div className="space-y-5">
      <Link to="/mentor/curriculum" className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-brand-700">
        <ArrowLeft className="h-4 w-4" aria-hidden /> Kembali ke Kurikulum
      </Link>
      <header>
        <h1 className="text-xl font-semibold text-slate-900">Diskusi{course.data ? ` · ${course.data.title}` : ''}</h1>
        <p className="mt-1 text-sm text-slate-500">Lihat dan kelola pertanyaan, balasan, serta diskusi peserta.</p>
      </header>
      {course.loading && !course.data && <Spinner label="Memuat informasi kursus…" />}
      {course.error && <ErrorState error={course.error} onRetry={course.reload} />}
      {validCourseId && <CourseDiscussions courseId={courseId} />}
    </div>
  )
}

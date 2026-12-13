import type { Course } from '../../features/courses/types'
import { api } from '../../lib/api'
import type { Paginated } from '../../types'

export type LearnerAudience = 'Siswa' | 'Karyawan'
export type LearnerAccountStatus = 'active' | 'inactive' | 'suspended'
export type LearnerAssignmentStatus = 'not_started' | 'pending_review' | 'completed' | 'late'

export interface MentorLearnerCourse {
  id: number
  title: string
}

export interface MentorLearner {
  id: number
  name: string
  email: string
  audience: LearnerAudience
  accountStatus: LearnerAccountStatus
  courses: MentorLearnerCourse[]
}

export interface LearnerAssignmentReport {
  id: number
  title: string
  kind: 'task' | 'quiz' | 'exam'
  dueAt: string | null
  submittedAt: string | null
  score: number | null
  status: LearnerAssignmentStatus
}

export interface LearnerAttendanceRow {
  sessionId: number
  title: string
  startsAt: string | null
  status: 'hadir' | 'izin' | 'sakit' | 'alpa' | null
  statusLabel: string
  note: string | null
}

export interface LearnerAttendanceSummary {
  total: number
  hadir: number
  izin: number
  sakit: number
  alpa: number
  belum: number
  marked: number
  percent: number | null
}

export interface LearnerCourseReport extends MentorLearnerCourse {
  assignments: LearnerAssignmentReport[]
  progress: LearnerCourseProgress
  attendance: LearnerAttendanceRow[]
  attendanceSummary: LearnerAttendanceSummary
}

export interface LearnerModuleProgress {
  id: number
  title: string
  itemsDone: number
  itemsTotal: number
  percent: number
}

export interface LearnerCourseProgress {
  itemsDone: number
  itemsTotal: number
  percent: number
  modules: LearnerModuleProgress[]
}

export interface MentorLearnerProfile {
  learner: MentorLearner
  courses: LearnerCourseReport[]
}

interface ApiEnrollment {
  id: number
  user: {
    id: number
    name: string
    email: string
    status: LearnerAccountStatus
    deleted: boolean
  } | null
}

interface ApiAssignment {
  id: number
  course_id: number
  course_module_id: number | null
  title: string
  kind: 'task' | 'quiz' | 'exam'
  status: string
  is_active: boolean
  due_at: string | null
  allow_late: boolean
}

interface ApiSubmission {
  id: number
  submitted_at: string
  status: 'submitted' | 'graded'
  score: number | null
  user: { id: number; name: string } | null
}

interface ApiLearnerProgress {
  items_done: number
  items_total: number
  percent: number
  modules: {
    id: number
    title: string
    items_done: number
    items_total: number
    percent: number
  }[]
  attendance?: {
    session_id: number
    title: string
    starts_at: string | null
    status: string | null
    status_label: string
    note: string | null
  }[]
  attendance_summary?: LearnerAttendanceSummary
}

const EMPTY_ATTENDANCE_SUMMARY: LearnerAttendanceSummary = {
  total: 0, hadir: 0, izin: 0, sakit: 0, alpa: 0, belum: 0, marked: 0, percent: null,
}

async function fetchAllPages<T>(
  path: string,
  params: Record<string, string | number | boolean> = {},
): Promise<T[]> {
  const firstPage = (await api.get<Paginated<T>>(path, { params: { ...params, per_page: 100 } })).data
  const rows = [...firstPage.data]

  for (let page = 2; page <= firstPage.meta.last_page; page += 1) {
    const response = await api.get<Paginated<T>>(path, { params: { ...params, per_page: 100, page } })
    rows.push(...response.data.data)
  }

  return rows
}

function audienceForCourse(course: Course): LearnerAudience {
  return course.type === 'academic' ? 'Siswa' : 'Karyawan'
}

async function fetchMentorDirectory(): Promise<{ learners: MentorLearner[]; courses: Course[] }> {
  const courses = await fetchAllPages<Course>('/courses')
  const enrollmentPages = await Promise.all(courses.map(async (course) => ({
    course,
    enrollments: await fetchAllPages<ApiEnrollment>(`/courses/${course.id}/enrollments`),
  })))
  const byLearner = new Map<number, MentorLearner>()

  for (const { course, enrollments } of enrollmentPages) {
    for (const enrollment of enrollments) {
      const user = enrollment.user
      if (!user || user.deleted) continue

      const learner = byLearner.get(user.id) ?? {
        id: user.id,
        name: user.name,
        email: user.email,
        audience: audienceForCourse(course),
        accountStatus: user.status,
        courses: [],
      }

      if (!learner.courses.some((item) => item.id === course.id)) {
        learner.courses.push({ id: course.id, title: course.title })
      }
      byLearner.set(user.id, learner)
    }
  }

  return {
    courses,
    learners: [...byLearner.values()].sort((a, b) => a.name.localeCompare(b.name, 'id-ID')),
  }
}

export async function fetchMentorLearners(): Promise<{ learners: MentorLearner[]; courses: Course[] }> {
  return fetchMentorDirectory()
}

export async function fetchMentorLearnerProfile(userId: number): Promise<MentorLearnerProfile | null> {
  const directory = await fetchMentorDirectory()
  const learner = directory.learners.find((item) => item.id === userId)
  if (!learner) return null

  const courses = await Promise.all(learner.courses.map(async (course) => {
    const [assignments, progressResponse] = await Promise.all([
      fetchAllPages<ApiAssignment>('/assignments', {
        course_id: course.id,
        status: 'approved',
        active: true,
      }),
      api.get<{ data: ApiLearnerProgress }>(`/courses/${course.id}/enrollments/${userId}/progress`),
    ])

    const reports = await Promise.all(assignments
      .filter((assignment) => assignment.course_module_id !== null)
      .map(async (assignment) => {
        const submissions = await fetchAllPages<ApiSubmission>(`/assignments/${assignment.id}/submissions`)
        const submission = submissions.find((item) => item.user?.id === userId)
        const isLate = Boolean(
          submission
          && assignment.allow_late
          && assignment.due_at
          && new Date(submission.submitted_at).getTime() > new Date(assignment.due_at).getTime(),
        )

        return {
          id: assignment.id,
          title: assignment.title,
          kind: assignment.kind,
          dueAt: assignment.due_at,
          submittedAt: submission?.submitted_at ?? null,
          score: submission?.score ?? null,
          status: isLate
            ? 'late'
            : submission?.status === 'graded'
              ? 'completed'
              : submission
                ? 'pending_review'
                : 'not_started',
        } satisfies LearnerAssignmentReport
      }))

    return {
      ...course,
      assignments: reports,
      attendance: (progressResponse.data.data.attendance ?? []).map((row) => ({
        sessionId: row.session_id,
        title: row.title,
        startsAt: row.starts_at,
        status: (row.status ?? null) as LearnerAttendanceRow['status'],
        statusLabel: row.status_label,
        note: row.note,
      })),
      attendanceSummary: progressResponse.data.data.attendance_summary ?? EMPTY_ATTENDANCE_SUMMARY,
      progress: {
        itemsDone: progressResponse.data.data.items_done,
        itemsTotal: progressResponse.data.data.items_total,
        percent: progressResponse.data.data.percent,
        modules: progressResponse.data.data.modules.map((module) => ({
          id: module.id,
          title: module.title,
          itemsDone: module.items_done,
          itemsTotal: module.items_total,
          percent: module.percent,
        })),
      },
    }
  }))

  return { learner, courses }
}

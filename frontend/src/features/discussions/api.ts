import { api } from '../../lib/api'
import type { Paginated } from '../../types'

export interface DiscussionAuthor {
  id: number
  name: string
  role: string
  initials: string
  avatar_url?: string | null
  avatar_system?: string | null
}

export interface DiscussionReply {
  id: number
  discussion_id: number
  parent_reply_id: number | null
  body: string
  author: DiscussionAuthor | null
  is_own: boolean
  can_update: boolean
  can_delete: boolean
  likes_count: number
  is_liked: boolean
  created_at: string | null
  updated_at: string | null
}

export interface Discussion {
  id: number
  course_id: number
  title: string
  body: string
  author: DiscussionAuthor | null
  views: number
  replies_count: number | null
  replies?: DiscussionReply[]
  is_own: boolean
  can_update: boolean
  can_delete: boolean
  likes_count: number
  is_liked: boolean
  created_at: string | null
  updated_at: string | null
}

/** Forum kursus: satu daftar topik per kursus, dengan balasan pada detailnya. */
export async function listDiscussionPage(courseId: number): Promise<{ discussions: Discussion[]; total: number }> {
  const response = await api.get<Paginated<Discussion>>(`/courses/${courseId}/discussions`, {
    params: { per_page: 50 },
  })

  return {
    discussions: response.data.data,
    total: response.data.meta.total,
  }
}

export async function listDiscussions(courseId: number): Promise<Discussion[]> {
  return (await listDiscussionPage(courseId)).discussions
}

export async function fetchDiscussion(id: number): Promise<Discussion> {
  return (await api.get<{ data: Discussion }>(`/discussions/${id}`)).data.data
}

export async function createDiscussion(
  courseId: number,
  input: { title: string; body: string },
): Promise<Discussion> {
  return (await api.post<{ data: Discussion }>(`/courses/${courseId}/discussions`, input)).data.data
}

export async function updateDiscussion(
  id: number,
  input: { title: string; body: string },
): Promise<Discussion> {
  return (await api.patch<{ data: Discussion }>(`/discussions/${id}`, input)).data.data
}

export async function deleteDiscussion(id: number): Promise<void> {
  await api.delete(`/discussions/${id}`)
}

export async function likeDiscussion(id: number): Promise<void> {
  await api.put(`/discussions/${id}/like`)
}

export async function unlikeDiscussion(id: number): Promise<void> {
  await api.delete(`/discussions/${id}/like`)
}

export async function createReply(
  discussionId: number,
  body: string,
  parentReplyId?: number,
): Promise<DiscussionReply> {
  return (
    await api.post<{ data: DiscussionReply }>(`/discussions/${discussionId}/replies`, {
      body,
      ...(parentReplyId ? { parent_reply_id: parentReplyId } : {}),
    })
  ).data.data
}

export async function likeReply(id: number): Promise<void> {
  await api.put(`/discussion-replies/${id}/like`)
}

export async function unlikeReply(id: number): Promise<void> {
  await api.delete(`/discussion-replies/${id}/like`)
}

export async function updateReply(id: number, body: string): Promise<DiscussionReply> {
  return (await api.patch<{ data: DiscussionReply }>(`/discussion-replies/${id}`, { body })).data.data
}

export async function deleteReply(id: number): Promise<void> {
  await api.delete(`/discussion-replies/${id}`)
}

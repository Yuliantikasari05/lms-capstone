import { MessageCircle, MessageSquare, Pencil, Send, ThumbsUp, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { ProfileAvatar } from '../../components/ProfileAvatar'
import { Button } from '../../components/ui/Button'
import { Field, inputClass } from '../../components/ui/Field'
import { Modal } from '../../components/ui/Modal'
import { EmptyState, Spinner } from '../../components/ui/States'
import { toApiError } from '../../lib/api'
import { avatarSource } from '../profile/profileApi'
import { useApiData } from '../../lib/useApiData'
import {
  createDiscussion,
  createReply,
  deleteDiscussion,
  deleteReply,
  fetchDiscussion,
  likeDiscussion,
  likeReply,
  listDiscussions,
  updateDiscussion,
  updateReply,
  unlikeDiscussion,
  unlikeReply,
  type Discussion,
  type DiscussionReply,
} from './api'

/**
 * Forum diskusi kursus untuk semua peran (Siswa, Karyawan, Mentor, Lembaga, Admin).
 * Server menentukan siapa yang boleh mengubah/menghapus lewat can_update/can_delete.
 */
export function CourseDiscussions({
  courseId,
  initialDiscussionId,
}: {
  courseId: number
  initialDiscussionId?: number
}) {
  const discussions = useApiData(() => listDiscussions(courseId), [courseId])
  const [createOpen, setCreateOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [body, setBody] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  const items = discussions.data ?? []

  async function submitDiscussion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const nextTitle = title.trim()
    const nextBody = body.trim()
    if (!nextTitle || !nextBody || busy) return

    setBusy(true)
    try {
      await createDiscussion(courseId, { title: nextTitle, body: nextBody })
      setTitle('')
      setBody('')
      setCreateOpen(false)
      setNotice('Diskusi berhasil dibuat.')
      discussions.reload()
    } catch (error) {
      setNotice(toApiError(error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
      {notice && (
        <div role="status" className="mb-4 flex items-center justify-between gap-3 rounded-lg bg-blue-50 px-3 py-2 text-sm text-blue-800">
          <span>{notice}</span>
          <button type="button" className="font-semibold hover:underline" onClick={() => setNotice('')}>
            Tutup
          </button>
        </div>
      )}

      <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
            <MessageSquare className="h-5 w-5 text-brand-600" aria-hidden /> Forum Diskusi
          </h2>
          <p className="mt-1 text-sm text-slate-500">Tanyakan materi atau balas diskusi peserta lain di kelas ini.</p>
        </div>
        <Button
          onClick={() => setCreateOpen(true)}
          icon={<MessageSquare className="h-4 w-4" aria-hidden />}
          className="px-3 py-2 text-sm"
        >
          Mulai Diskusi
        </Button>
      </header>

      {discussions.loading && !discussions.data ? (
        <Spinner label="Memuat diskusi…" />
      ) : items.length === 0 ? (
        <EmptyState title="Belum ada diskusi" description="Jadilah yang pertama membuka pertanyaan di forum kelas ini." />
      ) : (
        <ul className="space-y-3">
          {items.map((discussion) => (
            <ThreadCard
              key={discussion.id}
              discussion={discussion}
              defaultOpen={discussion.id === initialDiscussionId}
              onChanged={discussions.reload}
            />
          ))}
        </ul>
      )}

      {discussions.error && (
        <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {discussions.error.message}
        </p>
      )}

      <Modal
        open={createOpen}
        title="Mulai Diskusi Baru"
        description="Ajukan pertanyaan atau mulai percakapan dengan peserta kursus."
        onClose={() => setCreateOpen(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setCreateOpen(false)}>
              Batal
            </Button>
            <Button
              type="submit"
              form="new-discussion-form"
              disabled={busy}
              icon={<Send className="h-4 w-4" aria-hidden />}
            >
              Publikasikan
            </Button>
          </>
        }
      >
        <form id="new-discussion-form" className="space-y-4" onSubmit={submitDiscussion}>
          <Field id="discussion-title" label="Judul diskusi">
            <input
              id="discussion-title"
              className={inputClass()}
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="Contoh: Pertanyaan seputar materi"
              maxLength={150}
              required
              data-autofocus
            />
          </Field>
          <Field id="discussion-body" label="Pesan">
            <textarea
              id="discussion-body"
              className={`${inputClass()} min-h-28 resize-y`}
              value={body}
              onChange={(event) => setBody(event.target.value)}
              placeholder="Tulis detail diskusi Anda..."
              maxLength={5000}
              required
            />
          </Field>
        </form>
      </Modal>
    </section>
  )
}

type DiscussionReplyNode = DiscussionReply & { children: DiscussionReplyNode[] }

function buildReplyTree(replies: DiscussionReply[]): DiscussionReplyNode[] {
  const nodes = new Map<number, DiscussionReplyNode>()
  for (const reply of replies) nodes.set(reply.id, { ...reply, children: [] })

  const roots: DiscussionReplyNode[] = []
  for (const reply of nodes.values()) {
    const parent = reply.parent_reply_id === null ? undefined : nodes.get(reply.parent_reply_id)
    if (parent) parent.children.push(reply)
    else roots.push(reply)
  }

  return roots
}

function DiscussionReplyItem({
  reply,
  depth,
  busy,
  onAction,
  onReply,
}: {
  reply: DiscussionReplyNode
  depth: number
  busy: boolean
  onAction: (action: () => Promise<unknown>, success: string) => Promise<boolean>
  onReply: (parentReplyId: number, body: string) => Promise<boolean>
}) {
  const [editing, setEditing] = useState(false)
  const [editBody, setEditBody] = useState(reply.body)
  const [replying, setReplying] = useState(false)
  const [replyBody, setReplyBody] = useState('')

  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const body = editBody.trim()
    if (!body) return
    const saved = await onAction(() => updateReply(reply.id, body), 'Balasan diperbarui.')
    if (saved) setEditing(false)
  }

  async function submitReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const body = replyBody.trim()
    if (!body) return
    const sent = await onReply(reply.id, body)
    if (sent) {
      setReplyBody('')
      setReplying(false)
    }
  }

  return (
    <li
      className="rounded-lg bg-slate-50 p-3"
      style={{ marginLeft: `${Math.min(depth, 5) * 12}px` }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-xs font-medium text-slate-700">
          {reply.author && <ProfileAvatar name={reply.author.name} avatar={avatarSource(reply.author)} className="h-6 w-6 text-[10px]" />}
          {reply.author?.name ?? 'Pengguna dihapus'}
          {reply.author?.role ? ` · ${reply.author.role}` : ''}
        </p>
        <span className="text-[11px] text-slate-500">{formatTime(reply.created_at)}</span>
      </div>

      {editing ? (
        <form className="mt-2 space-y-2" onSubmit={saveEdit}>
          <textarea
            aria-label="Isi balasan"
            className={`${inputClass()} min-h-20 resize-y`}
            value={editBody}
            onChange={(event) => setEditBody(event.target.value)}
            maxLength={5000}
            required
          />
          <div className="flex gap-2">
            <Button type="submit" disabled={busy} className="px-3 py-1.5 text-xs">
              Simpan
            </Button>
            <Button variant="secondary" onClick={() => setEditing(false)} className="px-3 py-1.5 text-xs">
              Batal
            </Button>
          </div>
        </form>
      ) : (
        <p className="mt-1 whitespace-pre-line text-sm leading-5 text-slate-700">{reply.body}</p>
      )}

      {!editing && (
        <>
          <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
            <button
              type="button"
              aria-pressed={reply.is_liked}
              disabled={busy}
              onClick={() => void onAction(
                () => reply.is_liked ? unlikeReply(reply.id) : likeReply(reply.id),
                reply.is_liked ? 'Suka balasan dihapus.' : 'Balasan disukai.',
              )}
              className={`inline-flex items-center gap-1 ${reply.is_liked ? 'font-semibold text-brand-700' : 'text-slate-500 hover:text-brand-700'} disabled:opacity-50`}
            >
              <ThumbsUp className={`h-3.5 w-3.5 ${reply.is_liked ? 'fill-current' : ''}`} aria-hidden />
              {reply.likes_count} Suka
            </button>
            <button
              type="button"
              onClick={() => setReplying((current) => !current)}
              className="inline-flex items-center gap-1 text-slate-500 hover:text-brand-700"
            >
              <MessageCircle className="h-3.5 w-3.5" aria-hidden /> Balas
            </button>
            {reply.can_update && (
              <button
                type="button"
                onClick={() => {
                  setEditBody(reply.body)
                  setEditing(true)
                }}
                className="inline-flex items-center gap-1 font-medium text-brand-700 hover:underline"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden /> Ubah
              </button>
            )}
            {reply.can_delete && (
              <button
                type="button"
                disabled={busy}
                onClick={() => void onAction(() => deleteReply(reply.id), 'Balasan dihapus.')}
                className="inline-flex items-center gap-1 font-medium text-rose-700 hover:underline disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden /> Hapus
              </button>
            )}
            {reply.children.length > 0 && (
              <span className="text-slate-500">{reply.children.length} balasan</span>
            )}
          </div>
          {replying && (
            <form className="mt-2 flex flex-col gap-2 sm:flex-row" onSubmit={submitReply}>
              <label className="sr-only" htmlFor={`reply-to-${reply.id}`}>Balas pesan dari {reply.author?.name ?? 'pengguna'}</label>
              <input
                id={`reply-to-${reply.id}`}
                className={inputClass()}
                value={replyBody}
                onChange={(event) => setReplyBody(event.target.value)}
                placeholder="Tulis balasan…"
                maxLength={5000}
              />
              <Button
                type="submit"
                disabled={busy || !replyBody.trim()}
                icon={<Send className="h-4 w-4" aria-hidden />}
                className="px-4 py-2 text-sm"
              >
                Balas
              </Button>
            </form>
          )}
        </>
      )}

      {reply.children.length > 0 && (
        <ol className="mt-3 space-y-2 border-l border-slate-200 pl-3">
          {reply.children.map((child) => (
            <DiscussionReplyItem
              key={child.id}
              reply={child}
              depth={depth + 1}
              busy={busy}
              onAction={onAction}
              onReply={onReply}
            />
          ))}
        </ol>
      )}
    </li>
  )
}

function ThreadCard({
  discussion,
  defaultOpen,
  onChanged,
}: {
  discussion: Discussion
  defaultOpen: boolean
  onChanged: () => void
}) {
  const [open, setOpen] = useState(defaultOpen)
  const [editing, setEditing] = useState(false)
  const [editTitle, setEditTitle] = useState(discussion.title)
  const [editBody, setEditBody] = useState(discussion.body)
  const [replyText, setReplyText] = useState('')
  const [deleting, setDeleting] = useState(false)
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)

  // Detail baru diambil saat topik dibuka (sekaligus menambah penghitung dilihat).
  const detail = useApiData(
    () => (open ? fetchDiscussion(discussion.id) : Promise.resolve<Discussion | null>(null)),
    [open, discussion.id],
  )
  const thread = detail.data ?? discussion
  const replies = thread.replies ?? []
  const replyTree = buildReplyTree(replies)

  async function run(action: () => Promise<unknown>, success: string) {
    setBusy(true)
    setNotice('')
    try {
      await action()
      setNotice(success)
      detail.reload()
      onChanged()
      return true
    } catch (error) {
      setNotice(toApiError(error).message)
      return false
    } finally {
      setBusy(false)
    }
  }

  async function saveEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!editTitle.trim() || !editBody.trim()) return
    const saved = await run(
      () => updateDiscussion(discussion.id, { title: editTitle.trim(), body: editBody.trim() }),
      'Diskusi berhasil diperbarui.',
    )
    if (saved) setEditing(false)
  }

  async function submitReply(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const text = replyText.trim()
    if (!text) return
    const saved = await run(() => createReply(discussion.id, text), 'Balasan terkirim.')
    if (saved) setReplyText('')
  }

  async function submitNestedReply(parentReplyId: number, body: string) {
    return run(
      () => createReply(discussion.id, body, parentReplyId),
      'Balasan terkirim.',
    )
  }

  async function removeThread() {
    setBusy(true)
    try {
      await deleteDiscussion(discussion.id)
      setDeleting(false)
      onChanged()
    } catch (error) {
      setNotice(toApiError(error).message)
      setDeleting(false)
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="rounded-xl border border-slate-200 bg-white p-4 sm:p-5">
      <div className="flex items-start gap-3">
        {thread.author && (thread.author.avatar_url || thread.author.avatar_system) ? (
          <ProfileAvatar name={thread.author.name} avatar={avatarSource(thread.author)} className="h-9 w-9 text-xs" />
        ) : (
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-slate-200 to-blue-100 text-xs font-bold text-slate-700">
            {thread.author?.initials ?? '?'}
          </span>
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <button
              type="button"
              onClick={() => setOpen((current) => !current)}
              aria-expanded={open}
              className="text-left text-sm font-bold text-slate-900 hover:text-brand-700"
            >
              {thread.title}
            </button>
            <span className="text-[11px] text-slate-500">{formatTime(thread.created_at)}</span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            {thread.author?.name ?? 'Pengguna dihapus'}
            {thread.author?.role ? ` · ${thread.author.role}` : ''}
          </p>

          {editing ? (
            <form className="mt-3 space-y-2" onSubmit={saveEdit}>
              <input
                aria-label="Judul diskusi"
                className={inputClass()}
                value={editTitle}
                onChange={(event) => setEditTitle(event.target.value)}
                maxLength={150}
                required
              />
              <textarea
                aria-label="Isi diskusi"
                className={`${inputClass()} min-h-24 resize-y`}
                value={editBody}
                onChange={(event) => setEditBody(event.target.value)}
                maxLength={5000}
                required
              />
              <div className="flex gap-2">
                <Button type="submit" disabled={busy} className="px-3 py-1.5 text-xs">
                  Simpan
                </Button>
                <Button variant="secondary" onClick={() => setEditing(false)} className="px-3 py-1.5 text-xs">
                  Batal
                </Button>
              </div>
            </form>
          ) : (
            <p className="mt-3 whitespace-pre-line text-sm leading-6 text-slate-700">{thread.body}</p>
          )}

          <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500">
            <button
              type="button"
              onClick={() => setOpen((current) => !current)}
              className="inline-flex items-center gap-1 hover:text-brand-700"
            >
              <MessageCircle className="h-3.5 w-3.5" aria-hidden /> {thread.replies_count ?? replies.length} Balasan
            </button>
            <button
              type="button"
              aria-pressed={thread.is_liked}
              disabled={busy}
              onClick={() => void run(
                () => thread.is_liked ? unlikeDiscussion(thread.id) : likeDiscussion(thread.id),
                thread.is_liked ? 'Suka dihapus.' : 'Diskusi disukai.',
              )}
              className={`inline-flex items-center gap-1 ${thread.is_liked ? 'font-semibold text-brand-700' : 'hover:text-brand-700'} disabled:opacity-50`}
            >
              <ThumbsUp className={`h-3.5 w-3.5 ${thread.is_liked ? 'fill-current' : ''}`} aria-hidden />
              {thread.likes_count} Suka
            </button>
            <span>{thread.views} Dilihat</span>
            {thread.can_update && !editing && (
              <button
                type="button"
                onClick={() => {
                  setEditTitle(thread.title)
                  setEditBody(thread.body)
                  setEditing(true)
                }}
                className="inline-flex items-center gap-1 hover:text-brand-700"
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden /> Ubah
              </button>
            )}
            {thread.can_delete && (
              <button
                type="button"
                onClick={() => setDeleting(true)}
                className="inline-flex items-center gap-1 text-rose-700 hover:underline"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden /> Hapus
              </button>
            )}
          </div>

          {notice && (
            <p role="status" className="mt-3 rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-800">
              {notice}
            </p>
          )}

          {open && (
            <div className="mt-4 space-y-3 border-t border-slate-100 pt-4">
              {detail.loading && !detail.data ? (
                <Spinner label="Memuat balasan…" />
              ) : replies.length === 0 ? (
                <p className="text-xs text-slate-500">Belum ada balasan.</p>
              ) : (
                <ol className="space-y-2">
                  {replyTree.map((reply) => (
                    <DiscussionReplyItem
                      key={reply.id}
                      reply={reply}
                      depth={0}
                      busy={busy}
                      onAction={run}
                      onReply={submitNestedReply}
                    />
                  ))}
                </ol>
              )}

              <form className="flex flex-col gap-2 sm:flex-row" onSubmit={submitReply}>
                <label className="sr-only" htmlFor={`reply-${discussion.id}`}>
                  Balas diskusi {thread.title}
                </label>
                <input
                  id={`reply-${discussion.id}`}
                  className={inputClass()}
                  value={replyText}
                  onChange={(event) => setReplyText(event.target.value)}
                  placeholder="Tulis balasan…"
                  maxLength={5000}
                />
                <Button
                  type="submit"
                  disabled={busy || !replyText.trim()}
                  icon={<Send className="h-4 w-4" aria-hidden />}
                  className="px-4 py-2 text-sm"
                >
                  Balas
                </Button>
              </form>
            </div>
          )}
        </div>
      </div>

      <Modal
        open={deleting}
        title="Hapus diskusi?"
        description={`"${thread.title}" beserta seluruh balasannya akan dihapus.`}
        onClose={() => setDeleting(false)}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleting(false)}>
              Batal
            </Button>
            <Button
              variant="danger"
              disabled={busy}
              icon={<Trash2 className="h-4 w-4" aria-hidden />}
              onClick={removeThread}
            >
              Hapus
            </Button>
          </>
        }
      >
        <p className="text-sm text-slate-600">Tindakan ini tidak dapat dibatalkan.</p>
      </Modal>
    </li>
  )
}

function formatTime(iso: string | null): string {
  if (!iso) return ''

  return new Intl.DateTimeFormat('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso))
}

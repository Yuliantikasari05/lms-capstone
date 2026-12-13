<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Resources\CourseDiscussionReplyResource;
use App\Models\Course;
use App\Models\CourseDiscussion;
use App\Models\CourseDiscussionReply;
use App\Models\Role;
use App\Models\User;
use App\Notifications\LearningNotification;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Gate;
use Illuminate\Validation\Rule;

/** Balasan diskusi kursus. Semua pembaca boleh membalas; Mentor hanya mengelola balasannya sendiri. */
class CourseDiscussionReplyController extends Controller
{
    public function store(Request $request, CourseDiscussion $discussion): JsonResponse
    {
        Gate::authorize('viewContent', $discussion->course);

        $data = $this->validated($request, $discussion);

        $reply = new CourseDiscussionReply(['body' => $data['body']]);
        $reply->course_discussion_id = $discussion->id;
        $reply->user_id = $request->user()->id;
        $reply->parent_reply_id = $data['parent_reply_id'] ?? null;
        $reply->save();

        $parentReply = $reply->parent_reply_id === null ? null : $discussion->replies()->findOrFail($reply->parent_reply_id);
        $this->notifyReplyRecipient($discussion, $request->user(), $parentReply);

        return (new CourseDiscussionReplyResource($this->withUserMetrics($reply->load('author.roles'), $request->user())))
            ->additional(['message' => 'Balasan berhasil dikirim.'])
            ->response()
            ->setStatusCode(201);
    }

    public function update(Request $request, CourseDiscussionReply $reply): CourseDiscussionReplyResource
    {
        Gate::authorize('update', $reply);

        $reply->fill($this->validated($request))->save();

        return new CourseDiscussionReplyResource($this->withUserMetrics($reply->load('author.roles'), $request->user()));
    }

    public function destroy(CourseDiscussionReply $reply): JsonResponse
    {
        Gate::authorize('delete', $reply);

        $reply->delete();

        return response()->json(['message' => 'Balasan berhasil dihapus.']);
    }

    public function like(Request $request, CourseDiscussionReply $reply): CourseDiscussionReplyResource
    {
        Gate::authorize('viewContent', $reply->discussion->course);
        $reply->likes()->syncWithoutDetaching([$request->user()->id]);

        return new CourseDiscussionReplyResource($this->withUserMetrics($reply->load('author.roles'), $request->user()));
    }

    public function unlike(Request $request, CourseDiscussionReply $reply): CourseDiscussionReplyResource
    {
        Gate::authorize('viewContent', $reply->discussion->course);
        $reply->likes()->detach($request->user()->id);

        return new CourseDiscussionReplyResource($this->withUserMetrics($reply->load('author.roles'), $request->user()));
    }

    /** Beri tahu penulis topik atau balasan induk tentang balasan baru. */
    private function notifyReplyRecipient(
        CourseDiscussion $discussion,
        User $actor,
        ?CourseDiscussionReply $parentReply,
    ): void
    {
        if ($parentReply !== null) {
            $parentReply->loadMissing('author');
            $author = $parentReply->author;
        } else {
            $discussion->loadMissing('author');
            $author = $discussion->author;
        }

        if ($author === null || $author->is($actor) || $author->trashed() || ! $author->isActive()) {
            return;
        }

        $discussion->loadMissing('course');
        $course = $discussion->course;

        $author->notify(new LearningNotification(
            LearningNotification::CATEGORY_DISCUSSION,
            $parentReply === null ? 'Balasan baru: '.$discussion->title : 'Balasan untuk pesan Anda: '.$discussion->title,
            $parentReply === null
                ? $actor->name.' membalas diskusi Anda di '.$course->title.'.'
                : $actor->name.' membalas pesan Anda di '.$course->title.'.',
            $actor->name,
            $actor->roles->first()?->name ?? 'Peserta',
            'Lihat diskusi',
            $this->discussionHref($author, $course),
        ));
    }

    /** Halaman forum yang tersedia untuk role penerima (setiap role punya ruang sendiri). */
    private function discussionHref(User $user, Course $course): string
    {
        if ($user->hasRole(Role::LEMBAGA)) {
            return '/lembaga/modules/'.$course->id.'/sessions';
        }

        if ($user->hasRole(Role::MENTOR)) {
            return '/mentor/courses/'.$course->id;
        }

        if ($user->hasRole(Role::SISWA)) {
            return '/siswa/materials/'.$course->id;
        }

        if ($user->hasRole(Role::KARYAWAN)) {
            return '/karyawan/trainings/'.$course->id.'?tab=diskusi';
        }

        return '/admin/courses/'.$course->id;
    }

    private function withUserMetrics(CourseDiscussionReply $reply, User $user): CourseDiscussionReply
    {
        $reply->loadCount('likes');
        $reply->setAttribute('is_liked', $reply->likes()->where('users.id', $user->id)->exists());

        return $reply;
    }

    /** @return array{body: string, parent_reply_id?: int|null} */
    private function validated(Request $request, ?CourseDiscussion $discussion = null): array
    {
        $rules = [
            'body' => ['required', 'string', 'max:5000'],
        ];
        if ($discussion !== null) {
            $rules['parent_reply_id'] = [
                'nullable',
                'integer',
                Rule::exists('course_discussion_replies', 'id')
                    ->where('course_discussion_id', $discussion->id),
            ];
        }

        return $request->validate($rules, [
            'body.required' => 'Isi balasan wajib diisi.',
            'body.max' => 'Isi balasan maksimal 5000 karakter.',
            'parent_reply_id.exists' => 'Balasan induk tidak ditemukan pada diskusi ini.',
        ]);
    }
}

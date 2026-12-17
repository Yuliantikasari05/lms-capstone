<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Resources\CourseDiscussionResource;
use App\Models\AuditLog;
use App\Models\Course;
use App\Models\CourseDiscussion;
use App\Models\User;
use App\Support\Notifications\CourseActivityNotifier;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;

/**
 * Forum diskusi kursus. Pengguna yang boleh melihat isi kursus dapat membaca, membalas,
 * dan menyukai; penulis mengelola tulisannya sendiri.
 */
class CourseDiscussionController extends Controller
{
    public function index(Request $request, Course $course)
    {
        Gate::authorize('viewContent', $course);

        $discussions = $course->discussions()
            ->with('author.roles')
            ->withCount(['replies', 'likes'])
            ->withExists(['likes as is_liked' => fn (Builder $query) => $query->where('users.id', $request->user()->id)])
            ->latest('id')
            ->paginate(min(50, max(1, $request->integer('per_page', 20))));

        return CourseDiscussionResource::collection($discussions);
    }

    public function show(Request $request, CourseDiscussion $discussion): CourseDiscussionResource
    {
        Gate::authorize('viewContent', $discussion->course);

        $discussion->increment('views');
        $this->loadRepliesWithUserMetrics($discussion, $request->user());

        return new CourseDiscussionResource(
            $this->withUserMetrics($discussion->load('author.roles'), $request->user()),
        );
    }

    public function store(Request $request, Course $course): JsonResponse
    {
        Gate::authorize('viewContent', $course);

        $data = $this->validated($request);

        $discussion = DB::transaction(function () use ($data, $course, $request) {
            $discussion = new CourseDiscussion($data);
            $discussion->course_id = $course->id;
            $discussion->user_id = $request->user()->id;
            $discussion->save();

            AuditLog::record('discussion.created', $discussion, ['course_id' => $course->id], $request);

            return $discussion;
        });

        app(CourseActivityNotifier::class)->discussionCreated($discussion, $request->user());

        return (new CourseDiscussionResource($this->withUserMetrics($discussion->load('author.roles'), $request->user())))
            ->additional(['message' => 'Diskusi berhasil dibuat.'])
            ->response()
            ->setStatusCode(201);
    }

    public function like(Request $request, CourseDiscussion $discussion): CourseDiscussionResource
    {
        Gate::authorize('viewContent', $discussion->course);
        $changes = $discussion->likes()->syncWithoutDetaching([$request->user()->id]);

        if ($changes['attached'] !== []) {
            app(CourseActivityNotifier::class)->discussionLiked($discussion, $request->user());
        }

        return new CourseDiscussionResource($this->withUserMetrics($discussion->load('author.roles'), $request->user()));
    }

    public function unlike(Request $request, CourseDiscussion $discussion): CourseDiscussionResource
    {
        Gate::authorize('viewContent', $discussion->course);
        $discussion->likes()->detach($request->user()->id);

        return new CourseDiscussionResource($this->withUserMetrics($discussion->load('author.roles'), $request->user()));
    }

    private function withUserMetrics(CourseDiscussion $discussion, User $user): CourseDiscussion
    {
        $discussion->loadCount(['replies', 'likes']);
        $discussion->setAttribute(
            'is_liked',
            $discussion->likes()->where('users.id', $user->id)->exists(),
        );

        return $discussion;
    }

    private function loadRepliesWithUserMetrics(CourseDiscussion $discussion, User $user): void
    {
        $replies = $discussion->replies()
            ->with('author.roles')
            ->withCount('likes')
            ->withExists(['likes as is_liked' => fn (Builder $query) => $query->where('users.id', $user->id)])
            ->get();

        $discussion->setRelation('replies', $replies);
    }

    public function update(Request $request, CourseDiscussion $discussion): CourseDiscussionResource
    {
        Gate::authorize('update', $discussion);

        $discussion->fill($this->validated($request))->save();

        AuditLog::record('discussion.updated', $discussion, ['course_id' => $discussion->course_id], $request);

        return new CourseDiscussionResource($this->withUserMetrics($discussion->load('author.roles'), $request->user()));
    }

    public function destroy(Request $request, CourseDiscussion $discussion): JsonResponse
    {
        Gate::authorize('delete', $discussion);

        DB::transaction(function () use ($discussion, $request) {
            $discussion->delete();
            AuditLog::record('discussion.deleted', $discussion, ['course_id' => $discussion->course_id], $request);
        });

        return response()->json(['message' => 'Diskusi berhasil dihapus.']);
    }

    /** @return array{title: string, body: string} */
    private function validated(Request $request): array
    {
        return $request->validate([
            'title' => ['required', 'string', 'max:150'],
            'body' => ['required', 'string', 'max:5000'],
        ], [
            'title.required' => 'Judul diskusi wajib diisi.',
            'title.max' => 'Judul diskusi maksimal 150 karakter.',
            'body.required' => 'Isi diskusi wajib diisi.',
            'body.max' => 'Isi diskusi maksimal 5000 karakter.',
        ]);
    }
}

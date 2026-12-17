<?php

namespace App\Support\Notifications;

use App\Models\Assignment;
use App\Models\Course;
use App\Models\CourseDiscussion;
use App\Models\CourseDiscussionReply;
use App\Models\CourseModule;
use App\Models\Material;
use App\Models\User;
use App\Notifications\LearningNotification;
use Illuminate\Support\Collection;
use Illuminate\Support\Facades\Cache;

/**
 * Notifikasi aktivitas kursus untuk orang-orang di kursus itu: diskusi baru, modul/materi baru,
 * dan tugas yang baru tersedia; serta like pada topik/balasan diskusi untuk penulisnya.
 *
 * Penerima: peserta dengan pendaftaran aktif (Siswa/Karyawan), ditambah Mentor pengampu dan Lembaga
 * pemilik program untuk diskusi. Aktor tidak pernah menerima notifikasinya sendiri, dan kursus yang
 * belum aktif (draf/nonaktif) tidak mengirim apa pun karena isinya belum bisa dibuka peserta.
 * Tautan disesuaikan dengan role tiap penerima (lihat CourseLinks).
 */
final class CourseActivityNotifier
{
    public function discussionCreated(CourseDiscussion $discussion, User $actor): void
    {
        $course = $discussion->course;
        if (! $this->isLive($course)) {
            return;
        }

        $recipients = $this->participants($course, $actor)
            ->push(NotificationRecipients::courseMentor($course, 'courses.view', $actor))
            ->push(NotificationRecipients::institutionOwner($course, 'courses.view', $actor))
            ->filter()
            ->unique('id');

        $this->send($recipients, fn (User $user) => new LearningNotification(
            LearningNotification::CATEGORY_DISCUSSION,
            'Diskusi baru: '.$discussion->title,
            $actor->name.' memulai diskusi baru di '.$course->title.'.',
            $actor->name,
            $this->roleName($actor, 'Peserta'),
            'Lihat diskusi',
            CourseLinks::forUser($user, $course, CourseLinks::SECTION_DISCUSSION),
        ));
    }

    public function moduleCreated(CourseModule $module, User $actor): void
    {
        $course = $module->course;
        if (! $this->isLive($course)) {
            return;
        }

        $this->send($this->participants($course, $actor), fn (User $user) => new LearningNotification(
            LearningNotification::CATEGORY_MATERIAL,
            'Modul baru: '.$module->title,
            $actor->name.' menambahkan modul baru di '.$course->title.'.',
            $actor->name,
            $this->roleName($actor, 'Mentor'),
            'Lihat modul',
            CourseLinks::forUser($user, $course),
        ));
    }

    public function materialCreated(Material $material, User $actor): void
    {
        $course = $material->module?->course;
        if ($course === null || ! $this->isLive($course)) {
            return;
        }

        $this->send($this->participants($course, $actor), fn (User $user) => new LearningNotification(
            LearningNotification::CATEGORY_MATERIAL,
            'Materi baru: '.$material->title,
            $actor->name.' menambahkan materi baru di '.$course->title.'.',
            $actor->name,
            $this->roleName($actor, 'Mentor'),
            'Buka materi',
            CourseLinks::forUser($user, $course),
        ));
    }

    /**
     * Tugas baru bisa dikerjakan peserta. Panggil hanya saat tugas BERUBAH menjadi tersedia
     * (disetujui dan aktif): dibuat langsung aktif, ujian disetujui Admin, atau diaktifkan kembali.
     */
    public function assignmentAvailable(Assignment $assignment, User $actor): void
    {
        $course = $assignment->course;
        if (! $assignment->isAvailableToParticipants() || ! $this->isLive($course)) {
            return;
        }

        // Hanya peserta yang memang boleh mengerjakan tugas (izin Siswa atau Karyawan).
        $recipients = $this->participants($course, $actor)->filter(
            fn (User $user) => $user->hasPermission('assignments.submit') || $user->hasPermission('karyawan.assignments.submit'),
        );

        $this->send($recipients, fn (User $user) => new LearningNotification(
            LearningNotification::CATEGORY_ASSESSMENT,
            $assignment->kindLabel().' baru: '.$assignment->title,
            $course->title.' punya '.mb_strtolower($assignment->kindLabel()).' baru'
                .($assignment->due_at ? ' dengan tenggat '.$assignment->due_at->timezone(config('app.timezone'))->translatedFormat('d M Y, H:i') : '')
                .'.',
            $actor->name,
            $this->roleName($actor, 'Mentor'),
            'Kerjakan',
            CourseLinks::forUser($user, $course, CourseLinks::SECTION_ASSIGNMENTS),
        ));
    }

    public function discussionLiked(CourseDiscussion $discussion, User $actor): void
    {
        $discussion->loadMissing(['author', 'course']);
        $course = $discussion->course;

        $this->notifyLike(
            $discussion->author,
            $actor,
            $course,
            'discussion:'.$discussion->id,
            'Diskusi Anda disukai: '.$discussion->title,
            $actor->name.' menyukai diskusi Anda di '.$course?->title.'.',
        );
    }

    public function replyLiked(CourseDiscussionReply $reply, User $actor): void
    {
        $reply->loadMissing(['author', 'discussion.course']);
        $course = $reply->discussion?->course;

        $this->notifyLike(
            $reply->author,
            $actor,
            $course,
            'reply:'.$reply->id,
            'Pesan Anda disukai: '.$reply->discussion?->title,
            $actor->name.' menyukai pesan Anda di '.$course?->title.'.',
        );
    }

    /**
     * Satu notifikasi per orang per tulisan: like → batal → like lagi tidak mengirim ulang
     * (ditandai di cache selama 90 hari). Menyukai tulisan sendiri tidak mengirim apa pun.
     */
    private function notifyLike(?User $author, User $actor, ?Course $course, string $target, string $title, string $message): void
    {
        if ($author === null || $course === null || $author->is($actor) || ! $author->isActive()) {
            return;
        }

        if (! Cache::add('notifications:like:'.$target.':'.$actor->id, true, now()->addDays(90))) {
            return;
        }

        $author->notify(new LearningNotification(
            LearningNotification::CATEGORY_LIKE,
            $title,
            $message,
            $actor->name,
            $this->roleName($actor, 'Peserta'),
            'Lihat diskusi',
            CourseLinks::forUser($author, $course, CourseLinks::SECTION_DISCUSSION),
        ));
    }

    private function isLive(?Course $course): bool
    {
        return $course !== null && $course->status === Course::STATUS_ACTIVE;
    }

    /** @return Collection<int,User> Peserta aktif kursus, tanpa aktor. */
    private function participants(Course $course, User $actor): Collection
    {
        return $course->activeEnrollments()->with('user.roles')->get()
            ->pluck('user')
            ->filter(fn (?User $user) => $user !== null && $user->isActive() && ! $user->is($actor))
            ->values()
            ->toBase();
    }

    /** @param  Collection<int,User>  $recipients */
    private function send(Collection $recipients, \Closure $build): void
    {
        foreach ($recipients as $user) {
            $user->notify($build($user));
        }
    }

    private function roleName(User $actor, string $fallback): string
    {
        return $actor->roles->first()?->name ?? $fallback;
    }
}

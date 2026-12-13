<?php

namespace App\Policies;

use App\Models\Course;
use App\Models\Enrollment;
use App\Models\Role;
use App\Models\User;
use Illuminate\Auth\Access\Response;

/**
 * Aturan akses kursus (dua lapis, sesuai docs): permission umum + kepemilikan data.
 *
 * - Admin: semua kursus, KECUALI Program Lembaga yang hanya dibaca (diubah oleh lembaganya; persetujuan XP di tahap 4).
 * - Mentor: hanya kursus yang diampunya (permission diberikan saat halaman Mentor dikerjakan).
 * - Lembaga: hanya program miliknya (tahap 4).
 * - Siswa/Karyawan: akses baca konten untuk kursus yang diikuti, diatur di tahap 2b (belum di sini).
 */
class CoursePolicy
{
    public function viewAny(User $actor): bool
    {
        return $actor->hasPermission('courses.view');
    }

    public function view(User $actor, Course $course): bool
    {
        return $actor->hasPermission('courses.view') && $this->canSee($actor, $course);
    }

    /**
     * Melihat isi kursus (modul, materi, unduh file). Peserta (Siswa/Karyawan) yang terdaftar
     * aktif pada kursus AKTIF boleh membaca isinya, walau tidak punya izin pengelolaan konten.
     */
    public function viewContent(User $actor, Course $course): bool
    {
        if ($this->view($actor, $course)) {
            return true;
        }

        if (! $actor->hasRole([Role::SISWA, Role::KARYAWAN]) || $course->status !== Course::STATUS_ACTIVE) {
            return false;
        }

        return $course->enrollments()
            ->where('user_id', $actor->id)
            ->where('status', Enrollment::STATUS_ACTIVE)
            ->exists();
    }

    public function create(User $actor): bool
    {
        return $actor->hasPermission('courses.create');
    }

    public function update(User $actor, Course $course): Response
    {
        return $this->allow($actor, $course, 'courses.update');
    }

    public function delete(User $actor, Course $course): Response
    {
        return $this->allow($actor, $course, 'courses.delete');
    }

    /** Mengganti/menetapkan Mentor: khusus yang punya izin (Admin). */
    public function assignMentor(User $actor, Course $course): Response
    {
        return $this->allow($actor, $course, 'courses.assign_mentor');
    }

    /** Modul, materi, dan sesi. */
    public function manageContent(User $actor, Course $course): Response
    {
        return $this->allow($actor, $course, 'content.manage');
    }

    /**
     * Pendaftaran peserta (Admin). Tidak dibatasi kepemilikan kursus: Admin mendaftarkan peserta
     * ke kursus mana pun, termasuk Program Lembaga (peserta lalu melihatnya sebagai kelas opsional).
     */
    public function manageEnrollments(User $actor, Course $course): Response
    {
        return $actor->hasPermission('enrollments.manage')
            ? Response::allow()
            : Response::deny();
    }

    /** Admin dan Mentor boleh membaca roster sesuai cakupan kursus tanpa hak pengelolaan peserta. */
    public function viewEnrollments(User $actor, Course $course): Response
    {
        $canViewOwnedCourseRoster = $actor->hasPermission('courses.view')
            && (
                $actor->hasRole(Role::ADMIN)
                || ($actor->hasRole(Role::MENTOR) && $course->isOwnedBy($actor))
            );

        return $canViewOwnedCourseRoster
            ? Response::allow()
            : Response::deny();
    }

    // ------------------------------------------------------------------ pembantu

    private function canSee(User $actor, Course $course): bool
    {
        return $actor->hasRole(Role::ADMIN) || $course->isOwnedBy($actor);
    }

    private function allow(User $actor, Course $course, string $permission): Response
    {
        if (! $actor->hasPermission($permission)) {
            return Response::deny();
        }

        if ($course->isInstitutionProgram()) {
            return $course->isOwnedBy($actor)
                ? Response::allow()
                : Response::deny('Program Lembaga hanya dapat diubah oleh lembaganya.');
        }

        return $actor->hasRole(Role::ADMIN) || $course->isOwnedBy($actor)
            ? Response::allow()
            : Response::deny('Anda hanya dapat mengelola kursus yang Anda ampu.');
    }
}

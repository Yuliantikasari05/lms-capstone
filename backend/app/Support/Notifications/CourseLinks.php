<?php

namespace App\Support\Notifications;

use App\Models\Course;
use App\Models\Role;
use App\Models\User;

/**
 * Tautan halaman kursus di aplikasi sesuai role PENERIMA notifikasi: setiap role membuka kursus
 * yang sama lewat ruangnya sendiri (Siswa di Materi, Karyawan di Pelatihan/Webinar, dst.).
 */
final class CourseLinks
{
    public const SECTION_MATERIALS = 'materials';

    public const SECTION_DISCUSSION = 'discussion';

    public const SECTION_ASSIGNMENTS = 'assignments';

    public static function forUser(User $user, Course $course, string $section = self::SECTION_MATERIALS): string
    {
        if ($user->hasRole(Role::LEMBAGA)) {
            return '/lembaga/modules/'.$course->id.'/sessions';
        }

        if ($user->hasRole(Role::MENTOR)) {
            return '/mentor/courses/'.$course->id;
        }

        if ($user->hasRole(Role::SISWA)) {
            return $section === self::SECTION_ASSIGNMENTS ? '/siswa/assignments' : '/siswa/materials/'.$course->id;
        }

        if ($user->hasRole(Role::KARYAWAN)) {
            if ($course->type === Course::TYPE_WEBINAR) {
                return '/karyawan/webinars/'.$course->id;
            }

            return '/karyawan/trainings/'.$course->id.($section === self::SECTION_DISCUSSION ? '?tab=diskusi' : '');
        }

        return '/admin/courses/'.$course->id;
    }
}

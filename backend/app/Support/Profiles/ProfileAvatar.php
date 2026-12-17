<?php

namespace App\Support\Profiles;

use App\Models\User;
use App\Support\MaterialFiles;
use Illuminate\Contracts\Filesystem\Filesystem;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Str;

/**
 * Foto profil pengguna. File disimpan di disk PRIVAT dengan nama acak dan hanya dikirim lewat
 * GET /users/{id}/avatar (wajib login). Alternatifnya, pengguna memilih salah satu avatar sistem.
 */
final class ProfileAvatar
{
    public const DIRECTORY = 'avatars';

    public const MAX_KB = 2048;

    /** Sama dengan SYSTEM_AVATARS di frontend (pages/mentor/profileData.ts). */
    public const SYSTEM_AVATARS = [
        'system:teacher-blue',
        'system:teacher-violet',
        'system:developer-teal',
        'system:developer-rose',
        'system:cat-amber',
        'system:cat-indigo',
    ];

    public const MIME_BY_EXTENSION = [
        'jpg' => 'image/jpeg',
        'jpeg' => 'image/jpeg',
        'png' => 'image/png',
        'webp' => 'image/webp',
    ];

    public static function disk(): Filesystem
    {
        return MaterialFiles::disk();
    }

    /** Simpan foto baru, hapus foto lama, dan lepaskan avatar sistem. */
    public static function store(User $user, UploadedFile $file): void
    {
        $extension = strtolower((string) ($file->guessExtension() ?: $file->getClientOriginalExtension()));
        $extension = $extension === 'jpeg' ? 'jpg' : $extension;
        $path = self::disk()->putFileAs(self::DIRECTORY.'/'.$user->id, $file, Str::random(40).'.'.$extension);

        $old = $user->avatar_path;
        $user->forceFill(['avatar_path' => $path, 'avatar_system' => null])->save();
        self::deleteFile($old);
    }

    /** Pakai avatar sistem (atau null = kembali ke inisial); foto unggahan dihapus. */
    public static function useSystem(User $user, ?string $systemAvatar): void
    {
        $old = $user->avatar_path;
        $user->forceFill(['avatar_path' => null, 'avatar_system' => $systemAvatar])->save();
        self::deleteFile($old);
    }

    public static function deleteFile(?string $path): void
    {
        if ($path !== null && $path !== '' && self::disk()->exists($path)) {
            self::disk()->delete($path);
        }
    }

    /**
     * URL foto relatif terhadap /api/v1 (frontend menambahkan alamat API). Nama file acak dipakai
     * sebagai versi agar browser mengambil foto baru setelah diganti.
     */
    public static function url(User $user): ?string
    {
        if (! $user->avatar_path) {
            return null;
        }

        return '/users/'.$user->id.'/avatar?v='.substr(md5($user->avatar_path), 0, 10);
    }

    /** @return array{avatar_url: string|null, avatar_system: string|null} */
    public static function payload(User $user): array
    {
        return [
            'avatar_url' => self::url($user),
            'avatar_system' => $user->avatar_path ? null : $user->avatar_system,
        ];
    }
}

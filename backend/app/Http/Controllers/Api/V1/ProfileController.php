<?php

namespace App\Http\Controllers\Api\V1;

use App\Http\Controllers\Controller;
use App\Http\Resources\UserResource;
use App\Models\Role;
use App\Models\User;
use App\Support\Profiles\ProfileAvatar;
use Illuminate\Http\Request;
use Illuminate\Validation\Rule;
use Symfony\Component\HttpFoundation\StreamedResponse;

/**
 * Profil milik sendiri yang tersimpan di server (aturan 17 Des 2026): nama, pekerjaan/sekolah,
 * lokasi, dan foto profil untuk Siswa, Karyawan, Mentor, dan Lembaga. Admin tidak memakai fitur ini.
 * Foto dapat dilihat pengguna lain yang login (diskusi, papan peringkat) lewat GET /users/{id}/avatar.
 */
class ProfileController extends Controller
{
    private const ROLES = [Role::SISWA, Role::KARYAWAN, Role::MENTOR, Role::LEMBAGA];

    public function update(Request $request): UserResource
    {
        $user = $this->owner($request);

        $data = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:100'],
            'job_title' => ['sometimes', 'nullable', 'string', 'max:100'],
            'location' => ['sometimes', 'nullable', 'string', 'max:100'],
        ]);

        $clean = array_map(fn ($value) => is_string($value) ? (trim($value) === '' ? null : trim($value)) : $value, $data);
        if (array_key_exists('name', $clean) && $clean['name'] === null) {
            abort(422, 'Nama harus diisi.');
        }

        $user->forceFill($clean)->save();

        return $this->fresh($user);
    }

    /** Unggah foto (JPG/PNG/WebP, maks 2 MB); menggantikan foto lama dan avatar sistem. */
    public function uploadAvatar(Request $request): UserResource
    {
        $user = $this->owner($request);

        $request->validate([
            'photo' => ['required', 'file', 'image', 'mimes:jpg,jpeg,png,webp', 'max:'.ProfileAvatar::MAX_KB],
        ], [
            'photo.max' => 'Ukuran foto maksimal 2 MB.',
            'photo.mimes' => 'Foto harus berformat JPG, PNG, atau WebP.',
            'photo.image' => 'File yang dipilih bukan gambar.',
        ]);

        ProfileAvatar::store($user, $request->file('photo'));

        return $this->fresh($user);
    }

    /** Pilih avatar sistem; foto unggahan sebelumnya dihapus. */
    public function systemAvatar(Request $request): UserResource
    {
        $user = $this->owner($request);

        $data = $request->validate([
            'avatar' => ['required', 'string', Rule::in(ProfileAvatar::SYSTEM_AVATARS)],
        ]);

        ProfileAvatar::useSystem($user, $data['avatar']);

        return $this->fresh($user);
    }

    /** Hapus foto/avatar: kembali ke inisial nama. */
    public function deleteAvatar(Request $request): UserResource
    {
        $user = $this->owner($request);
        ProfileAvatar::useSystem($user, null);

        return $this->fresh($user);
    }

    /** Foto profil seseorang untuk pengguna yang login (profil, menu akun, diskusi, papan peringkat). */
    public function showAvatar(User $user): StreamedResponse
    {
        $path = $user->avatar_path;
        abort_if($path === null || ! ProfileAvatar::disk()->exists($path), 404, 'Foto profil tidak ditemukan.');

        $extension = strtolower(pathinfo($path, PATHINFO_EXTENSION));
        $mime = ProfileAvatar::MIME_BY_EXTENSION[$extension] ?? 'application/octet-stream';

        return ProfileAvatar::disk()->response($path, 'avatar.'.$extension, [
            'Content-Type' => $mime,
            'Cache-Control' => 'private, max-age=86400',
            'X-Content-Type-Options' => 'nosniff',
        ], 'inline');
    }

    private function owner(Request $request): User
    {
        /** @var User $user */
        $user = $request->user();
        abort_unless($user->hasRole(self::ROLES), 403, 'Profil Admin dikelola lewat Manajemen User.');

        return $user;
    }

    private function fresh(User $user): UserResource
    {
        return new UserResource($user->refresh()->load('roles.permissions'));
    }
}

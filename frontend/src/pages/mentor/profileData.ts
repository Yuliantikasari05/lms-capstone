/** Avatar sistem yang bisa dipilih di Edit profil (sama dengan ProfileAvatar::SYSTEM_AVATARS di backend). */
export const SYSTEM_AVATARS = [
  { id: 'system:teacher-blue', label: 'Pengajar', emoji: '👩🏻‍🏫', background: 'bg-blue-100' },
  { id: 'system:teacher-violet', label: 'Mentor', emoji: '👨🏽‍🏫', background: 'bg-violet-100' },
  { id: 'system:developer-teal', label: 'Developer', emoji: '🧑🏼‍💻', background: 'bg-teal-100' },
  { id: 'system:developer-rose', label: 'Kreatif', emoji: '👩🏿‍💻', background: 'bg-rose-100' },
  { id: 'system:cat-amber', label: 'Kucing', emoji: '🐱', background: 'bg-amber-100' },
  { id: 'system:cat-indigo', label: 'Kucing ceria', emoji: '😺', background: 'bg-indigo-100' },
] as const

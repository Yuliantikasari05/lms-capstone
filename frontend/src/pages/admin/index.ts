import type { ComponentType } from 'react'
import type { ExtraRoute } from '../../config/navigation'
import ProfilePage from '../shared/ProfilePage'
import AdminAbsensi from './Absensi'
import AdminDashboard from './AdminDashboard'
import AdminGamifikasi from './Gamifikasi'
import AdminLembagaBimbingan from './LembagaBimbingan'
import AdminManajemenKupon from './ManajemenKupon'
import AdminNotifikasi from './Notifikasi'
import CoursesPage from './CoursesPage'
import AdminPembayaran from './Pembayaran'
import AdminPengaturan from './Pengaturan'
import AdminSertifikat from './Sertifikat'
import UsersPage from './UsersPage'

/** Halaman untuk setiap menu Admin. Kunci = `key` menu di config/navigation.ts. */
export const adminPages: Record<string, ComponentType> = {
  dashboard: AdminDashboard,
  users: UsersPage,
  courses: CoursesPage,
  certificates: AdminSertifikat,
  attendance: AdminAbsensi,
  payments: AdminPembayaran,
  coupons: AdminManajemenKupon,
  gamification: AdminGamifikasi,
  institutions: AdminLembagaBimbingan,
  settings: AdminPengaturan,
}

/** Halaman Admin di luar menu (dibuka dari lonceng dan menu akun di kanan atas). */
export const adminRoutes: ExtraRoute[] = [
  { path: 'notifications', Page: AdminNotifikasi },
  { path: 'profile', Page: ProfilePage },
]

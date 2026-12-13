import { createElement, type ComponentType } from 'react'
import { Navigate, useSearchParams } from 'react-router-dom'
import type { ExtraRoute } from '../../config/navigation'
import SecurityPage from '../shared/SecurityPage'
import KaryawanDashboard from './Dashboard'
import KaryawanLaporan from './Laporan'
import KaryawanNotifikasi from './Notifikasi'
import KaryawanPelatihan from './Pelatihan'
import KaryawanPelatihanDetail from './PelatihanDetail'
import KaryawanPembayaran from './Pembayaran'
import KaryawanProfil from './Profil'
import KaryawanSertifikat from './Sertifikat'
import KaryawanSertifikatDetail from './SertifikatDetail'
import KaryawanWebinar from './Webinar'
import KaryawanWebinarDetail from './WebinarDetail'

/** Halaman untuk setiap menu Karyawan. Kunci = `key` menu di config/navigation.ts. */
export const karyawanPages: Record<string, ComponentType> = {
  overview: KaryawanDashboard,
  trainings: KaryawanPelatihan,
  webinars: KaryawanWebinar,
  certificates: KaryawanSertifikat,
  reports: KaryawanLaporan,
  payments: KaryawanPembayaran,
  notifications: KaryawanNotifikasi,
  profile: KaryawanProfil,
}

/** Menu Katalog sudah dihapus: tautan lama diarahkan ke tab "Jelajahi" di halaman Pelatihan/Webinar. */
function CatalogRedirect() {
  const [params] = useSearchParams()
  const list = params.get('tab') === 'webinar' ? 'webinars' : 'trainings'
  return createElement(Navigate, { to: `/karyawan/${list}?tab=jelajahi`, replace: true })
}

/** Halaman Karyawan di luar menu. */
export const karyawanRoutes: ExtraRoute[] = [
  { path: 'trainings/:courseId', Page: KaryawanPelatihanDetail },
  { path: 'webinars/:webinarId', Page: KaryawanWebinarDetail },
  { path: 'certificates/:certificateId', Page: KaryawanSertifikatDetail },
  { path: 'catalog', Page: CatalogRedirect },
  { path: 'security', Page: SecurityPage },
]

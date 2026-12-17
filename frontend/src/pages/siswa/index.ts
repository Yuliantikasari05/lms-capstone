import type { ComponentType } from 'react'
import type { ExtraRoute } from '../../config/navigation'
import SecurityPage from '../shared/SecurityPage'
import SiswaDashboard from './Dashboard'
import SiswaJadwal from './Jadwal'
import SiswaLaporan from './Laporan'
import SiswaMateri from './Materi'
import SiswaMateriBelajar from './MateriBelajar'
import SiswaMateriDetail from './MateriDetail'
import SiswaNotifikasi from './Notifikasi'
import SiswaPapanPeringkat from './PapanPeringkat'
import SiswaPembayaran from './Pembayaran'
import SiswaProfil from './Profil'
import SiswaTugas from './Tugas'

/** Halaman untuk setiap menu Siswa. Kunci = `key` menu di config/navigation.ts. */
export const siswaPages: Record<string, ComponentType> = {
  overview: SiswaDashboard,
  materials: SiswaMateri,
  assignments: SiswaTugas,
  schedule: SiswaJadwal,
  reports: SiswaLaporan,
  leaderboard: SiswaPapanPeringkat,
  payments: SiswaPembayaran,
  notifications: SiswaNotifikasi,
  profile: SiswaProfil,
}

/** Halaman Siswa di luar menu. */
export const siswaRoutes: ExtraRoute[] = [
  { path: 'materials/:courseId', Page: SiswaMateriDetail },
  { path: 'materials/:courseId/learn/:materialId?', Page: SiswaMateriBelajar },
  { path: 'security', Page: SecurityPage },
]

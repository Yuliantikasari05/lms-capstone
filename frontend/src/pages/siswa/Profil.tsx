import { Award, BookOpen, CalendarDays, CheckCircle2, Flame, GraduationCap, Mail, MapPin, Sparkles, Trophy } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import { ErrorState, Spinner } from '../../components/ui/States'
import { PreviewEditModal, ProfileHero, ProfileMetric, ProfilePanel, joinedDate, statusLabel } from '../../features/profile/ProfileParts'
import { previewDefaults, saveProfilePreview, useProfilePreview } from '../../features/profile/profileStore'
import { useApiData } from '../../lib/useApiData'
import { fetchStudentLeaderboard, fetchStudentSummary } from './studentApi'

const number = new Intl.NumberFormat('id-ID')

/** Profil Siswa: kartu profil seperti Mentor, ringkasan belajar, progres kursus, dan peringkat. */
export default function SiswaProfil() {
  const { user } = useAuth()
  const profile = useProfilePreview(user?.id ?? -1, previewDefaults(user?.name ?? ''))
  const summary = useApiData(fetchStudentSummary, [])
  const board = useApiData(() => fetchStudentLeaderboard('all'), [])
  const [editOpen, setEditOpen] = useState(false)
  const [notice, setNotice] = useState('')

  if (!user) return null

  const data = summary.data
  const level = data?.level
  const me = board.data?.me ?? null
  const subtitle = level ? `${level.level ?? 'Belum ada level'} · ${number.format(level.total_xp)} XP` : 'Memuat level…'

  return (
    <div className="space-y-5">
      {notice && (
        <div role="status" className="flex items-center justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs text-emerald-800">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice('')} className="font-semibold hover:underline">
            Tutup
          </button>
        </div>
      )}

      <ProfileHero
        name={profile.name}
        avatar={profile.avatar}
        role={`Siswa · ${statusLabel(user.status)}`}
        subtitle={subtitle}
        onEdit={() => setEditOpen(true)}
        securityHref="/siswa/security"
        facts={[
          { icon: <Mail className="h-4 w-4" aria-hidden />, value: user.email, label: 'Email' },
          { icon: <GraduationCap className="h-4 w-4" aria-hidden />, value: profile.jobTitle || 'Belum diatur', label: 'Sekolah / kelas' },
          { icon: <CalendarDays className="h-4 w-4" aria-hidden />, value: joinedDate(user.created_at), label: 'Bergabung sejak' },
          { icon: <MapPin className="h-4 w-4" aria-hidden />, value: profile.location || 'Belum diatur', label: 'Lokasi' },
        ]}
      />

      {summary.loading && !data && <Spinner label="Memuat ringkasan belajar…" />}
      {summary.error && <ErrorState error={summary.error} onRetry={summary.reload} />}

      {data && (
        <>
          <section aria-label="Ringkasan belajar" className="grid gap-4 sm:grid-cols-3">
            <ProfileMetric icon={<BookOpen className="h-6 w-6" aria-hidden />} value={String(data.courses_total)} label="Kursus diikuti" hint="Kursus yang sedang dan sudah Anda ikuti" color="blue" />
            <ProfileMetric icon={<CheckCircle2 className="h-6 w-6" aria-hidden />} value={String(data.courses_completed)} label="Kursus selesai" hint="Semua materinya sudah Anda selesaikan" color="green" />
            <ProfileMetric icon={<Sparkles className="h-6 w-6" aria-hidden />} value={number.format(data.level.total_xp)} label="Total XP" hint={data.level.next_level ? `${number.format(data.level.xp_to_next ?? 0)} XP lagi menuju ${data.level.next_level}` : 'Dari materi dan tugas yang selesai'} color="amber" />
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <ProfilePanel title="Progres belajar">
              {data.progress ? (
                <div className="mt-4">
                  <div className="flex items-baseline justify-between gap-3">
                    <Link to={`/siswa/materials/${data.progress.course_id}`} className="min-w-0 truncate text-sm font-semibold text-slate-800 hover:text-brand-700">
                      {data.progress.course_title}
                    </Link>
                    <span className="text-sm font-bold text-brand-700">{data.progress.percent}%</span>
                  </div>
                  <div className="mt-2 h-2.5 rounded-full bg-slate-100" role="progressbar" aria-label={`Progres ${data.progress.course_title}`} aria-valuenow={data.progress.percent} aria-valuemin={0} aria-valuemax={100}>
                    <div className="h-full rounded-full bg-brand-500" style={{ width: `${data.progress.percent}%` }} />
                  </div>
                  <p className="mt-2 text-xs text-slate-500">
                    {data.progress.materials_done} dari {data.progress.materials_total} materi · {data.progress.modules_done} dari {data.progress.modules_total} modul selesai
                  </p>
                </div>
              ) : (
                <p className="mt-3 text-xs text-slate-500">Belum ada kursus yang sedang dipelajari.</p>
              )}
              <dl className="mt-5 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4">
                <div>
                  <dt className="text-[11px] text-slate-500">Tugas menunggu</dt>
                  <dd className="text-lg font-bold text-slate-900">{data.assignments_pending}</dd>
                </div>
                <div>
                  <dt className="text-[11px] text-slate-500">Hari aktif bulan ini</dt>
                  <dd className="text-lg font-bold text-slate-900">{data.active_days_this_month}</dd>
                </div>
              </dl>
            </ProfilePanel>

            <ProfilePanel title="Peringkat saya">
              <div className="mt-4 grid gap-3 sm:grid-cols-3">
                <Stat icon={<Trophy className="h-5 w-5" aria-hidden />} label="Peringkat" value={me ? `#${me.rank}` : '—'} tone="bg-amber-50 text-amber-500" />
                <Stat icon={<Flame className="h-5 w-5" aria-hidden />} label="Streak" value={`${data.streak.days} hari`} tone="bg-rose-50 text-rose-500" />
                <Stat icon={<Award className="h-5 w-5" aria-hidden />} label="Level" value={data.level.level ?? '—'} tone="bg-blue-50 text-blue-500" />
              </div>
              <Link to="/siswa/leaderboard" className="mt-4 inline-block text-xs font-semibold text-brand-700 hover:underline">
                Lihat papan peringkat
              </Link>
            </ProfilePanel>
          </div>
        </>
      )}

      <p className="text-center text-[10px] text-slate-400">Perubahan foto, sekolah, dan lokasi masih pratinjau frontend.</p>

      {editOpen && (
        <PreviewEditModal
          open
          onClose={() => setEditOpen(false)}
          initial={profile}
          email={user.email}
          jobLabel="Sekolah / kelas"
          jobPlaceholder="Contoh: SMA Negeri 1 Yogyakarta, kelas XII"
          onSave={(next) => {
            saveProfilePreview(user.id, next)
            setEditOpen(false)
            setNotice('Perubahan profil tersimpan pada pratinjau ini.')
          }}
        />
      )}
    </div>
  )
}

function Stat({ icon, label, value, tone }: { icon: ReactNode; label: string; value: string; tone: string }) {
  return (
    <div className="flex items-center gap-3 rounded-lg border border-slate-100 p-3">
      <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${tone}`}>{icon}</span>
      <div className="min-w-0">
        <p className="text-[11px] text-slate-500">{label}</p>
        <p className="truncate text-sm font-bold text-slate-900">{value}</p>
      </div>
    </div>
  )
}

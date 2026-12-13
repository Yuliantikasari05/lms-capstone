import { CheckCircle2, Clock3, Users } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { Modal } from '../../components/ui/Modal'
import { Spinner } from '../../components/ui/States'
import { toApiError } from '../../lib/api'
import {
  ATTENDANCE_STATUS_OPTIONS,
  fetchSessionAttendance,
  saveSessionAttendance,
  type AttendanceParticipant,
  type AttendanceRoster,
  type AttendanceStatus,
} from './api'

/**
 * Dialog absensi satu sesi: setiap peserta terdaftar diberi status kehadiran.
 * Dipakai Mentor (Jadwal Bimbingan) dan Admin (menu Absensi) — backend tetap memeriksa hak akses.
 */
export function AttendanceDialog({
  sessionId,
  title,
  onClose,
  onSaved,
}: {
  sessionId: number | null
  title?: string
  onClose: () => void
  onSaved?: () => void
}) {
  const [roster, setRoster] = useState<AttendanceRoster | null>(null)
  const [draft, setDraft] = useState<Record<number, { status: AttendanceStatus | ''; note: string }>>({})
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (sessionId === null) return

    let cancelled = false
    setLoading(true)
    setError('')
    setNotice('')
    setRoster(null)
    setDraft({})

    fetchSessionAttendance(sessionId)
      .then(({ roster: data }) => {
        if (cancelled) return
        setRoster(data)
        setDraft(Object.fromEntries(data.items.map((item) => [item.user_id, {
          status: (item.status ?? '') as AttendanceStatus | '',
          note: item.note ?? '',
        }])))
      })
      .catch((failure: unknown) => {
        if (!cancelled) setError(toApiError(failure).message)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [sessionId])

  const summary = roster?.summary
  const filled = useMemo(
    () => Object.values(draft).filter((row) => row.status !== '').length,
    [draft],
  )

  function setStatus(participant: AttendanceParticipant, status: AttendanceStatus | '') {
    setDraft((current) => ({
      ...current,
      [participant.user_id]: { status, note: current[participant.user_id]?.note ?? '' },
    }))
  }

  function setNote(participant: AttendanceParticipant, note: string) {
    setDraft((current) => ({
      ...current,
      [participant.user_id]: { status: current[participant.user_id]?.status ?? '', note },
    }))
  }

  async function save() {
    if (sessionId === null || saving) return

    setSaving(true)
    setError('')
    setNotice('')

    try {
      const saved = await saveSessionAttendance(
        sessionId,
        Object.entries(draft).map(([userId, row]) => ({
          user_id: Number(userId),
          status: row.status === '' ? null : row.status,
          note: row.note.trim() === '' ? null : row.note.trim(),
        })),
      )
      setRoster(saved)
      setNotice('Absensi sesi tersimpan.')
      onSaved?.()
    } catch (failure) {
      setError(toApiError(failure).message)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal
      open={sessionId !== null}
      title="Absensi peserta"
      description={title ?? roster?.session.title}
      onClose={onClose}
      size="lg"
      dismissible={!saving}
      footer={(
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <span className="text-[11px] text-slate-500">{filled} dari {roster?.items.length ?? 0} peserta sudah diisi</span>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={onClose} disabled={saving}>Tutup</Button>
            <Button onClick={() => void save()} loading={saving} icon={<CheckCircle2 className="h-4 w-4" aria-hidden />} disabled={loading || roster === null}>
              Simpan absensi
            </Button>
          </div>
        </div>
      )}
    >
      <div className="space-y-4">
        {loading && <Spinner label="Memuat peserta sesi…" />}
        {error && <p role="alert" className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">{error}</p>}
        {notice && <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-700">{notice}</p>}

        {roster && (
          <>
            <div className="flex flex-wrap gap-2 text-[11px]">
              <span className="flex items-center gap-1.5 rounded-full bg-slate-50 px-3 py-1 text-slate-600"><Users className="h-3.5 w-3.5" aria-hidden />{roster.items.length} peserta</span>
              <span className="flex items-center gap-1.5 rounded-full bg-slate-50 px-3 py-1 text-slate-600"><Clock3 className="h-3.5 w-3.5" aria-hidden />{roster.session.starts_at ? new Date(roster.session.starts_at).toLocaleString('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—'}</span>
              {summary && (
                <span className="rounded-full bg-emerald-50 px-3 py-1 font-medium text-emerald-700">
                  Hadir {summary.hadir} · Izin {summary.izin} · Sakit {summary.sakit} · Tidak hadir {summary.alpa} · Belum {summary.belum}
                </span>
              )}
            </div>

            {roster.items.length === 0 ? (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">Belum ada peserta terdaftar aktif pada kursus ini.</p>
            ) : (
              <div className="overflow-x-auto rounded-lg border border-slate-200">
                <table className="w-full min-w-[42rem] text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600">
                    <tr>
                      <th scope="col" className="px-3 py-2 font-semibold">Peserta</th>
                      <th scope="col" className="px-3 py-2 font-semibold">Status kehadiran</th>
                      <th scope="col" className="px-3 py-2 font-semibold">Catatan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {roster.items.map((participant) => (
                      <tr key={participant.user_id}>
                        <td className="px-3 py-2">
                          <p className="font-medium text-slate-800">{participant.name}</p>
                          <p className="text-[11px] text-slate-500">{participant.email}</p>
                          {participant.recorded_by && (
                            <p className="mt-0.5 text-[10px] text-slate-400">Diisi {participant.recorded_by}</p>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <label className="sr-only" htmlFor={`status-${participant.user_id}`}>Status {participant.name}</label>
                          <select
                            id={`status-${participant.user_id}`}
                            value={draft[participant.user_id]?.status ?? ''}
                            onChange={(event) => setStatus(participant, event.target.value as AttendanceStatus | '')}
                            className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs text-slate-700 focus:border-brand-500 focus:outline-none"
                          >
                            {ATTENDANCE_STATUS_OPTIONS.map((option) => (
                              <option key={option.value} value={option.value}>{option.label}</option>
                            ))}
                          </select>
                          {participant.joined_at && (
                            <p className="mt-1 text-[10px] text-emerald-700">Pernah gabung sesi</p>
                          )}
                        </td>
                        <td className="px-3 py-2">
                          <label className="sr-only" htmlFor={`note-${participant.user_id}`}>Catatan {participant.name}</label>
                          <input
                            id={`note-${participant.user_id}`}
                            value={draft[participant.user_id]?.note ?? ''}
                            onChange={(event) => setNote(participant, event.target.value)}
                            maxLength={255}
                            placeholder="Opsional"
                            className="w-full rounded-lg border border-slate-200 px-2 py-1.5 text-xs text-slate-700 focus:border-brand-500 focus:outline-none"
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}

      </div>
    </Modal>
  )
}

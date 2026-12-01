import { TERMS } from '../config/terms'

/** Isi lengkap Syarat dan Ketentuan (tanpa judul), ditampilkan di halaman ubah sandi. */
function TermsContent() {
  return (
    <div className="space-y-3 text-sm leading-relaxed text-slate-600">
      <p>{TERMS.intro}</p>
      {TERMS.sections.map((section) => (
        <div key={section.title}>
          <h3 className="font-semibold text-slate-800">{section.title}</h3>
          <p className="mt-0.5">{section.body}</p>
        </div>
      ))}
      <p>{TERMS.closing}</p>
    </div>
  )
}

/** Kotak S&K yang bisa digulir, untuk ditampilkan langsung di halaman. */
export function TermsBox() {
  return (
    <section>
      <h2 id="terms-title" className="text-sm font-semibold text-ink-900">
        {TERMS.title}
      </h2>
      <p className="text-xs text-slate-500">{TERMS.subtitle}</p>
      <div
        role="region"
        aria-labelledby="terms-title"
        tabIndex={0}
        className="mt-2 h-48 overflow-y-auto rounded-lg border border-slate-300 bg-slate-50 px-3 py-2.5"
      >
        <TermsContent />
      </div>
    </section>
  )
}

interface TermsCheckboxProps {
  checked: boolean
  onChange: (checked: boolean) => void
}

/** Kotak centang persetujuan S&K. Pemanggil yang menonaktifkan tombol kirimnya selama belum dicentang. */
export function TermsCheckbox({ checked, onChange }: TermsCheckboxProps) {
  return (
    <label className="flex items-start gap-2.5 text-sm text-slate-700">
      <input
        type="checkbox"
        required
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 accent-brand-600"
      />
      <span>
        Saya telah membaca, memahami, dan menyetujui <strong className="font-semibold">Syarat dan Ketentuan</strong>.
      </span>
    </label>
  )
}

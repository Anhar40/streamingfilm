import { useMemo } from 'react'
import { RotateCcw, Search, X } from 'lucide-react'
import { categoryChips } from '../../utils/football'

const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50'

export function FootballSearchField({ value, onChange, resultLabel = '' }) {
  return (
    <div className="w-full sm:max-w-sm">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-textTertiary" />
        <input
          type="text"
          role="searchbox"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') onChange('')
          }}
          placeholder="Cari klub, liga, atau pertandingan…"
          aria-label="Cari klub, liga, atau pertandingan"
          className={`input-dark h-11 pl-10 pr-10 text-sm ${focusRing}`}
        />
        {value ? (
          <button
            type="button"
            onClick={() => onChange('')}
            aria-label="Hapus pencarian"
            className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-full bg-white/[0.08] text-textSecondary transition hover:bg-white/15 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>
      {resultLabel ? (
        <p className="mt-1.5 text-[11px] leading-relaxed text-textTertiary">{resultLabel}</p>
      ) : null}
    </div>
  )
}

export function SportChips({ matches = [], category = 'all', onChange }) {
  const chips = useMemo(() => categoryChips(matches), [matches])
  if (chips.length <= 1) return null

  return (
    <div
      role="group"
      aria-label="Kategori olahraga"
      className="no-scrollbar -mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
    >
      {chips.map((chip) => {
        const active = chip.key === category
        return (
          <button
            key={chip.key}
            type="button"
            onClick={() => onChange(chip.key)}
            aria-pressed={active}
            className={`inline-flex min-h-[36px] flex-shrink-0 items-center gap-1.5 rounded-full border px-3.5 text-xs font-semibold transition ${focusRing} ${
              active
                ? 'border-accent bg-accent text-white shadow-glow'
                : 'border-white/10 bg-white/[0.045] text-textSecondary hover:border-white/20 hover:bg-white/[0.08] hover:text-white'
            }`}
          >
            {chip.label}
            <span
              className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold tabular-nums ${
                active ? 'bg-white/20 text-white' : 'bg-white/[0.07] text-textTertiary'
              }`}
            >
              {chip.count}
            </span>
          </button>
        )
      })}
    </div>
  )
}

export function FilterEmptyState({ query = '', categoryLabel = '', onReset }) {
  const detail = query
    ? `Tidak ada pertandingan yang cocok dengan “${query}”.`
    : `Belum ada pertandingan untuk kategori ${categoryLabel}.`

  return (
    <div className="surface-card flex flex-col items-center justify-center px-6 py-12 text-center">
      <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-white/10 bg-white/[0.045] text-textTertiary">
        <Search className="h-5 w-5" />
      </span>
      <p className="text-sm font-semibold text-white">Tidak ada hasil</p>
      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-textSecondary">{detail}</p>
      <p className="mt-1 max-w-md text-[11px] leading-relaxed text-textTertiary">
        Pencarian dan kategori menyaring data yang sedang dimuat di halaman ini. Coba halaman lain
        atau hapus filter.
      </p>
      {onReset ? (
        <button type="button" onClick={onReset} className="btn-primary mt-5">
          <RotateCcw className="h-4 w-4" />
          Hapus filter
        </button>
      ) : null}
    </div>
  )
}

export default FootballSearchField

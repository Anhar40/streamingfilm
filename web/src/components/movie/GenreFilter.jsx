import HorizontalScroller from '../common/HorizontalScroller'

function chipClass(active) {
  return `inline-flex min-h-[40px] shrink-0 snap-start items-center whitespace-nowrap rounded-full border px-4 py-2 text-[13px] font-medium transition ${
    active
      ? 'border-accent/60 bg-accent text-white shadow-[0_10px_24px_rgba(229,9,20,0.24)]'
      : 'border-white/10 bg-white/[0.045] text-textSecondary hover:border-white/20 hover:bg-white/[0.08] hover:text-white'
  }`
}

export function GenreFilter({ genres = [], active = '', onChange, loading = false }) {
  if (!loading && genres.length === 0) return null

  return (
    <div className="mb-6">
      <div className="mb-2 flex items-center justify-between gap-3">
        <p className="text-xs font-medium tracking-wide text-textTertiary">Filter genre</p>
        {active && (
          <button
            type="button"
            onClick={() => onChange('')}
            className="text-xs font-medium text-accent transition hover:text-accentSoft"
          >
            Hapus filter
          </button>
        )}
      </div>

      <HorizontalScroller ariaLabel="Filter genre" className="pb-2">
        <button
          type="button"
          aria-pressed={!active}
          disabled={loading}
          onClick={() => onChange('')}
          className={chipClass(!active)}
        >
          Semua
        </button>

        {loading && genres.length === 0
          ? Array.from({ length: 10 }).map((_, index) => (
              <span
                key={`genre-skel-${index}`}
                aria-hidden="true"
                className="inline-flex h-10 w-24 shrink-0 animate-pulse rounded-full border border-white/[0.06] bg-white/[0.05]"
              />
            ))
          : genres.map((genre) => (
              <button
                key={genre.id}
                type="button"
                aria-pressed={active.toLowerCase() === genre.id.toLowerCase()}
                disabled={loading}
                onClick={() => onChange(genre.id)}
                className={chipClass(active.toLowerCase() === genre.id.toLowerCase())}
              >
                {genre.name}
              </button>
            ))}
      </HorizontalScroller>
    </div>
  )
}

export default GenreFilter

export function SeasonSelector({ seasons = [], value, onChange }) {
  if (seasons.length === 0) return null
  return (
    <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1" role="group" aria-label="Pilih season">
      {seasons.map((season) => (
        <button
          key={season.season}
          type="button"
          onClick={() => onChange(season.season)}
          aria-pressed={value === season.season}
          className={`min-h-[40px] flex-shrink-0 rounded-full border px-4 py-2 text-xs font-semibold transition sm:text-sm ${
            value === season.season
              ? 'border-accent bg-accent text-white shadow-glow'
              : 'border-white/10 bg-white/[0.04] text-textSecondary hover:border-white/20 hover:bg-white/[0.08] hover:text-white'
          }`}
        >
          Season {season.season}
          <span className="ml-1.5 text-[10px] opacity-65">({season.episodeCount})</span>
        </button>
      ))}
    </div>
  )
}

export default SeasonSelector

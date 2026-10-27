import { Play } from 'lucide-react'

export function EpisodeList({ episodeCount = 0, selectedEpisode = 1, onSelect, onPlay }) {
  const episodes = Array.from({ length: episodeCount }, (_, index) => index + 1)

  if (episodeCount === 0) {
    return (
      <p className="text-sm text-textSecondary">Belum ada episode untuk season ini.</p>
    )
  }

  return (
    <div>
      <div className="grid grid-cols-5 gap-2 sm:grid-cols-8 md:grid-cols-10 lg:grid-cols-12">
        {episodes.map((episode) => (
          <button
            key={episode}
            type="button"
            onClick={() => onSelect(episode)}
            title={`Episode ${episode}`}
            aria-label={`Pilih episode ${episode}`}
            aria-pressed={selectedEpisode === episode}
            className={`flex min-h-[44px] items-center justify-center rounded-lg border text-sm font-semibold transition ${
              selectedEpisode === episode
                ? 'border-accent bg-accent text-white shadow-glow'
                : 'border-white/[0.08] bg-white/[0.035] text-textSecondary hover:border-white/20 hover:bg-white/[0.075] hover:text-white'
            }`}
          >
            {episode}
          </button>
        ))}
      </div>
      {onPlay && (
        <button
          type="button"
          onClick={() => onPlay(selectedEpisode)}
          className="btn-primary mt-4 min-h-[42px] px-4"
        >
          <Play className="h-4 w-4 fill-current" />
          Play Episode {selectedEpisode}
        </button>
      )}
    </div>
  )
}

export default EpisodeList

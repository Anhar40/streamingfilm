import { Link } from 'react-router-dom'
import { Film, Play, Tv } from 'lucide-react'
import { useContinueWatching } from '../../hooks/useContinueWatching'
import { useImageSources } from '../../hooks/useImageSources'
import { thumbImage } from '../../utils/images'
import HorizontalScroller from '../common/HorizontalScroller'

function ContinueCard({ entry }) {
  const image = useImageSources(entry.cover, thumbImage)
  const duration = Number(entry.duration) || 0
  const position = Number(entry.position) || 0
  const percent = duration > 0 ? Math.min(100, Math.round((position / duration) * 100)) : 0
  const isSeries = entry.type === 'series'
  const link = `/watch/${entry.type}/${encodeURIComponent(entry.id)}${
    isSeries ? `?se=${entry.season || 1}&ep=${entry.episode || 1}` : ''
  }`

  return (
    <Link
      to={link}
      className="group block w-[224px] flex-shrink-0 snap-start rounded-xl border border-white/[0.08] bg-panel p-2 transition duration-300 hover:-translate-y-1 hover:border-white/20 hover:bg-surfaceHover sm:w-[252px]"
    >
      <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-surface">
        {entry.cover && !image.failed ? (
          <img
            src={image.src}
            alt={entry.title}
            width={320}
            height={180}
            loading="lazy"
            decoding="async"
            onError={image.onError}
            className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.04]"
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center text-textTertiary">
            {isSeries ? <Tv className="h-7 w-7" /> : <Film className="h-7 w-7" />}
          </div>
        )}

        <span className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition group-hover:opacity-100">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-white text-black shadow-xl">
            <Play className="ml-0.5 h-4 w-4 fill-current" />
          </span>
        </span>

        <span className="absolute left-2 top-2 rounded bg-black/65 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-white/80 backdrop-blur">
          {isSeries ? `S${entry.season || 1} E${entry.episode || 1}` : 'Movie'}
        </span>

        {percent > 0 && (
          <span className="absolute inset-x-2 bottom-2 h-1 overflow-hidden rounded-full bg-white/25">
            <span
              className="block h-full rounded-full bg-accent shadow-[0_0_8px_rgba(229,9,20,0.65)]"
              style={{ width: `${percent}%` }}
            />
          </span>
        )}
      </div>

      <div className="flex items-start justify-between gap-2 px-1 pb-1 pt-2.5">
        <div className="min-w-0">
          <p className="line-clamp-1 text-[13px] font-semibold text-white">{entry.title || 'Untitled'}</p>
          <p className="mt-0.5 text-[11px] text-textTertiary">
            {isSeries ? `Season ${entry.season || 1}` : 'Film'}
            {percent > 0 ? ` • ${percent}% ditonton` : ''}
          </p>
        </div>
      </div>
    </Link>
  )
}

export function ContinueWatchingRow() {
  const entries = useContinueWatching()

  if (entries.length === 0) return null

  return (
    <HorizontalScroller ariaLabel="Lanjut menonton">
      {entries.map((entry) => (
        <ContinueCard key={`${entry.type}-${entry.id}-${entry.season}-${entry.episode}`} entry={entry} />
      ))}
    </HorizontalScroller>
  )
}

export default ContinueWatchingRow

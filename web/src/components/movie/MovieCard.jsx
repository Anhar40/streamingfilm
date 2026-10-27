import { memo } from 'react'
import { Link } from 'react-router-dom'
import { Film, Play, Star, Tv } from 'lucide-react'
import HorizontalScroller from '../common/HorizontalScroller'
import { useImageSources } from '../../hooks/useImageSources'
import { cardImage } from '../../utils/images'

function Poster({ src, title, type }) {
  const image = useImageSources(src, cardImage)
  if (image.failed) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-2.5 bg-[radial-gradient(circle_at_50%_25%,rgba(255,255,255,0.08),transparent_60%),linear-gradient(145deg,#1d1d1d,#101010)] px-3 text-textTertiary">
        {type === 'series' ? <Tv className="h-8 w-8" /> : <Film className="h-8 w-8" />}
        <span className="line-clamp-2 text-center text-[11px] leading-tight text-white/45">{title}</span>
      </div>
    )
  }
  return (
    <img
      src={image.src}
      alt=""
      width={300}
      height={450}
      loading="lazy"
      decoding="async"
      onError={image.onError}
      className="h-full w-full object-cover"
    />
  )
}

export const MovieCard = memo(function MovieCard({ item, className = '' }) {
  const type = item.type === 'series' ? 'series' : 'movie'
  const detailLink = `/${type}/${encodeURIComponent(item.id)}`

  return (
    <Link
      to={detailLink}
      className={`group block min-w-0 rounded-xl focus-visible:ring-2 focus-visible:ring-accent ${className}`}
    >
      <div className="hover-poster relative aspect-[2/3] w-full border border-white/[0.07] bg-surface shadow-sm transition duration-300 group-hover:border-white/20 group-hover:shadow-lift">
        <Poster src={item.cover} title={item.title} type={type} />

        <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/85 via-black/0 to-black/20 opacity-60 transition group-hover:opacity-100" />

        <span
          aria-hidden="true"
          className="absolute left-2 top-2 rounded-md border border-white/10 bg-black/55 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em] text-white/80 backdrop-blur"
        >
          {type === 'series' ? 'Series' : 'Movie'}
        </span>

        {item.rating && (
          <span
            aria-hidden="true"
            className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-md bg-black/60 px-1.5 py-0.5 text-[10px] font-bold text-gold backdrop-blur"
          >
            <Star className="h-3 w-3 fill-current" />
            {item.rating}
          </span>
        )}

        <div
          aria-hidden="true"
          className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-2 p-2.5 opacity-0 transition duration-300 group-hover:opacity-100"
        >
          <span className="line-clamp-2 text-[11px] font-semibold leading-tight text-white">
            {item.title}
          </span>
          <span className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-white text-black shadow-lg transition group-hover:scale-105">
            <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
          </span>
        </div>
      </div>

      <div className="px-0.5 pt-2.5">
        <p className="line-clamp-1 text-[13px] font-semibold text-white/90 transition group-hover:text-white" title={item.title}>
          {item.title}
        </p>
        <p className="mt-0.5 line-clamp-1 text-[11px] text-textTertiary">
          {[item.year, item.genre?.split(',')[0]].filter(Boolean).join(' • ') || '\u00A0'}
        </p>
      </div>
    </Link>
  )
})

export function MovieGrid({ items = [], className = '' }) {
  return (
    <div
      className={`grid grid-cols-2 gap-x-3 gap-y-6 sm:grid-cols-3 sm:gap-x-4 md:grid-cols-4 lg:grid-cols-5 lg:gap-x-5 xl:grid-cols-6 ${className}`}
    >
      {items.map((item) => (
        <MovieCard key={`${item.type}-${item.id}`} item={item} />
      ))}
    </div>
  )
}

export function MovieRow({ items = [], ariaLabel = 'Daftar judul' }) {
  return (
    <HorizontalScroller ariaLabel={ariaLabel}>
      {items.map((item) => (
        <MovieCard
          key={`${item.type}-${item.id}`}
          item={item}
          className="w-[138px] flex-shrink-0 snap-start sm:w-[158px] md:w-[174px] lg:w-[190px] xl:w-[202px]"
        />
      ))}
    </HorizontalScroller>
  )
}

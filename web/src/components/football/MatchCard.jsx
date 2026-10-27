import { useState } from 'react'
import { Play, ShieldAlert, Tv } from 'lucide-react'
import { formatMatchTime } from '../../utils/format'
import { matchStatusLabel } from '../../utils/normalize'
import LiveBadge from './LiveBadge'

function TeamLogo({ src, name }) {
  const [failed, setFailed] = useState(false)
  if (!src || failed) {
    return (
      <div className="mx-auto mb-1.5 flex h-12 w-12 items-center justify-center rounded-full border border-white/10 bg-white/[0.055] text-[10px] font-bold tracking-wide text-textSecondary">
        {(name || '?').slice(0, 2).toUpperCase()}
      </div>
    )
  }
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className="mx-auto mb-1.5 h-12 w-12 rounded-full object-contain p-1"
    />
  )
}

const SERVER_COLORS = {
  direct: 'border-emerald-500/20 bg-emerald-500/10 text-emerald-300',
  drm: 'border-purple-500/20 bg-purple-500/10 text-purple-300',
  referer: 'border-amber-500/20 bg-amber-500/10 text-amber-300',
}

export function MatchCard({ match, onWatch }) {
  const isLive = match.status === 'live'
  const hasStreams = match.streams.length > 0
  const playable = match.streams.filter((stream) => stream.type !== 'drm')
  const canWatch = playable.length > 0

  return (
    <div className="group flex flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-panel p-4 transition duration-300 hover:-translate-y-1 hover:border-white/20 hover:bg-surfaceHover hover:shadow-lift sm:p-5">
      <div className="mb-4 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          {match.leagueLogo && (
            <img
              src={match.leagueLogo}
              alt=""
              loading="lazy"
              onError={(event) => {
                event.currentTarget.style.display = 'none'
              }}
              className="h-5 w-5 flex-shrink-0 rounded object-contain"
            />
          )}
          <span className="truncate text-[11px] font-medium tracking-wide text-textSecondary">
            {match.league}
          </span>
        </div>
        <LiveBadge status={match.status} />
      </div>

      <div className="flex items-center justify-between gap-2 sm:gap-3">
        <div className="min-w-0 flex-1 text-center">
          <TeamLogo src={match.home.logo} name={match.home.name} />
          <p className="line-clamp-2 text-xs font-semibold leading-tight text-white sm:text-sm">
            {match.home.name}
          </p>
        </div>

        <div className="flex-shrink-0 px-1.5 text-center">
          {isLive ? (
            <div className="text-2xl font-black tracking-[-0.06em] text-white sm:text-3xl">
              {match.home.score || '0'}
              <span className="mx-1 text-textTertiary">-</span>
              {match.away.score || '0'}
            </div>
          ) : (
            <div className="rounded-full border border-white/10 bg-white/[0.045] px-3 py-1.5 text-[10px] font-bold tracking-[0.16em] text-textSecondary">
              VS
            </div>
          )}
          <div className="mt-1.5 whitespace-nowrap text-[10px] text-textTertiary">{formatMatchTime(match.time)}</div>
          {match.status && (
            <div className="mt-0.5 text-[9px] font-medium uppercase tracking-[0.14em] text-textTertiary">
              {matchStatusLabel(match.status)}
            </div>
          )}
        </div>

        <div className="min-w-0 flex-1 text-center">
          <TeamLogo src={match.away.logo} name={match.away.name} />
          <p className="line-clamp-2 text-xs font-semibold leading-tight text-white sm:text-sm">
            {match.away.name}
          </p>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-2 border-t border-white/[0.07] pt-3.5">
        <div className="flex min-w-0 flex-wrap items-center gap-1.5">
          {match.streams.slice(0, 4).map((stream) => (
            <span
              key={stream.id}
              className={`rounded-md border px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wide ${
                SERVER_COLORS[stream.type] || 'border-white/10 bg-white/[0.045] text-textTertiary'
              }`}
              title={stream.name}
            >
              {stream.type || 'stream'}
            </span>
          ))}
          {!hasStreams && (
            <span className="inline-flex items-center gap-1 text-[10px] text-textTertiary">
              <ShieldAlert className="h-3.5 w-3.5" />
              Sumber belum tersedia
            </span>
          )}
        </div>

        {hasStreams && match.streams.length > 4 && (
          <span className="text-[10px] text-textTertiary">+{match.streams.length - 4}</span>
        )}

        {canWatch ? (
          <button
            type="button"
            onClick={() => onWatch(match)}
            className="inline-flex min-h-[38px] flex-shrink-0 items-center gap-1.5 rounded-full bg-accent px-3.5 py-1.5 text-[11px] font-bold text-white shadow-glow transition hover:bg-accentHover"
          >
            <Play className="h-3.5 w-3.5 fill-current" />
            {isLive ? 'Watch Live' : 'Watch'}
          </button>
        ) : (
          <span className="inline-flex flex-shrink-0 items-center gap-1 rounded-full border border-white/10 bg-white/[0.045] px-2.5 py-1 text-[10px] text-textTertiary">
            <Tv className="h-3.5 w-3.5" />
            {hasStreams ? 'DRM' : 'No stream'}
          </span>
        )}
      </div>
    </div>
  )
}

export function MatchGrid({ matches = [], onWatch }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2">
      {matches.map((match) => (
        <MatchCard key={match.id} match={match} onWatch={onWatch} />
      ))}
    </div>
  )
}

export default MatchCard

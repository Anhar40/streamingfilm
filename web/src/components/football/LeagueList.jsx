import { useState } from 'react'
import { Trophy } from 'lucide-react'

function LeagueLogo({ src }) {
  const [failed, setFailed] = useState(false)
  if (!src || failed) {
    return (
      <div className="flex h-11 w-11 flex-shrink-0 items-center justify-center rounded-xl border border-white/10 bg-white/[0.045] text-textTertiary">
        <Trophy className="h-5 w-5" />
      </div>
    )
  }
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className="h-11 w-11 flex-shrink-0 rounded-xl object-contain"
    />
  )
}

export function LeagueList({ leagues = [] }) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {leagues.map((league, index) => (
        <div
          key={`${league.name}-${index}`}
          className="group flex items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.035] p-4 transition duration-200 hover:border-white/20 hover:bg-white/[0.055]"
        >
          <LeagueLogo src={league.logo} />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold text-white">{league.name}</p>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-textTertiary">
              <span>{league.matches} pertandingan</span>
              {league.live > 0 && (
                <span className="inline-flex items-center gap-1 text-red-300">
                  <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
                  {league.live} live
                </span>
              )}
              {league.upcoming > 0 && (
                <span className="text-textSecondary">{league.upcoming} upcoming</span>
              )}
            </div>
          </div>
        </div>
      ))}
    </div>
  )
}

export default LeagueList

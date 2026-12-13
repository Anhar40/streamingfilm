import { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Info, Play, RefreshCw, ShieldAlert, Wifi } from 'lucide-react'
import { formatMatchTime } from '../../utils/format'
import { isPlayableStream, streamKind } from '../../utils/normalize'
import VideoPlayer from '../player/VideoPlayer'
import LiveBadge from './LiveBadge'

/* Shared UI class tokens — mirrors the movie player page. */
const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50'
const touch = 'touch-manipulation select-none transition active:scale-[0.97]'
const pill = `inline-flex min-h-[40px] flex-shrink-0 items-center gap-2 rounded-full bg-white/[0.08] px-4 text-sm font-medium text-white hover:bg-white/[0.14] disabled:pointer-events-none disabled:opacity-35 ${touch} ${focusRing}`

function TeamRow({ team, align = 'left' }) {
  return (
    <div className={`flex min-w-0 items-center gap-2 ${align === 'right' ? 'flex-row-reverse text-right' : ''}`}>
      {team?.logo ? (
        <img
          src={team.logo}
          alt=""
          loading="lazy"
          onError={(event) => {
            event.currentTarget.style.display = 'none'
          }}
          className="h-7 w-7 flex-shrink-0 rounded-full object-contain"
        />
      ) : (
        <span className="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.055] text-[9px] font-bold text-textSecondary">
          {(team?.name || '?').slice(0, 2).toUpperCase()}
        </span>
      )}
      <span className="truncate text-sm font-semibold text-white">{team?.name || 'Tim'}</span>
    </div>
  )
}

export default function FootballWatch({ match, onBack, bleed = true, stacked = false }) {
  const streams = useMemo(() => (Array.isArray(match?.streams) ? match.streams : []), [match])
  const playable = useMemo(
    () => streams.filter((stream) => isPlayableStream(stream) && stream.type !== 'drm'),
    [streams],
  )

  const [selectedId, setSelectedId] = useState(() => {
    const preferred = playable.find((stream) => stream.type === 'direct') || playable[0]
    return preferred?.id || ''
  })
  const [reloadToken, setReloadToken] = useState(0)
  const [notice, setNotice] = useState('')

  const selected =
    playable.find((stream) => stream.id === selectedId) || playable[0] || null
  const kind = selected ? streamKind(selected.url) : ''
  const isLive = match?.status === 'live'

  // Streams can change when the live list refreshes; keep the selection valid.
  // Proxy URLs carry a short-lived token, so ids can rotate on refresh; prefer
  // the same server name instead of silently jumping back to the first one.
  useEffect(() => {
    if (!playable.length) return
    if (playable.some((stream) => stream.id === selectedId)) return
    const previous = streams.find((stream) => stream.id === selectedId)
    const sameName = previous
      ? playable.find(
          (stream) => stream.name === previous.name && stream.type === previous.type,
        )
      : null
    setSelectedId((sameName || playable[0]).id)
  }, [playable, selectedId, streams])

  const selectStream = (id) => {
    setNotice('')
    setSelectedId(id)
  }

  useEffect(() => {
    if (!notice) return undefined
    const timer = setTimeout(() => setNotice(''), 9000)
    return () => clearTimeout(timer)
  }, [notice])

  const sources = useMemo(
    () => playable.map((stream) => ({ id: stream.id, label: stream.name || 'Server' })),
    [playable],
  )
  const qualities = useMemo(
    () => (selected ? [{ id: 'live', label: isLive ? 'Live' : 'Auto' }] : []),
    [selected, isLive],
  )

  if (!match) return null

  const title = `${match.home?.name || 'Home'} vs ${match.away?.name || 'Away'}`
  const playerFrame = bleed
    ? '-mx-4 overflow-hidden bg-black sm:mx-0 sm:rounded-2xl'
    : 'overflow-hidden rounded-xl bg-black'
  const gridClass = stacked
    ? 'grid gap-4'
    : 'grid gap-4 lg:gap-6 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_420px]'

  return (
    <div className="animate-fade-in w-full pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      {onBack && (
        <button
          type="button"
          onClick={onBack}
          className={`mb-3 inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-white/[0.06] px-3.5 text-xs font-semibold text-textSecondary transition hover:bg-white/10 hover:text-white sm:mb-4 ${touch} ${focusRing}`}
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Kembali ke daftar pertandingan
        </button>
      )}

      <div className={gridClass}>
        {/* ================= MAIN COLUMN ================= */}
        <div className="min-w-0">
          <div className={playerFrame}>
            {selected ? (
              <VideoPlayer
                src={selected.url}
                title={title}
                episodeLabel={[match.league, formatMatchTime(match.time)].filter(Boolean).join(' • ')}
                startTime={0}
                startKey={selected.id}
                autoPlay
                reloadToken={reloadToken}
                qualities={qualities}
                selectedQuality="live"
                sources={sources}
                selectedSource={selected.id}
                onSourceChange={(sourceId) => selectStream(sourceId)}
                onRetry={() => {}}
                onSlowNetwork={() =>
                  setNotice(
                    'Jaringan lambat terdeteksi. Pemutar mencoba pulih otomatis; jika masih tersendat, pilih server lain di daftar sumber.',
                  )
                }
                subtitles={[]}
                selectedSubtitle=""
                audioTracks={[]}
                hideSettingsTabs={['subtitle', 'audio']}
              />
            ) : (
              <div className="flex aspect-video w-full flex-col items-center justify-center gap-3 bg-black px-6 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-full border border-white/10 bg-white/[0.045] text-textTertiary">
                  <ShieldAlert className="h-6 w-6" />
                </span>
                <p className="max-w-md text-sm leading-relaxed text-textSecondary">
                  {streams.length
                    ? 'Sumber untuk pertandingan ini tidak dapat diputar di browser (MPEG-DASH/DRM).'
                    : 'Belum ada sumber video untuk pertandingan ini.'}
                </p>
              </div>
            )}
          </div>

          {notice && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-400/25 bg-sky-500/10 px-4 py-3 text-sm text-sky-100">
              <div className="flex min-w-0 items-start gap-2">
                <Wifi className="mt-0.5 h-4 w-4 flex-shrink-0" />
                <p className="text-xs leading-relaxed text-sky-100/85">{notice}</p>
              </div>
              <button
                type="button"
                onClick={() => setNotice('')}
                className="inline-flex min-h-[32px] items-center rounded-full bg-white/10 px-3 text-xs font-semibold text-white transition hover:bg-white/15"
              >
                Tutup
              </button>
            </div>
          )}

          {/* ---------- Title ---------- */}
          <div className="mt-3 flex flex-wrap items-center gap-2 sm:mt-4">
            <LiveBadge status={match.status} />
            <span className="truncate text-[11px] font-medium text-textTertiary">{match.league}</span>
          </div>
          <h1 className="mt-1.5 line-clamp-2 text-lg font-semibold leading-snug tracking-[-0.01em] text-white sm:text-xl">
            {title}
          </h1>

          {/* ---------- Meta + actions ---------- */}
          <div className="mt-3 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-xs font-black text-white">
                {isLive ? `${match.home?.score || 0}-${match.away?.score || 0}` : 'VS'}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-white">
                  {isLive ? 'Skor saat ini' : 'Jadwal kick-off'}
                </p>
                <p className="truncate text-xs text-textTertiary">{formatMatchTime(match.time)}</p>
              </div>
            </div>

            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0 lg:pb-0 [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                onClick={() => setReloadToken((value) => value + 1)}
                disabled={!selected}
                className={pill}
              >
                <RefreshCw className="h-4 w-4" />
                Muat Ulang
              </button>
            </div>
          </div>
        </div>

        {/* ================= SIDEBAR ================= */}
        <aside className="min-w-0">
          <div className="flex flex-col gap-4">
            <section className="rounded-2xl border border-white/[0.08] bg-white/[0.035] p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-white">Informasi Pertandingan</h2>
                <LiveBadge status={match.status} />
              </div>
              <div className="mt-3 space-y-2.5">
                <TeamRow team={match.home} />
                <TeamRow team={match.away} />
                <div className="flex items-center justify-between gap-2 border-t border-white/[0.07] pt-2.5 text-xs text-textTertiary">
                  <span className="inline-flex items-center gap-1.5">
                    <Info className="h-3.5 w-3.5" />
                    {match.league || 'Liga tidak diketahui'}
                  </span>
                  <span>{formatMatchTime(match.time)}</span>
                </div>
              </div>
            </section>

            <section className="rounded-2xl border border-white/[0.08] bg-white/[0.035] p-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-white">Sumber Stream</h2>
                <span className="text-[10px] text-textTertiary">{playable.length} tersedia</span>
              </div>
              <p className="mt-1 text-[11px] leading-relaxed text-textTertiary">
                Pilih server secara manual. Pemutar tidak akan berpindah server otomatis saat terjadi
                gangguan.
              </p>
              {playable.length ? (
                <div className="mt-3 flex flex-col gap-1.5">
                  {playable.map((stream) => {
                    const active = selected?.id === stream.id
                    return (
                      <button
                        key={stream.id}
                        type="button"
                        onClick={() => selectStream(stream.id)}
                        aria-pressed={active}
                        className={`flex min-h-[40px] items-center gap-2 rounded-lg px-3 text-left text-xs font-semibold transition ${
                          active
                            ? 'bg-accent text-white'
                            : 'bg-white/[0.06] text-white/70 hover:bg-white/10 hover:text-white'
                        }`}
                      >
                        <Play className={`h-3.5 w-3.5 flex-none ${active ? 'fill-current' : 'opacity-60'}`} />
                        <span className="truncate">{stream.name || 'Server'}</span>
                        {stream.type && (
                          <span className="ml-auto rounded bg-black/25 px-1 py-0.5 text-[9px] uppercase tracking-wide">
                            {stream.type}
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
              ) : (
                <p className="mt-3 text-xs text-textSecondary">
                  {streams.length
                    ? 'Sumber yang tersedia hanya MPEG-DASH/DRM sehingga tidak bisa diputar di browser.'
                    : 'Belum ada sumber stream untuk pertandingan ini.'}
                </p>
              )}
              {selected?.proxied && (
                <p className="mt-3 text-[11px] text-emerald-300/75">
                  Stream diputar melalui proxy aman; header sumber dikirim dari server.
                </p>
              )}
              {selected && kind === 'dash' && (
                <p className="mt-3 text-[11px] text-amber-300/75">
                  Sumber ini memakai MPEG-DASH yang belum didukung pemutar browser.
                </p>
              )}
            </section>

            <section className="rounded-2xl border border-white/[0.08] bg-white/[0.035] p-4">
              <h2 className="text-sm font-semibold text-white">Tips Jaringan Lambat</h2>
              <ul className="mt-2 space-y-1.5 text-[11px] leading-relaxed text-textTertiary">
                <li>Pemutar menahan buffer lebih besar dan mencoba memulihkan stream otomatis.</li>
                <li>Jika masih tersendat, pilih server lain pada daftar di atas.</li>
                <li>Menutup aplikasi lain atau beralih ke Wi-Fi biasanya membantu.</li>
              </ul>
            </section>
          </div>
        </aside>
      </div>
    </div>
  )
}

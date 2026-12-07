import { useEffect, useMemo, useRef, useState } from 'react'
import { ExternalLink, Play, ShieldAlert, Tv, X } from 'lucide-react'
import { formatMatchTime } from '../../utils/format'
import { isPlayableStream, streamKind } from '../../utils/normalize'
import HlsVideo from '../player/HlsVideo'
import LiveBadge from './LiveBadge'

export function MatchPlayerModal({ match, onClose }) {
  const streams = useMemo(() => match?.streams || [], [match])
  const [selectedId, setSelectedId] = useState(() => {
    const preferred =
      streams.find((stream) => stream.type === 'direct' && isPlayableStream(stream)) ||
      streams.find((stream) => isPlayableStream(stream)) ||
      streams[0]
    return preferred?.id || ''
  })
  const [playerError, setPlayerError] = useState('')
  const [playerKey, setPlayerKey] = useState(0)
  const [triedIds, setTriedIds] = useState([])
  // A player can report the same failure twice (hls.js + media element).
  // Without this guard the second report would skip a healthy fallback server.
  const handledErrorForRef = useRef('')

  const selected = streams.find((stream) => stream.id === selectedId) || null
  const kind = selected ? streamKind(selected.url) : ''
  const canPlay = selected ? selected.type !== 'drm' && (kind === 'hls' || kind === 'video') : false

  const handlePlayerError = (message) => {
    if (handledErrorForRef.current === selectedId) return
    handledErrorForRef.current = selectedId
    const untried = streams.find(
      (s) => isPlayableStream(s) && s.type !== 'drm' && !triedIds.includes(s.id) && s.id !== selectedId
    )
    if (untried) {
      setTriedIds((prev) => [...prev, selectedId])
      setSelectedId(untried.id)
    } else {
      setPlayerError(message)
      setTriedIds((prev) => [...prev, selectedId])
    }
  }

  useEffect(() => {
    const handler = (event) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', handler)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', handler)
      document.body.style.overflow = previousOverflow
    }
  }, [onClose])

  useEffect(() => {
    setPlayerError('')
    handledErrorForRef.current = ''
  }, [selectedId])

  if (!match) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/85 px-3 py-5 backdrop-blur-md sm:items-center sm:px-4 sm:py-8"
      role="dialog"
      aria-modal="true"
      aria-label={`${match.home.name} vs ${match.away.name}`}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="w-full max-w-5xl overflow-hidden rounded-2xl border border-white/10 bg-[#0d0d0d] shadow-cinema">
        <div className="flex items-start justify-between gap-3 border-b border-white/[0.08] bg-white/[0.025] px-4 py-3.5 sm:px-5">
          <div className="min-w-0">
            <div className="mb-1.5 flex items-center gap-2">
              <LiveBadge status={match.status} />
              <span className="truncate text-[11px] text-textTertiary">{match.league}</span>
            </div>
            <h3 className="truncate text-base font-bold tracking-[-0.02em] text-white sm:text-lg">
              {match.home.name} <span className="px-1 font-normal text-textTertiary">vs</span> {match.away.name}
            </h3>
            <p className="mt-0.5 text-[11px] text-textTertiary">{formatMatchTime(match.time)}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.045] text-textSecondary transition hover:border-white/20 hover:bg-white/10 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="bg-black">
          {canPlay ? (
            <HlsVideo
              key={`${selected.id}-${playerKey}`}
              src={selected.url}
              className="aspect-video max-h-[58vh] w-full bg-black object-contain"
              autoPlay
              onError={handlePlayerError}
            />
          ) : (
            <div className="flex aspect-video max-h-[58vh] w-full flex-col items-center justify-center gap-3 px-6 text-center">
              <span className="flex h-14 w-14 items-center justify-center rounded-full border border-white/10 bg-white/[0.045] text-textTertiary">
                <ShieldAlert className="h-7 w-7" />
              </span>
              <p className="max-w-md text-sm leading-relaxed text-textSecondary">
                {selected
                  ? kind === 'dash'
                    ? 'Sumber ini menggunakan MPEG-DASH yang tidak didukung pemutar browser.'
                    : selected.type === 'drm'
                      ? 'Sumber ini dilindungi DRM dan tidak dapat diputar di sini.'
                      : 'Sumber ini berupa halaman pertandingan pihak ketiga, bukan video langsung.'
                  : 'Belum ada sumber video untuk pertandingan ini.'}
              </p>
              {selected && kind === 'page' && (
                <a
                  href={selected.directUrl || selected.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-secondary"
                >
                  <ExternalLink className="h-4 w-4" />
                  Buka Halaman
                </a>
              )}
            </div>
          )}
        </div>

        {playerError && (
          <div className="flex flex-col gap-2 border-t border-red-500/15 bg-red-950/30 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-red-200">{playerError}</p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setPlayerError('')
                  setPlayerKey((value) => value + 1)
                }}
                className="rounded-full border border-white/10 bg-white/[0.06] px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-white/10"
              >
                Coba lagi
              </button>
              <a
                href={selected?.directUrl || selected?.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-accentHover"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Buka Stream
              </a>
            </div>
          </div>
        )}

        {triedIds.length > 0 && (
          <div className="flex items-center gap-2 border-t border-emerald-500/15 bg-emerald-950/30 px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-xs text-emerald-200">
              {playerError
                ? `Semua server yang tersedia gagal (${triedIds.length} dicoba).`
                : `Mencoba server cadangan... (${triedIds.length} gagal)`}
            </p>
          </div>
        )}

        <div className="border-t border-white/[0.08] px-4 py-4 sm:px-5">
          <p className="mb-2.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-textTertiary">
            Sumber stream
          </p>
          {streams.length === 0 ? (
            <p className="text-sm text-textSecondary">Belum ada sumber yang tersedia.</p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {streams.map((stream) => {
                const playable = isPlayableStream(stream) && stream.type !== 'drm'
                return (
                  <button
                    key={stream.id}
                    type="button"
                    onClick={() => setSelectedId(stream.id)}
                    className={`inline-flex min-h-[38px] items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-medium transition ${
                      stream.id === selectedId
                        ? 'border-accent bg-accent text-white'
                        : 'border-white/10 bg-white/[0.045] text-textSecondary hover:border-white/20 hover:bg-white/[0.075] hover:text-white'
                    }`}
                  >
                    {playable ? <Play className="h-3.5 w-3.5" /> : <Tv className="h-3.5 w-3.5" />}
                    {stream.name}
                    <span className="rounded bg-black/25 px-1 py-0.5 text-[9px] uppercase tracking-wide">
                      {stream.type || streamKind(stream.url)}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
          {selected?.proxied && (
            <p className="mt-3 text-[11px] text-emerald-300/75">
              Stream diputar melalui proxy aman; header sumber dikirim dari server.
            </p>
          )}
          {selected?.type === 'referer' && !selected?.proxied && (
            <p className="mt-3 text-[11px] text-amber-300/75">
              Sumber ini membutuhkan header Referer. Browser tidak dapat mengirim header tersebut;
              jika pemutaran gagal, gunakan tombol buka stream.
            </p>
          )}
          {selected?.type === 'drm' && (
            <p className="mt-3 text-[11px] text-purple-300/75">
              Sumber DRM tidak akan dilewati. Pilih sumber lain yang tersedia.
            </p>
          )}
        </div>
      </div>
    </div>
  )
}

export default MatchPlayerModal

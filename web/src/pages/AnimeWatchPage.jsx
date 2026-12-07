import { useState } from 'react'
import { useSearchParams, useNavigate } from 'react-router-dom'
import { useApi } from '../hooks/useApi'
import { useSeo } from '../hooks/useSeo'
import { getAnimeEpisode } from '../services/animeService'
import { ArrowLeft } from 'lucide-react'
import { Skeleton } from '../components/common/Skeleton'
import VideoPlayer from '../components/player/VideoPlayer'

export default function AnimeWatchPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const url = searchParams.get('url') || ''
  const [reso, setReso] = useState('720p')

  const episodeResource = useApi(
    `anime-episode:${url}:${reso}`,
    ({ signal } = {}) => getAnimeEpisode(url, { reso, signal }),
    [url, reso],
    { enabled: Boolean(url) },
  )

  useSeo({
    title: 'Nonton Anime',
    description: 'Putar episode anime di Nontonin Aja.',
    path: '/anime/watch',
    robots: 'noindex, follow',
  })

  const raw = episodeResource.data || {}
  const rawData = Array.isArray(raw?.data) ? raw.data[0] : raw
  const data = rawData && typeof rawData === 'object' && !Array.isArray(rawData) ? rawData : {}
  const sourceList = Array.isArray(rawData)
    ? rawData
    : Array.isArray(data.stream)
      ? data.stream
      : Array.isArray(data.sources)
        ? data.sources
        : Array.isArray(data.links)
          ? data.links
          : []
  const sources = sourceList.filter((source) => source && typeof source === 'object')
  const streamUrl = sources[0]?.url || sources[0]?.link || sources[0]?.file || data.url || data.stream_url || data.play_url || ''

  const qualities = sources.map((s, idx) => ({
    id: s.reso || s.quality || String(idx),
    label: s.reso || s.quality || 'Default',
  }))

  // Extract episode info from data
  const episodeInfo = {
    title: data.judul || data.title || data.nama || 'Episode Anime',
    episode: data.episode || data.no || '1',
    description: data.sinopsis || data.desc || '',
    cover: data.cover || data.thumb || data.image || '',
    url: url,
  }

  const shareUrl = typeof window !== 'undefined' ? window.location.href : ''

  return (
    <div className="animate-fade-in">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            aria-label="Kembali"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/[0.045] text-textSecondary transition hover:border-white/20 hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <div>
            <span className="eyebrow text-[9px]">Now Playing</span>
            <h1 className="mt-1 text-base font-bold tracking-[-0.02em] text-white sm:text-xl">
              {episodeInfo.title}
            </h1>
            <p className="text-xs text-textTertiary">Episode {episodeInfo.episode}</p>
          </div>
        </div>
        <div className="flex gap-2">
          {['480p', '720p', '1080p'].map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setReso(r)}
              className={`rounded-full px-3 py-1 text-sm ${
                reso === r ? 'bg-accent text-white' : 'border border-white/10 bg-white/[0.04] text-textSecondary'
              }`}
            >
              {r}
            </button>
          ))}
          <button
            type="button"
            onClick={() => {
              if (navigator.share) {
                navigator.share({
                  title: episodeInfo.title,
                  text: `Nonton ${episodeInfo.title} Episode ${episodeInfo.episode} di Nontonin Aja`,
                  url: shareUrl,
                })
              } else {
                navigator.clipboard.writeText(shareUrl)
                // Show a toast notification (simplified)
                alert('URL disalin ke clipboard!')
              }
            }}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/[0.045] text-textSecondary transition hover:border-white/20 hover:text-white"
            title="Bagikan"
          >
            <svg className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8.684 13.342C9.88 12.156 11.5 11 14 11a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2a2 2 0 012-2h2.5M9 5h6M9 5a2 2 0 012 2v6a2 2 0 01-2 2H9a2 2 0 01-2-2V7a2 2 0 012-2z" />
            </svg>
          </button>
        </div>
      </div>

      {/* Episode Info Card */}
      {(episodeInfo.cover || episodeInfo.description) && (
        <div className="surface-card mb-6 rounded-xl p-6">
          <div className="flex flex-wrap gap-6">
            {episodeInfo.cover && (
              <img
                src={episodeInfo.cover}
                alt={episodeInfo.title}
                className="h-40 w-32 rounded-xl object-cover"
              />
            )}
            <div className="flex-1 min-w-[240px]">
              <h2 className="mb-3 text-lg font-semibold text-white">{episodeInfo.title}</h2>
              <p className="text-sm leading-relaxed text-textSecondary">{episodeInfo.description}</p>
              <div className="mt-4 flex flex-wrap gap-3 text-xs text-textTertiary">
                <span className="rounded-full border border-white/10 px-3 py-1">Episode {episodeInfo.episode}</span>
                <span className="rounded-full border border-white/10 px-3 py-1">Kode: {episodeInfo.url}</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {episodeResource.loading && !episodeResource.data ? (
        <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-white/[0.08] bg-[#050505]">
          <Skeleton className="h-full w-full rounded-none" />
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
            <div className="loader" />
            <p className="text-xs text-textSecondary">Menyiapkan sumber stream...</p>
          </div>
        </div>
      ) : !streamUrl ? (
        <div className="surface-card flex flex-col items-center px-6 py-14 text-center">
          <p className="text-sm font-semibold text-white">Tidak ada sumber yang dapat diputar</p>
          <button type="button" onClick={episodeResource.retry} className="btn-primary mt-5">
            Coba Lagi
          </button>
        </div>
      ) : (
        <VideoPlayer
          src={streamUrl}
          title="Anime"
          qualities={qualities}
          selectedQuality={qualities[0]?.id || ''}
          onQualityChange={() => {}}
          sources={[]}
          selectedSource=""
          onSourceChange={() => {}}
          subtitles={[]}
          selectedSubtitle=""
          onSubtitleChange={() => {}}
          subtitleTrackUrl=""
          subtitleLoading={false}
          subtitleError=""
          onProgress={() => {}}
          onEnded={() => {}}
          onRetry={episodeResource.retry}
        />
      )}
    </div>
  )
}

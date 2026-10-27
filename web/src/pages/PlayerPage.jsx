import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Film,
  Info,
  Play,
  Tv,
} from 'lucide-react'
import { useApi } from '../hooks/useApi'
import { useSeo } from '../hooks/useSeo'
import { getCaptions, getDetail, getStreams } from '../services/movieService'
import { getEpisodes } from '../services/seriesService'
import { getProgressEntries, saveProgress } from '../utils/progress'
import { loadSubtitleTrack } from '../utils/subtitles'
import { isPlayableStream } from '../utils/normalize'
import { absoluteUrl } from '../utils/seo'
import { formatClock, formatSize } from '../utils/format'
import { detailPosterImage } from '../utils/images'
import VideoPlayer from '../components/player/VideoPlayer'
import { ErrorState } from '../components/common/States'
import { Skeleton } from '../components/common/Skeleton'

function sourceRank(stream) {
  const source = stream.source || ''
  // Tie-breaker: unsigned native CDN streams are less likely to expire.
  if (/native/i.test(source)) return 0
  if (/web\s*cdn/i.test(source)) return 1
  return 2
}

function sourceLabel(stream) {
  const source = stream.source || ''
  let label = 'Server'
  if (/native/i.test(source)) label = 'Native'
  else if (/web\s*dash/i.test(source)) label = 'DASH'
  else if (/web\s*cdn/i.test(source)) label = 'Web CDN'
  else label = source.replace(/\s*\(.*?\)\s*/g, ' ').trim().slice(0, 18) || 'Server'

  const seconds = Number(stream.durationSec || 0)
  if (seconds > 0 && seconds < 120) return `${label} (${formatClock(seconds)})`
  return label
}

function buildQualities(streams) {
  const sorted = streams
    .filter((stream) => isPlayableStream(stream))
    .sort((a, b) => {
      const qualityDiff = b.qualityValue - a.qualityValue
      if (qualityDiff) return qualityDiff
      // A very small file with a short duration is usually a trailer/sample.
      // Prefer the source that carries the full-length video.
      const sizeDiff = Number(b.sizeMb || 0) - Number(a.sizeMb || 0)
      if (sizeDiff) return sizeDiff
      const rankDiff = sourceRank(a) - sourceRank(b)
      if (rankDiff) return rankDiff
      return (a.format === 'MP4' ? 0 : 1) - (b.format === 'MP4' ? 0 : 1)
    })

  const groups = new Map()
  sorted.forEach((stream) => {
    const bucket = stream.qualityValue || stream.quality || 'default'
    if (!groups.has(bucket)) {
      groups.set(bucket, {
        id: `quality:${bucket}`,
        label: stream.quality || `${stream.qualityValue}p`,
        sources: [],
      })
    }
    groups.get(bucket).sources.push({
      id: stream.id,
      label: sourceLabel(stream),
      stream,
    })
  })

  return Array.from(groups.values())
}

function adjacentEpisode(seasons, season, episode, direction) {
  if (!seasons.length) return null
  const index = seasons.findIndex((item) => item.season === season)
  if (index < 0) return null
  const current = seasons[index]

  if (direction > 0) {
    if (episode < current.episodeCount) return { season, episode: episode + 1 }
    const next = seasons[index + 1]
    return next ? { season: next.season, episode: 1 } : null
  }

  if (episode > 1) return { season, episode: episode - 1 }
  const previous = seasons[index - 1]
  return previous ? { season: previous.season, episode: previous.episodeCount } : null
}

export default function PlayerPage() {
  const { type, subjectId } = useParams()
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()

  const isSeries = type === 'series'
  const season = isSeries ? Math.max(1, Number(searchParams.get('se')) || 1) : 0
  const episode = isSeries ? Math.max(1, Number(searchParams.get('ep')) || 1) : 0

  const [selectedQuality, setSelectedQuality] = useState('')
  const [selectedSource, setSelectedSource] = useState('')
  const [selectedSubtitle, setSelectedSubtitle] = useState('')
  const [subtitleTrack, setSubtitleTrack] = useState({ id: '', url: '' })
  const [subtitleLoading, setSubtitleLoading] = useState(false)
  const [subtitleError, setSubtitleError] = useState('')
  const [startTime, setStartTime] = useState(0)
  const [ended, setEnded] = useState(false)
  const lastSavedRef = useRef(0)

  const detail = useApi(
    `detail:${subjectId}`,
    ({ signal } = {}) => getDetail(subjectId, { signal }),
    [subjectId],
    { staleTime: 10 * 60 * 1000 },
  )

  const streamsResource = useApi(
    `stream:${subjectId}:${season}:${episode}`,
    ({ signal } = {}) =>
      getStreams(subjectId, {
        season,
        episode,
        detailPath: detail.data?.detail_path,
        signal,
      }),
    [subjectId, season, episode],
    {
      enabled: Boolean(subjectId) && (Boolean(detail.data) || Boolean(detail.error)),
      staleTime: 45 * 1000,
    },
  )

  const captionsResource = useApi(
    `captions:${subjectId}:${season}:${episode}`,
    ({ signal } = {}) => getCaptions(subjectId, { season, episode, signal }),
    [subjectId, season, episode],
    { enabled: Boolean(subjectId), staleTime: 60 * 1000 },
  )

  const episodesResource = useApi(
    `episodes:${subjectId}`,
    ({ signal } = {}) => getEpisodes(subjectId, { signal }),
    [subjectId],
    { enabled: Boolean(subjectId) && isSeries, staleTime: 10 * 60 * 1000 },
  )

  const streams = useMemo(
    () => streamsResource.data?.streams || [],
    [streamsResource.data],
  )
  const qualities = useMemo(() => buildQualities(streams), [streams])
  const captions = useMemo(() => captionsResource.data || [], [captionsResource.data])
  const seasons = useMemo(() => episodesResource.data || [], [episodesResource.data])

  const currentQuality = qualities.find((quality) => quality.id === selectedQuality) || qualities[0]
  const currentSources = useMemo(() => currentQuality?.sources || [], [currentQuality])
  const currentSource = currentSources.find((source) => source.id === selectedSource) || currentSources[0]
  const currentStream = currentSource?.stream || null
  const longestDuration = useMemo(
    () => Math.max(0, ...streams.map((stream) => Number(stream.durationSec) || 0)),
    [streams],
  )
  const isShortSource =
    Boolean(currentStream) &&
    Number(currentStream.durationSec) > 0 &&
    longestDuration > Number(currentStream.durationSec) * 2

  const goToNextSource = () => {
    if (currentSources.length < 2) return
    const index = currentSources.findIndex((source) => source.id === currentSource?.id)
    const next = currentSources[(index + 1) % currentSources.length]
    if (next) setSelectedSource(next.id)
  }

  const changeQuality = (qualityId) => {
    setSelectedQuality(qualityId)
    setSelectedSource('')
  }

  useEffect(() => {
    if (!qualities.length) {
      if (selectedQuality) setSelectedQuality('')
      return
    }
    if (!qualities.some((quality) => quality.id === selectedQuality)) {
      setSelectedQuality(qualities[0].id)
    }
  }, [qualities, selectedQuality])

  useEffect(() => {
    if (!currentSources.length) return
    if (!currentSources.some((source) => source.id === selectedSource)) {
      setSelectedSource(currentSources[0].id)
    }
  }, [currentSources, selectedSource])

  useEffect(() => {
    setSelectedSubtitle('')
    setSubtitleTrack({ id: '', url: '' })
    setSubtitleError('')
    setEnded(false)
    lastSavedRef.current = 0

    const saved = getProgressEntries().find(
      (entry) =>
        entry.id === String(subjectId) &&
        entry.type === type &&
        (entry.season || 0) === season &&
        (entry.episode || 0) === episode,
    )
    if (saved && Number(saved.position) > 5) {
      const remaining = Number(saved.duration) - Number(saved.position)
      if (!Number(saved.duration) || remaining > 10) {
        setStartTime(Number(saved.position))
        return
      }
    }
    setStartTime(0)
  }, [subjectId, type, season, episode])

  useEffect(() => {
    if (!selectedSubtitle) {
      setSubtitleTrack((current) => (current.url ? { id: '', url: '' } : current))
      setSubtitleLoading(false)
      setSubtitleError('')
      return undefined
    }
    const caption = captions.find((item) => item.id === selectedSubtitle)
    if (!caption) return undefined

    const controller = new AbortController()
    let objectUrl = ''
    setSubtitleLoading(true)
    setSubtitleError('')

    loadSubtitleTrack(caption.url, { signal: controller.signal })
      .then((url) => {
        if (controller.signal.aborted) {
          URL.revokeObjectURL(url)
          return
        }
        objectUrl = url
        setSubtitleTrack({ id: caption.id, url })
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setSubtitleError(error.message)
          setSubtitleTrack({ id: '', url: '' })
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setSubtitleLoading(false)
      })

    return () => {
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [selectedSubtitle, captions])

  const previousEpisode = isSeries ? adjacentEpisode(seasons, season, episode, -1) : null
  const nextEpisode = isSeries ? adjacentEpisode(seasons, season, episode, 1) : null

  const goToEpisode = (target) => {
    if (!target) return
    navigate(`/watch/series/${encodeURIComponent(subjectId)}?se=${target.season}&ep=${target.episode}`, {
      replace: true,
    })
  }

  const handleProgress = useCallback(
    (position, duration) => {
      if (!detail.data || !duration) return
      // Never persist progress from a short trailer/sample source as if it were
      // the full movie or episode.
      if (isShortSource) return
      if (lastSavedRef.current && Math.abs(position - lastSavedRef.current) < 5) return
      lastSavedRef.current = position
      saveProgress({
        id: String(subjectId),
        type,
        title: detail.data.title || 'Untitled',
        cover: detail.data.cover || '',
        year: (detail.data.release_date || '').slice(0, 4),
        season,
        episode,
        position,
        duration,
      })
    },
    [detail.data, subjectId, type, season, episode, isShortSource],
  )

  const detailHref = `/${isSeries ? 'series' : 'movie'}/${encodeURIComponent(subjectId)}`
  const title = detail.data?.title || 'Player'
  const poster = detail.data?.cover ? detailPosterImage(detail.data.cover) : ''

  const unsupportedStreams = streams.filter((stream) => !isPlayableStream(stream))
  const subtitleOptions = captions.map((caption) => ({
    id: caption.id,
    language: caption.language,
  }))

  useSeo({
    title: `Nonton ${title}${isSeries ? ` Season ${season} Episode ${episode}` : ''}`,
    description: `Putar ${title}${isSeries ? ` season ${season} episode ${episode}` : ''} di MovieBox dengan pilihan kualitas, server, dan subtitle.`,
    path: detailHref,
    type: isSeries ? 'video.tv_show' : 'video.movie',
    image: poster ? absoluteUrl(poster) : undefined,
    imageAlt: `Poster ${title}`,
    robots: 'noindex, follow',
  })

  return (
    <div className="animate-fade-in">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 sm:mb-5">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            to={detailHref}
            aria-label="Kembali ke detail"
            className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.045] text-textSecondary transition hover:border-white/20 hover:bg-white/[0.08] hover:text-white"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <span className="eyebrow text-[9px]">Now Playing</span>
            <h1 className="mt-1 truncate text-base font-bold tracking-[-0.02em] text-white sm:text-xl">
              {title}
            </h1>
            <p className="mt-0.5 text-[11px] text-textTertiary">
              {isSeries ? `Season ${season} • Episode ${episode}` : 'Movie'}
              {detail.data?.release_date ? ` • ${detail.data.release_date.slice(0, 4)}` : ''}
            </p>
          </div>
        </div>

        {isSeries && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!previousEpisode}
              onClick={() => goToEpisode(previousEpisode)}
              className="btn-ghost min-h-[38px] px-3 disabled:opacity-35"
            >
              <ChevronLeft className="h-4 w-4" />
              <span className="hidden sm:inline">Episode sebelumnya</span>
              <span className="sm:hidden">Prev</span>
            </button>
            <button
              type="button"
              disabled={!nextEpisode}
              onClick={() => goToEpisode(nextEpisode)}
              className="btn-primary min-h-[38px] px-3.5 disabled:opacity-35"
            >
              <span className="hidden sm:inline">Episode berikutnya</span>
              <span className="sm:hidden">Next</span>
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {streamsResource.loading && !streamsResource.data ? (
        <div>
          <div className="relative aspect-video w-full overflow-hidden rounded-2xl border border-white/[0.08] bg-[#050505]">
            <Skeleton className="h-full w-full rounded-none" />
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
              <div className="loader" />
              <p className="text-xs text-textSecondary">Menyiapkan sumber stream...</p>
            </div>
          </div>
        </div>
      ) : streamsResource.error ? (
        <ErrorState message={streamsResource.error.message} onRetry={streamsResource.retry} />
      ) : !currentStream ? (
        <div className="surface-card flex flex-col items-center px-6 py-14 text-center">
          <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-full border border-white/10 bg-white/[0.045] text-textTertiary">
            <Film className="h-7 w-7" />
          </span>
          <p className="text-sm font-semibold text-white">Tidak ada sumber yang dapat diputar</p>
          <p className="mx-auto mt-2 max-w-lg text-sm leading-relaxed text-textSecondary">
            {streams.length === 0
              ? 'API tidak mengembalikan sumber video untuk judul/episode ini.'
              : `${unsupportedStreams.length} sumber tersedia tetapi menggunakan format yang tidak didukung pemutar browser (mis. MPEG-DASH).`}
          </p>
          <button type="button" onClick={streamsResource.retry} className="btn-primary mt-5">
            Coba Lagi
          </button>
        </div>
      ) : (
        <>
          <VideoPlayer
            src={currentStream.url}
            poster={poster}
            title={title}
            episodeLabel={isSeries ? `Season ${season} • Episode ${episode}` : ''}
            startTime={startTime}
            startKey={`${subjectId}-${season}-${episode}`}
            qualities={qualities.map((quality) => ({ id: quality.id, label: quality.label }))}
            selectedQuality={currentQuality?.id || ''}
            onQualityChange={changeQuality}
            subtitles={subtitleOptions}
            selectedSubtitle={selectedSubtitle}
            onSubtitleChange={setSelectedSubtitle}
            subtitleTrackUrl={subtitleTrack.url}
            subtitleLoading={subtitleLoading}
            subtitleError={subtitleError}
            onProgress={handleProgress}
            onEnded={() => setEnded(true)}
            onNextSource={currentSources.length > 1 ? goToNextSource : undefined}
            onRetry={streamsResource.retry}
            episodeNavigation={
              isSeries && (previousEpisode || nextEpisode)
                ? {
                    hasPrevious: Boolean(previousEpisode),
                    hasNext: Boolean(nextEpisode),
                    onPrevious: () => goToEpisode(previousEpisode),
                    onNext: () => goToEpisode(nextEpisode),
                  }
                : undefined
            }
          />

          {isShortSource && (
            <div className="mt-3 rounded-xl border border-amber-500/20 bg-amber-500/[0.07] p-3 text-xs leading-relaxed text-amber-200/90">
              Sumber ini hanya berisi cuplikan {formatClock(currentStream.durationSec)} dari durasi
              penuh {formatClock(longestDuration)}. Pilih server lain untuk versi lengkap bila
              tersedia.
            </div>
          )}

          {ended && (
            <div className="mt-3 flex flex-col items-start justify-between gap-3 rounded-xl border border-accent/20 bg-accent/[0.06] p-4 sm:flex-row sm:items-center">
              <p className="text-sm text-white">
                {isSeries ? 'Episode selesai.' : 'Video selesai diputar.'}
              </p>
              <div className="flex flex-wrap gap-2">
                {nextEpisode && (
                  <button
                    type="button"
                    onClick={() => goToEpisode(nextEpisode)}
                    className="btn-primary min-h-[38px] px-3.5 text-xs"
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Episode berikutnya
                  </button>
                )}
                <Link to={detailHref} className="btn-secondary min-h-[38px] px-3.5 text-xs">
                  <Info className="h-4 w-4" />
                  Lihat Detail
                </Link>
              </div>
            </div>
          )}

          <div className="surface-card mt-4 p-4 sm:p-5">
            <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 rounded-full border border-accent/20 bg-accent/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-red-300">
                    <Tv className="h-3.5 w-3.5" />
                    {currentStream.format || 'Video'}
                  </span>
                  <span className="chip">{currentStream.quality || 'Default'}</span>
                  {currentStream.codec && <span className="chip">{currentStream.codec}</span>}
                  {currentStream.sizeMb > 0 && <span className="chip">{formatSize(currentStream.sizeMb)}</span>}
                </div>
                <p className="mt-3 line-clamp-2 text-[11px] text-textTertiary">
                  Sumber: {currentStream.source || 'Tidak diketahui'}
                </p>
                <p className="mt-1 max-w-2xl text-[11px] leading-relaxed text-textTertiary">
                  Stream diputar melalui proxy aman. Jika pemutaran gagal, coba server atau
                  kualitas lain; URL sumber mungkin sudah kedaluwarsa.
                </p>
              </div>

              <div className="flex w-full flex-col gap-3 sm:max-w-xs">
                <label className="text-[11px] font-medium text-textSecondary">
                  Kualitas
                  <select
                    value={currentQuality?.id || ''}
                    onChange={(event) => changeQuality(event.target.value)}
                    className="input-dark mt-1 h-[40px] px-3 text-sm"
                  >
                    {qualities.map((quality) => (
                      <option key={quality.id} value={quality.id}>
                        {quality.label} • {quality.sources[0]?.stream.format || 'Video'}
                      </option>
                    ))}
                  </select>
                </label>
                {currentSources.length > 1 && (
                  <label className="text-[11px] font-medium text-textSecondary">
                    Server
                    <select
                      value={currentSource?.id || ''}
                      onChange={(event) => setSelectedSource(event.target.value)}
                      className="input-dark mt-1 h-[40px] px-3 text-sm"
                    >
                      {currentSources.map((source) => (
                        <option key={source.id} value={source.id}>
                          {source.label} • {source.stream.format}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="text-[11px] font-medium text-textSecondary">
                  Subtitle
                  <select
                    value={selectedSubtitle}
                    onChange={(event) => setSelectedSubtitle(event.target.value)}
                    disabled={captions.length === 0}
                    className="input-dark mt-1 h-[40px] px-3 text-sm disabled:opacity-50"
                  >
                    <option value="">Off</option>
                    {captions.map((caption) => (
                      <option key={caption.id} value={caption.id}>
                        {caption.language}
                      </option>
                    ))}
                  </select>
                </label>
                {subtitleError && <p className="text-[11px] text-red-300">{subtitleError}</p>}
                {captionsResource.error && (
                  <p className="text-[11px] text-textTertiary">
                    Track subtitle tidak dapat dimuat dari API.
                  </p>
                )}
                {captions.length === 0 && !captionsResource.loading && (
                  <p className="text-[11px] text-textTertiary">Tidak ada track subtitle untuk judul ini.</p>
                )}
              </div>
            </div>

            {unsupportedStreams.length > 0 && (
              <p className="mt-4 border-t border-white/[0.07] pt-3 text-[11px] text-textTertiary">
                {unsupportedStreams.length} sumber lain tidak ditampilkan karena formatnya tidak
                didukung pemutar HTML5 (mis. DASH).
              </p>
            )}
          </div>
        </>
      )}

      {detail.error && !streamsResource.loading && (
        <p className="mt-3 text-[11px] text-textTertiary">
          Metadata judul tidak dapat dimuat; pemutaran tetap menggunakan ID dari URL.
        </p>
      )}
    </div>
  )
}

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import {
  Check,
  ChevronDown,
  Film,
  Info,
  ListVideo,
  Play,
  Share2,
  SkipBack,
  SkipForward,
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
        value: Number(stream.qualityValue) || 0,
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



// ---------------------------------------------------------------------------
// Network-aware quality selection
// ---------------------------------------------------------------------------
function networkHint() {
  if (typeof navigator === 'undefined') return null
  const conn =
    navigator.connection || navigator.mozConnection || navigator.webkitConnection || null
  if (!conn) return null
  const downlink = Number(conn.downlink)
  return {
    effectiveType: String(conn.effectiveType || '').toLowerCase(),
    downlink: Number.isFinite(downlink) && downlink > 0 ? downlink : null,
    saveData: Boolean(conn.saveData),
  }
}

function targetQualityForNetwork(hint) {
  if (!hint) return null
  if (hint.saveData) return 480
  if (hint.effectiveType === 'slow-2g' || hint.effectiveType === '2g') return 360
  if (hint.effectiveType === '3g') return 480
  // `effectiveType` is coarser but far more reliable than `downlink`, so it
  // wins when present. The byte-rate hint is only used as a fallback.
  if (hint.effectiveType === '4g') return 1080
  if (hint.downlink !== null) {
    if (hint.downlink <= 0.7) return 360
    if (hint.downlink <= 1.6) return 480
    if (hint.downlink <= 3.5) return 720
    return 1080
  }
  return null
}

// Picks the best quality that still streams comfortably on the current network.
function pickNetworkQuality(qualities) {
  if (!qualities.length) return ''
  const target = targetQualityForNetwork(networkHint())
  if (!target) return qualities[0].id
  const ascending = [...qualities].sort((a, b) => (a.value || 0) - (b.value || 0))
  const fitting = ascending.filter((quality) => (quality.value || 0) <= target)
  return (fitting[fitting.length - 1] || ascending[0]).id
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

function pickCaption(captions, excludeIds = []) {
  const exclude = new Set(excludeIds)
  const candidates = captions.filter((caption) => caption?.id && !exclude.has(caption.id))
  if (!candidates.length) return null
  return (
    candidates.find(
      (caption) => /ind/i.test(caption.language || '') || /^id$/i.test(caption.code || ''),
    ) ||
    candidates.find(
      (caption) =>
        /english/i.test(caption.language || '') || /^en$/i.test(caption.code || ''),
    ) ||
    candidates[0]
  )
}

/* Shared UI class tokens (styling only) */
const focusRing =
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/50'
const touch = 'touch-manipulation select-none transition active:scale-[0.97]'
// Edge-to-edge on phones (like YouTube). If your page wrapper has no 16px side
// padding, remove "-mx-4".
const playerFrame = '-mx-4 overflow-hidden bg-black sm:mx-0 sm:rounded-2xl'
const pill = `inline-flex min-h-[40px] flex-shrink-0 items-center gap-2 rounded-full bg-white/[0.08] px-4 text-sm font-medium text-white hover:bg-white/[0.14] disabled:pointer-events-none disabled:opacity-35 ${touch} ${focusRing}`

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
  const [subtitleNotice, setSubtitleNotice] = useState('')
  const [failedSubtitles, setFailedSubtitles] = useState([])
  const [audioTracks, setAudioTracks] = useState([])
  const [selectedAudioTrack, setSelectedAudioTrack] = useState(null)
  const [audioStreams, setAudioStreams] = useState([])
  const [audioLoading, setAudioLoading] = useState(false)
  const [audioError, setAudioError] = useState('')
  const [qualityNotice, setQualityNotice] = useState('')
  const [startTime, setStartTime] = useState(0)
  const playbackPositionRef = useRef(0)
  const [ended, setEnded] = useState(false)
  const [copied, setCopied] = useState(false)
  const [expanded, setExpanded] = useState(false)
  const lastSavedRef = useRef(0)
  const autoSubtitleRef = useRef('')
  const subtitleTokenRetryRef = useRef('')
  const sourceFailuresRef = useRef(0)
  const lastSourceSwitchRef = useRef(0)
  const qualityManualRef = useRef(false)
  const lastQualityDropRef = useRef(0)
  const audioTracksRef = useRef([])
  const audioSwitchIdRef = useRef(0)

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

  const baseStreams = useMemo(
    () => streamsResource.data?.streams || [],
    [streamsResource.data],
  )

  const usingAlternateAudio =
    Boolean(selectedAudioTrack?.subject_id) &&
    String(selectedAudioTrack.subject_id) !== String(subjectId)

  const streams = useMemo(() => {
    if (usingAlternateAudio) return audioStreams
    return baseStreams
  }, [usingAlternateAudio, audioStreams, baseStreams])
  const qualities = useMemo(() => buildQualities(streams), [streams])
  const captions = useMemo(() => captionsResource.data || [], [captionsResource.data])
  const retryCaptions = captionsResource.retry
  const seasons = useMemo(() => episodesResource.data || [], [episodesResource.data])

  const currentQuality = useMemo(
    () => qualities.find((quality) => quality.id === selectedQuality) || qualities[0],
    [qualities, selectedQuality],
  )
  const currentSources = useMemo(() => currentQuality?.sources || [], [currentQuality])
  const currentSource = useMemo(
    () => currentSources.find((source) => source.id === selectedSource) || currentSources[0],
    [currentSources, selectedSource],
  )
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
    const now = Date.now()
    // Backoff to avoid hammering upstream/CDN when sources are rate-limited.
    if (now - lastSourceSwitchRef.current < 8000) return
    lastSourceSwitchRef.current = now

    // Stop automatic server hopping once every source has failed twice; the
    // player then shows the error instead of reloading forever.
    if (sourceFailuresRef.current >= currentSources.length * 2) {
      sourceFailuresRef.current = 0
      return
    }
    sourceFailuresRef.current += 1
    const index = currentSources.findIndex((source) => source.id === currentSource?.id)
    const next = currentSources[(index + 1) % currentSources.length]
    if (next) setSelectedSource(next.id)
  }

  const changeQuality = (qualityId) => {
    qualityManualRef.current = true
    sourceFailuresRef.current = 0
    setSelectedSource('')
    setSelectedQuality(qualityId)
    setQualityNotice('')
  }

  const changeSource = (sourceId) => {
    sourceFailuresRef.current = 0
    setSelectedSource(sourceId)
  }

  // Called by the player when buffering drags on. Moves one step down the
  // quality list (which is sorted best-first) unless the user picked a
  // quality manually.
  const handleSlowNetwork = useCallback(() => {
    if (qualityManualRef.current) return
    if (!qualities.length) return
    const now = Date.now()
    if (now - lastQualityDropRef.current < 25000) return
    const index = qualities.findIndex((quality) => quality.id === selectedQuality)
    if (index < 0 || index >= qualities.length - 1) {
      setQualityNotice('Jaringan terdeteksi lambat. Jika masih tersendat, coba turunkan kualitas manual.')
      return
    }
    lastQualityDropRef.current = now
    const next = qualities[index + 1]
    sourceFailuresRef.current = 0
    setSelectedSource('')
    setSelectedQuality(next.id)
    setQualityNotice(`Jaringan lambat: kualitas diturunkan otomatis ke ${next.label} agar pemutaran lancar.`)
  }, [qualities, selectedQuality])

  useEffect(() => {
    if (!qualityNotice) return undefined
    const timer = setTimeout(() => setQualityNotice(''), 8000)
    return () => clearTimeout(timer)
  }, [qualityNotice])

  useEffect(() => {
    if (!qualities.length) {
      if (selectedQuality) setSelectedQuality('')
      return
    }
    if (selectedQuality) {
      if (qualities.some((quality) => quality.id === selectedQuality)) {
        return
      }
      // Keep the same label across source/episode changes; otherwise fall back
      // to a network-appropriate quality instead of always the heaviest file.
      const current = qualities.find((q) => q.label === currentQuality?.label)
      if (current) {
        setSelectedQuality(current.id)
        return
      }
      setSelectedQuality(pickNetworkQuality(qualities))
      return
    }
    setSelectedQuality(pickNetworkQuality(qualities))
  }, [qualities, selectedQuality, currentQuality?.label])

  // React to network upgrades/downgrades (Chrome/Android expose this) without
  // touching a quality the user chose by hand.
  useEffect(() => {
    if (typeof navigator === 'undefined') return undefined
    const conn =
      navigator.connection || navigator.mozConnection || navigator.webkitConnection
    if (!conn?.addEventListener) return undefined
    const onConnectionChange = () => {
      if (qualityManualRef.current) return
      if (!qualities.length) return
      const next = pickNetworkQuality(qualities)
      if (next && next !== selectedQuality) setSelectedQuality(next)
    }
    conn.addEventListener('change', onConnectionChange)
    return () => conn.removeEventListener('change', onConnectionChange)
  }, [qualities, selectedQuality])

  useEffect(() => {
    if (!currentSources.length) return
    if (selectedSource && currentSources.some((source) => source.id === selectedSource)) {
      return
    }
    setSelectedSource(currentSources[0].id)
  }, [currentSources, selectedSource])

  useEffect(() => {
    setSubtitleTrack({ id: '', url: '' })
    setSubtitleError('')
    setSubtitleNotice('')
    setSubtitleLoading(false)
    setFailedSubtitles([])
    setSelectedSubtitle('')
    autoSubtitleRef.current = ''
    subtitleTokenRetryRef.current = ''
    sourceFailuresRef.current = 0
    setEnded(false)
    lastSavedRef.current = 0
    playbackPositionRef.current = 0
    // Dubs belong to the series/movie, not to a single episode, so keep the
    // list across episode changes. Only the selected track is reset (back to
    // original audio) and any in-flight dub request is invalidated.
    audioSwitchIdRef.current += 1
    setSelectedAudioTrack(null)
    setAudioStreams([])
    setAudioError('')
    setAudioLoading(false)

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
    if (!captions.length) return
    const titleKey = `${subjectId}-${season}-${episode}`
    if (autoSubtitleRef.current === titleKey) return
    autoSubtitleRef.current = titleKey
    const best = pickCaption(captions)
    if (best) setSelectedSubtitle(best.id)
  }, [captions, subjectId, season, episode])

  useEffect(() => {
    if (!selectedSubtitle) {
      setSubtitleTrack((current) => (current.url ? { id: '', url: '' } : current))
      setSubtitleLoading(false)
      setSubtitleError('')
      return undefined
    }
    const caption = captions.find((item) => item.id === selectedSubtitle)
    if (!caption) {
      // The selected id is stale (title/episode changed or captions refreshed).
      const best = pickCaption(captions)
      if (best && best.id !== selectedSubtitle) {
        setSelectedSubtitle(best.id)
        return undefined
      }
      setSubtitleTrack({ id: '', url: '' })
      setSubtitleLoading(false)
      return undefined
    }
    if (failedSubtitles.includes(caption.id)) {
      // This track failed to load: fall back to the next working language.
      const next = pickCaption(captions, failedSubtitles)
      if (next && next.id !== caption.id) {
        setSelectedSubtitle(next.id)
        return undefined
      }
      setSelectedSubtitle('')
      setSubtitleTrack({ id: '', url: '' })
      setSubtitleLoading(false)
      setSubtitleNotice('')
      setSubtitleError('Subtitle tidak dapat dimuat untuk judul ini.')
      return undefined
    }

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
        setSubtitleNotice('')
      })
      .catch((error) => {
        if (controller.signal.aborted) return
        // An expired proxy token is recoverable: re-fetch the caption list so
        // the title gets fresh opaque URLs, then retry the same track once.
        if (error?.code === 'TOKEN' && subtitleTokenRetryRef.current !== caption.id) {
          subtitleTokenRetryRef.current = caption.id
          setSubtitleTrack({ id: '', url: '' })
          retryCaptions()
          return
        }
        setSubtitleTrack({ id: '', url: '' })
        setFailedSubtitles((previous) =>
          previous.includes(caption.id) ? previous : [...previous, caption.id],
        )
        setSubtitleNotice(`Subtitle ${caption.language} tidak tersedia, mencoba track lain...`)
      })
      .finally(() => {
        if (!controller.signal.aborted) setSubtitleLoading(false)
      })

    return () => {
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [selectedSubtitle, captions, failedSubtitles, retryCaptions])

  const handleSubtitleChange = useCallback((id) => {
    subtitleTokenRetryRef.current = ''
    setSubtitleError('')
    setSubtitleNotice('')
    if (!id) {
      setSubtitleTrack({ id: '', url: '' })
      setSelectedSubtitle('')
      return
    }
    // An explicit choice retries a track that previously failed.
    setFailedSubtitles((previous) => previous.filter((item) => item !== id))
    setSelectedSubtitle(id)
  }, [])

  const handleAudioTrackChange = useCallback(async (dub) => {
    const next = dub || null
    const requestId = ++audioSwitchIdRef.current
    setAudioError('')
    setAudioStreams([])

    const nextId = String(next?.subject_id || '')
    const isOriginal = !nextId || nextId === String(subjectId)
    const originalTrack =
      audioTracksRef.current.find(
        (t) => String(t.subject_id) === String(subjectId) || /original/i.test(String(t.lang_name || '')),
      ) || (audioTracksRef.current.length ? { subject_id: subjectId, lang_name: 'Audio Asli' } : next)

    // Resume from current position when switching audio source.
    const resumeAt = Math.max(0, Math.floor(playbackPositionRef.current || 0))
    if (resumeAt > 0) setStartTime(resumeAt)

    if (isOriginal) {
      setSelectedAudioTrack(originalTrack || next)
      setAudioLoading(false)
      setAudioStreams([])
      return
    }

    setSelectedAudioTrack(next)
    setAudioLoading(true)
    try {
      const result = await getStreams(nextId, {
        season,
        episode,
        detailPath: next?.detail_path || undefined,
      })
      if (requestId !== audioSwitchIdRef.current) return
      const list = Array.isArray(result?.streams) ? result.streams : []
      const playable = list.filter((s) => s?.url && isPlayableStream(s))
      if (!playable.length) {
        setSelectedAudioTrack(originalTrack || null)
        setAudioStreams([])
        setAudioError('Audio dub ini tidak didukung. Dikembalikan ke audio asli.')
        return
      }
      setAudioStreams(list)
    } catch (err) {
      if (requestId !== audioSwitchIdRef.current) return
      setSelectedAudioTrack(originalTrack || null)
      setAudioStreams([])
      setAudioError('Audio dub ini tidak didukung. Dikembalikan ke audio asli.')
    } finally {
      if (requestId === audioSwitchIdRef.current) setAudioLoading(false)
    }
  }, [subjectId, season, episode])

  useEffect(() => {
    const dubs = Array.isArray(detail.data?.dubs) ? detail.data.dubs : []
    const tracks = dubs.filter((dub) => dub?.lang_name || dub?.language)
    audioTracksRef.current = tracks
    setAudioTracks(tracks)
    setSelectedAudioTrack((current) => {
      if (!tracks.length) return null
      if (current && tracks.some((t) => String(t.subject_id) === String(current.subject_id))) return current
      const original = tracks.find((t) => String(t.subject_id) === String(subjectId) || /original/i.test(String(t.lang_name || '')))
      return original || tracks[0]
    })
    // Note: `audioStreams` is intentionally left alone here. It is owned by
    // `handleAudioTrackChange` and the per-episode reset effect; clearing it on
    // every detail refresh would drop a dub that is already playing.
  }, [detail.data?.dubs, subjectId, season, episode])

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
      playbackPositionRef.current = position || 0
      if (!detail.data || !duration) return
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

  const originalAudioTrack =
    audioTracks.find(
      (t) => String(t.subject_id) === String(subjectId) || /original/i.test(String(t.lang_name || '')),
    ) || (audioTracks.length ? { subject_id: subjectId, lang_name: 'Audio Asli' } : null)

  useSeo({
    title: `Nonton ${title}${isSeries ? ` Season ${season} Episode ${episode}` : ''}`,
    description: `Putar ${title}${isSeries ? ` season ${season} episode ${episode}` : ''} di Nontonin Aja dengan pilihan kualitas, server, dan subtitle.`,
    path: detailHref,
    type: isSeries ? 'video.tv_show' : 'video.movie',
    image: poster ? absoluteUrl(poster) : undefined,
    imageAlt: `Poster ${title}`,
    robots: 'noindex, follow',
  })

  const currentSeasonData = seasons.find((item) => item.season === season)
  const episodeList = currentSeasonData
    ? Array.from({ length: currentSeasonData.episodeCount }, (_, i) => i + 1)
    : []
  const hasSidebar = isSeries && seasons.length > 0
  const year = (detail.data?.release_date || '').slice(0, 4)
  const overview = detail.data?.description || detail.data?.overview || ''

  const handleShare = () => {
    const url = window.location.href
    if (navigator.share) {
      navigator.share({ title, text: title, url }).catch(() => {})
      return
    }
    navigator.clipboard
      ?.writeText(url)
      .then(() => {
        setCopied(true)
        setTimeout(() => setCopied(false), 1800)
      })
      .catch(() => {})
  }

  return (
    <div className="animate-fade-in mx-auto w-full max-w-[1800px] pb-[max(1.5rem,env(safe-area-inset-bottom))]">
      <div
        className={`grid gap-4 lg:gap-6 ${
          hasSidebar ? 'lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_420px]' : ''
        }`}
      >
        {/* ================= MAIN COLUMN ================= */}
        <div className="min-w-0">
          {/* ---------- Player area ---------- */}
          {(streamsResource.loading && !streamsResource.data) || (audioLoading && !currentStream) ? (
            <div className={`relative aspect-video w-full ${playerFrame}`}>
              <Skeleton className="h-full w-full rounded-none" />
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-4 text-center">
                <div className="loader" />
                <p className="text-xs text-textSecondary sm:text-sm">
                  {audioLoading ? 'Menyiapkan audio dub...' : 'Menyiapkan sumber stream...'}
                </p>
              </div>
            </div>
          ) : streamsResource.error ? (
            <ErrorState message={streamsResource.error.message} onRetry={streamsResource.retry} />
          ) : !currentStream ? (
            <div className="flex aspect-video w-full flex-col items-center justify-center gap-2 bg-white/[0.04] px-5 text-center sm:rounded-2xl">
              <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white/[0.08] text-textTertiary">
                <Film className="h-6 w-6" />
              </span>
              <p className="text-sm font-semibold text-white">Tidak ada sumber yang dapat diputar</p>
              <p className="max-w-md text-xs leading-relaxed text-textSecondary sm:text-sm">
                {audioError
                  ? audioError
                  : streams.length === 0
                    ? 'tidak mengembalikan sumber video untuk judul/episode ini.'
                    : `${unsupportedStreams.length} sumber tersedia tetapi menggunakan format yang tidak didukung pemutar browser (mis. MPEG-DASH).`}
              </p>
              <button
                type="button"
                onClick={
                  audioError && originalAudioTrack
                    ? () => handleAudioTrackChange(originalAudioTrack)
                    : usingAlternateAudio
                      ? () => handleAudioTrackChange(selectedAudioTrack)
                      : streamsResource.retry
                }
                className={`${pill} mt-2 bg-white text-black hover:bg-white/90`}
              >
                {audioError ? 'Kembali ke Audio Asli' : 'Coba Lagi'}
              </button>
            </div>
          ) : (
            <div className={playerFrame}>
              <VideoPlayer
                src={currentStream.url}
                poster={poster}
                title={title}
                episodeLabel={isSeries ? `Season ${season} Episode ${episode}` : ''}
                startTime={startTime}
                startKey={`${subjectId}-${season}-${episode}-${selectedAudioTrack?.subject_id || 'orig'}`}
                qualities={qualities.map((quality) => ({ id: quality.id, label: quality.label }))}
                selectedQuality={currentQuality?.id || ''}
                onQualityChange={changeQuality}
                sources={currentSources}
                selectedSource={currentSource?.id || ''}
                onSourceChange={changeSource}
                subtitles={subtitleOptions}
                selectedSubtitle={selectedSubtitle}
                onSubtitleChange={handleSubtitleChange}
                subtitleTrackUrl={subtitleTrack.url}
                subtitleLoading={subtitleLoading}
                subtitleError={subtitleError}
                subtitleActive={Boolean(subtitleTrack.url) && subtitleTrack.id === selectedSubtitle}
                audioTracks={audioTracks}
                selectedAudioTrack={selectedAudioTrack}
                onAudioTrackChange={handleAudioTrackChange}
                audioTrackUrl={''}
                audioLoading={audioLoading}
                audioError={audioError}
                onProgress={handleProgress}
                onEnded={() => setEnded(true)}
                onNextSource={currentSources.length > 1 ? goToNextSource : undefined}
                onRetry={streamsResource.retry}
                onServerError={currentSources.length > 1 ? goToNextSource : undefined}
                onSlowNetwork={handleSlowNetwork}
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
            </div>
          )}

          {audioError && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/25 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
              <div className="min-w-0">
                <p className="font-medium">Audio tidak didukung</p>
                <p className="mt-0.5 text-xs text-amber-100/80">{audioError}</p>
              </div>
              <button
                type="button"
                onClick={() => handleAudioTrackChange(originalAudioTrack)}
                className="inline-flex min-h-[36px] items-center rounded-full bg-white/10 px-4 text-xs font-semibold text-white transition hover:bg-white/15"
              >
                Kembali ke Audio Asli
              </button>
            </div>
          )}

          {qualityNotice && (
            <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-400/25 bg-sky-500/10 px-4 py-3 text-sm text-sky-100">
              <p className="mt-0.5 text-xs text-sky-100/85">{qualityNotice}</p>
              <button
                type="button"
                onClick={() => setQualityNotice('')}
                className="inline-flex min-h-[32px] items-center rounded-full bg-white/10 px-3 text-xs font-semibold text-white transition hover:bg-white/15"
              >
                Tutup
              </button>
            </div>
          )}

          {/* ---------- Title ---------- */}
          <h1 className="mt-3 line-clamp-2 text-lg font-semibold leading-snug tracking-[-0.01em] text-white sm:mt-4 sm:text-xl">
            {title}
            {isSeries && (
              <span className="font-normal text-textSecondary">
                {' '}
                · S{season} E{episode}
              </span>
            )}
          </h1>

          {/* ---------- Meta + actions ---------- */}
          <div className="mt-3 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <Link
              to={detailHref}
              className={`group flex min-w-0 items-center gap-3 rounded-full pr-2 ${touch} ${focusRing}`}
            >
              <span className="flex h-10 w-10 flex-shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/[0.08] text-textTertiary">
                {poster ? (
                  <img src={poster} alt="" className="h-full w-full object-cover" loading="lazy" />
                ) : (
                  <Film className="h-5 w-5" />
                )}
              </span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-semibold text-white group-hover:underline">
                  {isSeries ? 'Series' : 'Movie'}
                  {year ? ` • ${year}` : ''}
                </span>
                <span className="block truncate text-xs text-textTertiary">Lihat halaman detail</span>
              </span>
            </Link>

            <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 [scrollbar-width:none] sm:mx-0 sm:px-0 lg:pb-0 [&::-webkit-scrollbar]:hidden">
              {isSeries && (
                <>
                  <button
                    type="button"
                    disabled={!previousEpisode}
                    onClick={() => goToEpisode(previousEpisode)}
                    className={pill}
                  >
                    <SkipBack className="h-4 w-4" />
                    Sebelumnya
                  </button>
                  <button
                    type="button"
                    disabled={!nextEpisode}
                    onClick={() => goToEpisode(nextEpisode)}
                    className={pill}
                  >
                    <SkipForward className="h-4 w-4" />
                    Berikutnya
                  </button>
                </>
              )}
              <button type="button" onClick={handleShare} className={pill}>
                {copied ? <Check className="h-4 w-4" /> : <Share2 className="h-4 w-4" />}
                {copied ? 'Tertaut' : 'Bagikan'}
              </button>
              <Link to={detailHref} className={pill}>
                <Info className="h-4 w-4" />
                Detail
              </Link>
            </div>
          </div>

          {/* ---------- Notices ---------- */}
          {(subtitleNotice || subtitleError) && captions.length > 0 && (
            <div
              role="status"
              className={`mt-3 rounded-xl px-4 py-3 text-[13px] leading-relaxed ${
                subtitleError
                  ? 'bg-amber-500/[0.09] text-amber-200/90'
                  : 'bg-white/[0.06] text-textSecondary'
              }`}
            >
              {subtitleError ? `Subtitle: ${subtitleError}` : subtitleNotice}
            </div>
          )}

          {isShortSource && (
            <div className="mt-3 rounded-xl bg-amber-500/[0.09] px-4 py-3 text-[13px] leading-relaxed text-amber-200/90">
              Sumber ini hanya berisi cuplikan {formatClock(currentStream.durationSec)} dari durasi
              penuh {formatClock(longestDuration)}. Pilih server lain untuk versi lengkap bila
              tersedia.
            </div>
          )}

          {ended && (
            <div className="mt-3 flex flex-col gap-3 rounded-xl bg-white/[0.06] p-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm font-medium text-white">
                {isSeries ? 'Episode selesai.' : 'Video selesai diputar.'}
              </p>
              <div className="flex flex-wrap gap-2">
                {nextEpisode && (
                  <button
                    type="button"
                    onClick={() => goToEpisode(nextEpisode)}
                    className={`${pill} bg-white text-black hover:bg-white/90`}
                  >
                    <Play className="h-4 w-4 fill-current" />
                    Episode berikutnya
                  </button>
                )}
                <Link to={detailHref} className={pill}>
                  <Info className="h-4 w-4" />
                  Lihat Detail
                </Link>
              </div>
            </div>
          )}

          {/* ---------- Description box (YouTube style) ---------- */}
          {currentStream && (
            <div className="mt-3 rounded-xl bg-white/[0.06] p-3.5 sm:p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-white">
                <span>{currentStream.format || 'Video'}</span>
                <span className="text-textTertiary">•</span>
                <span>{currentStream.quality || 'Default'}</span>
                {currentStream.codec && (
                  <>
                    <span className="text-textTertiary">•</span>
                    <span>{currentStream.codec}</span>
                  </>
                )}
                {currentStream.sizeMb > 0 && (
                  <>
                    <span className="text-textTertiary">•</span>
                    <span>{formatSize(currentStream.sizeMb)}</span>
                  </>
                )}
              </div>

              {overview && (
                <p
                  className={`mt-2 text-[13px] leading-relaxed text-textSecondary ${
                    expanded ? '' : 'line-clamp-2'
                  }`}
                >
                  {overview}
                </p>
              )}

              <div className={`${expanded ? 'mt-3 block' : 'hidden'} space-y-2 text-xs text-textTertiary`}>
                <p>Sumber: {currentStream.source || 'Tidak diketahui'}</p>
                {unsupportedStreams.length > 0 && (
                  <p>
                    {unsupportedStreams.length} sumber lain tidak ditampilkan karena formatnya tidak
                    didukung pemutar HTML5 (mis. DASH).
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={() => setExpanded((value) => !value)}
                aria-expanded={expanded}
                className={`mt-2 inline-flex min-h-[32px] items-center gap-1 rounded-md text-xs font-semibold text-white/90 hover:text-white ${touch} ${focusRing}`}
              >
                {expanded ? 'Lebih sedikit' : 'Selengkapnya'}
                <ChevronDown className={`h-4 w-4 transition ${expanded ? 'rotate-180' : ''}`} />
              </button>
            </div>
          )}

          {detail.error && !streamsResource.loading && (
            <p className="mt-3 text-xs text-textTertiary">
              Metadata judul tidak dapat dimuat; pemutaran tetap menggunakan ID dari URL.
            </p>
          )}
        </div>

        {/* ================= SIDEBAR: Up next / episodes ================= */}
        {hasSidebar && (
          <aside className="min-w-0 rounded-xl border border-white/[0.08] bg-white/[0.03] lg:self-start">
            <div className="flex items-center justify-between gap-3 px-4 pt-3.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-white">
                <ListVideo className="h-4 w-4 text-textSecondary" />
                Daftar episode
              </div>
              <span className="text-xs text-textTertiary">
                {episode}/{currentSeasonData?.episodeCount || episodeList.length}
              </span>
            </div>

            {seasons.length > 1 && (
              <div className="flex gap-2 overflow-x-auto px-4 pt-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                {seasons.map((item) => (
                  <button
                    key={item.season}
                    type="button"
                    onClick={() => goToEpisode({ season: item.season, episode: 1 })}
                    aria-pressed={item.season === season}
                    className={`min-h-[36px] flex-shrink-0 rounded-lg px-3.5 text-xs font-semibold ${touch} ${focusRing} ${
                      item.season === season
                        ? 'bg-white text-black'
                        : 'bg-white/[0.08] text-white hover:bg-white/[0.14]'
                    }`}
                  >
                    Season {item.season}
                  </button>
                ))}
              </div>
            )}

            <ul className="mt-3 max-h-[420px] overflow-y-auto overscroll-contain px-2 pb-2 lg:max-h-[calc(100vh-14rem)]">
              {episodeList.map((number) => {
                const active = number === episode
                return (
                  <li key={number}>
                    <button
                      type="button"
                      onClick={() => goToEpisode({ season, episode: number })}
                      aria-current={active ? 'true' : undefined}
                      className={`flex min-h-[48px] w-full items-center gap-3 rounded-lg px-3 text-left ${touch} ${focusRing} ${
                        active ? 'bg-white/[0.12]' : 'hover:bg-white/[0.06]'
                      }`}
                    >
                      <span
                        className={`flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                          active ? 'bg-white text-black' : 'bg-white/[0.08] text-textSecondary'
                        }`}
                      >
                        {active ? <Play className="h-3.5 w-3.5 fill-current" /> : number}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-sm text-white">
                        Episode {number}
                      </span>
                      {active && (
                        <span className="text-[11px] font-medium text-textTertiary">Sedang diputar</span>
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>
          </aside>
        )}
      </div>
    </div>
  )
}

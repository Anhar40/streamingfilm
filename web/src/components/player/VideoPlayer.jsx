import { useCallback, useEffect, useRef, useState } from 'react'
import Hls from 'hls.js'
import {
  AlertTriangle,
  Check,
  Gauge,
  Loader2,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  RotateCw,
  Server,
  Settings,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Subtitles,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react'
import { formatClock } from '../../utils/format'
import { streamKind } from '../../utils/normalize'

const SPEEDS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]
const SKIP_SECONDS = 10
const DOUBLE_TAP_WINDOW = 280
const CONTROLS_HIDE_MS = 2800
const VOLUME_STORAGE_KEY = 'moviebox.player.volume'
const MUTED_STORAGE_KEY = 'moviebox.player.muted'

const SETTINGS_TABS = [
  { id: 'quality', label: 'Kualitas', Icon: SlidersHorizontal },
  { id: 'server', label: 'Server', Icon: Server },
  { id: 'speed', label: 'Kecepatan', Icon: Gauge },
  { id: 'subtitle', label: 'Subtitle', Icon: Subtitles },
  { id: 'audio', label: 'Audio', Icon: Volume2 },
]

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value))
}

function readStoredNumber(key, fallback) {
  try {
    const value = Number(window.localStorage.getItem(key))
    return Number.isFinite(value) ? value : fallback
  } catch {
    return fallback
  }
}

function readStoredFlag(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key)
    if (raw === null) return fallback
    return raw === 'true'
  } catch {
    return fallback
  }
}

function writeStored(key, value) {
  try {
    window.localStorage.setItem(key, String(value))
  } catch {
    // Storage can be unavailable (private mode); volume is optional.
  }
}

function isTypingTarget(target) {
  if (!target || typeof target.closest !== 'function') return false
  return Boolean(target.closest('input, textarea, select, [contenteditable="true"], [contenteditable=""]'))
}

/**
 * Duration/time mapping for both VOD and live streams. VOD uses [0, duration],
 * live streams fall back to the seekable range the browser exposes.
 */
function getTimeline(video) {
  if (!video) return { start: 0, end: 0, span: 0 }
  const duration = Number(video.duration)
  if (Number.isFinite(duration) && duration > 0) {
    return { start: 0, end: duration, span: duration }
  }
  const seekable = video.seekable
  if (seekable && seekable.length > 0) {
    try {
      const start = seekable.start(0)
      const end = seekable.end(seekable.length - 1)
      if (Number.isFinite(start) && Number.isFinite(end) && end > start) {
        return { start, end, span: end - start }
      }
    } catch {
      // Ignore unusual MediaTimeRange implementations.
    }
  }
  return { start: 0, end: 0, span: 0 }
}

/** Legal seek window. For live streams this is the currently buffered DVR window. */
function getSeekWindow(video) {
  let min = 0
  let max = null
  const duration = Number(video?.duration)
  if (Number.isFinite(duration) && duration > 0) max = duration
  const seekable = video?.seekable
  if (seekable && seekable.length > 0) {
    try {
      const start = seekable.start(0)
      const end = seekable.end(seekable.length - 1)
      if (Number.isFinite(start)) min = Math.max(0, start)
      if (Number.isFinite(end)) max = max === null ? end : Math.min(max, end)
    } catch {
      // Ignore unusual MediaTimeRange implementations.
    }
  }
  if (max !== null && max < min) max = min
  return { min, max }
}

function applySeek(video, target) {
  if (!video) return null
  const value = Number(target)
  if (!Number.isFinite(value)) return null
  const { min, max } = getSeekWindow(video)
  let next = value
  if (next < min) next = min
  if (max !== null && next > max) next = max
  if (next < 0) next = 0
  try {
    video.currentTime = next
  } catch {
    return null
  }
  return next
}

function mediaErrorMessage(video) {
  const code = video?.error?.code
  if (code === 1) return 'Pemutaran dibatalkan. Coba lagi.'
  if (code === 2) return 'Koneksi ke sumber video terputus. Periksa jaringan lalu coba lagi.'
  if (code === 3) return 'Video tidak dapat didekode oleh browser ini. Coba server atau kualitas lain.'
  if (code === 4)
    return 'Format video tidak didukung, URL sumber sudah kedaluwarsa, atau server sumber sedang membatasi permintaan. Coba lagi beberapa saat atau pilih server lain.'
  return 'Sumber video tidak dapat diputar. Coba lagi atau pilih server lain.'
}

function ControlButton({
  label,
  shortcut,
  onClick,
  disabled = false,
  active,
  align = 'center',
  className = '',
  children,
}) {
  const tooltipAlign =
    align === 'start' ? 'left-0' : align === 'end' ? 'right-0' : 'left-1/2 -translate-x-1/2'
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={shortcut ? `${label} (${shortcut})` : label}
      aria-pressed={active === undefined ? undefined : Boolean(active)}
      className={`group/ctrl relative inline-flex h-10 w-10 flex-none items-center justify-center rounded-lg text-white transition-colors duration-150 hover:bg-white/10 focus-visible:bg-white/10 disabled:cursor-not-allowed disabled:opacity-35 cursor-pointer ${
        active ? 'text-accent' : ''
      } ${className}`}
    >
      {children}
      <span
        role="tooltip"
        className={`pointer-events-none absolute bottom-full z-50 mb-2 hidden whitespace-nowrap rounded-md bg-black/90 px-2 py-1 text-[11px] font-medium text-white opacity-0 shadow-lg ring-1 ring-white/10 transition-opacity duration-150 group-hover/ctrl:opacity-100 group-focus-visible/ctrl:opacity-100 sm:block ${tooltipAlign}`}
      >
        {label}
        {shortcut && (
          <span className="ml-1.5 rounded bg-white/10 px-1 py-0.5 text-[10px] text-white/60">
            {shortcut}
          </span>
        )}
      </span>
    </button>
  )
}

export function VideoPlayer({
  src,
  poster,
  title,
  episodeLabel = '',
  startTime = 0,
  startKey = '',
  qualities = [],
  selectedQuality = '',
  onQualityChange,
  sources = [],
  selectedSource = '',
  onSourceChange,
  subtitles = [],
  selectedSubtitle = '',
  onSubtitleChange,
  subtitleTrackUrl = '',
  subtitleLoading = false,
  subtitleError = '',
  subtitleActive = null,
  audioTracks = [],
  selectedAudioTrack = null,
  onAudioTrackChange,
  audioTrackUrl = '',
  audioLoading = false,
  audioError = '',
  onProgress,
  onEnded,
  onNextSource,
  onRetry,
  onServerError,
  onSlowNetwork,
  hideSettingsTabs = [],
  autoPlay = false,
  reloadToken = 0,
  episodeNavigation,
}) {
  const videoRef = useRef(null)
  const containerRef = useRef(null)
  const surfaceRef = useRef(null)
  const seekBarRef = useRef(null)
  const progressFillRef = useRef(null)
  const progressKnobRef = useRef(null)
  const settingsRef = useRef(null)

  const hlsRef = useRef(null)
  const hlsRecoveryRef = useRef(0)
  const teardownRef = useRef(false)

  const startedRef = useRef(false)
  const lastTimeRef = useRef(0)
  const lastSecondRef = useRef(-1)
  const resumeAfterSwapRef = useRef(false)
  const endedFiredRef = useRef(false)
  // Stall watchdog for slow networks: if buffering lasts too long we ask the
  // page to drop to a lower quality and nudge the media element to retry the
  // current byte range instead of waiting forever.
  const onSlowNetworkRef = useRef(onSlowNetwork)
  const stallTimerRef = useRef(0)
  const stallRecoveredRef = useRef(0)
  // When true, playback starts as soon as media metadata is ready (used by
  // live pages where picking a server should immediately start playing).
  const autoPlayRef = useRef(autoPlay)
  const reloadTokenRef = useRef(reloadToken)
  // iOS-style native video fullscreen is dropped by every media reload. We
  // remember it so a reload can try to restore the fullscreen session.
  const restoreNativeFullscreenRef = useRef(false)

  const controlsTimerRef = useRef(0)
  const cueTimerRef = useRef(0)
  const noticeTimerRef = useRef(0)
  const hoverControlsRef = useRef(false)
  const focusWithinRef = useRef(false)
  const hoverThrottleRef = useRef(0)
  const suppressTapUntilRef = useRef(0)
  const retryGuardRef = useRef(0)
  const lastVolumeRef = useRef(1)
  const isScrubbingRef = useRef(false)
  const scrubRef = useRef(null)
  const tapRef = useRef({ timer: 0, lastAt: 0, x: 0, y: 0 })
  const gestureRef = useRef(null)
  const skipSessionRef = useRef({ dir: 0, seconds: 0, at: 0 })
  const progressRef = useRef(onProgress)
  const retryRef = useRef(onRetry)
  const onServerErrorRef = useRef(onServerError)
  progressRef.current = onProgress
  retryRef.current = onRetry
  onServerErrorRef.current = onServerError
  onSlowNetworkRef.current = onSlowNetwork
  autoPlayRef.current = autoPlay
  // Tracks the last `src` we already refreshed tokens for. A proxied URL that
  // returns 404 usually means the per-instance proxy token is gone, so one
  // playback refresh per source is worth trying before declaring it dead.
  const tokenRetrySrcRef = useRef('')

  const [status, setStatus] = useState('loading')
  const [showSpinner, setShowSpinner] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [buffered, setBuffered] = useState([])
  const [scrub, setScrub] = useState(null)
  const [hover, setHover] = useState(null)
  const [volume, setVolume] = useState(() => clamp(readStoredNumber(VOLUME_STORAGE_KEY, 1), 0, 1))
  const [muted, setMuted] = useState(() => readStoredFlag(MUTED_STORAGE_KEY, false))
  const [speed, setSpeed] = useState(1)
  const [isLive, setIsLive] = useState(false)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [fullscreenSupported, setFullscreenSupported] = useState(true)
  const [isPip, setIsPip] = useState(false)
  const [pipSupported] = useState(
    () =>
      typeof document !== 'undefined' &&
      Boolean(document.pictureInPictureEnabled) &&
      typeof HTMLVideoElement !== 'undefined' &&
      Boolean(HTMLVideoElement.prototype.requestPictureInPicture),
  )
  const [controlsVisible, setControlsVisible] = useState(true)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsTab, setSettingsTab] = useState('quality')
  const [skipCue, setSkipCue] = useState(null)
  const [errorMessage, setErrorMessage] = useState('')
  const [notice, setNotice] = useState('')
  const [reloadKey, setReloadKey] = useState(0)
  const rateLimitRef = useRef(0)

  const playing = status === 'playing'
  const activeSubtitle = subtitles.find((subtitle) => subtitle.id === selectedSubtitle)
  const subtitleEnabled =
    subtitleActive === null || subtitleActive === undefined
      ? Boolean(selectedSubtitle)
      : Boolean(subtitleActive)
  const activeQuality = qualities.find((quality) => quality.id === selectedQuality)
  const qualityLabel = activeQuality?.label || activeQuality?.quality || (qualities.length ? 'Auto' : '')
  const displayTime = scrub ? scrub.time : currentTime
  const showBigPlay = !scrub && (status === 'ready' || status === 'paused')

  lastVolumeRef.current = volume > 0 ? volume : lastVolumeRef.current

  /** Update the seek bar/knob DOM directly so playback never re-renders React per frame. */
  const syncProgressDom = useCallback((time) => {
    const video = videoRef.current
    if (!video) return
    const { start, span } = getTimeline(video)
    const ratio = span > 0 ? clamp((time - start) / span, 0, 1) : 0
    if (progressFillRef.current) progressFillRef.current.style.transform = `scaleX(${ratio})`
    if (progressKnobRef.current) progressKnobRef.current.style.left = `${ratio * 100}%`
    if (seekBarRef.current) seekBarRef.current.setAttribute('aria-valuenow', String(Math.floor(time)))
  }, [])

  const refreshBuffered = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    const { start, span } = getTimeline(video)
    const segments = []
    if (span > 0) {
      try {
        for (let index = 0; index < video.buffered.length; index += 1) {
          const rangeStart = video.buffered.start(index)
          const rangeEnd = video.buffered.end(index)
          const left = clamp((rangeStart - start) / span, 0, 1) * 100
          const width = clamp((rangeEnd - rangeStart) / span, 0, 1) * 100
          if (width > 0) segments.push({ left, width })
        }
      } catch {
        // Ignore a transient invalid buffered range.
      }
    }
    setBuffered(segments)
  }, [])

  const syncDuration = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    const value = Number(video.duration)
    const hasDuration = Number.isFinite(value) && value > 0
    setDuration(hasDuration ? value : 0)
    setIsLive(!hasDuration)
    refreshBuffered()
    syncProgressDom(video.currentTime || 0)
  }, [refreshBuffered, syncProgressDom])

  const seekBy = useCallback(
    (delta) => {
      const video = videoRef.current
      if (!video) return null
      const base = Number.isFinite(video.currentTime) ? video.currentTime : 0
      const applied = applySeek(video, base + delta)
      if (applied === null) return null
      lastTimeRef.current = applied
      lastSecondRef.current = Math.floor(applied)
      setCurrentTime(applied)
      syncProgressDom(applied)
      return applied
    },
    [syncProgressDom],
  )

  const seekToRatio = useCallback(
    (ratio) => {
      const video = videoRef.current
      if (!video) return null
      const { start, span } = getTimeline(video)
      if (span <= 0) return null
      const applied = applySeek(video, start + clamp(ratio, 0, 1) * span)
      if (applied === null) return null
      lastTimeRef.current = applied
      lastSecondRef.current = Math.floor(applied)
      setCurrentTime(applied)
      syncProgressDom(applied)
      return applied
    },
    [syncProgressDom],
  )

  const seekToPercent = useCallback(
    (percent) => {
      const video = videoRef.current
      if (!video) return
      const { start, span } = getTimeline(video)
      if (span <= 0) return
      const target = start + span * clamp(percent / 100, 0, 1)
      const applied = applySeek(video, Math.min(target, start + span - 0.25))
      if (applied === null) return
      lastTimeRef.current = applied
      lastSecondRef.current = Math.floor(applied)
      setCurrentTime(applied)
      syncProgressDom(applied)
    },
    [syncProgressDom],
  )

  const adjustVolume = useCallback((delta) => {
    const video = videoRef.current
    if (!video) return
    const base = video.muted ? 0 : video.volume
    video.muted = false
    video.volume = clamp(base + delta, 0, 1)
  }, [])

  const togglePlay = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    if (video.paused || video.ended) {
      if (video.ended) {
        applySeek(video, 0)
        setCurrentTime(0)
      }
      endedFiredRef.current = false
      let promise
      try {
        promise = video.play()
      } catch {
        promise = null
      }
      if (promise && typeof promise.catch === 'function') {
        promise.catch((error) => {
          if (error?.name === 'AbortError') return
          setStatus('paused')
          setNotice('Pemutaran diblokir browser. Tekan putar sekali lagi.')
        })
      }
    } else {
      video.pause()
    }
  }, [])

  const toggleMute = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    if (video.muted || video.volume === 0) {
      video.muted = false
      if (video.volume === 0) video.volume = lastVolumeRef.current || 1
    } else {
      lastVolumeRef.current = video.volume
      video.muted = true
    }
  }, [])

  /* ------------------------------------------------------------------ */
  /* Helper & Fullscreen Functions (Dideklarasikan sebelum toggleFullscreen) */
  /* ------------------------------------------------------------------ */
  const scheduleHide = useCallback(() => {
    clearTimeout(controlsTimerRef.current)
    const video = videoRef.current
    if (!video) return
    if (video.paused || video.ended) return
    if (status !== 'playing' && status !== 'buffering') return
    if (isScrubbingRef.current || settingsOpen || hoverControlsRef.current || focusWithinRef.current) return
    if (errorMessage) return
    controlsTimerRef.current = setTimeout(() => setControlsVisible(false), CONTROLS_HIDE_MS)
  }, [errorMessage, settingsOpen, status])

  const exitFullscreen = useCallback(async () => {
    try {
      if (document.fullscreenElement && typeof document.exitFullscreen === 'function') {
        await document.exitFullscreen()
      } else if (document.webkitFullscreenElement && typeof document.webkitExitFullscreen === 'function') {
        await document.webkitExitFullscreen()
      }
    } catch {
      // The browser controls fullscreen state; nothing else to do.
    }
  }, [])

  const toggleFullscreen = useCallback(async () => {
    const container = containerRef.current
    const video = videoRef.current
    if (!container) return

    const fullscreenElement =
      document.fullscreenElement ||
      document.webkitFullscreenElement ||
      document.mozFullScreenElement ||
      document.msFullscreenElement ||
      video?.webkitDisplayingFullscreen

    try {
      if (fullscreenElement) {
        await exitFullscreen()
        setControlsVisible(true)
        clearTimeout(controlsTimerRef.current)
        scheduleHide()
      } else if (typeof container.requestFullscreen === 'function') {
        await container.requestFullscreen()
        setControlsVisible(false)
        clearTimeout(controlsTimerRef.current)
        hoverControlsRef.current = false
        focusWithinRef.current = false
      } else if (typeof container.webkitRequestFullscreen === 'function') {
        await container.webkitRequestFullscreen()
        setControlsVisible(false)
        clearTimeout(controlsTimerRef.current)
        hoverControlsRef.current = false
        focusWithinRef.current = false
      } else if (typeof video?.webkitEnterFullscreen === 'function') {
        video.webkitEnterFullscreen()
        setControlsVisible(false)
        clearTimeout(controlsTimerRef.current)
        hoverControlsRef.current = false
        focusWithinRef.current = false
      } else {
        setNotice('Fullscreen tidak didukung browser ini.')
      }
    } catch {
      setNotice('Fullscreen diblokir browser. Coba lagi dengan menekan tombol fullscreen.')
    }
  }, [exitFullscreen, scheduleHide])

  const togglePip = useCallback(async () => {
    const video = videoRef.current
    if (!video || !document.pictureInPictureEnabled) return
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture()
      else await video.requestPictureInPicture()
    } catch {
      setNotice('Picture-in-Picture tidak dapat diaktifkan untuk sumber ini.')
    }
  }, [])

  const showSkipCue = useCallback((direction, seconds, clientX, clientY) => {
    const rect = containerRef.current?.getBoundingClientRect()
    const x = rect ? clamp(clientX - rect.left, 56, Math.max(56, rect.width - 56)) : 56
    const y = rect ? clamp(clientY - rect.top, 64, Math.max(64, rect.height - 64)) : 64
    setSkipCue({
      id: `${Date.now()}-${Math.round(x)}-${Math.round(y)}`,
      direction,
      seconds,
      x,
      y,
    })
    clearTimeout(cueTimerRef.current)
    cueTimerRef.current = setTimeout(() => setSkipCue(null), 900)
  }, [])

  const handleSkipGesture = useCallback(
    (direction, clientX, clientY) => {
      const now = performance.now()
      const session = skipSessionRef.current
      const seconds =
        session.dir === direction && now - session.at < 950
          ? session.seconds + SKIP_SECONDS
          : SKIP_SECONDS
      skipSessionRef.current = { dir: direction, seconds, at: now }
      const target = seekBy(direction * SKIP_SECONDS)
      if (target === null) return
      showSkipCue(direction, seconds, clientX, clientY)
    },
    [seekBy, showSkipCue],
  )

  const revealControls = useCallback(() => {
    setControlsVisible(true)
    scheduleHide()
  }, [scheduleHide])

  const getRatio = (event) => {
    const bar = seekBarRef.current
    if (!bar) return 0
    const rect = bar.getBoundingClientRect()
    if (!rect.width) return 0
    return clamp((event.clientX - rect.left) / rect.width, 0, 1)
  }

  const scrubPreviewTime = (ratio) => {
    const video = videoRef.current
    if (!video) return 0
    const { start, span } = getTimeline(video)
    if (span <= 0) return 0
    return start + clamp(ratio, 0, 1) * span
  }

  const handleSeekPointerDown = (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    const video = videoRef.current
    if (!video) return
    const { span } = getTimeline(video)
    if (span <= 0) return
    event.preventDefault()
    event.stopPropagation()
    const ratio = getRatio(event)
    const wasPlaying = !video.paused && !video.ended
    isScrubbingRef.current = true
    scrubRef.current = {
      pointerId: event.pointerId,
      wasPlaying,
      startX: event.clientX,
      moved: false,
      ratio,
    }
    try {
      event.currentTarget.setPointerCapture(event.pointerId)
    } catch {
      // Pointer capture is a progressive enhancement.
    }
    // Preview only. Committing a seek on every pointermove aborts and restarts
    // a proxied request per pixel, which can drop the stream (or hit the
    // upstream rate limit). The real seek happens once in finishScrub.
    setScrub({ ratio, time: scrubPreviewTime(ratio) })
    setHover(null)
    setControlsVisible(true)
    clearTimeout(controlsTimerRef.current)
  }

  const handleSeekPointerMove = (event) => {
    const activeScrub = scrubRef.current
    const ratio = getRatio(event)
    if (activeScrub && activeScrub.pointerId === event.pointerId) {
      if (!activeScrub.moved && Math.abs(event.clientX - activeScrub.startX) > 3) {
        activeScrub.moved = true
        if (activeScrub.wasPlaying && videoRef.current && !videoRef.current.paused) {
          videoRef.current.pause()
        }
      }
      activeScrub.ratio = ratio
      setScrub({ ratio, time: scrubPreviewTime(ratio) })
      return
    }
    if (event.pointerType !== 'mouse') return
    const now = performance.now()
    if (now - hoverThrottleRef.current < 40) return
    hoverThrottleRef.current = now
    const timeline = getTimeline(videoRef.current)
    if (timeline.span <= 0) return
    setHover({ ratio, time: timeline.start + ratio * timeline.span })
  }

  const finishScrub = (event) => {
    const activeScrub = scrubRef.current
    if (!activeScrub) return
    if (event && event.pointerId !== undefined && activeScrub.pointerId !== event.pointerId) return
    scrubRef.current = null
    isScrubbingRef.current = false
    setScrub(null)
    seekToRatio(activeScrub.ratio)
    const video = videoRef.current
    if (video && activeScrub.wasPlaying) {
      let promise
      try {
        promise = video.play()
      } catch {
        promise = null
      }
      if (promise?.catch) promise.catch(() => {})
    }
    scheduleHide()
  }

  const handleSeekKeyDown = (event) => {
    const video = videoRef.current
    if (!video) return
    const { span } = getTimeline(video)
    if (span <= 0) return
    if (event.key === 'Home') {
      event.preventDefault()
      event.stopPropagation()
      seekToRatio(0)
      revealControls()
      return
    }
    if (event.key === 'End') {
      event.preventDefault()
      event.stopPropagation()
      seekToRatio(1)
      revealControls()
      return
    }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
    event.preventDefault()
    event.stopPropagation()
    seekBy(event.key === 'ArrowLeft' ? -5 : 5)
    revealControls()
  }

  const resetSurfaceGesture = () => {
    gestureRef.current = null
  }

  const handleSurfacePointerDown = (event) => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    gestureRef.current = {
      type: event.pointerType || 'mouse',
      x: event.clientX,
      y: event.clientY,
      moved: false,
      at: performance.now(),
    }
  }

  const handleSurfacePointerMove = (event) => {
    const gesture = gestureRef.current
    if (!gesture || gesture.moved) return
    if (
      Math.abs(event.clientX - gesture.x) > 14 ||
      Math.abs(event.clientY - gesture.y) > 14
    ) {
      gesture.moved = true
    }
  }

  const handleSurfacePointerUp = (event) => {
    const gesture = gestureRef.current
    gestureRef.current = null
    if (!gesture || gesture.moved) return
    if (performance.now() < suppressTapUntilRef.current) return
    const now = performance.now()
    const tap = tapRef.current
    const isDouble =
      tap.lastAt > 0 &&
      now - tap.lastAt <= DOUBLE_TAP_WINDOW &&
      Math.abs(event.clientX - tap.x) <= 60 &&
      Math.abs(event.clientY - tap.y) <= 60
    if (isDouble) {
      clearTimeout(tap.timer)
      tap.timer = 0
      tap.lastAt = 0
      tap.x = 0
      tap.y = 0
      suppressTapUntilRef.current = now + 360
      const rect = surfaceRef.current?.getBoundingClientRect()
      const ratio = rect && rect.width ? (event.clientX - rect.left) / rect.width : 0.5
      if (ratio < 0.35) handleSkipGesture(-1, event.clientX, event.clientY)
      else if (ratio > 0.65) handleSkipGesture(1, event.clientX, event.clientY)
      else revealControls()
      return
    }
    tap.lastAt = now
    tap.x = event.clientX
    tap.y = event.clientY
    clearTimeout(tap.timer)
    tap.timer = setTimeout(() => {
      tap.timer = 0
      tap.lastAt = 0
      if (gesture.type === 'mouse') {
        togglePlay()
      } else {
        const video = videoRef.current
        if (!video || video.paused) setControlsVisible(true)
        else setControlsVisible((visible) => !visible)
      }
    }, DOUBLE_TAP_WINDOW)
  }

  const openSettings = (tab) => {
    setSettingsTab(tab)
    setSettingsOpen(true)
    setControlsVisible(true)
    clearTimeout(controlsTimerRef.current)
    hoverControlsRef.current = true
  }

  const closeSettings = () => {
    setSettingsOpen(false)
    hoverControlsRef.current = false
    scheduleHide()
  }

  const handleRetry = () => {
    const now = Date.now()
    if (now < rateLimitRef.current) {
      const waitSec = Math.max(1, Math.ceil((rateLimitRef.current - now) / 1000))
      setErrorMessage(`Sumber video sedang rate-limit. Tunggu ${waitSec} detik lalu coba lagi.`)
      setStatus('error')
      return
    }
    if (now - retryGuardRef.current < 1200) return
    retryGuardRef.current = now
    tokenRetrySrcRef.current = ''
    setErrorMessage('')
    setStatus('loading')
    setShowSpinner(true)
    setReloadKey((value) => value + 1)
    retryRef.current?.()
  }

  const handleNextSource = () => {
    if (!onNextSource) return
    const now = Date.now()
    if (now < rateLimitRef.current) {
      const waitSec = Math.max(1, Math.ceil((rateLimitRef.current - now) / 1000))
      setErrorMessage(`Sumber video sedang rate-limit. Tunggu ${waitSec} detik sebelum ganti server.`)
      setStatus('error')
      return
    }
    if (now - retryGuardRef.current < 1200) return
    retryGuardRef.current = now
    onNextSource()
  }

  const handleControlsEnter = () => {
    hoverControlsRef.current = true
    setControlsVisible(true)
    clearTimeout(controlsTimerRef.current)
  }

  const handleControlsLeave = () => {
    hoverControlsRef.current = false
    scheduleHide()
  }

  const handleControlsFocus = () => {
    focusWithinRef.current = true
    setControlsVisible(true)
    clearTimeout(controlsTimerRef.current)
  }

  const handleControlsBlur = (event) => {
    if (event.currentTarget.contains(event.relatedTarget)) return
    focusWithinRef.current = false
    scheduleHide()
  }

  const positionOnMetadata = (video) => {
    const durationValue = Number(video.duration)
    // Live HLS reports an infinite duration. Restoring a saved position there
    // would jump behind the broadcast (or stall), so live sources always
    // rejoin the live edge and start playing straight away.
    const isLiveSource = !Number.isFinite(durationValue) || durationValue <= 0
    if (!startedRef.current) {
      startedRef.current = true
      if (!isLiveSource && startTime > 0) {
        const limit = Number.isFinite(durationValue) && durationValue > 0 ? durationValue - 5 : null
        if (limit === null || startTime < limit) {
          const applied = applySeek(video, startTime)
          if (applied !== null) {
            lastTimeRef.current = applied
            lastSecondRef.current = Math.floor(applied)
            setCurrentTime(applied)
          }
        }
      }
    } else if (!isLiveSource && lastTimeRef.current > 0) {
      const applied = applySeek(video, lastTimeRef.current)
      if (applied !== null) {
        lastTimeRef.current = applied
        lastSecondRef.current = Math.floor(applied)
        setCurrentTime(applied)
      }
    }
    if (restoreNativeFullscreenRef.current) {
      restoreNativeFullscreenRef.current = false
      if (typeof video.webkitEnterFullscreen === 'function' && !video.webkitDisplayingFullscreen) {
        try {
          video.webkitEnterFullscreen()
          setIsFullscreen(true)
        } catch {
          // Browsers need a user gesture for this; the player still works.
        }
      }
    }
    const wantPlay = resumeAfterSwapRef.current || autoPlayRef.current
    const allowMutedFallback = autoPlayRef.current
    resumeAfterSwapRef.current = false
    if (wantPlay) {
      let promise
      try {
        promise = video.play()
      } catch {
        promise = null
      }
      if (promise?.catch) {
        promise.catch(() => {
          // Mobile browsers block unmuted autoplay. Start muted instead of
          // showing a dead frame, then tell the viewer how to get sound back.
          if (!allowMutedFallback || video.muted) return
          video.muted = true
          setMuted(true)
          try {
            const retry = video.play()
            if (retry?.catch) retry.catch(() => {})
          } catch {
            // Ignore: the big play button still lets the viewer start it.
          }
          setNotice('Pemutaran dimulai tanpa suara. Tekan ikon volume untuk menyalakan suara.')
        })
      }
    }
  }

  const handleLoadedMetadata = () => {
    const video = videoRef.current
    if (!video) return
    syncDuration()
    positionOnMetadata(video)
    setStatus((current) => {
      if (current === 'error') return current
      return video.paused ? 'ready' : current
    })
  }

  const handleTimeUpdate = () => {
    const video = videoRef.current
    if (!video) return
    const time = video.currentTime || 0
    lastTimeRef.current = time
    const second = Math.floor(time)
    if (second !== lastSecondRef.current) {
      lastSecondRef.current = second
      setCurrentTime(time)
      syncProgressDom(time)
    }
    progressRef.current?.(time, Number.isFinite(video.duration) ? video.duration : 0)
  }

  const recoverProxyToken = useCallback(() => {
    if (!src || !retryRef.current) return false
    if (tokenRetrySrcRef.current === src) return false
    tokenRetrySrcRef.current = src
    setErrorMessage('')
    setStatus('loading')
    setShowSpinner(true)
    setReloadKey((value) => value + 1)
    retryRef.current()
    return true
  }, [src])

  const clearStallWatch = () => {
    if (stallTimerRef.current) {
      clearTimeout(stallTimerRef.current)
      stallTimerRef.current = 0
    }
  }

  const startStallWatch = () => {
    const video = videoRef.current
    if (!video || video.paused) return
    if (stallTimerRef.current) return
    stallTimerRef.current = setTimeout(() => {
      stallTimerRef.current = 0
      const current = videoRef.current
      if (!current || current.paused) return
      // Ask the page to drop to a lighter quality; it is a no-op when the
      // lowest quality is already active or the user picked one manually.
      onSlowNetworkRef.current?.()
      const now = Date.now()
      if (now - stallRecoveredRef.current < 60000) return
      stallRecoveredRef.current = now
      // Re-request the byte range we are stuck on. Cheap, and it usually
      // unsticks progressive MP4 playback without a full reload.
      const at = lastTimeRef.current || current.currentTime || 0
      try {
        current.currentTime = at
        const promise = current.play()
        if (promise?.catch) promise.catch(() => {})
      } catch {
        // Ignore: a quality swap will recover the stream anyway.
      }
    }, 9000)
  }

  useEffect(() => () => clearStallWatch(), [])

  const isRateLimitedCode = (code) => code === 429 || code === 503
  const triggerRateLimitCooldown = (seconds = 20) => {
    const until = Date.now() + Math.max(5, seconds) * 1000
    rateLimitRef.current = until
    return until
  }

  const probeStreamStatus = async (url) => {
    try {
      const res = await fetch(url, {
        method: 'GET',
        headers: { Range: 'bytes=0-0' },
        cache: 'no-store',
      })
      return res.status
    } catch {
      return 0
    }
  }

  const handleVideoError = async () => {
    if (!src || teardownRef.current) return
    const video = videoRef.current
    if (!video) return

    // Rate-limit guard: if proxy/upstream is rate-limiting, do not loop through sources.
    if (typeof src === 'string' && src.includes('/api/proxy/stream/')) {
      const code = await probeStreamStatus(src)
      if (isRateLimitedCode(code)) {
        triggerRateLimitCooldown(25)
        setShowSpinner(false)
        setNotice('')
        setErrorMessage('Sumber video sedang membatasi permintaan (rate limit). Tunggu sebentar lalu coba lagi.')
        setStatus('error')
        setControlsVisible(true)
        setSettingsOpen(false)
        return
      }
    }

    // A proxied URL can 404 when its per-instance token is missing (common on
    // serverless). Refresh playback once for the current source before
    // treating it as dead.
    if (recoverProxyToken()) {
      setNotice('Menyegarkan sumber...')
      return
    }
    if (onServerErrorRef.current) {
      // Avoid hammering source switching during cooldown.
      if (Date.now() < rateLimitRef.current) {
        setShowSpinner(false)
        setErrorMessage('Sumber video sedang membatasi permintaan (rate limit). Tunggu sebentar lalu coba lagi.')
        setStatus('error')
        setControlsVisible(true)
        setSettingsOpen(false)
        return
      }
      setShowSpinner(false)
      setNotice('Mencoba server lain...')
      onServerErrorRef.current()
      return
    }
    setShowSpinner(false)
    setErrorMessage(mediaErrorMessage(video))
    setStatus('error')
    setControlsVisible(true)
    setSettingsOpen(false)
  }

  const handleEnded = () => {
    setStatus('ended')
    setControlsVisible(true)
    if (!endedFiredRef.current) {
      endedFiredRef.current = true
      onEnded?.()
    }
  }

  const activeActionsRef = useRef({})
  activeActionsRef.current = {
    togglePlay,
    toggleMute,
    toggleFullscreen,
    exitFullscreen,
    seekBy,
    seekToPercent,
    adjustVolume,
    revealControls,
  }
  const uiStateRef = useRef({})
  uiStateRef.current = { settingsOpen, isFullscreen }
  const statusRef = useRef(status)
  statusRef.current = status

  /* ------------------------------------------------------------------ */
  /* Media source lifecycle (one HLS instance per source, never per render) */
  /* ------------------------------------------------------------------ */
  useEffect(() => {
    const video = videoRef.current
    if (!video || !src) return undefined

    teardownRef.current = false
    hlsRecoveryRef.current = 0
    endedFiredRef.current = false
    // A new source invalidates any pending stall watchdog from the old one.
    clearStallWatch()
    stallRecoveredRef.current = 0
    setErrorMessage('')
    setStatus('loading')
    setShowSpinner(false)
    setBuffered([])
    setCurrentTime(0)
    setIsLive(false)
    lastSecondRef.current = -1
    syncProgressDom(0)

    const kind = streamKind(src)
    let hls = null

    const fail = (message) => {
      setShowSpinner(false)
      setErrorMessage(message)
      setStatus('error')
      setControlsVisible(true)
      setSettingsOpen(false)
    }

    if (kind === 'hls') {
      if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = src
      } else if (Hls.isSupported()) {
        hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          backBufferLength: 60,
          maxBufferLength: 45,
          maxMaxBufferLength: 90,
          maxBufferSize: 60 * 1000 * 1000,
          capLevelToPlayerSize: true,
          // Conservative ABR: prefer a stable stream over aggressive upshifts,
          // which is what drops quality on weak/mobile networks.
          abrBandWidthFactor: 0.8,
          abrBandWidthUpFactor: 0.7,
          // More patient retries so brief packet loss does not end playback.
          fragLoadingMaxRetry: 4,
          manifestLoadingMaxRetry: 4,
          levelLoadingMaxRetry: 4,
          fragLoadingRetryDelay: 800,
          fragLoadingMaxRetryTimeout: 12000,
          manifestLoadingMaxRetryTimeout: 12000,
          levelLoadingMaxRetryTimeout: 12000,
        })
        hlsRef.current = hls
        hls.loadSource(src)
        hls.attachMedia(video)
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!data.fatal) return
          const responseCode = Number(data?.response?.code || 0)
          const isTokenError =
            data.type === Hls.ErrorTypes.NETWORK_ERROR && responseCode === 404
          if (isTokenError && recoverProxyToken()) {
            return
          }
          const rateLimited =
            data.type === Hls.ErrorTypes.NETWORK_ERROR && isRateLimitedCode(responseCode)
          if (rateLimited) {
            triggerRateLimitCooldown(25)
            fail('Sumber video sedang membatasi permintaan (rate limit). Tunggu sebentar lalu coba lagi.')
            hls.destroy()
            if (hlsRef.current === hls) hlsRef.current = null
            return
          }
          const canRecover = hlsRecoveryRef.current < 4
          if (canRecover && data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            hlsRecoveryRef.current += 1
            // Back off a little so a flapping connection is not hammered.
            const delay = 600 * hlsRecoveryRef.current
            setTimeout(() => {
              if (hlsRef.current !== hls) return
              try {
                hls.startLoad()
              } catch {
                // Instance was torn down while waiting.
              }
            }, delay)
            return
          }
          if (canRecover && data.type === Hls.ErrorTypes.MEDIA_ERROR) {
            hlsRecoveryRef.current += 1
            hls.recoverMediaError()
            return
          }
          if (onServerErrorRef.current && data.type === Hls.ErrorTypes.NETWORK_ERROR) {
            fail('Stream tidak dapat dimuat melalui proxy. Mencoba server lain...')
            if (typeof setTimeout === 'function') {
              setTimeout(() => onServerErrorRef.current?.(), 600)
            } else {
              onServerErrorRef.current?.()
            }
          } else {
            fail(
              data.type === Hls.ErrorTypes.NETWORK_ERROR
                ? 'Stream tidak dapat dimuat melalui proxy. Coba lagi atau pilih server lain.'
                : 'Stream gagal diputar oleh browser.',
            )
          }
          hls.destroy()
          if (hlsRef.current === hls) hlsRef.current = null
        })
      } else {
        fail('Browser ini tidak mendukung pemutaran HLS.')
      }
    } else {
      video.src = src
    }

    return () => {
      teardownRef.current = true
      // Removing the source exits iOS native fullscreen; remember it so the
      // next metadata event can restore the session.
      if (video.webkitDisplayingFullscreen) restoreNativeFullscreenRef.current = true
      const time = Number(video.currentTime)
      if (Number.isFinite(time)) lastTimeRef.current = time
      // Resume after a source/quality switch when the user was watching (or
      // when the previous source failed, so picking a new server starts it).
      resumeAfterSwapRef.current =
        !video.paused || statusRef.current === 'buffering' || statusRef.current === 'error'
      if (hls) hls.destroy()
      if (hlsRef.current === hls) hlsRef.current = null
      video.removeAttribute('src')
      try {
        video.load()
      } catch {
        // Ignore teardown races in older browsers.
      }
    }
  }, [src, reloadKey, syncProgressDom, recoverProxyToken])

  useEffect(() => {
    startedRef.current = false
    lastTimeRef.current = 0
    lastSecondRef.current = -1
    endedFiredRef.current = false
  }, [startKey])

  // Parent-driven reload ("Muat Ulang"). This reloads the media in place so an
  // active fullscreen session is preserved (a remount would exit it).
  useEffect(() => {
    if (reloadTokenRef.current === reloadToken) return
    reloadTokenRef.current = reloadToken
    if (!src) return
    tokenRetrySrcRef.current = ''
    setErrorMessage('')
    setStatus('loading')
    setShowSpinner(true)

    const video = videoRef.current
    // Tearing the media element down drops native (iOS) fullscreen, so ask
    // HLS.js to reload the playlist in place whenever it is driving playback.
    const hls = hlsRef.current
    if (hls && video) {
      try {
        hls.stopLoad()
        hls.startLoad(-1)
        const promise = video.play()
        if (promise?.catch) promise.catch(() => {})
        return
      } catch {
        // Fall through to the hard reload below.
      }
    }
    restoreNativeFullscreenRef.current = Boolean(video?.webkitDisplayingFullscreen)
    setReloadKey((value) => value + 1)
  }, [reloadToken, src])

  // Flaky mobile networks often come back after a drop; resume playback or
  // retry the failed source as soon as the browser reports a connection again.
  useEffect(() => {
    if (typeof window === 'undefined') return undefined
    const handleOnline = () => {
      const video = videoRef.current
      if (!video) return
      if (status === 'error') {
        handleRetry()
        return
      }
      if (video.paused) return
      if (hlsRef.current) {
        hlsRef.current.startLoad()
        return
      }
      if (video.readyState < 3) {
        const at = lastTimeRef.current || video.currentTime || 0
        try {
          video.currentTime = at
          const promise = video.play()
          if (promise?.catch) promise.catch(() => {})
        } catch {
          // Ignore: the user can still press play manually.
        }
      }
    }
    window.addEventListener('online', handleOnline)
    return () => window.removeEventListener('online', handleOnline)
  }, [status])

  /* Smooth seek bar while playing without per-frame React renders. */
  useEffect(() => {
    if (status !== 'playing') return undefined
    let frame = 0
    const tick = () => {
      const video = videoRef.current
      if (video) {
        const time = video.currentTime || 0
        lastTimeRef.current = time
        syncProgressDom(time)
        const second = Math.floor(time)
        if (second !== lastSecondRef.current) {
          lastSecondRef.current = second
          setCurrentTime(time)
        }
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [status, syncProgressDom])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    video.volume = volume
    video.muted = muted
    video.playbackRate = speed
  }, [volume, muted, speed])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return undefined
    const apply = () => {
      Array.from(video.textTracks || []).forEach((track) => {
        track.mode = subtitleTrackUrl ? 'showing' : 'disabled'
      })
    }
    apply()
    const timer = setTimeout(apply, 80)
    try {
      const styleId = 'mbox-subtitle-style'
      const styleContent = `
        video::cue {
          background: transparent !important;
          color: #fff !important;
          text-shadow: -1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000, 0 0 4px #000 !important;
          line-height: 1.4 !important;
        }
        video::-webkit-media-text-track-container {
          bottom: 45px !important;
        }
      `
      let style = document.getElementById(styleId)
      if (!style) {
        style = document.createElement('style')
        style.id = styleId
        document.head.appendChild(style)
      }
      style.textContent = styleContent
    } catch {
      // ignore
    }
    return () => clearTimeout(timer)
  }, [subtitleTrackUrl, src])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return undefined
    const apply = () => {
      Array.from(video.audioTracks || []).forEach((track) => {
        track.mode = audioTrackUrl ? 'showing' : 'disabled'
      })
    }
    apply()
    const timer = setTimeout(apply, 80)
    return () => clearTimeout(timer)
  }, [audioTrackUrl, src])

  useEffect(() => {
    if (status !== 'loading' && status !== 'buffering') {
      setShowSpinner(false)
      return undefined
    }
    const timer = setTimeout(() => setShowSpinner(true), status === 'buffering' ? 180 : 320)
    return () => clearTimeout(timer)
  }, [status])

  useEffect(() => {
    if (status === 'playing') {
      scheduleHide()
      return undefined
    }
    clearTimeout(controlsTimerRef.current)
    setControlsVisible(true)
    return undefined
  }, [status, scheduleHide])

  useEffect(() => {
    if (!scrub && !isScrubbingRef.current) {
      setHover(null)
    }
  }, [scrub])

  useEffect(() => {
    if (!notice) return undefined
    noticeTimerRef.current = setTimeout(() => setNotice(''), 3200)
    return () => clearTimeout(noticeTimerRef.current)
  }, [notice])

  useEffect(() => {
    if (!settingsOpen) return undefined
    const onPointerDown = (event) => {
      if (settingsRef.current && !settingsRef.current.contains(event.target)) {
        suppressTapUntilRef.current = performance.now() + 400
        setSettingsOpen(false)
        hoverControlsRef.current = false
        scheduleHide()
      }
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [settingsOpen, scheduleHide])

  useEffect(() => {
    const container = containerRef.current
    const video = videoRef.current
    setFullscreenSupported(
      Boolean(
        container &&
          (typeof container.requestFullscreen === 'function' ||
            typeof container.webkitRequestFullscreen === 'function' ||
            typeof video?.webkitEnterFullscreen === 'function'),
      ),
    )
    const sync = () => {
      const element = document.fullscreenElement || document.webkitFullscreenElement || null
      setIsFullscreen(element === containerRef.current)
    }
    const enterNative = () => setIsFullscreen(true)
    const leaveNative = () => setIsFullscreen(false)
    document.addEventListener('fullscreenchange', sync)
    document.addEventListener('webkitfullscreenchange', sync)
    video?.addEventListener('webkitbeginfullscreen', enterNative)
    video?.addEventListener('webkitendfullscreen', leaveNative)
    return () => {
      document.removeEventListener('fullscreenchange', sync)
      document.removeEventListener('webkitfullscreenchange', sync)
      video?.removeEventListener('webkitbeginfullscreen', enterNative)
      video?.removeEventListener('webkitendfullscreen', leaveNative)
    }
  }, [])

  useEffect(() => {
    if (!isFullscreen) return undefined
    const orientation = window.screen?.orientation
    if (orientation?.lock) {
      orientation.lock('landscape').catch(() => {
        // Orientation lock is optional and unsupported on many browsers.
      })
    }
    return () => {
      try {
        orientation?.unlock?.()
      } catch {
        // ignore unsupported orientation APIs
      }
    }
  }, [isFullscreen])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return undefined
    const enter = () => setIsPip(true)
    const leave = () => setIsPip(false)
    video.addEventListener('enterpictureinpicture', enter)
    video.addEventListener('leavepictureinpicture', leave)
    return () => {
      video.removeEventListener('enterpictureinpicture', enter)
      video.removeEventListener('leavepictureinpicture', leave)
    }
  }, [])

  /* Global keyboard shortcuts: registered once, cleaned up on unmount. */
  useEffect(() => {
    const handleKeyDown = (event) => {
      if (event.defaultPrevented || event.isComposing) return
      if (event.altKey || event.ctrlKey || event.metaKey) return
      if (isTypingTarget(event.target)) return
      const key = event.key
      const target = event.target
      const tag = target?.tagName ? String(target.tagName).toLowerCase() : ''
      const isButton =
        tag === 'button' || tag === 'a' || target?.getAttribute?.('role') === 'button'
      if ((key === ' ' || key === 'Enter') && isButton) return

      const actions = activeActionsRef.current
      const ui = uiStateRef.current

      if (key === ' ' || key === 'k' || key === 'K') {
        if (event.repeat) {
          event.preventDefault()
          return
        }
        event.preventDefault()
        actions.revealControls()
        actions.togglePlay()
        return
      }
      if (key === 'ArrowLeft' || key === 'ArrowRight') {
        event.preventDefault()
        actions.revealControls()
        actions.seekBy(key === 'ArrowLeft' ? -5 : 5)
        return
      }
      if (key === 'j' || key === 'J') {
        event.preventDefault()
        actions.revealControls()
        actions.seekBy(-SKIP_SECONDS)
        return
      }
      if (key === 'l' || key === 'L') {
        event.preventDefault()
        actions.revealControls()
        actions.seekBy(SKIP_SECONDS)
        return
      }
      if (key === 'm' || key === 'M') {
        event.preventDefault()
        actions.revealControls()
        actions.toggleMute()
        return
      }
      if (key === 'f' || key === 'F') {
        event.preventDefault()
        actions.revealControls()
        actions.toggleFullscreen()
        return
      }
      if (key === 'ArrowUp' || key === 'ArrowDown') {
        event.preventDefault()
        actions.revealControls()
        actions.adjustVolume(key === 'ArrowUp' ? 0.1 : -0.1)
        return
      }
      if (/^[0-9]$/.test(key)) {
        event.preventDefault()
        actions.revealControls()
        actions.seekToPercent(Number(key) * 10)
        return
      }
      if (key === 'Escape') {
        if (ui.settingsOpen) {
          event.preventDefault()
          setSettingsOpen(false)
        } else if (ui.isFullscreen) {
          event.preventDefault()
          actions.exitFullscreen()
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [])

  /* Remove every timer if the player unmounts mid-interaction. */
  useEffect(
    () => () => {
      clearTimeout(controlsTimerRef.current)
      clearTimeout(cueTimerRef.current)
      clearTimeout(noticeTimerRef.current)
      clearTimeout(tapRef.current.timer)
    },
    [],
  )

  return (
    <div
      ref={containerRef}
      role="region"
      aria-label={title ? `Pemutar video: ${title}` : 'Pemutar video'}
      onPointerMove={revealControls}
      className={`group/player player-root relative w-full overflow-hidden bg-black shadow-cinema ${
        isFullscreen
          ? 'h-full rounded-none border-0'
          : 'rounded-2xl border border-white/[0.09]'
      } ${controlsVisible ? '' : 'cursor-none'}`}
      style={{ WebkitTapHighlightColor: 'transparent', touchAction: 'manipulation' }}
    >
      <div
        className={`relative w-full ${
          isFullscreen ? 'h-full' : 'aspect-video max-h-[78vh]'
        }`}
      >
        <video
          ref={videoRef}
          poster={poster}
          playsInline
          {...{ 'webkit-playsinline': 'true' }}
          preload="auto"
          aria-label={title ? `Video ${title}` : 'Video'}
          className="absolute inset-0 h-full w-full bg-black object-contain"
          style={{ touchAction: 'none' }}
          onLoadedMetadata={handleLoadedMetadata}
          onDurationChange={syncDuration}
          onTimeUpdate={handleTimeUpdate}
          onProgress={refreshBuffered}
          onSeeked={() => {
            const video = videoRef.current
            if (!video) return
            const time = video.currentTime || 0
            setCurrentTime(time)
            syncProgressDom(time)
            refreshBuffered()
            startStallWatch()
          }}
          onPlay={() => setStatus('playing')}
          onPlaying={() => {
            setStatus('playing')
            clearStallWatch()
            refreshBuffered()
          }}
          onPause={() => {
            const video = videoRef.current
            if (!video) return
            clearStallWatch()
            if (video.ended) {
              setStatus('ended')
              return
            }
            if (video.readyState === 0 && !video.currentSrc) return
            setStatus('paused')
          }}
          onWaiting={() => {
            if (videoRef.current && !videoRef.current.paused) {
              setStatus('buffering')
              startStallWatch()
            }
          }}
          onStalled={() => {
            if (videoRef.current && !videoRef.current.paused) {
              setStatus('buffering')
              startStallWatch()
            }
          }}
          onCanPlay={() => {
            const video = videoRef.current
            if (!video) return
            clearStallWatch()
            setStatus((current) => {
              if (current === 'loading') return video.paused ? 'ready' : 'playing'
              if (current === 'buffering' && !video.paused) return 'playing'
              return current
            })
          }}
          onEnded={handleEnded}
          onError={handleVideoError}
          onVolumeChange={() => {
            const video = videoRef.current
            if (!video) return
            setVolume(video.volume)
            setMuted(video.muted)
            writeStored(VOLUME_STORAGE_KEY, video.volume)
            writeStored(MUTED_STORAGE_KEY, video.muted)
          }}
          onRateChange={() => {
            const video = videoRef.current
            if (video) setSpeed(video.playbackRate)
          }}
        >
          {subtitleTrackUrl && (
            <track
              key={subtitleTrackUrl}
              kind="subtitles"
              src={subtitleTrackUrl}
              label={activeSubtitle?.language || 'Subtitle'}
              default
            />
          )}

          {audioTrackUrl && (
            <track
              key={`audio-${audioTrackUrl}`}
              kind="audio"
              src={audioTrackUrl}
              label={selectedAudioTrack?.language || selectedAudioTrack?.lang_name || 'Audio Dub'}
              default
            />
          )}
        </video>

        {/* Click/tap surface: single click play/pause, double click ±10s. */}
        <div
          ref={surfaceRef}
          className="absolute inset-0 z-[15] touch-manipulation select-none"
          onPointerDown={handleSurfacePointerDown}
          onPointerMove={handleSurfacePointerMove}
          onPointerUp={handleSurfacePointerUp}
          onPointerCancel={resetSurfaceGesture}
          onContextMenu={(e) => e.preventDefault()}
          onDoubleClick={(event) => event.preventDefault()}
          style={{ touchAction: 'manipulation' }}
        />

        {showSpinner && !errorMessage && (
          <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center">
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-black/45 shadow-xl ring-1 ring-white/10 backdrop-blur-sm">
              <Loader2 className="h-6 w-6 animate-spin text-white" />
            </span>
          </div>
        )}

        {showBigPlay && !errorMessage && (
          <div className="pointer-events-none absolute inset-0 z-[25] flex items-center justify-center">
            <button
              type="button"
              onClick={togglePlay}
              aria-label="Putar"
              className="pointer-events-auto flex h-16 w-16 cursor-pointer touch-manipulation items-center justify-center rounded-full bg-white/95 text-black shadow-2xl sm:h-20 sm:w-20"
            >
              <Play className="ml-1 h-7 w-7 fill-current sm:h-9 sm:w-9" />
            </button>
          </div>
        )}

        {episodeLabel && (
          <div
            className={`pointer-events-none absolute inset-x-0 top-0 z-20 hidden bg-gradient-to-b from-black/80 via-black/40 to-transparent px-4 pb-12 pt-3 transition-opacity duration-200 sm:block ${
              controlsVisible ? 'opacity-100' : 'opacity-0'
            }`}
            style={{ paddingTop: 'max(0.75rem, env(safe-area-inset-top, 0px))' }}
          >
            <p className="truncate text-sm font-semibold text-white drop-shadow sm:text-base">
              {title}
            </p>
            <p className="mt-0.5 text-[11px] text-white/70 sm:text-xs">{episodeLabel}</p>
          </div>
        )}

        {skipCue && (
          <div
            key={skipCue.id}
            className="player-skip-cue pointer-events-none absolute z-[65] flex flex-col items-center gap-1.5"
            style={{ left: skipCue.x, top: skipCue.y }}
          >
            <span className="flex h-14 w-14 items-center justify-center rounded-full bg-black/60 text-white shadow-2xl ring-1 ring-white/25 backdrop-blur-sm sm:h-16 sm:w-16">
              {skipCue.direction < 0 ? (
                <RotateCcw className="h-6 w-6 sm:h-7 sm:w-7" />
              ) : (
                <RotateCw className="h-6 w-6 sm:h-7 sm:w-7" />
              )}
            </span>
            <span className="rounded-full bg-black/70 px-2 py-0.5 text-[10px] font-semibold text-white shadow-lg sm:px-2.5 sm:py-1 sm:text-xs">
              {skipCue.seconds} detik
            </span>
          </div>
        )}

        {notice && (
          <div
            role="status"
            aria-live="polite"
            className="pointer-events-none absolute left-1/2 top-3 z-50 max-w-[90%] -translate-x-1/2 rounded-full bg-black/85 px-3 py-1.5 text-center text-[11px] font-medium text-white shadow-lg ring-1 ring-white/15"
          >
            {notice}
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="absolute inset-0 z-[90] flex flex-col items-center justify-center gap-3 bg-black/85 px-5 text-center backdrop-blur-sm"
          >
            <span className="flex h-12 w-12 items-center justify-center rounded-full border border-red-500/30 bg-red-500/10 text-red-300">
              <AlertTriangle className="h-5 w-5" />
            </span>
            <p className="max-w-md text-sm leading-relaxed text-red-100">{errorMessage}</p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={handleRetry}
                className="btn-primary min-h-[42px] px-4 text-xs"
              >
                <RotateCcw className="h-4 w-4" />
                Coba Lagi
              </button>
              {onNextSource && (
                <button
                  type="button"
                  onClick={handleNextSource}
                  className="btn-secondary min-h-[42px] px-4 text-xs"
                >
                  <Server className="h-4 w-4" />
                  Server Lain
                </button>
              )}
            </div>
          </div>
        )}

        {status === 'ended' && !errorMessage && (
          <div className="pointer-events-none absolute inset-0 z-30 flex items-center justify-center px-5">
            <div className="pointer-events-auto flex flex-col items-center gap-3 rounded-2xl border border-white/10 bg-black/80 px-6 py-5 text-center shadow-2xl backdrop-blur-md">
              <p className="text-sm font-semibold text-white">Pemutaran selesai</p>
              <button
                type="button"
                onClick={togglePlay}
                className="btn-light min-h-[42px] px-4 text-xs"
              >
                <RotateCcw className="h-4 w-4" />
                Putar ulang
              </button>
            </div>
          </div>
        )}

        {/* Bottom controls overlay with gradient, auto-hidden while playing. */}
        <div
          className={`absolute inset-x-0 bottom-0 z-[80] transition-opacity duration-200 ${
            controlsVisible ? 'opacity-100' : 'opacity-0'
          }`}
          onPointerEnter={handleControlsEnter}
          onPointerLeave={handleControlsLeave}
          onFocusCapture={handleControlsFocus}
          onBlurCapture={handleControlsBlur}
        >
          <div
            className="bg-gradient-to-t from-black/95 via-black/70 to-transparent pt-10 sm:pt-14"
            style={{
              paddingBottom: 'max(0.5rem, env(safe-area-inset-bottom, 0px))',
              paddingLeft: 'max(0.625rem, env(safe-area-inset-left, 0px))',
              paddingRight: 'max(0.625rem, env(safe-area-inset-right, 0px))',
            }}
          >
            <div className="relative pb-1">
              {(scrub || (hover && !isScrubbingRef.current)) && (
                <div
                  className="pointer-events-none absolute bottom-full z-30 mb-1 -translate-x-1/2 rounded-md bg-black/90 px-2 py-1 text-[11px] font-semibold tabular-nums text-white shadow-lg ring-1 ring-white/10"
                  style={{ left: `${clamp((scrub || hover).ratio * 100, 6, 94)}%` }}
                >
                  {formatClock((scrub || hover).time)}
                </div>
              )}
              <div
                ref={seekBarRef}
                role="slider"
                tabIndex={0}
                aria-label="Posisi pemutaran"
                aria-valuemin={0}
                aria-valuemax={Math.max(1, Math.round(duration || 0))}
                aria-valuenow={Math.floor(displayTime)}
                aria-valuetext={
                  isLive
                    ? `${formatClock(displayTime)}, siaran langsung`
                    : `${formatClock(displayTime)} dari ${formatClock(duration)}`
                }
                onPointerDown={handleSeekPointerDown}
                onPointerMove={handleSeekPointerMove}
                onPointerUp={finishScrub}
                onPointerCancel={finishScrub}
                onLostPointerCapture={finishScrub}
                onPointerLeave={() => {
                  if (!scrubRef.current) setHover(null)
                }}
                onKeyDown={handleSeekKeyDown}
                className="group/seek relative flex h-6 w-full cursor-pointer touch-none select-none items-center outline-none sm:h-5"
              >
                <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-white/25 transition-[height] duration-150 group-hover/seek:h-2">
                  {buffered.map((segment, index) => (
                    <span
                      key={index}
                      className="absolute inset-y-0 bg-white/30"
                      style={{ left: `${segment.left}%`, width: `${segment.width}%` }}
                    />
                  ))}
                  <span
                    ref={progressFillRef}
                    className="absolute inset-y-0 left-0 w-full origin-left rounded-full bg-accent"
                    style={{ transform: 'scaleX(0)' }}
                  />
                </div>
                <span
                  ref={progressKnobRef}
                  className={`pointer-events-none absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent shadow-[0_0_0_3px_rgba(0,0,0,0.35)] transition-opacity ${
                    scrub ? 'opacity-100' : 'opacity-0 group-hover/seek:opacity-100'
                  }`}
                  style={{ left: '0%' }}
                />
              </div>
            </div>

            <div className="mt-1 flex items-center gap-0.5 text-white sm:gap-1">
              {episodeNavigation && (
                <span className="hidden items-center gap-0.5 sm:flex">
                  <ControlButton
                    label="Episode sebelumnya"
                    align="start"
                    disabled={!episodeNavigation.hasPrevious}
                    onClick={episodeNavigation.onPrevious}
                  >
                    <SkipBack className="h-5 w-5" />
                  </ControlButton>
                </span>
              )}

              <ControlButton
                label="Mundur 10 detik"
                shortcut="J"
                align="start"
                onClick={() => seekBy(-SKIP_SECONDS)}
              >
                <span className="relative flex h-5 w-5 items-center justify-center">
                  <RotateCcw className="h-5 w-5" />
                  <span className="absolute text-[8px] font-extrabold leading-none">10</span>
                </span>
              </ControlButton>

              <ControlButton
                label={playing ? 'Jeda' : 'Putar'}
                shortcut="K"
                onClick={togglePlay}
                className="h-11 w-11"
              >
                {playing ? (
                  <Pause className="h-5 w-5 fill-current" />
                ) : (
                  <Play className="ml-0.5 h-5 w-5 fill-current" />
                )}
              </ControlButton>

              <ControlButton
                label="Maju 10 detik"
                shortcut="L"
                onClick={() => seekBy(SKIP_SECONDS)}
              >
                <span className="relative flex h-5 w-5 items-center justify-center">
                  <RotateCw className="h-5 w-5" />
                  <span className="absolute text-[8px] font-extrabold leading-none">10</span>
                </span>
              </ControlButton>

              {episodeNavigation && (
                <span className="hidden items-center gap-0.5 sm:flex">
                  <ControlButton
                    label="Episode berikutnya"
                    disabled={!episodeNavigation.hasNext}
                    onClick={episodeNavigation.onNext}
                  >
                    <SkipForward className="h-5 w-5" />
                  </ControlButton>
                </span>
              )}

              <ControlButton
                label={muted || volume === 0 ? 'Nyalakan suara' : 'Bisukan'}
                shortcut="M"
                active={muted || volume === 0}
                onClick={toggleMute}
              >
                {muted || volume === 0 ? (
                  <VolumeX className="h-5 w-5" />
                ) : volume < 0.5 ? (
                  <Volume1 className="h-5 w-5" />
                ) : (
                  <Volume2 className="h-5 w-5" />
                )}
              </ControlButton>

              {/* Slider volume: disembunyikan di Android/HP, tampil di sm ke atas. */}
              <span className="mx-1 hidden items-center sm:flex">
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={muted ? 0 : volume}
                  aria-label="Volume"
                  onChange={(event) => {
                    const next = Number(event.target.value)
                    const video = videoRef.current
                    if (!video) return
                    video.volume = next
                    video.muted = next === 0
                  }}
                  className="h-2.5 w-16 cursor-pointer appearance-none rounded-full bg-white/25 accent-accent"
                />
              </span>

              <span className="ml-0.5 whitespace-nowrap text-[10px] font-medium tabular-nums text-white/80 sm:ml-1 sm:text-xs">
                {isLive ? (
                  <>
                    <span className="mr-1 inline-flex items-center rounded bg-accent px-1 py-0.5 align-middle text-[9px] font-bold uppercase tracking-wide text-white">
                      Live
                    </span>
                    {formatClock(displayTime)}
                  </>
                ) : (
                  <>
                    {formatClock(displayTime)}
                    <span className="mx-1 text-white/40">/</span>
                    {duration > 0 ? formatClock(duration) : '--:--'}
                  </>
                )}
              </span>

              <div className="ml-auto flex items-center gap-0.5 sm:gap-1">
                {/* Label kualitas (mis. 1080): disembunyikan di semua ukuran layar.
                    Kualitas tetap bisa dipilih lewat menu Pengaturan. */}
                {qualities.length > 0 && (
                  <button
                    type="button"
                    onClick={() => openSettings('quality')}
                    aria-label={qualityLabel ? `Kualitas video: ${qualityLabel}` : 'Pilih kualitas video'}
                    className="hidden min-h-[34px] items-center rounded-lg border border-white/15 bg-black/35 px-2 text-[10px] font-bold uppercase tracking-wide text-white/90 transition hover:border-white/30 hover:bg-black/55"
                  >
                    {qualityLabel || 'Kualitas'}
                  </button>
                )}

                {/* Tombol subtitle: disembunyikan di Android/HP, tampil di sm ke atas. */}
                {subtitles.length > 0 && (
                  <span className="hidden items-center sm:flex">
                    <ControlButton
                      label={
                        subtitleEnabled
                          ? 'Matikan subtitle'
                          : subtitleLoading
                            ? 'Subtitle sedang dimuat'
                            : 'Pilih subtitle'
                      }
                      active={subtitleEnabled}
                      onClick={() => {
                        if (selectedSubtitle) onSubtitleChange?.('')
                        else openSettings('subtitle')
                      }}
                    >
                      <Subtitles className="h-5 w-5" />
                    </ControlButton>
                  </span>
                )}

                {audioTracks.length > 0 && (
                  <ControlButton
                    label={
                      selectedAudioTrack?.language ||
                      selectedAudioTrack?.lang_name ||
                      'Audio Dub'
                    }
                    active={Boolean(selectedAudioTrack)}
                    onClick={() => openSettings('audio')}
                  >
                    <Volume2 className="h-5 w-5" />
                  </ControlButton>
                )}

                <div ref={settingsRef} className="relative">
                  <ControlButton
                    label="Pengaturan"
                    active={settingsOpen}
                    onClick={() => {
                      if (settingsOpen) {
                        closeSettings()
                      } else {
                        openSettings(settingsTab)
                      }
                    }}
                  >
                    <Settings className="h-5 w-5" />
                  </ControlButton>

                  {settingsOpen && (
                    <>
                      <button
                        type="button"
                        aria-label="Tutup pengaturan"
                        tabIndex={-1}
                        onClick={closeSettings}
                        className="fixed inset-0 z-40 cursor-default bg-black/50 sm:hidden"
                      />
                      <div
                        role="dialog"
                        aria-label="Pengaturan pemutar"
                        className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom,0px))] z-[85] max-h-[calc(100dvh-9rem)] overflow-hidden rounded-2xl border border-white/10 bg-[#111]/95 text-white shadow-2xl backdrop-blur-xl sm:absolute sm:inset-x-auto sm:bottom-full sm:right-0 sm:mb-2 sm:max-h-[min(55vh,22rem)] sm:w-[20rem]"
                      >
                        <div className="flex items-center justify-between border-b border-white/10 px-3.5 py-2.5">
                          <p className="text-xs font-semibold">Pengaturan pemutar</p>
                          <button
                            type="button"
                            onClick={closeSettings}
                            aria-label="Tutup pengaturan"
                            className="flex h-8 w-8 items-center justify-center rounded-lg text-white/70 transition hover:bg-white/10 hover:text-white"
                          >
                            <X className="h-4 w-4" />
                          </button>
                        </div>

                        <div className="flex gap-1 overflow-x-auto border-b border-white/10 p-1.5">
                          {SETTINGS_TABS.filter((tab) => !hideSettingsTabs.includes(tab.id)).map(({ id, label, Icon }) => (
                            <button
                              key={id}
                              type="button"
                              onClick={() => setSettingsTab(id)}
                              aria-pressed={settingsTab === id}
                              className={`flex min-h-[38px] flex-1 items-center justify-center gap-1.5 rounded-lg px-2 text-[11px] font-semibold transition ${
                                settingsTab === id
                                  ? 'bg-white/10 text-white'
                                  : 'text-white/60 hover:bg-white/5 hover:text-white'
                              }`}
                            >
                              <Icon className="h-3.5 w-3.5" />
                              {label}
                            </button>
                          ))}
                        </div>

                        <div className="max-h-[min(42dvh,18rem)] overflow-y-auto p-3 sm:max-h-[16rem]">
                          {settingsTab === 'quality' && (
                            <div>
                              {qualities.length > 0 ? (
                                <div className="grid grid-cols-3 gap-1.5">
                                  {qualities.map((quality) => {
                                    const active = quality.id === selectedQuality
                                    return (
                                      <button
                                        key={quality.id}
                                        type="button"
                                        onClick={() => onQualityChange?.(quality.id)}
                                        aria-pressed={active}
                                        className={`flex min-h-[38px] items-center justify-center gap-1 rounded-lg px-2 text-xs font-semibold transition ${
                                          active
                                            ? 'bg-accent text-white'
                                            : 'bg-white/[0.06] text-white/70 hover:bg-white/10 hover:text-white'
                                        }`}
                                      >
                                        {active && <Check className="h-3.5 w-3.5" />}
                                        {quality.label}
                                      </button>
                                    )
                                  })}
                                </div>
                              ) : (
                                <p className="text-xs text-white/55">
                                  Tidak ada pilihan kualitas untuk sumber ini.
                                </p>
                              )}
                              {qualities.length === 1 && (
                                <p className="mt-2 text-[11px] leading-relaxed text-white/45">
                                  Sumber ini hanya menyediakan satu kualitas.
                                </p>
                              )}
                            </div>
                          )}

                          {settingsTab === 'speed' && (
                            <div>
                              <div className="grid grid-cols-4 gap-1.5">
                                {SPEEDS.map((value) => {
                                  const active = speed === value
                                  return (
                                    <button
                                      key={value}
                                      type="button"
                                      onClick={() => setSpeed(value)}
                                      aria-pressed={active}
                                      className={`flex min-h-[38px] items-center justify-center gap-1 rounded-lg text-xs font-semibold tabular-nums transition ${
                                        active
                                          ? 'bg-accent text-white'
                                          : 'bg-white/[0.06] text-white/70 hover:bg-white/10 hover:text-white'
                                      }`}
                                    >
                                      {value}×
                                    </button>
                                  )
                                })}
                              </div>
                              <p className="mt-2 text-[11px] text-white/45">
                                Kecepatan saat ini: {speed}×
                              </p>
                            </div>
                          )}

                          {settingsTab === 'subtitle' && (
                            <div className="flex flex-col gap-1">
                              <button
                                type="button"
                                onClick={() => onSubtitleChange?.('')}
                                aria-pressed={!selectedSubtitle}
                                className={`flex min-h-[38px] items-center gap-2 rounded-lg px-3 text-xs font-semibold transition ${
                                  !selectedSubtitle
                                    ? 'bg-accent text-white'
                                    : 'bg-white/[0.06] text-white/70 hover:bg-white/10 hover:text-white'
                                }`}
                              >
                                {!selectedSubtitle && <Check className="h-3.5 w-3.5" />}
                                Nonaktif
                              </button>
                              {subtitles.map((subtitle) => {
                                const active = subtitle.id === selectedSubtitle
                                return (
                                  <button
                                    key={subtitle.id}
                                    type="button"
                                    onClick={() => onSubtitleChange?.(subtitle.id)}
                                    aria-pressed={active}
                                    className={`flex min-h-[38px] items-center gap-2 rounded-lg px-3 text-left text-xs font-semibold transition ${
                                      active
                                        ? 'bg-accent text-white'
                                        : 'bg-white/[0.06] text-white/70 hover:bg-white/10 hover:text-white'
                                    }`}
                                  >
                                    {active ? (
                                      <Check className="h-3.5 w-3.5 flex-none" />
                                    ) : (
                                      <Subtitles className="h-3.5 w-3.5 flex-none opacity-60" />
                                    )}
                                    <span className="truncate">{subtitle.language}</span>
                                  </button>
                                )
                              })}
                              {subtitleLoading && (
                                <p className="px-1 pt-1 text-[11px] text-white/60">
                                  Memuat subtitle...
                                </p>
                              )}
                              {subtitleError && (
                                <p className="px-1 pt-1 text-[11px] text-red-300">{subtitleError}</p>
                              )}
                              {!subtitles.length && !subtitleLoading && (
                                <p className="px-1 pt-1 text-[11px] text-white/55">
                                  Tidak ada track subtitle untuk judul ini.
                                </p>
                              )}
                            </div>
                          )}

                          {settingsTab === 'audio' && (
                            <div className="flex flex-col gap-1">
                              {audioTracks.length > 0 ? (
                                audioTracks.map((dub) => {
                                  const active =
                                    Boolean(selectedAudioTrack) &&
                                    String(selectedAudioTrack?.subject_id ?? selectedAudioTrack?.id ?? '') ===
                                      String(dub.subject_id ?? '')
                                  return (
                                    <button
                                      key={`${dub.subject_id}-${dub.lang_name}`}
                                      type="button"
                                      onClick={() => {
                                        onAudioTrackChange?.(dub)
                                      }}
                                      aria-pressed={active}
                                      className={`flex min-h-[38px] items-center gap-2 rounded-lg px-3 text-left text-xs font-semibold transition ${
                                        active
                                          ? 'bg-accent text-white'
                                          : 'bg-white/[0.06] text-white/70 hover:bg-white/10 hover:text-white'
                                      }`}
                                    >
                                      {active ? (
                                        <Check className="h-3.5 w-3.5 flex-none" />
                                      ) : (
                                        <Volume2 className="h-3.5 w-3.5 flex-none opacity-60" />
                                      )}
                                      <span className="truncate">{dub.lang_name || dub.language || 'Audio'}</span>
                                    </button>
                                  )
                                })
                              ) : (
                                <p className="px-1 pt-1 text-[11px] text-white/55">
                                  Tidak ada pilihan audio (dub) untuk judul ini.
                                </p>
                              )}
                              {audioLoading && (
                                <p className="px-1 pt-1 text-[11px] text-white/60">Memuat audio...</p>
                              )}
                              {audioError && (
                                <p className="px-1 pt-1 text-[11px] text-red-300">{audioError}</p>
                              )}
                            </div>
                          )}

                          {settingsTab === 'server' && (
                            <div className="flex flex-col gap-1">
                              {sources.length > 0 ? (
                                <div className="grid grid-cols-2 gap-1.5">
                                  {sources.map((source) => {
                                    const active = source.id === selectedSource
                                    return (
                                      <button
                                        key={source.id}
                                        type="button"
                                        onClick={() => onSourceChange?.(source.id)}
                                        aria-pressed={active}
                                        className={`flex min-h-[38px] items-center justify-center gap-1 rounded-lg px-2 text-xs font-semibold transition truncate ${
                                          active
                                            ? 'bg-accent text-white'
                                            : 'bg-white/[0.06] text-white/70 hover:bg-white/10 hover:text-white'
                                        }`}
                                      >
                                        {active && <Check className="h-3.5 w-3.5" />}
                                        {source.label}
                                      </button>
                                    )
                                  })}
                                </div>
                              ) : (
                                <p className="text-xs text-white/55">
                                  Tidak ada pilihan server untuk kualitas ini.
                                </p>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {pipSupported && (
                  <span className="hidden items-center sm:flex">
                    <ControlButton
                      label="Picture-in-Picture"
                      active={isPip}
                      onClick={togglePip}
                    >
                      <PictureInPicture2 className="h-5 w-5" />
                    </ControlButton>
                  </span>
                )}

                {fullscreenSupported && (
                  <ControlButton
                    label={isFullscreen ? 'Keluar fullscreen' : 'Fullscreen'}
                    shortcut="F"
                    align="end"
                    onClick={toggleFullscreen}
                  >
                    {isFullscreen ? (
                      <Minimize className="h-5 w-5" />
                    ) : (
                      <Maximize className="h-5 w-5" />
                    )}
                  </ControlButton>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default VideoPlayer

import { useCallback, useEffect, useRef, useState } from 'react'
import Hls from 'hls.js'
import {
  ExternalLink,
  Loader2,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  Server,
  Settings,
  Volume2,
  VolumeX,
} from 'lucide-react'
import { formatClock } from '../../utils/format'
import { streamKind } from '../../utils/normalize'

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2]

export function VideoPlayer({
  src,
  poster,
  title,
  startTime = 0,
  startKey = '',
  qualities = [],
  selectedQuality,
  onQualityChange,
  subtitles = [],
  selectedSubtitle = '',
  onSubtitleChange,
  subtitleTrackUrl = '',
  subtitleLoading = false,
  subtitleError = '',
  onProgress,
  onEnded,
  onNextSource,
  onRetry,
}) {
  const videoRef = useRef(null)
  const containerRef = useRef(null)
  const hlsRef = useRef(null)
  const startedRef = useRef(false)
  const lastTimeRef = useRef(0)
  const lastSecondRef = useRef(-1)
  const wasPlayingRef = useRef(false)
  const shouldAutoResumeRef = useRef(false)
  const progressRef = useRef(onProgress)
  progressRef.current = onProgress

  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [volume, setVolume] = useState(1)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(0)
  const [buffering, setBuffering] = useState(true)
  const [error, setError] = useState('')
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [speed, setSpeed] = useState(1)
  const [reloadKey, setReloadKey] = useState(0)
  const [pipSupported] = useState(
    () => typeof document !== 'undefined' && Boolean(document.pictureInPictureEnabled),
  )

  useEffect(() => {
    startedRef.current = false
    lastTimeRef.current = 0
    lastSecondRef.current = -1
  }, [startKey])

  useEffect(() => {
    const video = videoRef.current
    if (!video || !src) return undefined

    setError('')
    setBuffering(true)

    const kind = streamKind(src)
    let hls

    if (kind === 'hls') {
      if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = src
      } else if (Hls.isSupported()) {
        hls = new Hls({ enableWorker: true })
        hlsRef.current = hls
        hls.loadSource(src)
        hls.attachMedia(video)
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!data.fatal) return
          setBuffering(false)
          setError(
            data.type === Hls.ErrorTypes.NETWORK_ERROR
              ? 'Stream tidak dapat dimuat melalui proxy. Coba lagi atau pilih server lain.'
              : 'Stream gagal diputar oleh browser.',
          )
        })
      } else {
        setError('Browser ini tidak mendukung pemutaran HLS.')
        setBuffering(false)
      }
    } else {
      video.src = src
    }

    return () => {
      shouldAutoResumeRef.current = wasPlayingRef.current || !video.paused
      if (hls) hls.destroy()
      hlsRef.current = null
      video.removeAttribute('src')
      video.load()
    }
  }, [src, reloadKey])

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    video.volume = volume
    video.muted = muted
    video.playbackRate = speed
  }, [volume, muted, speed])

  useEffect(() => {
    const video = videoRef.current
    if (!video || !subtitleTrackUrl) return
    // Give the track a tick to register before enabling it.
    const timer = setTimeout(() => {
      Array.from(video.textTracks || []).forEach((track) => {
        track.mode = 'showing'
      })
    }, 60)
    return () => clearTimeout(timer)
  }, [subtitleTrackUrl, src])

  useEffect(() => {
    const handler = () => setIsFullscreen(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', handler)
    return () => document.removeEventListener('fullscreenchange', handler)
  }, [])

  useEffect(() => {
    if (!isFullscreen) return undefined
    const orientation = window.screen?.orientation
    if (orientation?.lock) {
      orientation.lock('landscape').catch(() => {
        // Orientation lock is optional and unsupported on many desktop browsers.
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

  const togglePlay = useCallback(() => {
    const video = videoRef.current
    if (!video) return
    if (video.paused) {
      video.play().catch(() => {
        setError('Pemutaran diblokir browser. Tekan play sekali lagi.')
      })
    } else {
      video.pause()
    }
  }, [])

  const seek = (value) => {
    const video = videoRef.current
    if (!video) return
    const next = Number(value)
    video.currentTime = next
    setCurrentTime(next)
    lastSecondRef.current = Math.floor(next)
    lastTimeRef.current = next
  }

  const toggleFullscreen = async () => {
    const container = containerRef.current
    if (!container) return
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await container.requestFullscreen()
    } catch {
      setError('Fullscreen tidak dapat diaktifkan di browser ini.')
    }
  }

  const togglePip = async () => {
    const video = videoRef.current
    if (!video || !document.pictureInPictureEnabled) return
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture()
      else await video.requestPictureInPicture()
    } catch {
      setError('Picture-in-picture tidak dapat diaktifkan.')
    }
  }

  const onLoadedMetadata = () => {
    const video = videoRef.current
    if (!video) return
    setDuration(video.duration || 0)
    if (!startedRef.current) {
      startedRef.current = true
      if (startTime > 0 && startTime < (video.duration || Infinity) - 5) {
        video.currentTime = startTime
        lastTimeRef.current = startTime
      }
    } else if (lastTimeRef.current > 0) {
      const resumeAt = lastTimeRef.current
      video.currentTime = resumeAt < (video.duration || Infinity) - 2 ? resumeAt : 0
    }
    if (wasPlayingRef.current) {
      video.play().catch(() => {})
    }
    if (shouldAutoResumeRef.current) {
      shouldAutoResumeRef.current = false
      video.play().catch(() => {})
    }
  }

  const onTimeUpdate = () => {
    const video = videoRef.current
    if (!video) return
    const time = video.currentTime || 0
    lastTimeRef.current = time
    // The clock only displays whole seconds. Re-rendering the controls on every
    // `timeupdate` event (often 4x/second) wastes main-thread work on low-end
    // devices, so only commit state when the visible second changes.
    const second = Math.floor(time)
    if (second !== lastSecondRef.current) {
      lastSecondRef.current = second
      setCurrentTime(time)
    }
    progressRef.current?.(time, video.duration || 0)
  }

  const activeSubtitle = subtitles.find((subtitle) => subtitle.id === selectedSubtitle)

  return (
    <div
      ref={containerRef}
      className="group relative w-full overflow-hidden rounded-2xl border border-white/[0.09] bg-black shadow-cinema"
    >
      <div className="relative aspect-video max-h-[78vh] w-full">
        <video
          ref={videoRef}
          poster={poster}
          playsInline
          preload="metadata"
          className="h-full w-full bg-black object-contain"
          onLoadStart={() => setBuffering(true)}
          onLoadedMetadata={onLoadedMetadata}
          onDurationChange={() => setDuration(videoRef.current?.duration || 0)}
          onTimeUpdate={onTimeUpdate}
          onPlay={() => {
            setPlaying(true)
            wasPlayingRef.current = true
          }}
          onPause={() => {
            setPlaying(false)
            wasPlayingRef.current = false
          }}
          onWaiting={() => setBuffering(true)}
          onStalled={() => setBuffering(true)}
          onPlaying={() => setBuffering(false)}
          onCanPlay={() => setBuffering(false)}
          onEnded={() => {
            setPlaying(false)
            onEnded?.()
          }}
          onError={() => {
            if (!src) return
            setBuffering(false)
            setError('Sumber video tidak dapat diputar melalui proxy. Coba lagi atau pilih server lain.')
          }}
          onClick={togglePlay}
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
        </video>

        {buffering && !error && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <Loader2 className="h-10 w-10 animate-spin text-accent" />
          </div>
        )}

        {!playing && !buffering && !error && (
          <button
            type="button"
            onClick={togglePlay}
            aria-label="Play"
            className="absolute inset-0 flex items-center justify-center bg-black/20 transition hover:bg-black/30"
          >
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-white text-black shadow-2xl transition hover:scale-105">
              <Play className="ml-1 h-7 w-7 fill-current" />
            </span>
          </button>
        )}

        {error && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/85 px-6 text-center">
            <p className="max-w-md text-sm text-red-200">{error}</p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setError('')
                  wasPlayingRef.current = true
                  onRetry?.()
                  setReloadKey((value) => value + 1)
                }}
                className="btn-primary min-h-[40px] px-4 text-xs"
              >
                <RotateCcw className="h-4 w-4" />
                Coba Lagi
              </button>
              {onNextSource && (
                <button
                  type="button"
                  onClick={onNextSource}
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-4 py-2 text-xs font-semibold text-white transition hover:bg-white/10"
                >
                  <Server className="h-4 w-4" />
                  Server Lain
                </button>
              )}
              {src && (
                <a
                  href={src}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-white/10 bg-white/[0.06] px-4 py-2 text-xs font-semibold text-white transition hover:bg-white/10"
                >
                  <ExternalLink className="h-4 w-4" />
                  Buka Sumber
                </a>
              )}
            </div>
          </div>
        )}

        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/65 to-transparent px-3 pb-2 pt-12 sm:px-4">
          <input
            type="range"
            min={0}
            max={duration || 0}
            step={0.1}
            value={Math.min(currentTime, duration || 0)}
            onChange={(event) => seek(event.target.value)}
            aria-label="Seek"
            className="h-1.5 w-full cursor-pointer appearance-none rounded-full bg-white/25 accent-accent"
          />

          <div className="mt-2 flex items-center gap-1.5 text-white sm:gap-2">
            <button
              type="button"
              onClick={togglePlay}
              aria-label={playing ? 'Pause' : 'Play'}
              className="flex h-10 w-10 items-center justify-center rounded-lg transition hover:bg-white/10"
            >
              {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
            </button>

            <button
              type="button"
              onClick={() => setMuted((value) => !value)}
              aria-label={muted ? 'Unmute' : 'Mute'}
              className="flex h-10 w-10 items-center justify-center rounded-lg transition hover:bg-white/10"
            >
              {muted || volume === 0 ? <VolumeX className="h-5 w-5" /> : <Volume2 className="h-5 w-5" />}
            </button>

            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(event) => {
                const next = Number(event.target.value)
                setVolume(next)
                setMuted(next === 0)
              }}
              aria-label="Volume"
              className="hidden h-1.5 w-20 cursor-pointer appearance-none rounded-full bg-white/25 accent-accent sm:block"
            />

            <span className="ml-1 whitespace-nowrap text-xs text-white/65">
              {formatClock(currentTime)} / {formatClock(duration)}
            </span>

            <div className="ml-auto flex items-center gap-1">
              {activeSubtitle && (
                <span className="hidden max-w-[120px] truncate rounded bg-black/40 px-2 py-1 text-[11px] text-white/60 sm:inline">
                  {subtitleLoading ? 'Memuat subtitle...' : activeSubtitle.language}
                </span>
              )}

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setSettingsOpen((value) => !value)}
                  aria-label="Pengaturan"
                  className="flex h-10 w-10 items-center justify-center rounded-lg transition hover:bg-white/10"
                >
                  <Settings className="h-5 w-5" />
                </button>

                {settingsOpen && (
                  <div className="absolute bottom-12 right-0 w-60 overflow-hidden rounded-xl border border-white/10 bg-[#111]/95 shadow-2xl backdrop-blur-xl">
                    <div className="max-h-[60vh] overflow-y-auto p-3">
                      <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-textTertiary">
                        Kualitas
                      </p>
                      <div className="mb-3 flex flex-wrap gap-1.5">
                        {qualities.length === 0 ? (
                          <span className="text-xs text-textTertiary">Tidak tersedia</span>
                        ) : (
                          qualities.map((quality) => (
                            <button
                              key={quality.id}
                              type="button"
                              onClick={() => onQualityChange?.(quality.id)}
                              className={`rounded px-2 py-1 text-xs font-medium transition ${
                                quality.id === selectedQuality
                                  ? 'bg-accent text-white'
                                  : 'bg-white/[0.06] text-textSecondary hover:bg-white/10 hover:text-white'
                              }`}
                            >
                              {quality.label}
                            </button>
                          ))
                        )}
                      </div>

                      <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-textTertiary">
                        Kecepatan
                      </p>
                      <div className="mb-3 flex flex-wrap gap-1.5">
                        {SPEEDS.map((value) => (
                          <button
                            key={value}
                            type="button"
                            onClick={() => setSpeed(value)}
                            className={`rounded px-2 py-1 text-xs font-medium transition ${
                              speed === value
                                ? 'bg-accent text-white'
                                : 'bg-white/[0.06] text-textSecondary hover:bg-white/10 hover:text-white'
                            }`}
                          >
                            {value}x
                          </button>
                        ))}
                      </div>

                      <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-textTertiary">
                        Subtitle
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        <button
                          type="button"
                          onClick={() => onSubtitleChange?.('')}
                          className={`rounded px-2 py-1 text-xs font-medium transition ${
                            !selectedSubtitle
                              ? 'bg-accent text-white'
                              : 'bg-white/[0.06] text-textSecondary hover:bg-white/10 hover:text-white'
                          }`}
                        >
                          Off
                        </button>
                        {subtitles.map((subtitle) => (
                          <button
                            key={subtitle.id}
                            type="button"
                            onClick={() => onSubtitleChange?.(subtitle.id)}
                            className={`max-w-full truncate rounded px-2 py-1 text-xs font-medium transition ${
                              subtitle.id === selectedSubtitle
                                ? 'bg-accent text-white'
                                : 'bg-white/[0.06] text-textSecondary hover:bg-white/10 hover:text-white'
                            }`}
                            title={subtitle.language}
                          >
                            {subtitle.language}
                          </button>
                        ))}
                      </div>
                      {subtitleLoading && (
                        <p className="mt-2 text-xs text-red-300">Memuat subtitle...</p>
                      )}
                      {subtitleError && <p className="mt-2 text-xs text-red-300">{subtitleError}</p>}
                      {!subtitles.length && (
                        <p className="mt-2 text-xs text-textTertiary">Tidak ada track subtitle.</p>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {pipSupported && (
                <button
                  type="button"
                  onClick={togglePip}
                  aria-label="Picture in picture"
                  className="flex h-10 w-10 items-center justify-center rounded-lg transition hover:bg-white/10"
                >
                  <PictureInPicture2 className="h-5 w-5" />
                </button>
              )}

              <button
                type="button"
                onClick={toggleFullscreen}
                aria-label="Fullscreen"
                className="flex h-10 w-10 items-center justify-center rounded-lg transition hover:bg-white/10"
              >
                {isFullscreen ? <Minimize className="h-5 w-5" /> : <Maximize className="h-5 w-5" />}
              </button>
            </div>
          </div>
        </div>
      </div>

      {title && <span className="sr-only">{title}</span>}
    </div>
  )
}

export default VideoPlayer

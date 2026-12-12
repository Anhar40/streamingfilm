import { useEffect, useRef } from 'react'
import Hls from 'hls.js'
import { streamKind } from '../../utils/normalize'

const WATCHDOG_MS = 20000

export function HlsVideo({ src, poster, className = '', onError, controls = true, autoPlay = false }) {
  const videoRef = useRef(null)
  const onErrorRef = useRef(onError)
  onErrorRef.current = onError

  const retryRef = useRef(false)

  useEffect(() => {
    const video = videoRef.current
    if (!video || !src) return undefined

    const kind = streamKind(src)
    let hls
    let cancelled = false
    let watchdogTimer = null
    const cleanups = []

    retryRef.current = false

    // Every listener is tracked so a src change / unmount never leaves a
    // dangling handler pointing at a dead element.
    const addListener = (target, event, handler, options) => {
      target.addEventListener(event, handler, options)
      cleanups.push(() => target.removeEventListener(event, handler, options))
    }

    const fail = (message) => {
      if (cancelled) return
      onErrorRef.current?.(message)
    }

    // With hls.js the media element stays attached to the instance; calling
    // video.load() would detach it and break playback. Resume the loader
    // instead.
    const reloadSource = () => {
      if (cancelled) return
      if (hls) {
        hls.startLoad()
        return
      }
      video.load()
    }

    const retryWithBackoff = async () => {
      if (cancelled || retryRef.current) return
      retryRef.current = true
      const maxAttempts = 3

      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, Math.pow(2, attempt) * 1000))
        if (cancelled) return
        if (video.readyState >= 3 && !video.paused) {
          retryRef.current = false
          return
        }

        reloadSource()

        const recovered = await new Promise((resolve) => {
          let settled = false
          const finish = (ok) => {
            if (settled) return
            settled = true
            clearTimeout(timer)
            video.removeEventListener('loadeddata', onLoadedData)
            resolve(ok)
          }
          const onLoadedData = () => finish(true)
          const timer = setTimeout(() => finish(video.readyState >= 2), 5000)
          video.addEventListener('loadeddata', onLoadedData)
        })
        if (cancelled) return

        if (recovered) {
          retryRef.current = false
          video.play().catch(() => {})
          return
        }
      }

      retryRef.current = false
      fail('Stream tidak dapat dimuat. Coba lagi atau pilih server lain.')
    }

    const clearWatchdog = () => {
      if (watchdogTimer) {
        clearTimeout(watchdogTimer)
        watchdogTimer = null
      }
    }

    // A short buffering pause is normal; only treat a long stall as an error.
    const armWatchdog = () => {
      if (cancelled || retryRef.current || watchdogTimer) return
      watchdogTimer = setTimeout(() => {
        watchdogTimer = null
        if (!cancelled && !video.paused && video.readyState < 3) retryWithBackoff()
      }, WATCHDOG_MS)
    }

    addListener(video, 'stalled', armWatchdog)
    addListener(video, 'waiting', armWatchdog)
    addListener(video, 'playing', clearWatchdog)
    addListener(video, 'canplay', clearWatchdog)
    addListener(video, 'timeupdate', clearWatchdog)

    if (kind === 'hls') {
      if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = src
      } else if (Hls.isSupported()) {
        hls = new Hls({
          enableWorker: true,
          lowLatencyMode: false,
          backBufferLength: 30,
          maxBufferLength: 20,
          maxMaxBufferLength: 40,
          // Conservative ABR keeps live playback stable on weak networks
          // instead of oscillating between renditions.
          abrBandWidthFactor: 0.8,
          abrBandWidthUpFactor: 0.7,
          fragLoadingMaxRetry: 4,
          manifestLoadingMaxRetry: 4,
          levelLoadingMaxRetry: 4,
          fragLoadingRetryDelay: 800,
          fragLoadingMaxRetryTimeout: 12000,
          manifestLoadingMaxRetryTimeout: 12000,
          levelLoadingMaxRetryTimeout: 12000,
        })
        hls.loadSource(src)
        hls.attachMedia(video)
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (!data.fatal) return
          const message =
            data.type === Hls.ErrorTypes.NETWORK_ERROR
              ? 'Stream tidak dapat dimuat melalui proxy. Coba lagi atau pilih server lain.'
              : 'Stream gagal diputar oleh browser.'
          fail(message)
          hls.destroy()
          hls = null
        })
      } else {
        fail('Browser ini tidak mendukung pemutaran HLS.')
      }
    } else {
      video.src = src
    }

    return () => {
      cancelled = true
      retryRef.current = false
      clearWatchdog()
      cleanups.forEach((remove) => remove())
      if (hls) hls.destroy()
      video.removeAttribute('src')
      video.load()
    }
  }, [src])

  return (
    <video
      ref={videoRef}
      poster={poster}
      controls={controls}
      autoPlay={autoPlay}
      playsInline
      {...{ 'webkit-playsinline': 'true' }}
      className={className}
      onError={() => onErrorRef.current?.('Sumber video tidak dapat diputar melalui proxy. Format atau akses mungkin dibatasi.')}
    />
  )
}

export default HlsVideo

import { useEffect, useRef } from 'react'
import Hls from 'hls.js'
import { streamKind } from '../../utils/normalize'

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

    const fail = (message) => {
      onErrorRef.current?.(message)
    }

    const retryWithBackoff = async () => {
      if (retryRef.current) return
      retryRef.current = true
      let attempt = 0
      const maxAttempts = 3
      while (attempt < maxAttempts) {
        attempt++
        const delay = Math.pow(2, attempt) * 1000
        await new Promise((resolve) => setTimeout(resolve, delay))
        if (!video || !src) break
        // Reload the source to trigger re-connection
        video.load()
        await new Promise((resolve) => {
          const handler = () => {
            video.removeEventListener('loadeddata', handler)
            resolve()
          }
          video.addEventListener('loadeddata', handler)
          setTimeout(resolve, 5000) // safety timeout
        })
        if (video.readyState > 0) {
          retryRef.current = false
          video.play().catch(() => {})
          return
        }
      }
      retryRef.current = false
      fail('Stream tidak dapat dimuat. Coba lagi atau pilih server lain.')
    }

    if (kind === 'hls') {
      if (video.canPlayType('application/vnd.apple.mpegurl')) {
        video.src = src
      } else if (Hls.isSupported()) {
        hls = new Hls({ enableWorker: true })
        hls.loadSource(src)
        hls.attachMedia(video)
        hls.on(Hls.Events.ERROR, (_event, data) => {
          if (data.fatal) {
            const message =
              data.type === Hls.ErrorTypes.NETWORK_ERROR
                ? 'Stream tidak dapat dimuat melalui proxy. Coba lagi atau pilih server lain.'
                : 'Stream gagal diputar oleh browser.'
            fail(message)
            hls.destroy()
          }
        })
        // Handle stalled and waiting states for slow networks
        video.addEventListener('stalled', () => {
          retryWithBackoff()
        })
        video.addEventListener('waiting', () => {
          // Optional: could show a loading indicator but not fail immediately
        })
      } else {
        fail('Browser ini tidak mendukung pemutaran HLS.')
      }
    } else {
      video.src = src
    }

    return () => {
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

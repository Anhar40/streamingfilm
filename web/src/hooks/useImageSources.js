import { useMemo, useState } from 'react'

/**
 * Returns src + onError for an image that first tries an optimized CDN URL and
 * silently falls back to the untouched original before reporting failure.
 *
 * `optimize` must be a stable function reference (module-level helper) so the
 * optimized URL is not recomputed on every render.
 */
export function useImageSources(src, optimize) {
  const optimized = useMemo(() => {
    if (!src) return ''
    if (!optimize) return src
    try {
      return optimize(src) || src
    } catch {
      return src
    }
  }, [src, optimize])

  const variants = useMemo(() => [...new Set([optimized, src].filter(Boolean))], [optimized, src])

  const [attempt, setAttempt] = useState({ src, index: 0 })
  const index = attempt.src === src ? attempt.index : 0
  const failed = !variants.length || index >= variants.length

  return {
    src: failed ? '' : variants[index],
    failed,
    onError: () => setAttempt({ src, index: index + 1 }),
  }
}

export default useImageSources

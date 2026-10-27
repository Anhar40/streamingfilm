import { useEffect } from 'react'
import { applySeo } from '../utils/seo'

/**
 * Apply metadata for the current route. A serialized signature keeps the
 * effect stable across renders even when callers pass inline objects.
 */
export function useSeo(meta) {
  const signature = JSON.stringify(meta || {})

  useEffect(() => {
    applySeo(JSON.parse(signature))
  }, [signature])
}

export default useSeo

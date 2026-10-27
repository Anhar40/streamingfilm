import { useCallback, useEffect, useRef, useState } from 'react'

const cache = new Map()
const inFlight = new Map()

// Keep the in-memory cache deliberately small so a long browsing session on a
// low-memory phone cannot grow it without bound. Search queries are the main
// source of one-off keys, so an LRU-ish trim by age is enough here.
const MAX_CACHE_ENTRIES = 60
// Give React StrictMode (and instant back-navigation) a moment to re-subscribe
// to an in-flight request before we abort it.
const ABORT_GRACE_MS = 120

function trimCache() {
  if (cache.size <= MAX_CACHE_ENTRIES) return
  const oldest = Array.from(cache.entries())
    .sort((a, b) => a[1].time - b[1].time)
    .slice(0, cache.size - MAX_CACHE_ENTRIES)
  oldest.forEach(([key]) => cache.delete(key))
}

function cancelInFlight(key) {
  const entry = inFlight.get(key)
  if (!entry) return
  if (entry.abortTimer) {
    clearTimeout(entry.abortTimer)
    entry.abortTimer = null
  }
  entry.controller.abort()
  inFlight.delete(key)
}

export function clearApiCache() {
  inFlight.forEach((entry) => entry.controller.abort())
  inFlight.clear()
  cache.clear()
}

function beginRequest(key, loader) {
  const controller = new AbortController()
  const entry = {
    controller,
    subscribers: 0,
    abortTimer: null,
    promise: null,
  }

  entry.promise = Promise.resolve()
    .then(() => loader({ signal: controller.signal }))
    .then((data) => {
      if (!controller.signal.aborted) {
        cache.set(key, { data, time: Date.now() })
        trimCache()
      }
      return data
    })
    .finally(() => {
      if (inFlight.get(key) === entry) inFlight.delete(key)
    })

  inFlight.set(key, entry)
  return entry
}

/**
 * Fetch + cache a single API resource.
 *
 * - Fresh cache hits render synchronously with no request.
 * - Stale cache hits render immediately and revalidate in the background
 *   (`refreshing: true`) so a slow API never replaces useful content with a
 *   skeleton.
 * - Concurrent consumers share one in-flight request. The request is aborted
 *   only when every consumer has gone away.
 *
 * @param {string} key stable cache key, e.g. `movies:1`
 * @param {(context: {signal: AbortSignal}) => Promise<any>} loader
 * @param {Array} deps dependencies that should invalidate the hook state
 * @param {{enabled?: boolean, staleTime?: number}} options
 */
export function useApi(key, loader, deps, { enabled = true, staleTime = 60000 } = {}) {
  const depsKey = JSON.stringify(deps || [])
  const fullKey = `${key}::${depsKey}`
  const [state, setState] = useState(() => {
    const cached = cache.get(fullKey)
    return cached
      ? { data: cached.data, loading: false, error: null, refreshing: false }
      : { data: null, loading: Boolean(enabled), error: null, refreshing: false }
  })
  const [nonce, setNonce] = useState(0)
  const loaderRef = useRef(loader)
  loaderRef.current = loader

  useEffect(() => {
    let cancelled = false

    if (!enabled) {
      setState({ data: null, loading: false, error: null, refreshing: false })
      return undefined
    }

    const cached = cache.get(fullKey)
    if (cached && Date.now() - cached.time < staleTime) {
      setState({ data: cached.data, loading: false, error: null, refreshing: false })
      return undefined
    }

    if (cached) {
      // Stale-while-revalidate: keep the last good payload visible.
      setState({ data: cached.data, loading: false, error: null, refreshing: true })
    } else {
      setState({ data: null, loading: true, error: null, refreshing: false })
    }

    const entry = inFlight.get(fullKey) || beginRequest(fullKey, loaderRef.current)
    entry.subscribers += 1
    if (entry.abortTimer) {
      clearTimeout(entry.abortTimer)
      entry.abortTimer = null
    }

    entry.promise
      .then((data) => {
        if (cancelled) return
        setState({ data, loading: false, error: null, refreshing: false })
      })
      .catch((error) => {
        if (cancelled || error?.name === 'AbortError' || error?.message === 'Request dibatalkan') return
        const last = cache.get(fullKey)
        if (last) {
          // A failed background refresh must not destroy usable data.
          setState({
            data: last.data,
            loading: false,
            error: null,
            refreshing: false,
            refreshFailed: true,
          })
          return
        }
        setState({ data: null, loading: false, error, refreshing: false })
      })

    return () => {
      cancelled = true
      entry.subscribers -= 1
      if (entry.subscribers > 0) return
      entry.abortTimer = setTimeout(() => {
        if (entry.subscribers > 0) return
        entry.controller.abort()
        if (inFlight.get(fullKey) === entry) inFlight.delete(fullKey)
      }, ABORT_GRACE_MS)
    }
  }, [fullKey, enabled, nonce, staleTime])

  const retry = useCallback(() => {
    cache.delete(fullKey)
    cancelInFlight(fullKey)
    setState((prev) => ({
      data: prev.data,
      loading: !prev.data,
      error: null,
      refreshing: Boolean(prev.data),
    }))
    setNonce((value) => value + 1)
  }, [fullKey])

  return { ...state, retry }
}

export default useApi

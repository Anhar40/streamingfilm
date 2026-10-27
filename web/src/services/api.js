const envBase = import.meta.env.VITE_API_BASE_URL
// Prefer the explicit env value. In dev, fall back to the documented local backend so a
// missing .env does not break the app. Same-origin relative URLs are used in production.
const fallbackBase = import.meta.env.DEV ? 'http://localhost:8000' : ''
export const API_BASE_URL = (envBase && envBase.trim() ? envBase.trim() : fallbackBase).replace(/\/$/, '')

const DEFAULT_TIMEOUT = 20000

export class ApiError extends Error {
  constructor(message, status = 0) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

export function buildUrl(path, params) {
  const search = new URLSearchParams()
  if (params) {
    Object.entries(params).forEach(([key, value]) => {
      if (value !== undefined && value !== null && value !== '') {
        search.set(key, String(value))
      }
    })
  }
  const query = search.toString()
  return `${API_BASE_URL}${path}${query ? `?${query}` : ''}`
}

/**
 * Turn a relative backend path (such as a proxy URL) into an absolute URL.
 * Absolute URLs and browser-local schemes are returned unchanged.
 */
export function toApiUrl(path) {
  if (!path) return ''
  if (/^[a-z][a-z0-9+.-]*:/i.test(path) || path.startsWith('//')) return path
  return `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`
}

/**
 * Central fetch wrapper: timeout, cancellation, HTTP errors, and JSON validation.
 */
export async function apiRequest(path, { params, signal, timeout = DEFAULT_TIMEOUT } = {}) {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeout)
  const onAbort = () => controller.abort()
  if (signal) {
    if (signal.aborted) controller.abort()
    else signal.addEventListener('abort', onAbort)
  }

  let response
  try {
    response = await fetch(buildUrl(path, params), {
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    })
  } catch (error) {
    if (error.name === 'AbortError') {
      if (signal?.aborted) throw new ApiError('Request dibatalkan')
      throw new ApiError('Waktu permintaan habis. Coba lagi.')
    }
    throw new ApiError('Tidak dapat terhubung ke server. Pastikan backend berjalan.')
  } finally {
    clearTimeout(timer)
    if (signal) signal.removeEventListener('abort', onAbort)
  }

  if (!response.ok) {
    let detail = ''
    try {
      const body = await response.json()
      detail = typeof body?.detail === 'string' ? body.detail : ''
    } catch {
      // ignore invalid error body
    }
    const message =
      response.status === 404
        ? 'Data tidak ditemukan.'
        : response.status === 422
          ? 'Parameter yang dikirim tidak valid.'
          : response.status >= 500
            ? detail || 'Server sedang bermasalah. Coba lagi nanti.'
            : detail || `Permintaan gagal (HTTP ${response.status}).`
    throw new ApiError(message, response.status)
  }

  try {
    return await response.json()
  } catch {
    throw new ApiError('Respons server tidak valid (bukan JSON).')
  }
}

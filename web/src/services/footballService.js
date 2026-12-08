import { ApiError, apiRequest, toApiUrl } from './api'
import { normalizeMatch } from '../utils/normalize'

// The upstream football provider is rate-limited. When it answers 429, pause
// that exact query for a minute instead of letting tab switches and retries
// hammer the endpoint again immediately.
const RATE_LIMIT_COOLDOWN_MS = 60 * 1000
const cooldowns = new Map()

function requestKey(path, params = {}) {
  const search = new URLSearchParams()
  Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .sort(([a], [b]) => a.localeCompare(b))
    .forEach(([key, value]) => search.set(key, String(value)))
  return `${path}?${search.toString()}`
}

async function footballRequest(path, options = {}) {
  const key = requestKey(path, options.params)
  const blockedUntil = cooldowns.get(key)
  if (blockedUntil && Date.now() < blockedUntil) {
    const seconds = Math.max(1, Math.ceil((blockedUntil - Date.now()) / 1000))
    throw new ApiError(
      `Batas permintaan API pertandingan tercapai. Coba lagi dalam ${seconds} detik.`,
      429,
    )
  }

  try {
    const data = await apiRequest(path, options)
    cooldowns.delete(key)
    return data
  } catch (error) {
    if (error?.status === 429) cooldowns.set(key, Date.now() + RATE_LIMIT_COOLDOWN_MS)
    throw error
  }
}

function normalizeMatchWithUrls(match, index) {
  const normalized = normalizeMatch(match, index)
  return {
    ...normalized,
    streams: normalized.streams
      .filter((stream) => stream.url)
      .map((stream) => ({
        ...stream,
        url: toApiUrl(stream.url),
      })),
  }
}

function normalizePagination(pagination, page) {
  return {
    page: Number(pagination?.page) || page,
    perPage: Number(pagination?.perPage) || 20,
    total: Number(pagination?.total) || 0,
    totalPages: Number(pagination?.totalPages) || 1,
    hasNext: Boolean(pagination?.hasNext),
    hasPrev: Boolean(pagination?.hasPrev),
  }
}

async function getMatches(path, { page = 1, signal } = {}) {
  const data = await footballRequest(path, { params: { page }, signal })
  const matches = Array.isArray(data?.matches) ? data.matches : []
  return {
    matches: matches.map((match, index) => normalizeMatchWithUrls(match, index)),
    pagination: normalizePagination(data?.pagination, page),
  }
}

export function getLiveMatches(options = {}) {
  return getMatches('/football/live', options)
}

export function getUpcomingMatches(options = {}) {
  return getMatches('/football/upcoming', options)
}

export function getDirectMatches(options = {}) {
  return getMatches('/football/direct', options)
}

export async function getMatchesByDate(date, { page = 1, signal } = {}) {
  const data = await footballRequest('/football/matches', {
    params: { date, page },
    signal,
  })
  const matches = Array.isArray(data?.matches) ? data.matches : []
  return {
    date: data?.date || date,
    matches: matches.map((match, index) => normalizeMatchWithUrls(match, index)),
    pagination: normalizePagination(data?.pagination, page),
  }
}

export async function getLeagues({ page = 1, signal } = {}) {
  const data = await footballRequest('/football/leagues', { params: { page }, signal })
  const leagues = Array.isArray(data?.leagues) ? data.leagues : []
  return {
    leagues: leagues.map((league) => ({
      name: league.name || 'Unknown league',
      logo: league.logo || '',
      matches: Number(league.matches) || 0,
      live: Number(league.live) || 0,
      upcoming: Number(league.upcoming) || 0,
    })),
    pagination: normalizePagination(data?.pagination, page),
  }
}

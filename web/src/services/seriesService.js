import { apiRequest } from './api'
import { normalizeSubject } from '../utils/normalize'

export async function getSeries({ page = 1, perPage = 24, sort = 'RECOMMEND', genre, signal } = {}) {
  const data = await apiRequest('/tv-series', {
    params: { page, per_page: perPage, sort, genre: genre || undefined },
    signal,
  })
  return {
    page: Number(data?.page) || page,
    perPage: Number(data?.per_page) || perPage,
    total: Number(data?.total) || 0,
    hasMore: Boolean(data?.has_more),
    items: (Array.isArray(data?.items) ? data.items : [])
      .map((item) => ({ ...normalizeSubject(item), type: 'series' }))
      .filter((item) => item.id),
  }
}

export async function getSeriesFilters({ signal } = {}) {
  const data = await apiRequest('/filters', { params: { channel: 'series' }, signal })
  const genres = Array.isArray(data?.genres) ? data.genres : []
  return {
    genres: genres
      .map((g) => ({ id: String(g?.id || ''), name: String(g?.name || g?.id || '') }))
      .filter((g) => g.id && g.name),
  }
}

export async function getEpisodes(subjectId, { signal } = {}) {
  const data = await apiRequest(`/episodes/${encodeURIComponent(subjectId)}`, { signal })
  const seasons = Array.isArray(data?.seasons) ? data.seasons : []
  return seasons
    .map((season) => ({
      season: Number(season.season) || 1,
      episodeCount: Number(season.episode_count) || 0,
      resolutions: Array.isArray(season.resolutions) ? season.resolutions : [],
    }))
    .filter((season) => season.episodeCount > 0)
    .sort((a, b) => a.season - b.season)
}

import { apiRequest } from './api'

export async function getAnimeNew({ page = '1', signal } = {}) {
  return await apiRequest('/anime/new', { params: { page }, signal })
}

export async function getAnimeMovies({ signal } = {}) {
  return await apiRequest('/anime/movies', { signal })
}

export async function getAnimeSchedule({ signal } = {}) {
  return await apiRequest('/anime/schedule', { signal })
}

export async function getAnimeList({ signal } = {}) {
  return await apiRequest('/anime/list', { signal })
}

export async function getAnimeGenre(genre, options = {}) {
  const { page = '1', signal } = options || {}
  if (!genre) return null

  return await apiRequest(`/anime/genre/${encodeURIComponent(genre)}`, {
    params: { page },
    signal,
  })
}

export async function searchAnime(query, options = {}) {
  const { signal } = options || {}
  if (!query) return null

  return await apiRequest('/anime/search', { params: { q: query }, signal })
}

export async function getAnimeDetail(url, options = {}) {
  const { signal } = options || {}
  if (!url) return null

  return await apiRequest('/anime/detail', { params: { url }, signal })
}

export async function getAnimeEpisode(url, options = {}) {
  const { reso = '720p', signal } = options || {}
  if (!url) return null

  return await apiRequest('/anime/episode', { params: { url, reso }, signal })
}
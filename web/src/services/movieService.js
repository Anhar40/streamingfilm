import { apiRequest, toApiUrl } from './api'
import { normalizeHome, normalizeSearchResult, normalizeSubject, normalizeStreams } from '../utils/normalize'

export async function getHome({ signal } = {}) {
  const data = await apiRequest('/home', { signal, timeout: 25000 })
  return normalizeHome(data)
}

export async function getMovies({ page = 1, perPage = 24, sort = 'RECOMMEND', genre, signal } = {}) {
  const data = await apiRequest('/movies', {
    params: { page, per_page: perPage, sort, genre: genre || undefined },
    signal,
  })
  return {
    page: Number(data?.page) || page,
    perPage: Number(data?.per_page) || perPage,
    total: Number(data?.total) || 0,
    hasMore: Boolean(data?.has_more),
    items: (Array.isArray(data?.items) ? data.items : [])
      .map((item) => ({ ...normalizeSubject(item), type: 'movie' }))
      .filter((item) => item.id),
  }
}

export async function getMovieFilters({ signal } = {}) {
  const data = await apiRequest('/filters', { params: { channel: 'movies' }, signal })
  const genres = Array.isArray(data?.genres) ? data.genres : []
  return {
    genres: genres
      .map((g) => ({ id: String(g?.id || ''), name: String(g?.name || g?.id || '') }))
      .filter((g) => g.id && g.name),
  }
}

export async function searchTitles(query, { page = 1, perPage = 20, signal } = {}) {
  const data = await apiRequest('/search', {
    params: { q: query, page, per_page: perPage },
    signal,
  })
  return {
    query: data?.query || query,
    page: Number(data?.page) || page,
    perPage: Number(data?.per_page) || perPage,
    hasMore: Boolean(data?.has_more),
    results: (Array.isArray(data?.results) ? data.results : [])
      .map(normalizeSearchResult)
      .filter((item) => item.id),
  }
}

export async function suggestTitles(query, { signal } = {}) {
  const data = await apiRequest('/search/suggest', {
    params: { q: query },
    signal,
    timeout: 12000,
  })
  const suggestions = Array.isArray(data?.suggestions) ? data.suggestions : []
  return suggestions
    .map((item) => ({
      title: item.title || item.word || '',
      subjectId:
        item.subject_id && String(item.subject_id) !== 'None' ? String(item.subject_id) : '',
      slug: item.slug || '',
    }))
    .filter((item) => item.title)
}

export async function getDetail(subjectId, { signal } = {}) {
  const data = await apiRequest(`/detail/${encodeURIComponent(subjectId)}`, { signal })
  if (!data || !data.subject_id) throw new Error('Detail tidak tersedia untuk judul ini.')
  return data
}

export async function getStreams(subjectId, { season = 0, episode = 0, detailPath, signal } = {}) {
  const data = await apiRequest(`/api/playback/${encodeURIComponent(subjectId)}`, {
    params: { se: season, ep: episode, detail_path: detailPath },
    signal,
    timeout: 45000,
  })
  return {
    subjectId: data?.subject_id || subjectId,
    season: Number(data?.season) || 0,
    episode: Number(data?.episode) || 0,
    streams: normalizeStreams(Array.isArray(data?.streams) ? data.streams : []).map(
      (stream) => ({ ...stream, url: toApiUrl(stream.url) }),
    ),
  }
}

export async function getCaptions(subjectId, { season = 0, episode = 0, streamId, signal } = {}) {
  const data = await apiRequest(`/api/stream/${encodeURIComponent(subjectId)}/captions`, {
    params: { se: season, ep: episode, stream_id: streamId },
    signal,
    timeout: 30000,
  })
  const captions = Array.isArray(data?.captions) ? data.captions : []
  return captions
    .filter((caption) => caption?.url)
    .map((caption) => ({
      id: String(caption.id || caption.url),
      language: caption.language || 'Unknown',
      code: caption.code || '',
      url: toApiUrl(caption.url),
    }))
}

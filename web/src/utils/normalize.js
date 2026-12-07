const VIDEO_EXTENSIONS = ['.mp4', '.webm', '.ogv', '.mov', '.m4v']
const HLS_EXTENSIONS = ['.m3u8']

export function coverUrl(value) {
  if (!value) return ''
  if (typeof value === 'string') return value
  return value.url || value.thumbnail || ''
}

export function normalizeSubject(raw = {}) {
  const cover = coverUrl(raw.cover) || coverUrl(raw.image)
  const subjectType = Number(raw.subject_type ?? raw.subjectType ?? 0)
  return {
    id: String(raw.subject_id ?? raw.subjectId ?? ''),
    title: raw.title || 'Untitled',
    type: subjectType === 1 ? 'movie' : 'series',
    subjectType,
    cover,
    year: raw.year || (raw.release_date || raw.releaseDate || '').slice(0, 4),
    rating: raw.rating ?? raw.imdb_rating ?? raw.imdbRatingValue ?? '',
    genre: raw.genre || '',
    detailPath: raw.detail_path ?? raw.detailPath ?? '',
    description: raw.description || '',
  }
}

export function normalizeSearchResult(raw = {}) {
  return normalizeSubject(raw)
}

export function normalizeHome(data) {
  const payload = data?.data || {}
  const operations = Array.isArray(payload.operatingList) ? payload.operatingList : []
  const bannerOp = operations.find((op) => op.type === 'BANNER')
  const bannerItems = bannerOp?.banner?.items || []
  const heroes = bannerItems
    .map((item) => {
      const subject = item.subject || {}
      const subjectType = Number(subject.subjectType ?? item.subjectType)
      return {
        id: String(item.subjectId ?? subject.subjectId ?? ''),
        title: subject.title || item.title || 'Untitled',
        subtitle: subject.description || '',
        image: coverUrl(item.image) || coverUrl(subject.cover),
        cover: coverUrl(subject.cover),
        subjectType,
        type: subjectType === 1 ? 'movie' : 'series',
        year: (subject.releaseDate || '').slice(0, 4),
        rating: subject.imdbRatingValue || '',
        genre: subject.genre || '',
        detailPath: item.detailPath || subject.detailPath || '',
      }
    })
    .filter((hero) => hero.id && hero.image && (hero.subjectType === 1 || hero.subjectType === 2))

  const sections = operations
    .filter((op) => op.type === 'SUBJECTS_MOVIE' || op.type === 'APPOINTMENT_LIST')
    .map((op) => ({
      title: (op.title || '').trim(),
      subjects: (op.subjects || [])
        .map(normalizeSubject)
        .filter((item) => item.id && (item.subjectType === 1 || item.subjectType === 2)),
    }))
    .filter((section) => section.subjects.length > 0)

  return { heroes, sections }
}

export function splitHomeSections(sections) {
  const seen = new Set()
  const allSubjects = []
  sections.forEach((section) => {
    section.subjects.forEach((subject) => {
      if (!seen.has(subject.id)) {
        seen.add(subject.id)
        allSubjects.push(subject)
      }
    })
  })

  const trendingSection =
    sections.find((section) => /trending movies/i.test(section.title)) ||
    sections.find((section) => section.title.toLowerCase().includes('trending'))

  const trendingMovies = (trendingSection?.subjects || allSubjects).filter(
    (subject) => subject.type === 'movie' || subject.subjectType === 1,
  )
  const popularSeries = allSubjects.filter((subject) => subject.subjectType === 2)

  return {
    allSubjects,
    trendingMovies: dedupeById(trendingMovies).slice(0, 14),
    popularSeries: dedupeById(popularSeries).slice(0, 14),
    sections,
  }
}

export function dedupeById(items) {
  const seen = new Set()
  return items.filter((item) => {
    if (!item?.id || seen.has(item.id)) return false
    seen.add(item.id)
    return true
  })
}

export function normalizeMatch(raw = {}, index = 0) {
  const servers = Array.isArray(raw.streams) && raw.streams.length
    ? raw.streams
    : Array.isArray(raw.servers)
      ? raw.servers
      : []
  return {
    id: `${raw.match_time || 'match'}-${raw.home_team_name || index}-${raw.away_team_name || index}-${index}`,
    time: raw.match_time,
    status: raw.match_status || '',
    home: {
      name: raw.home_team_name || 'Home',
      logo: raw.home_team_logo || '',
      score: raw.homeTeamScore ?? raw.home_team_score ?? '',
    },
    away: {
      name: raw.away_team_name || 'Away',
      logo: raw.away_team_logo || '',
      score: raw.awayTeamScore ?? raw.away_team_score ?? '',
    },
    league: raw.league_name || '',
    leagueLogo: raw.league_logo || '',
    streams: servers
      .map((server, serverIndex) => normalizeFootballStream(server, serverIndex))
      .filter((stream) => stream.url),
  }
}

export function normalizeFootballStream(server = {}, index = 0) {
  const directUrl = typeof server === 'string' ? server : server.url || server.stream_url || ''
  const proxyUrl = typeof server === 'string' ? '' : server.proxy_url || ''
  const url = proxyUrl || directUrl
  return {
    id: `${index}-${url}`,
    name: server.name || `Server ${index + 1}`,
    url,
    directUrl,
    proxied: Boolean(proxyUrl),
    type: (server.type || '').toLowerCase(),
    headers: server.headers || server.header || {},
  }
}

export function streamKind(url = '') {
  const clean = String(url || '').split('?')[0].toLowerCase()
  if (HLS_EXTENSIONS.some((ext) => clean.endsWith(ext))) return 'hls'
  if (VIDEO_EXTENSIONS.some((ext) => clean.endsWith(ext))) return 'video'
  if (clean.endsWith('.mpd')) return 'dash'
  return 'page'
}

export function isPlayableStream(server) {
  const kind = streamKind(server?.url)
  if (kind === 'dash') return false
  if (server?.type === 'drm') return false
  return kind === 'hls' || kind === 'video'
}

export function pickDefaultStream(streams = []) {
  const playable = streams.filter(isPlayableStream)
  if (!playable.length) return null
  const sorted = [...playable].sort((a, b) => {
    const qualityDiff = Number(b.quality_value || 0) - Number(a.quality_value || 0)
    if (qualityDiff) return qualityDiff
    return (a.format === 'MP4' ? 0 : 1) - (b.format === 'MP4' ? 0 : 1)
  })
  return sorted[0]
}

export function normalizeStreams(streams = []) {
  return streams.map((stream, index) => ({
    id: `${stream.quality_value || 0}-${stream.source || index}-${index}`,
    source: stream.source || '',
    format: stream.format || '',
    quality: stream.quality || stream.resolution_tag || 'Default',
    qualityValue: Number(stream.quality_value || 0),
    url: stream.url || '',
    sizeMb: stream.size_mb || 0,
    codec: stream.codec || '',
    durationSec: stream.duration_sec || 0,
    headers: stream.headers || {},
  }))
}

export function matchStatusLabel(status) {
  if (!status) return ''
  if (status === 'live') return 'LIVE'
  if (status === 'vs') return 'UPCOMING'
  return status.toUpperCase()
}

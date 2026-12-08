const SITE_NAME = 'Nontonin Aja'
const SITE_URL = 'https://tontonin-aja.vercel.app'
const DEFAULT_TITLE = 'Nontonin Aja — Nonton Film, Serial TV, Anime & Bola Live'
const DEFAULT_DESCRIPTION =
  'Nontonin Aja adalah tempat nonton film, serial TV, anime, dan pertandingan sepak bola live. Katalog lengkap, pemutar cepat, subtitle, dan kualitas hingga 1080p.'
const DEFAULT_IMAGE_PATH = '/og-image.png'
const DEFAULT_ROBOTS = 'index, follow, max-image-preview:large'

function configuredOrigin() {
  const raw = import.meta.env.VITE_SITE_URL
  return raw && String(raw).trim() ? String(raw).trim().replace(/\/+$/, '') : ''
}

/** Public origin used for canonical, Open Graph and structured data URLs. */
export function siteOrigin() {
  if (typeof window === 'undefined') return configuredOrigin() || SITE_URL
  return configuredOrigin() || window.location.origin || SITE_URL
}

export function absoluteUrl(path = '/') {
  if (!path) return siteOrigin()
  if (/^[a-z][a-z0-9+.-]*:/i.test(path) || path.startsWith('//')) return path
  return `${siteOrigin()}${path.startsWith('/') ? path : `/${path}`}`
}

export function truncate(text, max = 158) {
  const value = String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
  if (value.length <= max) return value
  const slice = value.slice(0, max - 1)
  const lastSpace = slice.lastIndexOf(' ')
  // Prefer ending on a word boundary so the meta description is not cut mid-word.
  const cut = lastSpace > max * 0.6 ? slice.slice(0, lastSpace) : slice
  return `${cut.trimEnd()}…`
}

function upsertMeta(attribute, key, content) {
  if (content === undefined || content === null || content === '') return
  let element = document.head.querySelector(`meta[${attribute}="${key}"]`)
  if (!element) {
    element = document.createElement('meta')
    element.setAttribute(attribute, key)
    element.setAttribute('data-seo', 'true')
    document.head.appendChild(element)
  }
  element.setAttribute('content', String(content))
}

function upsertLink(rel, href) {
  if (!href) return
  let element = document.head.querySelector(`link[rel="${rel}"]`)
  if (!element) {
    element = document.createElement('link')
    element.setAttribute('rel', rel)
    element.setAttribute('data-seo', 'true')
    document.head.appendChild(element)
  }
  element.setAttribute('href', href)
}

function upsertJsonLd(jsonLd) {
  const id = 'nontonin-jsonld'
  const existing = document.getElementById(id)
  if (!jsonLd) {
    existing?.remove()
    return
  }
  const nodes = Array.isArray(jsonLd) ? jsonLd.filter(Boolean) : [jsonLd]
  const payload = {
    '@context': 'https://schema.org',
    '@graph': nodes,
  }
  const script = existing || document.createElement('script')
  script.id = id
  script.type = 'application/ld+json'
  script.textContent = JSON.stringify(payload)
  if (!existing) document.head.appendChild(script)
}

/**
 * Apply route-level technical SEO tags. Values are written into the document
 * head once per navigation; no hidden content or fake metadata is generated.
 */
export function applySeo(meta = {}) {
  if (typeof document === 'undefined') return

  const path = meta.canonicalPath || meta.path || '/'
  const canonical = /^[a-z][a-z0-9+.-]*:/i.test(path) ? path : absoluteUrl(path)
  const title = meta.title ? `${meta.title} | ${SITE_NAME}` : DEFAULT_TITLE
  const description = truncate(meta.description || DEFAULT_DESCRIPTION)
  const image = absoluteUrl(meta.image || DEFAULT_IMAGE_PATH)
  const robots = meta.robots || DEFAULT_ROBOTS
  const ogType = meta.type || 'website'

  document.documentElement.lang = 'id'
  document.title = title

  upsertMeta('name', 'description', description)
  upsertMeta('name', 'robots', robots)
  upsertMeta('name', 'googlebot', robots)
  upsertLink('canonical', canonical)

  upsertMeta('property', 'og:site_name', SITE_NAME)
  upsertMeta('property', 'og:locale', 'id_ID')
  upsertMeta('property', 'og:type', ogType)
  upsertMeta('property', 'og:title', title)
  upsertMeta('property', 'og:description', description)
  upsertMeta('property', 'og:url', canonical)
  upsertMeta('property', 'og:image', image)
  upsertMeta('property', 'og:image:type', 'image/png')
  upsertMeta('property', 'og:image:width', '1200')
  upsertMeta('property', 'og:image:height', '630')
  upsertMeta('property', 'og:image:alt', meta.imageAlt || `${SITE_NAME} — ${title}`)

  upsertMeta('name', 'twitter:card', 'summary_large_image')
  upsertMeta('name', 'twitter:title', title)
  upsertMeta('name', 'twitter:description', description)
  upsertMeta('name', 'twitter:image', image)

  upsertJsonLd(meta.jsonLd || null)
}

export function websiteJsonLd(origin) {
  return {
    '@type': 'WebSite',
    '@id': `${origin}/#website`,
    url: `${origin}/`,
    name: SITE_NAME,
    alternateName: ['NontoninAja', 'Nontonin Aja'],
    description: DEFAULT_DESCRIPTION,
    inLanguage: 'id-ID',
    publisher: { '@id': `${origin}/#organization` },
    potentialAction: {
      '@type': 'SearchAction',
      target: {
        '@type': 'EntryPoint',
        urlTemplate: `${origin}/search?q={search_term_string}`,
      },
      'query-input': 'required name=search_term_string',
    },
  }
}

export function organizationJsonLd(origin) {
  return {
    '@type': 'Organization',
    '@id': `${origin}/#organization`,
    name: SITE_NAME,
    alternateName: 'NontoninAja',
    url: `${origin}/`,
    logo: {
      '@type': 'ImageObject',
      url: `${origin}/og-image.png`,
    },
    description: DEFAULT_DESCRIPTION,
  }
}

/** ItemList markup for catalog pages, so crawlers see the listed titles. */
export function itemListJsonLd({ name, url, items = [] }) {
  const elements = items
    .filter((item) => item?.id && item?.title)
    .slice(0, 48)
    .map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      item: {
        '@type': item.type === 'series' ? 'TVSeries' : 'Movie',
        name: item.title,
        url: absoluteUrl(`/${item.type === 'series' ? 'series' : 'movie'}/${item.id}`),
        ...(item.cover ? { image: item.cover } : {}),
      },
    }))

  return {
    '@type': 'ItemList',
    name,
    url,
    numberOfItems: elements.length,
    itemListElement: elements,
  }
}

export function breadcrumbJsonLd(items = []) {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: item.name,
      item: item.url,
    })),
  }
}

export function titleJsonLd({ kind, title, description, cover, releaseDate, genres, language, url }) {
  const data = {
    '@type': kind === 'series' ? 'TVSeries' : 'Movie',
    name: title,
    url,
  }
  if (description) data.description = truncate(description, 500)
  if (cover) data.image = cover
  if (/^\d{4}-\d{2}-\d{2}/.test(String(releaseDate || ''))) data.datePublished = releaseDate
  if (Array.isArray(genres) && genres.length) data.genre = genres
  if (language) data.inLanguage = language
  return data
}

export { DEFAULT_DESCRIPTION, DEFAULT_TITLE, SITE_NAME, SITE_URL }

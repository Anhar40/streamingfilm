import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

const DEFAULT_SITE_URL = 'https://nontonin-one.vercel.app'

function trimSlash(value) {
  return String(value || '').trim().replace(/\/+$/, '')
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
}

async function fetchJson(url, timeoutMs = 12000) {
  if (typeof fetch !== 'function') return null
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { accept: 'application/json' },
    })
    if (!response.ok) return null
    return await response.json()
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Emit robots.txt and a sitemap.xml at build time. The sitemap always contains
 * the public landing pages; when the catalog API is reachable it also lists
 * genre pages and the newest movie/series detail URLs. Any upstream failure is
 * non-fatal: the build falls back to the static routes.
 */
function seoFiles(siteUrl, options = {}) {
  const site = trimSlash(siteUrl) || DEFAULT_SITE_URL
  const apiBase = trimSlash(options.apiBase)
  const maxPages = Math.max(1, Math.min(Number(options.maxPages) || 10, 40))
  const includeRemote = Boolean(apiBase) && !options.skipRemote

  return {
    name: 'nontonin-seo-files',
    apply: 'build',
    async generateBundle() {
      const lastmod = new Date().toISOString().slice(0, 10)
      const entries = new Map()

      const add = (path, changefreq, priority) => {
        if (!path || entries.has(path)) return
        entries.set(path, { changefreq, priority })
      }

      add('/', 'daily', '1.0')
      add('/movies', 'daily', '0.9')
      add('/series', 'daily', '0.9')
      add('/anime', 'daily', '0.7')
      add('/football', 'hourly', '0.8')

      if (includeRemote) {
        let remoteOk = true
        const safeFetch = async (url) => {
          if (!remoteOk) return null
          const data = await fetchJson(url)
          if (data === null) remoteOk = false
          return data
        }

        // Genre landing pages are canonicalised pages of their own.
        for (const channel of ['movies', 'series']) {
          const filters = await safeFetch(`${apiBase}/filters?channel=${channel}`)
          const genres = Array.isArray(filters?.genres) ? filters.genres : []
          for (const genre of genres.slice(0, 40)) {
            const id = String(genre?.id || genre?.name || '').trim()
            if (!id) continue
            add(`/${channel}?genre=${encodeURIComponent(id)}`, 'weekly', '0.6')
          }

          // Newest titles first keeps the sitemap useful after every deploy.
          for (let page = 1; page <= maxPages; page += 1) {
            const data = await safeFetch(
              `${apiBase}/${channel}?page=${page}&per_page=48&sort=Latest`,
            )
            if (!data) break
            const items = Array.isArray(data.items) ? data.items : []
            if (!items.length) break
            for (const item of items) {
              const id = String(item?.subject_id || '').trim()
              if (!id) continue
              add(
                `/${channel === 'movies' ? 'movie' : 'series'}/${encodeURIComponent(id)}`,
                'weekly',
                '0.7',
              )
            }
            if (data.has_more === false) break
          }
        }
      }

      const urls = Array.from(entries.entries())
        .map(
          ([path, meta]) =>
            `  <url>\n    <loc>${escapeXml(site + path)}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>${meta.changefreq}</changefreq>\n    <priority>${meta.priority}</priority>\n  </url>`,
        )
        .join('\n')

      this.emitFile({
        type: 'asset',
        fileName: 'sitemap.xml',
        source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
      })

      const robots = [
        'User-agent: *',
        'Allow: /',
        'Disallow: /search',
        'Disallow: /watch/',
        'Disallow: /anime/detail',
        'Disallow: /anime/watch',
        'Disallow: /api/',
        '',
        `Sitemap: ${site}/sitemap.xml`,
        '',
      ].join('\n')
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: robots })
    },
  }
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '')
  const siteUrl = env.VITE_SITE_URL || env.SITE_URL || DEFAULT_SITE_URL
  const apiBase = env.SITEMAP_API_BASE || env.VITE_API_BASE_URL || ''
  const skipRemote = String(env.SITEMAP_SKIP_REMOTE || '').toLowerCase() === 'true'

  return {
    plugins: [
      react(),
      seoFiles(siteUrl, { apiBase, maxPages: env.SITEMAP_MAX_PAGES, skipRemote }),
    ],
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: 'http://localhost:8000',
          changeOrigin: true,
        },
      },
    },
    build: {
      target: 'es2019',
      cssCodeSplit: true,
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined
            if (id.includes('hls.js')) return 'hls'
            if (id.includes('react-router')) return 'vendor-router'
            if (
              id.includes('/react-dom/') ||
              id.includes('/react/') ||
              id.includes('scheduler')
            ) {
              return 'vendor-react'
            }
            return 'vendor'
          },
        },
      },
    },
  }
})

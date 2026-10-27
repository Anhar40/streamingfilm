import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'

/**
 * Emit robots.txt for every production build, and a sitemap for the known
 * public routes when the deployment origin is configured. Detail-page URLs are
 * intentionally not invented here; a crawler-facing sitemap for those needs
 * to be generated from the catalog API at deploy time.
 */
function seoFiles(siteUrl) {
  const site = (siteUrl || '').replace(/\/+$/, '')

  return {
    name: 'moviebox-seo-files',
    apply: 'build',
    generateBundle() {
      const publicRoutes = [
        { path: '/', changefreq: 'daily', priority: '1.0' },
        { path: '/movies', changefreq: 'daily', priority: '0.9' },
        { path: '/series', changefreq: 'daily', priority: '0.9' },
        { path: '/football', changefreq: 'hourly', priority: '0.8' },
      ]

      if (site) {
        const lastmod = new Date().toISOString().slice(0, 10)
        const urls = publicRoutes
          .map(
            (route) =>
              `  <url>\n    <loc>${site}${route.path}</loc>\n    <lastmod>${lastmod}</lastmod>\n    <changefreq>${route.changefreq}</changefreq>\n    <priority>${route.priority}</priority>\n  </url>`,
          )
          .join('\n')
        this.emitFile({
          type: 'asset',
          fileName: 'sitemap.xml',
          source: `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`,
        })
      }

      const robots = [
        'User-agent: *',
        'Allow: /',
        'Disallow: /search',
        'Disallow: /watch/',
        'Disallow: /api/',
        '',
        site ? `Sitemap: ${site}/sitemap.xml` : '# Configure VITE_SITE_URL to publish a sitemap URL.',
        '',
      ].join('\n')
      this.emitFile({ type: 'asset', fileName: 'robots.txt', source: robots })
    },
  }
}

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '')
  const siteUrl = env.VITE_SITE_URL || env.SITE_URL || ''

  return {
    plugins: [react(), seoFiles(siteUrl)],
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

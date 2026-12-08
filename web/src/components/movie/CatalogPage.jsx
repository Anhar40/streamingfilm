import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ArrowUp, Grid2X2, Loader2, X } from 'lucide-react'
import { useApi } from '../../hooks/useApi'
import { useSeo } from '../../hooks/useSeo'
import { absoluteUrl, breadcrumbJsonLd, itemListJsonLd } from '../../utils/seo'
import PageHeader from '../common/PageHeader'
import { MovieGrid } from './MovieCard'
import GenreFilter from './GenreFilter'
import { PosterRowSkeleton } from '../common/Skeleton'
import { EmptyState, ErrorState } from '../common/States'
import Pagination from '../common/Pagination'
import AdsterraAd from '../ads/AdsterraAd'

/* ---------- small building blocks ---------- */

function AdSlot({ className = 'my-8', children }) {
  return (
    <aside aria-label="Iklan" className={className}>
      <p className="mb-2 text-center text-[11px] text-textTertiary/70">Iklan</p>
      {children}
    </aside>
  )
}

/** Floating button that appears after the user has scrolled a screen or more. */
function ScrollTopButton() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const onScroll = () => setVisible(window.scrollY > 900)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  const goTop = () => {
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    window.scrollTo({ top: 0, behavior: reduce ? 'auto' : 'smooth' })
  }

  return (
    <button
      type="button"
      onClick={goTop}
      aria-label="Kembali ke atas"
      tabIndex={visible ? 0 : -1}
      className={`fixed bottom-5 right-4 z-40 grid h-12 w-12 place-items-center rounded-full border border-white/15 bg-panel/90 text-white shadow-xl backdrop-blur transition duration-200 hover:border-accent/60 hover:bg-accent/15 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent sm:bottom-8 sm:right-8 ${
        visible ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-3 opacity-0'
      }`}
    >
      <ArrowUp className="h-5 w-5" />
    </button>
  )
}

function PageProgress({ page, totalPages }) {
  if (!totalPages || totalPages < 2) return null
  const percent = Math.min(100, Math.round((page / totalPages) * 100))
  return (
    <div
      role="progressbar"
      aria-label="Posisi halaman"
      aria-valuemin={1}
      aria-valuemax={totalPages}
      aria-valuenow={page}
      className="h-1 w-full overflow-hidden rounded-full bg-white/[0.08]"
    >
      <div
        className="h-full rounded-full bg-accent transition-[width] duration-500 motion-reduce:transition-none"
        style={{ width: `${percent}%` }}
      />
    </div>
  )
}

/* ---------- page ---------- */

export function CatalogPage({
  title,
  subtitle,
  loader,
  filtersLoader,
  cacheKey,
  emptyTitle,
  emptyMessage,
  seoTitle = title,
  seoDescription = subtitle,
  seoPath = '/',
}) {
  const [searchParams, setSearchParams] = useSearchParams()
  const page = Math.max(1, Number(searchParams.get('page')) || 1)
  const genreParam = (searchParams.get('genre') || '').trim()
  const sort = (searchParams.get('sort') || 'RECOMMEND').trim() || 'RECOMMEND'

  const { data: filtersData, loading: filtersLoading, error: filtersError } = useApi(
    filtersLoader ? `${cacheKey}:filters` : '',
    ({ signal } = {}) => filtersLoader({ signal }),
    [cacheKey],
    { enabled: Boolean(filtersLoader), staleTime: 24 * 60 * 60 * 1000 },
  )

  const genres = Array.isArray(filtersData?.genres) ? filtersData.genres : []
  const activeGenre =
    genres.find((item) => item.id.toLowerCase() === genreParam.toLowerCase())?.id || genreParam

  const { data, loading, error, retry } = useApi(
    cacheKey,
    ({ signal } = {}) => loader({ page, genre: activeGenre || undefined, sort, signal }),
    [page, activeGenre, sort],
    { staleTime: 5 * 60 * 1000 },
  )

  const pageSuffix = page > 1 ? ` — Halaman ${page}` : ''
  const genreSuffix = activeGenre ? ` — Genre ${activeGenre}` : ''
  const seoPageTitle = `${seoTitle}${genreSuffix}${pageSuffix}`
  const seoQuery = new URLSearchParams()
  if (activeGenre) seoQuery.set('genre', activeGenre)
  if (page > 1) seoQuery.set('page', String(page))
  const seoQueryString = seoQuery.toString()
  const canonicalPath = seoQueryString ? `${seoPath}?${seoQueryString}` : seoPath

  const sequenceJsonLd =
    data?.items?.length > 0
      ? itemListJsonLd({
          name: seoPageTitle,
          url: absoluteUrl(canonicalPath),
          items: data.items,
        })
      : null

  useSeo({
    title: seoPageTitle,
    description: activeGenre ? `${seoDescription} Filter genre: ${activeGenre}.` : seoDescription,
    path: canonicalPath,
    type: 'website',
    jsonLd: [
      breadcrumbJsonLd([
        { name: 'Home', url: absoluteUrl('/') },
        { name: seoTitle, url: absoluteUrl(seoPath) },
      ]),
      sequenceJsonLd,
    ].filter(Boolean),
  })

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [page, activeGenre])

  const updateParams = (next) => {
    const params = new URLSearchParams()
    if (next.genre) params.set('genre', next.genre)
    if (next.page && next.page > 1) params.set('page', String(next.page))
    setSearchParams(params)
  }

  const changePage = (nextPage) => {
    if (nextPage === page) return
    updateParams({ genre: activeGenre, page: nextPage })
  }

  const changeGenre = (nextGenre) => {
    const normalized = nextGenre || ''
    if (normalized.toLowerCase() === activeGenre.toLowerCase()) return
    updateParams({ genre: normalized, page: 1 })
  }

  const totalKnown = Number(data?.total) > 0 ? Number(data.total) : 0
  const totalPages = totalKnown > 0 ? Math.max(1, Math.ceil(totalKnown / (data?.perPage || 24))) : undefined
  const hasNext = Boolean(data?.hasMore) || (totalKnown > 0 && page < totalPages)
  const hasItems = Boolean(data && data.items.length > 0)
  const refreshing = loading && Boolean(data)

  return (
    <div>
      <PageHeader
        title={activeGenre ? `${title}: ${activeGenre}` : title}
        subtitle={subtitle}
        actions={
          data && (
            <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.045] px-3.5 py-2 text-xs font-medium text-textSecondary">
              <Grid2X2 className="h-3.5 w-3.5 text-accent" />
              {totalKnown > 0 ? `${totalKnown.toLocaleString()} judul` : `Halaman ${page}`}
            </span>
          )
        }
      />

      {filtersLoader && (
        <div className="mb-5 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-3 sm:p-4">
          <GenreFilter
            genres={genres}
            active={activeGenre}
            onChange={changeGenre}
            loading={filtersLoading && !filtersData && !filtersError}
          />
        </div>
      )}

      {/* Status bar: active filter, position, progress */}
      {hasItems && (
        <div className="mb-6 space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-2">
              {activeGenre && (
                <button
                  type="button"
                  onClick={() => changeGenre('')}
                  aria-label={`Hapus filter genre ${activeGenre}`}
                  className="group inline-flex items-center gap-2 rounded-full border border-accent/50 bg-accent/10 py-1.5 pl-3.5 pr-2 text-sm font-medium text-white transition-colors hover:bg-accent/20 focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                >
                  {activeGenre}
                  <span className="grid h-5 w-5 place-items-center rounded-full bg-white/10 group-hover:bg-white/20">
                    <X className="h-3 w-3" />
                  </span>
                </button>
              )}
              <p className="text-xs text-textTertiary" aria-live="polite">
                Halaman <span className="font-semibold text-white">{data.page}</span>
                {totalPages ? ` dari ${totalPages}` : ''}
                {`, ${data.items.length} judul ditampilkan`}
              </p>
            </div>
            {refreshing && (
              <span className="inline-flex items-center gap-2 text-xs text-textTertiary">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />
                Memuat...
              </span>
            )}
          </div>
          <PageProgress page={data.page} totalPages={totalPages} />
        </div>
      )}

      {loading && !data ? (
        <PosterRowSkeleton count={12} />
      ) : error ? (
        <ErrorState message={error.message} onRetry={retry} />
      ) : !hasItems ? (
        <>
          <EmptyState
            title={activeGenre ? `Tidak ada hasil untuk "${activeGenre}"` : emptyTitle}
            message={
              activeGenre
                ? 'Coba genre lain atau hapus filter untuk melihat semua judul.'
                : emptyMessage
            }
          />
          {activeGenre && (
            <div className="mt-5 flex justify-center">
              <button type="button" onClick={() => changeGenre('')} className="btn-primary">
                Hapus filter
              </button>
            </div>
          )}
        </>
      ) : (
        <>
          <AdSlot className="mb-8">
            <AdsterraAd
              zoneKey="3e13d1ec738ceb28d88151f343693db4"
              src="/14/3e13d1ec738ceb28d88151f343693db4"
              format="native"
            />
          </AdSlot>

          <div
            aria-busy={refreshing}
            className={`transition-opacity duration-200 ${
              refreshing ? 'pointer-events-none opacity-50' : 'opacity-100'
            }`}
          >
            <MovieGrid items={data.items} />
          </div>

          <AdSlot>
            <AdsterraAd
              zoneKey="296e7f32e6c4a2970fb8738d96865c5b"
              src="/22/296e7f32e6c4a2970fb8738d96865c5b"
              format="banner"
              height={50}
              width={320}
              className="flex justify-center"
            />
          </AdSlot>

          <Pagination
            page={data.page}
            totalPages={totalPages}
            total={totalKnown}
            hasPrev={data.page > 1}
            hasNext={hasNext}
            onChange={changePage}
            loading={loading}
            unit="judul"
          />
        </>
      )}

      <ScrollTopButton />
    </div>
  )
}

export default CatalogPage

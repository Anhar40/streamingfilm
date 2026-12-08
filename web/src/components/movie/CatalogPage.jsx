import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Grid2X2 } from 'lucide-react'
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
        <GenreFilter
          genres={genres}
          active={activeGenre}
          onChange={changeGenre}
          loading={filtersLoading && !filtersData && !filtersError}
        />
      )}

      {data && !loading && data.items.length > 0 && (
        <div className="mb-5 flex items-center justify-between gap-3">
          <p className="text-xs text-textTertiary">
            Menampilkan halaman <span className="font-semibold text-white">{data.page}</span>
            {totalPages ? ` dari ${totalPages}` : ''}
            {activeGenre ? (
              <>
                {' '}
                untuk genre <span className="font-semibold text-white">{activeGenre}</span>
              </>
            ) : null}
          </p>
          <span className="hidden text-xs text-textTertiary sm:block">
            Pilih poster untuk melihat detail
          </span>
        </div>
      )}

      {loading && !data ? (
        <PosterRowSkeleton count={12} />
      ) : error ? (
        <ErrorState message={error.message} onRetry={retry} />
      ) : !data || data.items.length === 0 ? (
        <EmptyState
          title={activeGenre ? `Tidak ada hasil untuk "${activeGenre}"` : emptyTitle}
          message={
            activeGenre
              ? 'Coba genre lain atau hapus filter untuk melihat semua judul.'
              : emptyMessage
          }
        />
      ) : (
        <>
          <AdsterraAd
            zoneKey="3e13d1ec738ceb28d88151f343693db4"
            src="/14/3e13d1ec738ceb28d88151f343693db4"
            format="native"
            className="my-6"
          />
          <MovieGrid items={data.items} />
          <AdsterraAd
            zoneKey="296e7f32e6c4a2970fb8738d96865c5b"
            src="/22/296e7f32e6c4a2970fb8738d96865c5b"
            format="banner"
            height={50}
            width={320}
            className="my-6 flex justify-center"
          />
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
    </div>
  )
}

export default CatalogPage

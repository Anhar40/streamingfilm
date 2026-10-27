import { useEffect } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Grid2X2 } from 'lucide-react'
import { useApi } from '../../hooks/useApi'
import { useSeo } from '../../hooks/useSeo'
import { absoluteUrl, breadcrumbJsonLd } from '../../utils/seo'
import PageHeader from '../common/PageHeader'
import { MovieGrid } from './MovieCard'
import { PosterRowSkeleton } from '../common/Skeleton'
import { EmptyState, ErrorState } from '../common/States'
import Pagination from '../common/Pagination'

export function CatalogPage({
  title,
  subtitle,
  loader,
  cacheKey,
  emptyTitle,
  emptyMessage,
  seoTitle = title,
  seoDescription = subtitle,
  seoPath = '/',
}) {
  const [searchParams, setSearchParams] = useSearchParams()
  const page = Math.max(1, Number(searchParams.get('page')) || 1)
  const { data, loading, error, retry } = useApi(
    cacheKey,
    ({ signal } = {}) => loader({ page, signal }),
    [page],
    { staleTime: 5 * 60 * 1000 },
  )

  useSeo({
    title: page > 1 ? `${seoTitle} — Halaman ${page}` : seoTitle,
    description: seoDescription,
    path: page > 1 ? `${seoPath}?page=${page}` : seoPath,
    type: 'website',
    jsonLd: [
      breadcrumbJsonLd([
        { name: 'Home', url: absoluteUrl('/') },
        { name: seoTitle, url: absoluteUrl(seoPath) },
      ]),
    ],
  })

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [page])

  const changePage = (nextPage) => {
    if (nextPage === page) return
    setSearchParams(nextPage > 1 ? { page: String(nextPage) } : {})
  }

  return (
    <div>
      <PageHeader
        title={title}
        subtitle={subtitle}
        actions={
          data && (
            <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.045] px-3.5 py-2 text-xs font-medium text-textSecondary">
              <Grid2X2 className="h-3.5 w-3.5 text-accent" />
              {data.total.toLocaleString()} judul
            </span>
          )
        }
      />

      {data && !loading && data.items.length > 0 && (
        <div className="mb-5 flex items-center justify-between gap-3">
          <p className="text-xs text-textTertiary">
            Menampilkan halaman <span className="font-semibold text-white">{data.page}</span>
            {data.total > 0 ? ` dari ${Math.max(1, Math.ceil(data.total / data.perPage))}` : ''}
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
        <EmptyState title={emptyTitle} message={emptyMessage} />
      ) : (
        <>
          <MovieGrid items={data.items} />
          <Pagination
            page={data.page}
            total={data.total}
            hasPrev={data.page > 1}
            hasNext={data.page * data.perPage < data.total || data.items.length >= data.perPage}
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

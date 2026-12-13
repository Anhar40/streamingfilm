import { lazy, Suspense, useEffect, useMemo, useState } from 'react'
import { CalendarDays, Radio, RefreshCw } from 'lucide-react'
import { useApi } from '../hooks/useApi'
import { useSeo } from '../hooks/useSeo'
import { getDirectMatches, getLeagues, getLiveMatches, getMatchesByDate, getUpcomingMatches } from '../services/footballService'
import { absoluteUrl, breadcrumbJsonLd } from '../utils/seo'
import { dateToDDMMYYYY, todayInputValue } from '../utils/format'
import { filterByQuery, filterMatches, sportLabel } from '../utils/football'
import { EmptyState, ErrorState } from '../components/common/States'
import { MatchSkeleton } from '../components/common/Skeleton'
import { MatchGrid } from '../components/football/MatchCard'
import { LeagueList } from '../components/football/LeagueList'
import {
  FilterEmptyState,
  FootballSearchField,
  SportChips,
} from '../components/football/FootballFilters'
import Pagination from '../components/common/Pagination'
import AdsterraAd from '../components/ads/AdsterraAd'

const FootballWatch = lazy(() => import('../components/football/FootballWatch'))

const TABS = [
  { key: 'live', label: 'Live Now' },
  { key: 'upcoming', label: 'Upcoming' },
  { key: 'direct', label: 'Direct Streams' },
  { key: 'date', label: 'Matches by Date' },
  { key: 'leagues', label: 'Leagues' },
]

function RefreshButton({ onClick, loading }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={loading}
      className="btn-ghost min-h-[40px] px-3.5"
    >
      <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} />
      <span className="hidden sm:inline">Refresh</span>
    </button>
  )
}

function MatchesPanel({
  loader,
  cacheKey,
  staleTime = 60000,
  emptyTitle,
  emptyMessage,
  onWatch,
  query,
  category,
  onCategoryChange,
  onResetFilters,
}) {
  const [page, setPage] = useState(1)
  const { data, loading, error, retry } = useApi(
    cacheKey,
    ({ signal } = {}) => loader({ page, signal }),
    [page],
    { staleTime },
  )

  // Filtering is page-scoped, so a new keyword/category starts from page 1.
  useEffect(() => {
    setPage(1)
  }, [query, category])

  const filtered = useMemo(
    () => filterMatches(data?.matches || [], { query, category }),
    [data, query, category],
  )
  const filtering = Boolean(query.trim()) || (category && category !== 'all')

  if (loading && !data) {
    return (
      <div className="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2">
        {Array.from({ length: 4 }).map((_, index) => (
          <MatchSkeleton key={index} />
        ))}
      </div>
    )
  }

  if (error) {
    return <ErrorState message={error.message} onRetry={retry} />
  }

  if (!data || data.matches.length === 0) {
    return <EmptyState title={emptyTitle} message={emptyMessage} />
  }

  return (
    <div>
      <SportChips matches={data.matches} category={category} onChange={onCategoryChange} />
      <div className="mb-4 mt-3 flex items-center justify-between gap-3">
        <p className="text-xs text-textTertiary">
          {filtering
            ? `${filtered.length} hasil dari ${data.matches.length} pertandingan di halaman ini`
            : `${data.matches.length} pertandingan${
                data.pagination.total > 0 ? ` dari ${data.pagination.total}` : ''
              }`}
        </p>
        <RefreshButton onClick={retry} loading={loading} />
      </div>
      {filtered.length > 0 ? (
        <MatchGrid matches={filtered} onWatch={onWatch} />
      ) : (
        <FilterEmptyState
          query={query}
          categoryLabel={sportLabel(category)}
          onReset={onResetFilters}
        />
      )}
      <Pagination
        page={data.pagination.page}
        totalPages={data.pagination.totalPages}
        total={data.pagination.total}
        hasPrev={data.pagination.hasPrev}
        hasNext={data.pagination.hasNext}
        onChange={setPage}
        loading={loading}
        unit="pertandingan"
      />
    </div>
  )
}

function DatePanel({ onWatch, query, category, onCategoryChange, onResetFilters }) {
  const [date, setDate] = useState(todayInputValue())
  const [page, setPage] = useState(1)
  const formattedDate = dateToDDMMYYYY(date)
  const { data, loading, error, retry } = useApi(
    `football:date:${formattedDate}`,
    ({ signal } = {}) => getMatchesByDate(formattedDate, { page, signal }),
    [formattedDate, page],
    { enabled: Boolean(formattedDate), staleTime: 60000 },
  )

  const changeDate = (value) => {
    setDate(value)
    setPage(1)
  }

  const filtered = useMemo(
    () => filterMatches(data?.matches || [], { query, category }),
    [data, query, category],
  )
  const filtering = Boolean(query.trim()) || (category && category !== 'all')

  return (
    <div>
      <div className="mb-5 flex flex-col gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.035] p-4 sm:flex-row sm:items-end sm:justify-between">
        <div className="w-full sm:max-w-xs">
          <label htmlFor="match-date" className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-textSecondary">
            <CalendarDays className="h-4 w-4 text-accent" />
            Pilih tanggal
          </label>
          <input
            id="match-date"
            type="date"
            value={date}
            onChange={(event) => changeDate(event.target.value)}
            className="input-dark h-[44px] px-3 text-sm"
          />
          {formattedDate && (
            <p className="mt-1 text-[10px] text-textTertiary">Format API: {formattedDate}</p>
          )}
        </div>
        <RefreshButton onClick={retry} loading={loading} />
      </div>

      {loading && !data ? (
        <div className="grid grid-cols-1 gap-3 sm:gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <MatchSkeleton key={index} />
          ))}
        </div>
      ) : error ? (
        <ErrorState message={error.message} onRetry={retry} />
      ) : !data || data.matches.length === 0 ? (
        <EmptyState
          title="Tidak ada pertandingan"
          message={`Tidak ada pertandingan pada ${formattedDate || 'tanggal ini'}.`}
        />
      ) : (
        <>
          <SportChips matches={data.matches} category={category} onChange={onCategoryChange} />
          {filtering ? (
            <p className="mb-4 mt-3 text-xs text-textTertiary">
              {filtered.length} hasil dari {data.matches.length} pertandingan di halaman ini
            </p>
          ) : null}
          {filtered.length > 0 ? (
            <MatchGrid matches={filtered} onWatch={onWatch} />
          ) : (
            <FilterEmptyState
              query={query}
              categoryLabel={sportLabel(category)}
              onReset={onResetFilters}
            />
          )}
          <Pagination
            page={data.pagination.page}
            totalPages={data.pagination.totalPages}
            total={data.pagination.total}
            hasPrev={data.pagination.hasPrev}
            hasNext={data.pagination.hasNext}
            onChange={setPage}
            loading={loading}
            unit="pertandingan"
          />
        </>
      )}
    </div>
  )
}

function LeaguesPanel({ query, onResetFilters }) {
  const [page, setPage] = useState(1)
  const { data, loading, error, retry } = useApi(
    'football:leagues',
    ({ signal } = {}) => getLeagues({ page, signal }),
    [page],
    { staleTime: 5 * 60 * 1000 },
  )

  useEffect(() => {
    setPage(1)
  }, [query])

  const filtered = useMemo(() => filterByQuery(data?.leagues || [], query), [data, query])
  const searching = Boolean(query.trim())

  if (loading && !data) {
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {Array.from({ length: 8 }).map((_, index) => (
          <div key={index} className="h-[78px] animate-pulse rounded-xl bg-white/[0.06]" />
        ))}
      </div>
    )
  }

  if (error) return <ErrorState message={error.message} onRetry={retry} />
  if (!data || data.leagues.length === 0) {
    return <EmptyState title="Tidak ada liga" message="Data liga belum tersedia." />
  }

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-3">
        <p className="text-xs text-textTertiary">
          {searching
            ? `${filtered.length} hasil dari ${data.leagues.length} liga di halaman ini`
            : `${data.leagues.length} liga ditampilkan`}
        </p>
        <RefreshButton onClick={retry} loading={loading} />
      </div>
      {filtered.length > 0 ? (
        <LeagueList leagues={filtered} />
      ) : (
        <FilterEmptyState
          query={query}
          onReset={onResetFilters}
        />
      )}
      <Pagination
        page={data.pagination.page}
        totalPages={data.pagination.totalPages}
        total={data.pagination.total}
        hasPrev={data.pagination.hasPrev}
        hasNext={data.pagination.hasNext}
        onChange={setPage}
        loading={loading}
        unit="liga"
      />
    </div>
  )
}

export default function FootballPage() {
  const [tab, setTab] = useState('live')
  const [selectedMatch, setSelectedMatch] = useState(null)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')

  const resetFilters = () => {
    setQuery('')
    setCategory('all')
  }

  // Browser back closes the watch view, so it behaves like a real page.
  useEffect(() => {
    const onPopState = () => setSelectedMatch(null)
    window.addEventListener('popstate', onPopState)
    return () => window.removeEventListener('popstate', onPopState)
  }, [])

  const openMatch = (match) => {
    if (!match) return
    setSelectedMatch(match)
    try {
      window.history.pushState({ footballWatch: true }, '')
    } catch {
      // Sandboxed webviews may reject pushState; the in-memory view still works.
    }
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const closeMatch = () => {
    if (window.history.state?.footballWatch) {
      window.history.back()
      return
    }
    setSelectedMatch(null)
  }

  useSeo({
    title: selectedMatch
      ? `${selectedMatch.home?.name || 'Home'} vs ${selectedMatch.away?.name || 'Away'} — Live Streaming`
      : 'Football Live — Jadwal dan Streaming Pertandingan',
    description: selectedMatch
      ? `Streaming ${selectedMatch.home?.name || 'Home'} vs ${selectedMatch.away?.name || 'Away'}${selectedMatch.league ? ` (${selectedMatch.league})` : ''} dengan pilihan server manual.`
      : 'Streaming pertandingan live dari berbagai cabang olahraga: sepak bola, basket (NBA), futsal, dan lainnya. Lengkap dengan jadwal, direct stream, pencarian klub, dan kategori olahraga.',
    path: '/football',
    type: 'website',
    robots: selectedMatch ? 'noindex, follow' : undefined,
    jsonLd: [
      breadcrumbJsonLd([
        { name: 'Home', url: absoluteUrl('/') },
        { name: 'Football', url: absoluteUrl('/football') },
      ]),
    ],
  })

  if (selectedMatch) {
    return (
      <div className="mx-auto w-full max-w-[1800px]">
        <Suspense
          fallback={<div className="aspect-video w-full animate-pulse rounded-2xl bg-white/[0.06]" />}
        >
          <FootballWatch match={selectedMatch} onBack={closeMatch} />
        </Suspense>
      </div>
    )
  }

  return (
    <div>
      <div className="relative mb-6 overflow-hidden rounded-2xl border border-white/[0.08] bg-panel p-5 sm:mb-8 sm:p-7">
        <div className="pointer-events-none absolute -right-24 -top-32 h-80 w-80 rounded-full bg-accent/10 blur-3xl" />
        <div className="relative flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-full border border-red-500/25 bg-red-500/10 text-red-400">
                <Radio className="h-4 w-4" />
              </span>
              <span className="eyebrow text-red-300 before:bg-red-500">Match Center</span>
            </div>
            <h1 className="mt-3 text-3xl font-black tracking-[-0.05em] text-white sm:text-4xl lg:text-5xl">
              Football Live
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-textSecondary sm:text-[15px]">
              Pertandingan live, jadwal, direct stream, dan daftar liga — termasuk bola, basket
              (NBA), futsal, dan cabang olahraga lain dari satu sumber data.
            </p>
          </div>
          <div className="w-full lg:w-[340px] lg:flex-shrink-0">
            <FootballSearchField
              value={query}
              onChange={setQuery}
              resultLabel={
                query.trim()
                  ? 'Menyaring pertandingan yang dimuat di tab aktif.'
                  : 'Cari nama klub, liga, atau pertandingan (contoh: Lakers, NBA, Madrid).'
              }
            />
          </div>
        </div>
      </div>

      <div className="no-scrollbar -mx-1 mb-6 flex gap-2 overflow-x-auto px-1 pb-1">
        {TABS.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            aria-pressed={tab === item.key}
            className={`min-h-[42px] flex-shrink-0 rounded-full border px-4 py-2 text-xs font-semibold transition sm:text-sm ${
              tab === item.key
                ? 'border-accent bg-accent text-white shadow-glow'
                : 'border-white/10 bg-white/[0.04] text-textSecondary hover:border-white/20 hover:bg-white/[0.075] hover:text-white'
            }`}
          >
            {item.label}
          </button>
        ))}
      </div>

      <AdsterraAd
        zoneKey="3e13d1ec738ceb28d88151f343693db4"
        src="/14/3e13d1ec738ceb28d88151f343693db4"
        format="native"
        className="my-6"
      />

      {tab === 'live' && (
        <MatchesPanel
          loader={getLiveMatches}
          cacheKey="football:live"
          staleTime={30 * 1000}
          emptyTitle="Tidak ada pertandingan live"
          emptyMessage="Belum ada pertandingan yang sedang berlangsung saat ini."
          onWatch={openMatch}
          query={query}
          category={category}
          onCategoryChange={setCategory}
          onResetFilters={resetFilters}
        />
      )}
      {tab === 'upcoming' && (
        <MatchesPanel
          loader={getUpcomingMatches}
          cacheKey="football:upcoming"
          staleTime={60 * 1000}
          emptyTitle="Tidak ada pertandingan mendatang"
          emptyMessage="Jadwal pertandingan belum tersedia."
          onWatch={openMatch}
          query={query}
          category={category}
          onCategoryChange={setCategory}
          onResetFilters={resetFilters}
        />
      )}
      {tab === 'direct' && (
        <MatchesPanel
          loader={getDirectMatches}
          cacheKey="football:direct"
          staleTime={45 * 1000}
          emptyTitle="Tidak ada direct stream"
          emptyMessage="Tidak ada pertandingan dengan direct stream saat ini."
          onWatch={openMatch}
          query={query}
          category={category}
          onCategoryChange={setCategory}
          onResetFilters={resetFilters}
        />
      )}
      {tab === 'date' && (
        <DatePanel
          onWatch={openMatch}
          query={query}
          category={category}
          onCategoryChange={setCategory}
          onResetFilters={resetFilters}
        />
      )}
      {tab === 'leagues' && (
        <LeaguesPanel query={query} onResetFilters={resetFilters} />
      )}
    </div>
  )
}

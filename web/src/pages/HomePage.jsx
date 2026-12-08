import { lazy, Suspense, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowRight, Search, Sparkles } from 'lucide-react'
import { useApi } from '../hooks/useApi'
import { useInView } from '../hooks/useInView'
import { useSeo } from '../hooks/useSeo'
import { getHome } from '../services/movieService'
import { getLiveMatches, getUpcomingMatches } from '../services/footballService'
import { splitHomeSections } from '../utils/normalize'
import { organizationJsonLd, siteOrigin, websiteJsonLd } from '../utils/seo'
import HeroBanner from '../components/movie/HeroBanner'
import { MovieRow } from '../components/movie/MovieCard'
import ContinueWatchingRow from '../components/movie/ContinueWatchingRow'
import { useContinueWatching } from '../hooks/useContinueWatching'
import SectionHeader from '../components/common/SectionHeader'
import DeferredSection from '../components/common/DeferredSection'
import { EmptyState, ErrorState } from '../components/common/States'
import {
  MatchSkeleton,
  PosterRailSkeleton,
  PosterRowSkeleton,
  Skeleton,
} from '../components/common/Skeleton'
import { MatchGrid } from '../components/football/MatchCard'
import AdsterraAd from '../components/ads/AdsterraAd'

const MatchPlayerModal = lazy(() => import('../components/football/MatchPlayerModal'))

function SearchCard() {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')

  const submit = (event) => {
    event.preventDefault()
    const value = query.trim()
    if (value) navigate(`/search?q=${encodeURIComponent(value)}`)
  }

  return (
    <form onSubmit={submit} className="surface-card mb-8 overflow-hidden p-2 sm:mb-10 sm:p-2.5">
      <div className="flex flex-col gap-2 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-textTertiary" />
          <input
            id="home-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Cari film, serial, atau sesuatu untuk ditonton..."
            aria-label="Cari film atau serial"
            className="h-[48px] w-full rounded-xl border-0 bg-transparent pl-12 pr-4 text-sm text-white placeholder:text-textTertiary focus:outline-none"
          />
        </div>
        <button type="submit" disabled={!query.trim()} className="btn-primary min-h-[48px] px-6">
          Cari
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </form>
  )
}

function SectionError({ error, onRetry }) {
  return <ErrorState message={error?.message} onRetry={onRetry} compact />
}

export default function HomePage() {
  const [selectedMatch, setSelectedMatch] = useState(null)
  const continueEntries = useContinueWatching()
  const [liveRef, liveVisible] = useInView({ rootMargin: '620px 0px' })
  const [upcomingRef, upcomingVisible] = useInView({ rootMargin: '620px 0px' })

  useSeo({
    title: 'Nonton Film, Serial TV, Anime, dan Bola Live',
    description:
      'Nontonin Aja adalah tempat nonton film, serial TV, anime, dan pertandingan sepak bola live. Jelajahi katalog, cari judul, dan tonton dengan subtitle serta kualitas hingga 1080p.',
    path: '/',
    type: 'website',
    jsonLd: [websiteJsonLd(siteOrigin()), organizationJsonLd(siteOrigin())],
  })

  const home = useApi(
    'home',
    ({ signal } = {}) => getHome({ signal }),
    [],
    { staleTime: 5 * 60 * 1000 },
  )
  // Football shelves sit far below the fold. Their requests stay idle until
  // the section approaches the viewport, which keeps the first load focused.
  const live = useApi(
    'football:live',
    ({ signal } = {}) => getLiveMatches({ page: 1, signal }),
    [1],
    { enabled: liveVisible, staleTime: 30 * 1000 },
  )
  const upcoming = useApi(
    'football:upcoming',
    ({ signal } = {}) => getUpcomingMatches({ page: 1, signal }),
    [1],
    { enabled: upcomingVisible, staleTime: 60 * 1000 },
  )

  const derived = useMemo(
    () => splitHomeSections(home.data?.sections || []),
    [home.data],
  )

  const heroes = useMemo(() => {
    if (home.data?.heroes?.length) return home.data.heroes
    return derived.trendingMovies.slice(0, 3).map((item) => ({
      ...item,
      image: item.cover,
      subtitle: item.description,
    }))
  }, [home.data, derived.trendingMovies])

  // Keep the API section titles and ordering. Only skip the two collections that
  // are already promoted above so the page does not repeat the same shelf.
  const extraSections = useMemo(() => {
    const seen = new Set()
    return derived.sections.filter((section) => {
      const key = (section.title || '').trim().toLowerCase()
      if (!key || /trending|popular/i.test(key) || seen.has(key)) return false
      if (!section.subjects.length) return false
      seen.add(key)
      return true
    })
  }, [derived.sections])

  const liveMatches = live.data?.matches || []
  const upcomingMatches = upcoming.data?.matches || []
  const livePending = !live.data && !live.error
  const upcomingPending = !upcoming.data && !upcoming.error

  return (
    <div>
      {home.loading && !home.data ? (
        <div className="mb-8 overflow-hidden rounded-2xl border border-white/[0.08] bg-panel sm:mb-10 sm:rounded-3xl">
          <div className="relative flex min-h-[500px] items-end p-5 sm:min-h-[560px] sm:p-8 lg:min-h-[620px] lg:p-12">
            <h1 className="sr-only">Nontonin Aja — Nonton Film, Serial TV, Anime, dan Bola Live</h1>
            <Skeleton className="absolute inset-0 h-full w-full rounded-none opacity-30" />
            <div className="relative w-full max-w-md space-y-4">
              <Skeleton className="h-6 w-32 rounded-full" />
              <Skeleton className="h-14 w-full" />
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-12 w-48 rounded-full" />
            </div>
          </div>
        </div>
      ) : home.error ? (
        <div className="mb-8">
          <h1 className="sr-only">Nontonin Aja — Nonton Film, Serial TV, Anime, dan Bola Live</h1>
          <SectionError error={home.error} onRetry={home.retry} />
        </div>
      ) : (
        <HeroBanner heroes={heroes} />
      )}

      <AdsterraAd
        zoneKey="3fa33229323e9ae9d426c891765593fd"
        src="/22/3fa33229323e9ae9d426c891765593fd"
        format="banner"
        height={90}
        width={728}
        className="my-8 flex justify-center"
      />

      <SearchCard />

      <AdsterraAd
        zoneKey="353c6a47045c691ffb3452c041a16578"
        src="/21/353c6a47045c691ffb3452c041a16578"
        format="native"
        eager
        className="my-8"
      />

      <AdsterraAd
        zoneKey="3e13d1ec738ceb28d88151f343693db4"
        src="/14/3e13d1ec738ceb28d88151f343693db4"
        format="native"
        className="my-6"
      />

      {continueEntries.length > 0 && (
        <section className="section-gap">
          <SectionHeader
            title="Lanjutkan Menonton"
            subtitle="Kembali ke cerita yang belum selesai"
          />
          <ContinueWatchingRow />
        </section>
      )}

      <section className="section-gap">
        <SectionHeader title="Trending Movies" subtitle="Film yang sedang banyak ditonton" to="/movies" />
        {home.loading && !home.data ? (
          <PosterRowSkeleton />
        ) : home.error ? (
          <SectionError error={home.error} onRetry={home.retry} />
        ) : derived.trendingMovies.length ? (
          <MovieRow items={derived.trendingMovies} ariaLabel="Film trending" />
        ) : (
          <EmptyState title="Tidak ada film trending" message="Data film belum tersedia." compact />
        )}
      </section>

      <AdsterraAd
        zoneKey="b42a509a7f46f46a332f7937c93c22d8"
        src="/22/b42a509a7f46f46a332f7937c93c22d8"
        format="banner"
        height={250}
        width={300}
        className="my-2 flex justify-center"
      />

      <section className="section-gap">
        <SectionHeader title="Popular TV Series" subtitle="Serial yang sedang populer" to="/series" />
        {home.loading && !home.data ? (
          <PosterRowSkeleton />
        ) : home.error ? (
          <SectionError error={home.error} onRetry={home.retry} />
        ) : derived.popularSeries.length ? (
          <MovieRow items={derived.popularSeries} ariaLabel="Serial populer" />
        ) : (
          <EmptyState title="Tidak ada serial populer" message="Data serial belum tersedia." compact />
        )}
      </section>

      <AdsterraAd
        zoneKey="90cd6cd0244398988585862e8abbf772"
        src="/22/90cd6cd0244398988585862e8abbf772"
        format="banner"
        height={160}
        width={300}
        className="my-2 flex justify-center"
      />

      {extraSections.map((section) => (
        <section key={section.title} className="section-gap">
          <SectionHeader title={section.title} subtitle="Pilihan dari katalog Nontonin Aja" />
          <DeferredSection fallback={<PosterRailSkeleton count={6} />}>
            <MovieRow items={section.subjects} ariaLabel={section.title} />
          </DeferredSection>
        </section>
      ))}

      <AdsterraAd
        zoneKey="760cf979964a753d1af8740ff1bdd09b"
        src="/22/760cf979964a753d1af8740ff1bdd09b"
        format="banner"
        height={60}
        width={468}
        className="my-6 flex justify-center"
      />

      <section ref={liveRef} className="section-gap">
        <SectionHeader
          title="Live Football"
          subtitle="Pertandingan yang sedang berlangsung"
          to="/football"
          linkLabel="Semua pertandingan"
        />
        {livePending ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <MatchSkeleton />
            <MatchSkeleton />
          </div>
        ) : live.error ? (
          <SectionError error={live.error} onRetry={live.retry} />
        ) : liveMatches.length ? (
          <MatchGrid matches={liveMatches.slice(0, 2)} onWatch={setSelectedMatch} />
        ) : (
          <EmptyState
            title="Tidak ada pertandingan live"
            message="Belum ada pertandingan yang sedang berlangsung."
            compact
          />
        )}
      </section>

      <section ref={upcomingRef} className="mb-2">
        <SectionHeader
          title="Upcoming Matches"
          subtitle="Jadwal pertandingan berikutnya"
          to="/football"
          linkLabel="Lihat jadwal"
        />
        {upcomingPending ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <MatchSkeleton />
            <MatchSkeleton />
          </div>
        ) : upcoming.error ? (
          <SectionError error={upcoming.error} onRetry={upcoming.retry} />
        ) : upcomingMatches.length ? (
          <MatchGrid matches={upcomingMatches.slice(0, 2)} onWatch={setSelectedMatch} />
        ) : (
          <EmptyState
            title="Tidak ada pertandingan mendatang"
            message="Jadwal pertandingan belum tersedia."
            compact
          />
        )}
      </section>

      <div className="mt-8 flex items-center justify-center gap-2 rounded-2xl border border-white/[0.07] bg-white/[0.025] px-4 py-3 text-xs text-textTertiary sm:mt-10">
        <Sparkles className="h-3.5 w-3.5 text-accent" />
        Katalog dan jadwal diperbarui langsung dari sumber datanya.
      </div>

      {selectedMatch && (
        <Suspense fallback={null}>
          <MatchPlayerModal match={selectedMatch} onClose={() => setSelectedMatch(null)} />
        </Suspense>
      )}
    </div>
  )
}

import { lazy, Suspense, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, Clapperboard, Search, Sparkles, Trophy, Tv } from 'lucide-react'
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

const SITE_TITLE = 'Nontonin Aja — Nonton Film, Serial TV, Anime, dan Bola Live'

const QUICK_QUERIES = ['Aksi', 'Horor', 'Romantis', 'Komedi', 'Anime', 'Korea']

const SHORTCUTS = [
  {
    to: '/movies',
    icon: Clapperboard,
    title: 'Film',
    text: 'Dari blockbuster sampai film pendek',
  },
  {
    to: '/series',
    icon: Tv,
    title: 'Serial TV',
    text: 'Maraton satu musim penuh',
  },
  {
    to: '/football',
    icon: Trophy,
    title: 'Bola live',
    text: 'Skor dan siaran pertandingan',
  },
]

/* ---------- Small building blocks ---------- */

function QuickSearch() {
  const navigate = useNavigate()
  const [query, setQuery] = useState('')

  const go = (value) => {
    const q = value.trim()
    if (q) navigate(`/search?q=${encodeURIComponent(q)}`)
  }

  const submit = (event) => {
    event.preventDefault()
    go(query)
  }

  return (
    <div className="relative z-10 -mt-7 mb-10 sm:-mt-9 sm:mb-12">
      <form
        onSubmit={submit}
        role="search"
        className="mx-auto max-w-3xl rounded-2xl border border-white/[0.12] bg-panel/95 p-2 shadow-[0_24px_60px_-20px_rgba(0,0,0,0.85)] backdrop-blur-xl"
      >
        <div className="flex items-center gap-2">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-textTertiary" />
            <input
              id="home-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Cari judul film, serial, atau anime"
              aria-label="Cari film atau serial"
              className="h-12 w-full rounded-xl border-0 bg-transparent pl-12 pr-3 text-sm text-white placeholder:text-textTertiary focus:outline-none sm:text-base"
            />
          </div>
          <button type="submit" disabled={!query.trim()} className="btn-primary min-h-[48px] px-5 sm:px-7">
            Cari
            <ArrowRight className="h-4 w-4" />
          </button>
        </div>
      </form>

      <div className="mx-auto mt-3 flex max-w-3xl flex-wrap items-center justify-center gap-2 px-1">
        <span className="text-xs text-textTertiary">Lagi cari apa?</span>
        {QUICK_QUERIES.map((item) => (
          <button
            key={item}
            type="button"
            onClick={() => go(item)}
            className="rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1.5 text-xs font-medium text-white/80 transition-colors hover:border-accent/60 hover:bg-accent/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
          >
            {item}
          </button>
        ))}
      </div>
    </div>
  )
}

function ShortcutGrid() {
  return (
    <nav aria-label="Jelajahi" className="mb-12 grid grid-cols-1 gap-3 sm:mb-14 sm:grid-cols-3">
      {SHORTCUTS.map(({ to, icon: Icon, title, text }) => (
        <Link
          key={to}
          to={to}
          className="group flex items-center gap-4 rounded-2xl border border-white/[0.08] bg-white/[0.025] p-4 transition-colors hover:border-accent/50 hover:bg-white/[0.05] focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
        >
          <span className="grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-accent/15 text-accent">
            <Icon className="h-6 w-6" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-base font-semibold text-white">{title}</span>
            <span className="block truncate text-xs text-textTertiary">{text}</span>
          </span>
          <ArrowRight className="h-4 w-4 text-textTertiary transition-transform group-hover:translate-x-1 group-hover:text-white" />
        </Link>
      ))}
    </nav>
  )
}

function SectionError({ error, onRetry }) {
  return <ErrorState message={error?.message} onRetry={onRetry} compact />
}

/** Wraps every ad so it is clearly labelled and spaced the same way. */
function AdSlot({ className = 'my-10', children }) {
  return (
    <aside aria-label="Iklan" className={className}>
      <p className="mb-2 text-center text-[11px] text-textTertiary/70">Iklan</p>
      {children}
    </aside>
  )
}

function PanelHeading({ title, subtitle, to, linkLabel, live = false }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-4">
      <div className="min-w-0">
        <h2 className="flex items-center gap-2.5 text-xl font-bold text-white sm:text-2xl">
          {live && (
            <span className="relative flex h-2.5 w-2.5" aria-hidden="true">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-70 motion-reduce:animate-none" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-red-500" />
            </span>
          )}
          {title}
        </h2>
        <p className="mt-1 text-sm text-textTertiary">{subtitle}</p>
      </div>
      {to && (
        <Link
          to={to}
          className="inline-flex shrink-0 items-center gap-1.5 text-sm font-medium text-accent hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
        >
          {linkLabel}
          <ArrowRight className="h-4 w-4" />
        </Link>
      )}
    </div>
  )
}

function MatchPlaceholder() {
  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
      <MatchSkeleton />
      <MatchSkeleton />
    </div>
  )
}

/* ---------- Page ---------- */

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
  const homeLoading = home.loading && !home.data

  return (
    <div>
      {/* Hero */}
      {homeLoading ? (
        <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-panel sm:rounded-3xl">
          <div className="relative flex min-h-[500px] items-end p-5 sm:min-h-[560px] sm:p-8 lg:min-h-[620px] lg:p-12">
            <h1 className="sr-only">{SITE_TITLE}</h1>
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
        <div>
          <h1 className="sr-only">{SITE_TITLE}</h1>
          <SectionError error={home.error} onRetry={home.retry} />
        </div>
      ) : (
        <HeroBanner heroes={heroes} />
      )}

      {/* Search sits on the bottom edge of the hero */}
      <QuickSearch />

      <ShortcutGrid />

      <AdSlot className="mb-12">
        <AdsterraAd
          zoneKey="3fa33229323e9ae9d426c891765593fd"
          src="/22/3fa33229323e9ae9d426c891765593fd"
          format="banner"
          height={90}
          width={728}
          className="flex justify-center"
        />
      </AdSlot>

      {continueEntries.length > 0 && (
        <section className="section-gap" aria-labelledby="continue-title">
          <SectionHeader
            title="Lanjutkan Menonton"
            subtitle="Kembali ke cerita yang belum selesai"
          />
          <ContinueWatchingRow />
        </section>
      )}

      {/* Trending */}
      <section className="section-gap">
        <SectionHeader title="Trending Movies" subtitle="Film yang sedang banyak ditonton" to="/movies" />
        {homeLoading ? (
          <PosterRowSkeleton />
        ) : home.error ? (
          <SectionError error={home.error} onRetry={home.retry} />
        ) : derived.trendingMovies.length ? (
          <MovieRow items={derived.trendingMovies} ariaLabel="Film trending" />
        ) : (
          <EmptyState title="Tidak ada film trending" message="Data film belum tersedia." compact />
        )}
      </section>

      <AdSlot>
        <AdsterraAd
          zoneKey="353c6a47045c691ffb3452c041a16578"
          src="/21/353c6a47045c691ffb3452c041a16578"
          format="native"
          eager
        />
      </AdSlot>

      {/* Series */}
      <section className="section-gap">
        <SectionHeader title="Popular TV Series" subtitle="Serial yang sedang populer" to="/series" />
        {homeLoading ? (
          <PosterRowSkeleton />
        ) : home.error ? (
          <SectionError error={home.error} onRetry={home.retry} />
        ) : derived.popularSeries.length ? (
          <MovieRow items={derived.popularSeries} ariaLabel="Serial populer" />
        ) : (
          <EmptyState title="Tidak ada serial populer" message="Data serial belum tersedia." compact />
        )}
      </section>

      <AdSlot>
        <AdsterraAd
          zoneKey="b42a509a7f46f46a332f7937c93c22d8"
          src="/22/b42a509a7f46f46a332f7937c93c22d8"
          format="banner"
          height={250}
          width={300}
          className="flex justify-center"
        />
      </AdSlot>

      {/* Catalog shelves from the API */}
      {extraSections.map((section, index) => (
        <div key={section.title}>
          <section className="section-gap">
            <SectionHeader title={section.title} subtitle="Pilihan dari katalog Nontonin Aja" />
            <DeferredSection fallback={<PosterRailSkeleton count={6} />}>
              <MovieRow items={section.subjects} ariaLabel={section.title} />
            </DeferredSection>
          </section>

          {/* One extra ad after the 3rd shelf, so shelves are not interrupted too often */}
          {index === 2 && (
            <AdSlot>
              <AdsterraAd
                zoneKey="3e13d1ec738ceb28d88151f343693db4"
                src="/14/3e13d1ec738ceb28d88151f343693db4"
                format="native"
              />
            </AdSlot>
          )}
        </div>
      ))}

      <AdSlot>
        <AdsterraAd
          zoneKey="90cd6cd0244398988585862e8abbf772"
          src="/22/90cd6cd0244398988585862e8abbf772"
          format="banner"
          height={160}
          width={300}
          className="flex justify-center"
        />
      </AdSlot>

      {/* Football: one panel for live + upcoming */}
      <section
        aria-label="Sepak bola"
        className="mb-10 overflow-hidden rounded-3xl border border-white/[0.08] bg-gradient-to-b from-red-500/[0.07] via-white/[0.02] to-transparent p-4 sm:p-7"
      >
        <div ref={liveRef}>
          <PanelHeading
            live
            title="Live Football"
            subtitle="Pertandingan yang sedang berlangsung"
            to="/football"
            linkLabel="Semua pertandingan"
          />
          {livePending ? (
            <MatchPlaceholder />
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
        </div>

        <div className="my-7 h-px bg-white/[0.08]" />

        <div ref={upcomingRef}>
          <PanelHeading
            title="Upcoming Matches"
            subtitle="Jadwal pertandingan berikutnya"
            to="/football"
            linkLabel="Lihat jadwal"
          />
          {upcomingPending ? (
            <MatchPlaceholder />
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
        </div>
      </section>

      <AdSlot className="mb-8">
        <AdsterraAd
          zoneKey="760cf979964a753d1af8740ff1bdd09b"
          src="/22/760cf979964a753d1af8740ff1bdd09b"
          format="banner"
          height={60}
          width={468}
          className="flex justify-center"
        />
      </AdSlot>

      <div className="flex items-center justify-center gap-2 rounded-2xl border border-white/[0.07] bg-white/[0.025] px-4 py-3 text-xs text-textTertiary">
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

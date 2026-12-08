import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Search } from 'lucide-react'
import { useApi } from '../hooks/useApi'
import { useSeo } from '../hooks/useSeo'
import { getAnimeNew, getAnimeMovies, getAnimeSchedule, getAnimeList, searchAnime } from '../services/animeService'
import { Skeleton } from '../components/common/Skeleton'
import AdsterraAd from '../components/ads/AdsterraAd'

function AnimeCard({ item, onClick }) {
  const thumb = item?.cover || item?.thumb || item?.image || item?.poster
  const title = item?.judul || item?.title || item?.nama || 'Tanpa Judul'

  return (
    <button
      type="button"
      onClick={onClick}
      className="group relative flex flex-col overflow-hidden rounded-xl border border-white/[0.08] bg-white/[0.02] text-left transition hover:border-white/20 hover:bg-white/[0.05]"
    >
      <div className="relative aspect-[3/4] w-full overflow-hidden">
        {thumb ? (
          <img
            src={thumb}
            alt={title}
            className="h-full w-full object-cover transition duration-500 group-hover:scale-[1.02]"
            loading="lazy"
          />
        ) : (
          <div className="h-full w-full bg-white/[0.04]" />
        )}
      </div>
      <div className="flex flex-col gap-1 p-3">
        <p className="line-clamp-2 text-sm font-semibold text-white">{title}</p>
        {item?.episode && <p className="text-xs text-textTertiary">{item.episode}</p>}
        {item?.lastch && <p className="text-xs text-textTertiary">{item.lastch}</p>}
        {item?.tanggal && <p className="text-xs text-textTertiary">{item.tanggal}</p>}
        {item?.hari && <p className="text-xs text-textTertiary">{item.hari}</p>}
        {item?.jam && <p className="text-xs text-textTertiary">{item.jam}</p>}
        {item?.genre && <p className="line-clamp-1 text-xs text-textTertiary">{item.genre}</p>}
      </div>
    </button>
  )
}

export default function AnimePage() {
  const navigate = useNavigate()
  const [activeTab, setActiveTab] = useState('new')
  const [page, setPage] = useState('1')
  const [searchQuery, setSearchQuery] = useState('')
  const [submittedQuery, setSubmittedQuery] = useState('')

  useSeo({
    title: 'Nonton Anime Terbaru',
    description: 'Nonton anime terbaru, daftar anime, jadwal rilis, dan film anime di Nontonin Aja.',
    path: '/anime',
  })

  // The search box used to fire a request on every keystroke. Debounce it so
  // the upstream API is not hammered while the user is still typing.
  useEffect(() => {
    const trimmed = searchQuery.trim()
    if (!trimmed) {
      setSubmittedQuery('')
      return undefined
    }
    const timer = setTimeout(() => setSubmittedQuery(trimmed), 400)
    return () => clearTimeout(timer)
  }, [searchQuery])

  const newResource = useApi(
    `anime-new:${page}`,
    ({ signal } = {}) => getAnimeNew({ page, signal }),
    [page],
    { enabled: activeTab === 'new' && !submittedQuery },
  )
  const moviesResource = useApi(
    'anime-movies',
    ({ signal } = {}) => getAnimeMovies({ signal }),
    [],
    { enabled: activeTab === 'movies' && !submittedQuery },
  )
  const scheduleResource = useApi(
    'anime-schedule',
    ({ signal } = {}) => getAnimeSchedule({ signal }),
    [],
    { enabled: activeTab === 'schedule' && !submittedQuery },
  )
  const listResource = useApi(
    'anime-list',
    ({ signal } = {}) => getAnimeList({ signal }),
    [],
    { enabled: activeTab === 'list' && !submittedQuery },
  )

  const searchResource = useApi(
    `anime-search:${submittedQuery}`,
    ({ signal } = {}) => searchAnime(submittedQuery, { signal }),
    [submittedQuery],
    { enabled: Boolean(submittedQuery) },
  )

  const handleNavigateDetail = (url) => {
    if (!url) return
    navigate(`/anime/detail?url=${encodeURIComponent(url)}`)
  }

  const tabs = [
    { id: 'new', label: 'Terbaru' },
    { id: 'movies', label: 'Movie' },
    { id: 'schedule', label: 'Jadwal' },
    { id: 'list', label: 'Daftar Anime' },
  ]

  const renderContent = () => {
    if (activeTab === 'new') {
      if (newResource.loading && !newResource.data) {
        return (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="flex flex-col overflow-hidden rounded-xl border border-white/[0.08]">
                <Skeleton className="aspect-[3/4] w-full" />
                <div className="flex flex-col gap-2 p-3">
                  <Skeleton className="h-4 w-4/5" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
            ))}
          </div>
        )
      }
      const rawNew = newResource.data || []
      const items = Array.isArray(rawNew?.data) ? rawNew.data : Array.isArray(rawNew) ? rawNew : []
      return (
        <>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {items.map((item, idx) => (
              <AnimeCard
                key={item.url || idx}
                item={item}
                onClick={() => handleNavigateDetail(item.url)}
              />
            ))}
          </div>
          <div className="mt-6 flex items-center justify-center gap-3">
            <button
              type="button"
              disabled={page === '1'}
              onClick={() => setPage((p) => String(Math.max(1, Number(p) - 1)))}
              className="btn-ghost px-4 disabled:opacity-40"
            >
              Sebelumnya
            </button>
            <span className="text-sm text-textSecondary">Halaman {page}</span>
            <button
              type="button"
              onClick={() => setPage((p) => String(Number(p) + 1))}
              className="btn-ghost px-4"
            >
              Selanjutnya
            </button>
          </div>
        </>
      )
    }

    if (activeTab === 'movies') {
      if (moviesResource.loading && !moviesResource.data) {
        return (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {Array.from({ length: 12 }).map((_, i) => (
              <div key={i} className="flex flex-col overflow-hidden rounded-xl border border-white/[0.08]">
                <Skeleton className="aspect-[3/4] w-full" />
                <div className="flex flex-col gap-2 p-3">
                  <Skeleton className="h-4 w-4/5" />
                  <Skeleton className="h-3 w-1/2" />
                </div>
              </div>
            ))}
          </div>
        )
      }
      const rawMovies = moviesResource.data || []
      const items = Array.isArray(rawMovies?.data) ? rawMovies.data : Array.isArray(rawMovies) ? rawMovies : []
      return (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {items.map((item, idx) => (
            <AnimeCard
              key={item.url || idx}
              item={item}
              onClick={() => handleNavigateDetail(item.url)}
            />
          ))}
        </div>
      )
    }

    if (activeTab === 'schedule') {
      if (scheduleResource.loading && !scheduleResource.data) {
        return (
          <div className="grid grid-cols-1 gap-6">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="space-y-3">
                <Skeleton className="h-6 w-32" />
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {Array.from({ length: 3 }).map((__, j) => (
                    <Skeleton key={j} className="h-16 w-full rounded-xl" />
                  ))}
                </div>
              </div>
            ))}
          </div>
        )
      }
      const rawSchedule = scheduleResource.data || {}
      const daysArray = Array.isArray(rawSchedule?.data)
        ? rawSchedule.data
        : Array.isArray(rawSchedule)
          ? rawSchedule
          : []

      return (
        <div className="space-y-8">
          {daysArray.map((dayGroup, idx) => (
            <div key={dayGroup.day || idx}>
              <h2 className="mb-3 text-lg font-semibold text-white">{dayGroup.day}</h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {(Array.isArray(dayGroup.animeList) ? dayGroup.animeList : []).map((item, i) => (
                  <button
                    key={item.id || item.link || i}
                    type="button"
                    onClick={() => handleNavigateDetail(item.link || item.url)}
                    className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 text-left transition hover:border-white/20 hover:bg-white/[0.05]"
                  >
                    {item.cover && (
                      <img
                        src={item.cover}
                        alt={item.anime_name}
                        className="h-14 w-10 rounded-lg object-cover shadow-sm"
                        loading="lazy"
                      />
                    )}
                    <div className="flex-1 overflow-hidden">
                      <p className="line-clamp-2 text-sm font-medium text-white">
                        {item.anime_name || item.judul || item.title}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )
    }

    if (activeTab === 'list') {
      if (listResource.loading && !listResource.data) {
        return (
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {Array.from({ length: 12 }).map((_, i) => (
              <Skeleton key={i} className="h-12 w-full rounded-xl" />
            ))}
          </div>
        )
      }
      const rawList = listResource.data || {}
      const firstData = Array.isArray(rawList?.data) ? rawList.data[0] : rawList
      const data = firstData && typeof firstData === 'object' && !Array.isArray(firstData) ? firstData : {}
      const keys = Object.keys(data).filter((k) => Array.isArray(data[k]))

      return (
        <div className="space-y-6">
          {keys.map((key) => (
            <div key={key}>
              <h2 className="mb-3 text-lg font-semibold text-white">{key}</h2>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {(Array.isArray(data[key]) ? data[key] : []).map((item, idx) => (
                  <button
                    key={item.url || idx}
                    type="button"
                    onClick={() => handleNavigateDetail(item.url)}
                    className="flex items-center gap-3 rounded-xl border border-white/[0.08] bg-white/[0.02] p-3 text-left transition hover:border-white/20 hover:bg-white/[0.05]"
                  >
                    {item.cover && (
                      <img
                        src={item.cover}
                        alt={item.judul}
                        className="h-10 w-8 rounded object-cover shadow-sm"
                        loading="lazy"
                      />
                    )}
                    <p className="line-clamp-1 text-sm font-medium text-white">{item.judul || item.title || item.nama}</p>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )
    }
    return null
  }

  return (
    <div className="animate-fade-in">
      <div className="mb-6 flex flex-col gap-4">
        <div>
          <span className="eyebrow">Anime</span>
          <h1 className="mt-2 text-2xl font-bold tracking-[-0.02em] text-white sm:text-3xl">Anime Kita</h1>
        </div>

        <div className="group relative max-w-md">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-textTertiary transition group-focus-within:text-accent" />
          <input
            value={searchQuery}
            onChange={(event) => {
              setSearchQuery(event.target.value)
            }}
            type="search"
            placeholder="Cari anime..."
            className="h-11 w-full rounded-full border border-white/10 bg-white/[0.055] pl-10 pr-4 text-sm text-white placeholder:text-textTertiary transition focus:border-accent/60 focus:bg-black focus:outline-none focus:ring-2 focus:ring-accent/15"
          />
        </div>

        {!submittedQuery ? (
          <>
            <div className="flex flex-wrap gap-2">
              {tabs.map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id)
                    if (tab.id === 'new') setPage('1')
                  }}
                  className={`rounded-full px-4 py-1.5 text-sm transition ${
                    activeTab === tab.id
                      ? 'bg-accent text-white'
                      : 'border border-white/10 bg-white/[0.04] text-textSecondary hover:text-white'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
            <AdsterraAd
              zoneKey="3e13d1ec738ceb28d88151f343693db4"
              src="/14/3e13d1ec738ceb28d88151f343693db4"
              format="native"
              className="my-6"
            />
            {renderContent()}
          </>
        ) : (
          <div className="mt-2">
            <AdsterraAd
              zoneKey="3e13d1ec738ceb28d88151f343693db4"
              src="/14/3e13d1ec738ceb28d88151f343693db4"
              format="native"
              className="my-6"
            />
            {searchResource.loading && !searchResource.data ? (
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                {Array.from({ length: 12 }).map((_, i) => (
                  <div key={i} className="flex flex-col overflow-hidden rounded-xl border border-white/[0.08]">
                    <Skeleton className="aspect-[3/4] w-full" />
                    <div className="flex flex-col gap-2 p-3">
                      <Skeleton className="h-4 w-4/5" />
                      <Skeleton className="h-3 w-1/2" />
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              (() => {
                const rawSearch = searchResource.data || {}
                const items = Array.isArray(rawSearch?.data)
                  ? Array.isArray(rawSearch.data[0]?.result)
                    ? rawSearch.data[0].result
                    : rawSearch.data
                  : Array.isArray(rawSearch)
                    ? rawSearch
                    : []
                if (items.length === 0) {
                  return <p className="text-sm text-textTertiary">Tidak ada hasil untuk &ldquo;{submittedQuery}&rdquo;.</p>
                }
                return (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
                    {items.map((item, idx) => (
                      <AnimeCard
                        key={item.url || idx}
                        item={item}
                        onClick={() => handleNavigateDetail(item.url)}
                      />
                    ))}
                  </div>
                )
              })()
            )}
          </div>
        )}
      </div>
    </div>
  )
}

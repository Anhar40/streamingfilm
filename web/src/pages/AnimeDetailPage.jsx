import { useSearchParams, useNavigate } from 'react-router-dom'
import { useApi } from '../hooks/useApi'
import { useSeo } from '../hooks/useSeo'
import { getAnimeDetail } from '../services/animeService'
import { ArrowLeft, Play } from 'lucide-react'
import { Skeleton } from '../components/common/Skeleton'

export default function AnimeDetailPage() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const url = searchParams.get('url') || ''

  const detailResource = useApi(
    `anime-detail:${url}`,
    ({ signal } = {}) => getAnimeDetail(url, { signal }),
    [url],
    { enabled: Boolean(url) },
  )

  useSeo({
    title: detailResource.data?.judul ? `${detailResource.data.judul} - Anime` : 'Detail Anime',
    description:
      typeof detailResource.data?.sinopsis === 'string'
        ? detailResource.data.sinopsis.slice(0, 160)
        : 'Detail anime dan daftar episode di Nontonin Aja.',
    path: '/anime/detail',
    robots: 'noindex, follow',
  })

  if (detailResource.loading && !detailResource.data) {
    return (
      <div className="animate-fade-in">
        <div className="mb-6 flex items-center gap-3">
          <button
            type="button"
            onClick={() => navigate(-1)}
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/[0.045]"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <Skeleton className="h-8 w-64" />
        </div>
        <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
          <Skeleton className="aspect-[3/4] w-full rounded-xl" />
          <div className="space-y-3">
            <Skeleton className="h-6 w-3/4" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        </div>
      </div>
    )
  }

  const raw = detailResource.data || {}
  const rawData = Array.isArray(raw?.data) ? raw.data[0] : Array.isArray(raw) ? raw[0] : raw
  const data = rawData && typeof rawData === 'object' && !Array.isArray(rawData) ? rawData : {}
  const episodes = Array.isArray(data?.chapter) ? data.chapter : Array.isArray(data?.episode) ? data.episode : []

  return (
    <div className="animate-fade-in">
      <div className="mb-6 flex items-center gap-3">
        <button
          type="button"
          onClick={() => navigate(-1)}
          aria-label="Kembali"
          className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/[0.045] text-textSecondary transition hover:border-white/20 hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
        </button>
        <h1 className="text-xl font-bold tracking-[-0.02em] text-white sm:text-2xl">{data.judul || data.title}</h1>
      </div>

      <div className="grid gap-6 lg:grid-cols-[240px_1fr]">
        <div className="overflow-hidden rounded-xl border border-white/[0.08]">
          {(data.cover || data.thumb) ? (
            <img src={data.cover || data.thumb} alt={data.judul || data.title} className="aspect-[3/4] w-full object-cover" />
          ) : (
            <div className="aspect-[3/4] w-full bg-white/[0.04]" />
          )}
        </div>
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2 text-sm text-textSecondary">
            {data.status && <span className="rounded-full border border-white/10 px-3 py-1">{data.status}</span>}
            {data.type && <span className="rounded-full border border-white/10 px-3 py-1">{data.type}</span>}
            {data.tipe && <span className="rounded-full border border-white/10 px-3 py-1">{data.tipe}</span>}
            {data.total_episode && (
              <span className="rounded-full border border-white/10 px-3 py-1">{data.total_episode}</span>
            )}
            {data.studio && <span className="rounded-full border border-white/10 px-3 py-1">{data.studio}</span>}
            {data.tahun && <span className="rounded-full border border-white/10 px-3 py-1">{data.tahun}</span>}
            {data.published && <span className="rounded-full border border-white/10 px-3 py-1">{data.published}</span>}
            {data.rating && <span className="rounded-full border border-white/10 px-3 py-1">{data.rating}</span>}
          </div>
          {data.genre && <p className="text-sm text-textSecondary">{data.genre}</p>}
          {data.sinopsis && (
            <div>
              <h2 className="mb-2 text-lg font-semibold text-white">Sinopsis</h2>
              <p className="whitespace-pre-line text-sm leading-relaxed text-textSecondary">{data.sinopsis}</p>
            </div>
          )}
        </div>
      </div>

      <div className="mt-8">
        <h2 className="mb-4 text-lg font-semibold text-white">Episode</h2>
        {episodes.length === 0 ? (
          <p className="text-sm text-textTertiary">Tidak ada episode tersedia.</p>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
            {episodes.map((ep, idx) => (
              <button
                key={ep.url || ep.link || idx}
                type="button"
                onClick={() => navigate(`/anime/watch?url=${encodeURIComponent(ep.url || ep.link)}`)}
                className="flex items-center justify-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.02] px-3 py-2.5 text-sm text-white transition hover:border-white/20 hover:bg-white/[0.05]"
              >
                <Play className="h-4 w-4" />
                {ep.title || ep.judul || ep.name || `Episode ${idx + 1}`}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

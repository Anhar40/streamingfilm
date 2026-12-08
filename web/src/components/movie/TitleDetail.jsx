import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Calendar, Clock, Film, Globe2, Languages, Play, Star, Tv } from 'lucide-react'
import { useApi } from '../../hooks/useApi'
import { useSeo } from '../../hooks/useSeo'
import { getDetail } from '../../services/movieService'
import { getEpisodes } from '../../services/seriesService'
import { absoluteUrl, breadcrumbJsonLd, titleJsonLd } from '../../utils/seo'
import { HIGH_PRIORITY } from '../../utils/priority'
import { useImageSources } from '../../hooks/useImageSources'
import { backdropImage, detailPosterImage } from '../../utils/images'
import { ErrorState } from '../common/States'
import { Skeleton } from '../common/Skeleton'
import SeasonSelector from '../series/SeasonSelector'
import EpisodeList from '../series/EpisodeList'

function DetailSkeleton() {
  return (
    <div>
      <Skeleton className="mb-5 h-8 w-36 rounded-full" />
      <div className="overflow-hidden rounded-3xl border border-white/[0.08] bg-panel">
        <div className="flex min-h-[460px] flex-col items-center gap-6 p-5 sm:flex-row sm:items-end sm:p-8">
          <Skeleton className="aspect-[2/3] w-40 flex-shrink-0 rounded-2xl sm:w-52" />
          <div className="w-full flex-1 space-y-3 pb-2">
            <Skeleton className="h-5 w-24 rounded-full" />
            <Skeleton className="h-10 w-3/4" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-12 w-44 rounded-full" />
          </div>
        </div>
      </div>
    </div>
  )
}

function MetaItem({ icon: Icon, children }) {
  if (!children) return null
  return (
    <span className="inline-flex items-center gap-1.5">
      <Icon className="h-3.5 w-3.5 text-textTertiary" />
      {children}
    </span>
  )
}

function InfoCard({ icon: Icon, label, children }) {
  if (!children) return null
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-white/[0.08] bg-white/[0.03] p-3.5 transition hover:border-white/[0.16] hover:bg-white/[0.05]">
      <span className="flex h-10 w-10 flex-none items-center justify-center rounded-xl bg-accent/15 text-accent">
        <Icon className="h-[18px] w-[18px]" />
      </span>
      <div className="min-w-0">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-textTertiary">{label}</p>
        <p className="mt-0.5 truncate text-sm font-semibold text-white">{children}</p>
      </div>
    </div>
  )
}

export function TitleDetail({ subjectId, hintType = 'movie' }) {
  const navigate = useNavigate()
  const detail = useApi(
    `detail:${subjectId}`,
    ({ signal } = {}) => getDetail(subjectId, { signal }),
    [subjectId],
    { staleTime: 10 * 60 * 1000 },
  )

  const data = detail.data
  const backdrop = useImageSources(data?.cover, backdropImage)
  const poster = useImageSources(data?.cover, detailPosterImage)
  const kind = data ? (Number(data.subject_type) === 1 ? 'movie' : 'series') : hintType
  const isSeries = kind === 'series'

  const episodes = useApi(
    `episodes:${subjectId}`,
    ({ signal } = {}) => getEpisodes(subjectId, { signal }),
    [subjectId],
    { enabled: Boolean(data) && isSeries, staleTime: 10 * 60 * 1000 },
  )

  const seasons = useMemo(() => episodes.data || [], [episodes.data])
  const [season, setSeason] = useState(1)
  const [episode, setEpisode] = useState(1)

  useEffect(() => {
    if (seasons.length > 0 && !seasons.some((item) => item.season === season)) {
      setSeason(seasons[0].season)
      setEpisode(1)
    }
  }, [seasons, season])

  const currentSeason = useMemo(
    () => seasons.find((item) => item.season === season) || seasons[0],
    [seasons, season],
  )

  useEffect(() => {
    if (currentSeason && episode > currentSeason.episodeCount) setEpisode(1)
  }, [currentSeason, episode])

  const playLink = isSeries
    ? `/watch/series/${encodeURIComponent(subjectId)}?se=${season}&ep=${episode}`
    : `/watch/movie/${encodeURIComponent(subjectId)}`

  const backLink = isSeries ? '/series' : '/movies'
  const detailPath = `/${isSeries ? 'series' : 'movie'}/${encodeURIComponent(subjectId)}`
  const genres = String(data?.genre || '')
    .split(',')
    .map((genre) => genre.trim())
    .filter(Boolean)
  const year = (data?.release_date || '').slice(0, 4)

  useSeo({
    title: data
      ? `${data.title}${year ? ` (${year})` : ''} — Nonton & Detail ${isSeries ? 'Serial' : 'Film'}`
      : `Detail ${isSeries ? 'Serial' : 'Film'}`,
    description:
      data?.description ||
      `Detail ${isSeries ? 'serial' : 'film'} Nontonin Aja dengan informasi judul, genre, dan tombol pemutaran.`,
    path: detailPath,
    type: isSeries ? 'video.tv_show' : 'video.movie',
    image: data?.cover ? absoluteUrl(data.cover) : undefined,
    imageAlt: data ? `Poster ${data.title}` : undefined,
    robots: data ? undefined : 'noindex, follow',
    jsonLd: data
      ? [
          breadcrumbJsonLd([
            { name: 'Home', url: absoluteUrl('/') },
            { name: isSeries ? 'TV Series' : 'Movies', url: absoluteUrl(backLink) },
            { name: data.title, url: absoluteUrl(detailPath) },
          ]),
          titleJsonLd({
            kind,
            title: data.title,
            description: data.description,
            cover: data.cover ? absoluteUrl(data.cover) : '',
            releaseDate: data.release_date,
            genres,
            language: data.language,
            url: absoluteUrl(detailPath),
          }),
        ]
      : undefined,
  })

  if (detail.loading && !data) return <DetailSkeleton />
  if (detail.error) return <ErrorState message={detail.error.message} onRetry={detail.retry} />
  if (!data) return <ErrorState message="Detail tidak tersedia." onRetry={detail.retry} />

  const dubs = Array.isArray(data.dubs) ? data.dubs.filter((dub) => dub?.lang_name) : []
  const hasInfo = Boolean(data.release_date || data.duration || data.country || data.language)

  return (
    <div>
      <Link
        to={backLink}
        className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.035] px-3.5 py-2 text-xs font-medium text-textSecondary transition hover:-translate-x-0.5 hover:border-white/20 hover:bg-white/[0.07] hover:text-white sm:mb-5"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Kembali ke {isSeries ? 'Series' : 'Movies'}
      </Link>

      {/* HERO */}
      <section className="relative mb-6 overflow-hidden rounded-3xl border border-white/[0.08] bg-panel shadow-cinema sm:mb-8">
        <div className="absolute inset-0 overflow-hidden">
          {data.cover && !backdrop.failed ? (
            <img
              src={backdrop.src}
              alt=""
              width={600}
              height={900}
              loading="eager"
              decoding="async"
              {...HIGH_PRIORITY}
              onError={backdrop.onError}
              className="h-full w-full scale-125 object-cover object-center opacity-40 blur-3xl saturate-150"
            />
          ) : (
            <div className="h-full w-full bg-[radial-gradient(circle_at_20%_20%,rgba(229,9,20,0.22),transparent_30rem)]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-t from-[#0d0d0d] via-[#0d0d0d]/80 to-[#0d0d0d]/30" />
          <div className="absolute inset-0 bg-gradient-to-r from-[#0d0d0d]/90 via-[#0d0d0d]/40 to-transparent" />
          <div className="absolute -left-24 -top-24 h-72 w-72 rounded-full bg-accent/20 blur-[100px]" />
        </div>

        <div className="relative z-10 flex flex-col items-center gap-6 px-5 pb-6 pt-8 text-center sm:flex-row sm:items-end sm:gap-8 sm:p-8 sm:text-left lg:gap-12 lg:p-12">
          {/* Poster */}
          <div className="relative flex-shrink-0">
            <div className="absolute -inset-3 rounded-3xl bg-accent/25 opacity-60 blur-2xl" />
            <div className="relative w-40 overflow-hidden rounded-2xl border border-white/20 bg-surface shadow-2xl ring-1 ring-black/40 sm:w-48 lg:w-60">
              <div className="aspect-[2/3]">
                {data.cover && !poster.failed ? (
                  <img
                    src={poster.src}
                    alt={data.title}
                    width={300}
                    height={450}
                    loading="eager"
                    decoding="async"
                    onError={poster.onError}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-textTertiary">
                    {isSeries ? <Tv className="h-10 w-10" /> : <Film className="h-10 w-10" />}
                  </div>
                )}
              </div>
              {data.imdb_rating && (
                <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/75 px-2 py-1 text-[11px] font-bold text-gold ring-1 ring-gold/30 backdrop-blur-sm">
                  <Star className="h-3 w-3 fill-current" />
                  {data.imdb_rating}
                </span>
              )}
            </div>
          </div>

          {/* Info */}
          <div className="min-w-0 flex-1 sm:pb-1">
            <div className="flex flex-wrap items-center justify-center gap-2 sm:justify-start">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1 text-[10px] font-bold uppercase tracking-[0.16em] text-white shadow-lg shadow-accent/30">
                {isSeries ? <Tv className="h-3 w-3" /> : <Film className="h-3 w-3" />}
                {isSeries ? 'TV Series' : 'Movie'}
              </span>
              {year && <span className="chip">{year}</span>}
              {data.language && <span className="chip">{data.language}</span>}
            </div>

            <h1 className="mt-3.5 max-w-4xl text-3xl font-black leading-[1.05] tracking-[-0.045em] text-white drop-shadow-lg sm:text-4xl lg:text-5xl xl:text-6xl">
              {data.title}
            </h1>

            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs text-textSecondary sm:justify-start sm:text-sm">
              <MetaItem icon={Calendar}>{data.release_date}</MetaItem>
              <MetaItem icon={Clock}>{data.duration || ''}</MetaItem>
              <MetaItem icon={Globe2}>{data.country}</MetaItem>
            </div>

            {genres.length > 0 && (
              <div className="mt-3.5 flex flex-wrap justify-center gap-1.5 sm:justify-start">
                {genres.map((genre) => (
                  <span key={genre} className="chip px-3 py-1 text-[11px]">
                    {genre}
                  </span>
                ))}
              </div>
            )}

            {data.description && (
              <p className="mt-4 max-w-3xl text-sm leading-7 text-white/75 sm:text-[15px]">
                {data.description}
              </p>
            )}

            <div className="mt-6 flex flex-col items-stretch gap-3 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={() => navigate(playLink)}
                className="btn-light min-h-[50px] w-full justify-center px-8 text-[15px] shadow-xl shadow-black/40 transition hover:scale-[1.02] active:scale-[0.98] sm:w-auto"
              >
                <Play className="h-5 w-5 fill-current" />
                {isSeries ? `Play S${season} E${episode}` : 'Play Movie'}
              </button>
              <span className="text-xs text-textTertiary">Kualitas dan subtitle diatur di pemutar.</span>
            </div>
          </div>
        </div>
      </section>

      {/* INFORMASI */}
      {(hasInfo || dubs.length > 0) && (
        <section className="surface-card mb-6 p-4 sm:mb-8 sm:p-5 lg:p-6">
          <div className="mb-4">
            <span className="eyebrow">Informasi</span>
            <h2 className="mt-2 text-xl font-bold tracking-[-0.025em] text-white sm:text-2xl">
              Detail {isSeries ? 'Serial' : 'Film'}
            </h2>
          </div>

          {hasInfo && (
            <div className="grid grid-cols-1 gap-2.5 min-[420px]:grid-cols-2 lg:grid-cols-4">
              <InfoCard icon={Calendar} label="Rilis">
                {data.release_date}
              </InfoCard>
              <InfoCard icon={Clock} label="Durasi">
                {data.duration || ''}
              </InfoCard>
              <InfoCard icon={Globe2} label="Negara">
                {data.country}
              </InfoCard>
              <InfoCard icon={Languages} label="Bahasa">
                {data.language}
              </InfoCard>
            </div>
          )}

          {dubs.length > 0 && (
            <div className={hasInfo ? 'mt-5' : ''}>
              <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-textTertiary">
                Audio &amp; Dubbing
              </p>
              <div className="flex flex-wrap gap-1.5">
                {dubs.map((dub) => (
                  <span
                    key={`${dub.subject_id}-${dub.lang_name}`}
                    className="rounded-lg border border-white/[0.08] bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-textSecondary transition hover:border-white/20 hover:text-white"
                  >
                    {dub.lang_name}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* EPISODES */}
      {isSeries && (
        <section className="surface-card p-4 sm:p-5 lg:p-6">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
            <div>
              <span className="eyebrow">Episode Guide</span>
              <h2 className="mt-2 text-xl font-bold tracking-[-0.025em] text-white sm:text-2xl">Episodes</h2>
            </div>
            {currentSeason && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-textSecondary">
                <Tv className="h-3.5 w-3.5 text-accent" />
                {currentSeason.episodeCount} episode di season ini
              </span>
            )}
          </div>

          {episodes.loading && !episodes.data ? (
            <div className="space-y-3">
              <Skeleton className="h-10 w-2/3 rounded-full" />
              <Skeleton className="h-24 w-full" />
            </div>
          ) : episodes.error ? (
            <ErrorState message={episodes.error.message} onRetry={episodes.retry} compact />
          ) : seasons.length === 0 ? (
            <p className="text-sm text-textSecondary">Daftar season belum tersedia untuk serial ini.</p>
          ) : (
            <div className="space-y-5">
              <SeasonSelector
                seasons={seasons}
                value={season}
                onChange={(nextSeason) => {
                  setSeason(nextSeason)
                  setEpisode(1)
                }}
              />
              <EpisodeList
                episodeCount={currentSeason?.episodeCount || 0}
                selectedEpisode={episode}
                onSelect={setEpisode}
                onPlay={(selectedEpisode) =>
                  navigate(
                    `/watch/series/${encodeURIComponent(subjectId)}?se=${season}&ep=${selectedEpisode}`,
                  )
                }
              />
            </div>
          )}
        </section>
      )}

      {!isSeries && (
        <p className="mt-4 rounded-2xl border border-white/[0.06] bg-white/[0.02] px-4 py-3 text-xs leading-relaxed text-textTertiary">
          Pilihan kualitas dan subtitle tersedia di halaman pemutar setelah sumber stream dimuat.
        </p>
      )}
    </div>
  )
}

export default TitleDetail

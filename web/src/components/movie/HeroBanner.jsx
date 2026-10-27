import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronLeft, ChevronRight, Info, Play, Star } from 'lucide-react'
import { HIGH_PRIORITY } from '../../utils/priority'
import { useImageSources } from '../../hooks/useImageSources'
import { heroImage } from '../../utils/images'

export function HeroBanner({ heroes = [] }) {
  const slides = useMemo(() => heroes.slice(0, 6), [heroes])
  const [index, setIndex] = useState(0)
  const hero = slides.length ? slides[Math.min(index, slides.length - 1)] : null
  const image = useImageSources(hero?.image, heroImage)

  const go = useCallback(
    (nextIndex) => {
      if (!slides.length) return
      setIndex(((nextIndex % slides.length) + slides.length) % slides.length)
    },
    [slides.length],
  )

  useEffect(() => {
    if (slides.length <= 1) return undefined
    const timer = setInterval(() => {
      setIndex((current) => (current + 1) % slides.length)
    }, 9000)
    return () => clearInterval(timer)
  }, [slides.length])

  if (!slides.length) return null
  const detailLink = `/${hero.type}/${encodeURIComponent(hero.id)}`
  const watchLink = `/watch/${hero.type}/${encodeURIComponent(hero.id)}`
  const meta = [
    hero.year,
    hero.rating ? (
      <span key="rating" className="inline-flex items-center gap-1.5 text-gold">
        <Star className="h-3.5 w-3.5 fill-current" />
        {hero.rating}
      </span>
    ) : null,
    hero.genre,
  ].filter(Boolean)

  return (
    <section className="relative mb-8 overflow-hidden rounded-2xl border border-white/[0.08] bg-panel shadow-cinema sm:mb-10 sm:rounded-3xl">
      <div className="relative flex min-h-[500px] flex-col justify-end overflow-hidden sm:min-h-[560px] lg:min-h-[620px] lg:max-h-[720px]">
        <div className="absolute inset-0">
          {!image.failed && hero.image ? (
            <img
              key={hero.id}
              src={image.src}
              alt=""
              width={1920}
              height={1080}
              sizes="100vw"
              loading="eager"
              decoding="async"
              {...(index === 0 ? HIGH_PRIORITY : null)}
              draggable={false}
              className="h-full w-full object-cover object-center transition duration-700"
              onError={image.onError}
            />
          ) : (
            <div className="h-full w-full bg-[radial-gradient(circle_at_20%_15%,rgba(229,9,20,0.26),transparent_30rem),linear-gradient(135deg,#1b1b1b,#080808)]" />
          )}
        </div>

        <div className="absolute inset-0 bg-gradient-to-t from-bg via-bg/65 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-r from-bg/95 via-bg/55 to-transparent sm:from-bg/95 sm:via-bg/35" />
        <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/55 to-transparent" />

        <div className="relative z-10 flex max-w-3xl flex-col items-start p-5 pb-14 sm:p-8 sm:pb-16 lg:p-12 lg:pb-20">
          <span className="mb-4 inline-flex items-center gap-2 rounded-full border border-white/15 bg-black/30 px-3 py-1 text-[10px] font-bold uppercase tracking-[0.2em] text-white backdrop-blur">
            <span className="h-1.5 w-1.5 rounded-full bg-accent shadow-[0_0_12px_rgba(229,9,20,0.9)]" />
            Featured {hero.type === 'series' ? 'Series' : 'Movie'}
          </span>

          <h1 className="max-w-2xl text-3xl font-black leading-[0.98] tracking-[-0.055em] text-white drop-shadow-2xl sm:text-5xl lg:text-6xl xl:text-7xl">
            {hero.title}
          </h1>

          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 text-xs font-medium text-white/75 sm:text-sm">
            {meta.map((item, itemIndex) => (
              <span key={`${hero.id}-meta-${itemIndex}`} className="inline-flex items-center gap-2">
                {itemIndex > 0 && <span className="h-1 w-1 rounded-full bg-white/30" />}
                {item}
              </span>
            ))}
          </div>

          {hero.subtitle && (
            <p className="mt-4 line-clamp-3 max-w-xl text-sm leading-relaxed text-white/70 sm:text-[15px]">
              {hero.subtitle}
            </p>
          )}

          <div className="mt-6 flex flex-wrap items-center gap-2.5 sm:mt-7">
            <Link to={watchLink} className="btn-light min-h-[46px] px-6 sm:min-h-[50px]">
              <Play className="h-[18px] w-[18px] fill-current" />
              Play Now
            </Link>
            <Link to={detailLink} className="btn-secondary min-h-[46px] px-5 sm:min-h-[50px]">
              <Info className="h-[18px] w-[18px]" />
              Detail
            </Link>
          </div>
        </div>

        {slides.length > 1 && (
          <>
            <div className="absolute bottom-5 left-5 z-20 flex items-center sm:bottom-7 sm:left-8 lg:left-12">
              {slides.map((slide, slideIndex) => (
                <button
                  key={slide.id}
                  type="button"
                  aria-label={`Slide ${slideIndex + 1}`}
                  aria-current={slideIndex === index ? 'true' : undefined}
                  onClick={() => go(slideIndex)}
                  className="group flex h-6 w-6 items-center justify-center"
                >
                  <span
                    className={`h-1.5 rounded-full transition-all duration-300 ${
                      slideIndex === index
                        ? 'w-6 bg-accent'
                        : 'w-1.5 bg-white/40 group-hover:bg-white/70'
                    }`}
                  />
                </button>
              ))}
            </div>

            <div className="absolute bottom-4 right-4 z-20 flex items-center gap-2 sm:bottom-6 sm:right-7">
              <button
                type="button"
                aria-label="Sebelumnya"
                onClick={() => go(index - 1)}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white backdrop-blur transition hover:border-white/30 hover:bg-black/75"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                aria-label="Berikutnya"
                onClick={() => go(index + 1)}
                className="flex h-10 w-10 items-center justify-center rounded-full border border-white/15 bg-black/45 text-white backdrop-blur transition hover:border-white/30 hover:bg-black/75"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          </>
        )}
      </div>
    </section>
  )
}

export default HeroBanner

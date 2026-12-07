import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Loader2, Search, X } from 'lucide-react'
import { useApi } from '../hooks/useApi'
import { useSeo } from '../hooks/useSeo'
import { searchTitles, suggestTitles } from '../services/movieService'
import PageHeader from '../components/common/PageHeader'
import { MovieGrid } from '../components/movie/MovieCard'
import { PosterRowSkeleton } from '../components/common/Skeleton'
import { EmptyState, ErrorState } from '../components/common/States'
import Pagination from '../components/common/Pagination'

export default function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const urlQuery = (searchParams.get('q') || '').trim()
  const page = Math.max(1, Number(searchParams.get('page')) || 1)
  const [input, setInput] = useState(urlQuery)
  const [suggestions, setSuggestions] = useState([])
  const [suggestLoading, setSuggestLoading] = useState(false)
  const [showSuggestions, setShowSuggestions] = useState(false)
  const containerRef = useRef(null)
  const inputRef = useRef(null)

  const { data, loading, error, retry } = useApi(
    'search',
    ({ signal } = {}) => searchTitles(urlQuery, { page, signal }),
    [urlQuery, page],
    { enabled: Boolean(urlQuery), staleTime: 2 * 60 * 1000 },
  )

  useSeo({
    title: urlQuery ? `Hasil Pencarian "${urlQuery}"` : 'Cari Film dan Serial',
    description: urlQuery
      ? `Hasil pencarian film dan serial untuk "${urlQuery}" di katalog Nontonin Aja.`
      : 'Cari film dan serial di katalog Nontonin Aja dengan saran pencarian real-time.',
    path: '/search',
    robots: 'noindex, follow',
    type: 'website',
  })

  useEffect(() => {
    setInput(urlQuery)
  }, [urlQuery])

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [page, urlQuery])

  // Update the URL (and therefore the results request) only after the user stops typing.
  useEffect(() => {
    const trimmed = input.trim()
    if (trimmed === urlQuery) return undefined
    const timer = setTimeout(() => {
      setSearchParams(trimmed ? { q: trimmed } : {}, { replace: true })
    }, 450)
    return () => clearTimeout(timer)
  }, [input, urlQuery, setSearchParams])

  // Debounced autocomplete with cancellation of stale requests. Only request
  // suggestions while the field is actually in use, so opening a shared search
  // URL does not fire an invisible autocomplete request.
  useEffect(() => {
    const trimmed = input.trim()
    if (trimmed.length < 2) {
      setSuggestions([])
      setShowSuggestions(false)
      setSuggestLoading(false)
      return undefined
    }
    if (!showSuggestions) {
      setSuggestLoading(false)
      return undefined
    }

    const controller = new AbortController()
    setSuggestLoading(true)
    const timer = setTimeout(() => {
      suggestTitles(trimmed, { signal: controller.signal })
        .then((items) => {
          if (!controller.signal.aborted) {
            setSuggestions(items)
            setSuggestLoading(false)
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) {
            setSuggestions([])
            setSuggestLoading(false)
          }
        })
    }, 300)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [input, showSuggestions])

  useEffect(() => {
    const handler = (event) => {
      if (!containerRef.current?.contains(event.target)) setShowSuggestions(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [])

  const chooseSuggestion = (title) => {
    setInput(title)
    setSuggestions([])
    setShowSuggestions(false)
    setSearchParams(title.trim() ? { q: title.trim() } : {}, { replace: true })
  }

  const submit = (event) => {
    event.preventDefault()
    const trimmed = input.trim()
    setShowSuggestions(false)
    setSearchParams(trimmed ? { q: trimmed } : {}, { replace: true })
  }

  const clear = () => {
    setInput('')
    setSuggestions([])
    setShowSuggestions(false)
    setSearchParams({}, { replace: true })
  }

  const changePage = (nextPage) => {
    if (nextPage === page) return
    const params = new URLSearchParams({ q: urlQuery })
    if (nextPage > 1) params.set('page', String(nextPage))
    setSearchParams(params)
  }

  const results = data?.results || []
  const hasMore = Boolean(data?.hasMore)

  return (
    <div>
      <PageHeader
        title="Search"
        subtitle="Temukan film dan serial dari katalog Nontonin Aja, dengan saran pencarian real-time."
      />

      <form onSubmit={submit} className="surface-card relative z-20 mb-8 overflow-visible p-3 sm:mb-10 sm:p-4">
        <div ref={containerRef} className="relative">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-textTertiary" />
              <input
                type="search"
                ref={inputRef}
                value={input}
                onChange={(event) => {
                  const value = event.target.value
                  setInput(value)
                  setShowSuggestions(value.trim().length >= 2)
                }}
                onFocus={() => input.trim().length >= 2 && setShowSuggestions(true)}
                placeholder="Ketik judul film atau serial..."
                aria-label="Cari film atau serial"
                autoComplete="off"
                className="input-dark h-[54px] pl-12 pr-24 text-[15px]"
              />
              <div className="absolute right-2.5 top-1/2 flex -translate-y-1/2 items-center gap-1">
                {suggestLoading && <Loader2 className="h-4 w-4 animate-spin text-accent" />}
                {input && (
                  <button
                    type="button"
                    onClick={clear}
                    aria-label="Hapus pencarian"
                    className="flex h-9 w-9 items-center justify-center rounded-full text-textTertiary transition hover:bg-white/10 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
            <button
              type="submit"
              disabled={!input.trim()}
              className="btn-primary min-h-[54px] px-7"
            >
              Cari
            </button>
          </div>

          {showSuggestions && suggestions.length > 0 && (
            <div className="absolute inset-x-0 top-full z-30 mt-2 max-h-72 overflow-y-auto rounded-xl border border-white/10 bg-[#111] p-1.5 shadow-2xl sm:right-[88px]">
              {suggestions.map((suggestion, index) => (
                <button
                  key={`${suggestion.title}-${index}`}
                  type="button"
                  onMouseDown={(event) => {
                    event.preventDefault()
                    chooseSuggestion(suggestion.title)
                  }}
                  className="flex w-full items-center gap-3 rounded-lg px-3.5 py-3 text-left text-sm text-textSecondary transition last:border-b-0 hover:bg-white/[0.06] hover:text-white"
                >
                  <Search className="h-3.5 w-3.5 flex-shrink-0 text-textTertiary" />
                  <span className="line-clamp-1">{suggestion.title}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <p className="mt-2.5 px-1 text-[11px] text-textTertiary">
          Saran pencarian berasal dari endpoint autocomplete. Pilih saran untuk mencari judulnya.
        </p>
      </form>

      {!urlQuery ? (
        <EmptyState
          title="Mulai mencari"
          message="Ketik judul film atau serial untuk melihat hasil dari katalog."
        />
      ) : loading && !data ? (
        <PosterRowSkeleton count={12} />
      ) : error ? (
        <ErrorState message={error.message} onRetry={retry} />
      ) : results.length === 0 ? (
        <>
          <EmptyState
            title="Tidak ada hasil"
            message={
              page > 1
                ? `Tidak ada hasil di halaman ${page} untuk "${urlQuery}". Hasil mungkin sudah habis.`
                : `Tidak ditemukan film atau serial untuk "${urlQuery}".`
            }
          />
          {page > 1 && (
            <div className="mt-5 flex justify-center">
              <button type="button" onClick={() => changePage(1)} className="btn-primary">
                Ke halaman 1
              </button>
            </div>
          )}
        </>
      ) : (
        <>
          <div className="mb-5 flex items-end justify-between gap-3">
            <div>
              <p className="eyebrow">Hasil pencarian</p>
              <p className="mt-2 text-lg font-semibold text-white">
                {data.query || urlQuery}
              </p>
            </div>
            <span className="text-right text-xs text-textTertiary">
              Halaman {page} · {results.length} hasil di halaman ini
            </span>
          </div>
          <MovieGrid items={results} />
          <Pagination
            page={page}
            hasPrev={page > 1}
            hasNext={hasMore}
            onChange={changePage}
            loading={loading}
            unit="hasil"
          />
        </>
      )}
    </div>
  )
}

import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Clock, Flame, Loader2, Search, X } from 'lucide-react'
import { useApi } from '../hooks/useApi'
import { useSeo } from '../hooks/useSeo'
import { searchTitles, suggestTitles } from '../services/movieService'
import PageHeader from '../components/common/PageHeader'
import { MovieGrid } from '../components/movie/MovieCard'
import { PosterRowSkeleton } from '../components/common/Skeleton'
import { ErrorState, EmptyState } from '../components/common/States'
import Pagination from '../components/common/Pagination'

const RECENT_KEY = 'nontonin:recent-searches'
const MAX_RECENT = 6
const POPULAR = ['Avengers', 'One Piece', 'Squid Game', 'Naruto', 'Horor', 'Drama Korea', 'Spider-Man', 'Demon Slayer']

/* ---------- helpers ---------- */

function loadRecent() {
  try {
    const raw = window.localStorage.getItem(RECENT_KEY)
    const list = raw ? JSON.parse(raw) : []
    return Array.isArray(list) ? list.filter((x) => typeof x === 'string').slice(0, MAX_RECENT) : []
  } catch {
    return []
  }
}

function persistRecent(list) {
  try {
    window.localStorage.setItem(RECENT_KEY, JSON.stringify(list))
  } catch {
    /* storage unavailable (private mode, quota) — ignore */
  }
}

function Highlight({ text, query }) {
  const q = query.trim()
  if (!q) return text
  const escaped = q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const parts = String(text).split(new RegExp(`(${escaped})`, 'ig'))
  return parts.map((part, i) =>
    part.toLowerCase() === q.toLowerCase() ? (
      <mark key={i} className="rounded-sm bg-accent/25 px-0.5 text-white">
        {part}
      </mark>
    ) : (
      <span key={i}>{part}</span>
    ),
  )
}

function Chip({ icon: Icon, children, onClick, onRemove }) {
  return (
    <span className="group inline-flex items-center rounded-full border border-white/10 bg-white/[0.03] transition-colors hover:border-accent/60 hover:bg-accent/10">
      <button
        type="button"
        onClick={onClick}
        className="inline-flex items-center gap-1.5 rounded-full py-2 pl-3.5 pr-3.5 text-sm text-white/85 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
        style={onRemove ? { paddingRight: 6 } : undefined}
      >
        {Icon && <Icon className="h-3.5 w-3.5 text-textTertiary" />}
        {children}
      </button>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Hapus ${children} dari riwayat`}
          className="mr-1.5 grid h-6 w-6 place-items-center rounded-full text-textTertiary hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
        >
          <X className="h-3 w-3" />
        </button>
      )}
    </span>
  )
}

/* ---------- page ---------- */

export default function SearchPage() {
  const [searchParams, setSearchParams] = useSearchParams()
  const urlQuery = (searchParams.get('q') || '').trim()
  const page = Math.max(1, Number(searchParams.get('page')) || 1)

  const [input, setInput] = useState(urlQuery)
  const [suggestions, setSuggestions] = useState([])
  const [suggestLoading, setSuggestLoading] = useState(false)
  const [showSuggestions, setShowSuggestions] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [recent, setRecent] = useState([])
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
    setRecent(loadRecent())
  }, [])

  useEffect(() => {
    setInput(urlQuery)
  }, [urlQuery])

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [page, urlQuery])

  // Press "/" anywhere on the page to jump to the search field.
  useEffect(() => {
    const onKey = (event) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return
      const tag = event.target?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || event.target?.isContentEditable) return
      event.preventDefault()
      inputRef.current?.focus()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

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
            setActiveIndex(-1)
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

  const remember = useCallback((term) => {
    const value = term.trim()
    if (!value) return
    setRecent((prev) => {
      const next = [value, ...prev.filter((x) => x.toLowerCase() !== value.toLowerCase())].slice(0, MAX_RECENT)
      persistRecent(next)
      return next
    })
  }, [])

  const runSearch = useCallback(
    (term) => {
      const value = term.trim()
      setInput(value)
      setSuggestions([])
      setShowSuggestions(false)
      setActiveIndex(-1)
      setSearchParams(value ? { q: value } : {}, { replace: true })
      remember(value)
    },
    [remember, setSearchParams],
  )

  const submit = (event) => {
    event.preventDefault()
    runSearch(input)
  }

  const clear = () => {
    setInput('')
    setSuggestions([])
    setShowSuggestions(false)
    setActiveIndex(-1)
    setSearchParams({}, { replace: true })
    inputRef.current?.focus()
  }

  const removeRecent = (term) => {
    setRecent((prev) => {
      const next = prev.filter((x) => x !== term)
      persistRecent(next)
      return next
    })
  }

  const clearRecent = () => {
    setRecent([])
    persistRecent([])
  }

  const onKeyDown = (event) => {
    const open = showSuggestions && suggestions.length > 0
    if (event.key === 'ArrowDown' && open) {
      event.preventDefault()
      setActiveIndex((i) => (i + 1) % suggestions.length)
    } else if (event.key === 'ArrowUp' && open) {
      event.preventDefault()
      setActiveIndex((i) => (i <= 0 ? suggestions.length - 1 : i - 1))
    } else if (event.key === 'Enter' && open && activeIndex >= 0) {
      event.preventDefault()
      runSearch(suggestions[activeIndex].title)
    } else if (event.key === 'Escape') {
      if (showSuggestions) setShowSuggestions(false)
      else if (input) clear()
    }
  }

  const changePage = (nextPage) => {
    if (nextPage === page) return
    const params = new URLSearchParams({ q: urlQuery })
    if (nextPage > 1) params.set('page', String(nextPage))
    setSearchParams(params)
  }

  const results = data?.results || []
  const hasMore = Boolean(data?.hasMore)
  const listOpen = showSuggestions && suggestions.length > 0
  const refreshing = loading && Boolean(data)

  return (
    <div>
      <PageHeader
        title="Search"
        subtitle="Temukan film dan serial dari katalog Nontonin Aja, dengan saran pencarian real-time."
      />

      {/* Search bar */}
      <form
        onSubmit={submit}
        role="search"
        className="relative z-20 mb-8 rounded-2xl border border-white/[0.12] bg-panel p-2 shadow-[0_20px_50px_-24px_rgba(0,0,0,0.9)] transition-colors focus-within:border-accent/60 sm:mb-10 sm:p-2.5"
      >
        <div ref={containerRef} className="relative">
          <div className="flex items-center gap-2">
            <div className="relative min-w-0 flex-1">
              <Search className="pointer-events-none absolute left-4 top-1/2 h-[18px] w-[18px] -translate-y-1/2 text-textTertiary" />
              <input
                type="search"
                ref={inputRef}
                role="combobox"
                aria-expanded={listOpen}
                aria-controls="search-suggestions"
                aria-autocomplete="list"
                aria-activedescendant={activeIndex >= 0 ? `suggestion-${activeIndex}` : undefined}
                value={input}
                onChange={(event) => {
                  const value = event.target.value
                  setInput(value)
                  setShowSuggestions(value.trim().length >= 2)
                }}
                onFocus={() => input.trim().length >= 2 && setShowSuggestions(true)}
                onKeyDown={onKeyDown}
                placeholder="Ketik judul film atau serial"
                aria-label="Cari film atau serial"
                autoComplete="off"
                enterKeyHint="search"
                className="input-dark h-[52px] w-full border-0 bg-transparent pl-12 pr-20 text-base focus:outline-none sm:h-[56px]"
              />
              <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center gap-0.5">
                {suggestLoading && <Loader2 className="h-4 w-4 animate-spin text-accent" aria-hidden="true" />}
                {input ? (
                  <button
                    type="button"
                    onClick={clear}
                    aria-label="Hapus pencarian"
                    className="grid h-10 w-10 place-items-center rounded-full text-textTertiary transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                  >
                    <X className="h-4 w-4" />
                  </button>
                ) : (
                  <kbd className="mr-2 hidden rounded-md border border-white/15 px-1.5 py-0.5 text-[11px] text-textTertiary sm:block">
                    /
                  </kbd>
                )}
              </div>
            </div>
            <button
              type="submit"
              disabled={!input.trim()}
              aria-label="Cari"
              className="btn-primary min-h-[52px] shrink-0 px-4 sm:min-h-[56px] sm:px-7"
            >
              <Search className="h-4 w-4 sm:hidden" />
              <span className="hidden sm:inline">Cari</span>
            </button>
          </div>

          {listOpen && (
            <ul
              id="search-suggestions"
              role="listbox"
              aria-label="Saran pencarian"
              className="absolute inset-x-0 top-full z-30 mt-2 max-h-[min(20rem,55vh)] overflow-y-auto rounded-xl border border-white/10 bg-panel p-1.5 shadow-2xl"
            >
              {suggestions.map((suggestion, index) => (
                <li key={`${suggestion.title}-${index}`} role="presentation">
                  <button
                    id={`suggestion-${index}`}
                    type="button"
                    role="option"
                    aria-selected={index === activeIndex}
                    onMouseDown={(event) => {
                      event.preventDefault()
                      runSearch(suggestion.title)
                    }}
                    onMouseEnter={() => setActiveIndex(index)}
                    className={`flex w-full items-center gap-3 rounded-lg px-3.5 py-3 text-left text-sm transition-colors ${
                      index === activeIndex ? 'bg-white/[0.08] text-white' : 'text-textSecondary'
                    }`}
                  >
                    <Search className="h-3.5 w-3.5 flex-shrink-0 text-textTertiary" />
                    <span className="line-clamp-1">
                      <Highlight text={suggestion.title} query={input} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </form>

      {/* Results area */}
      {!urlQuery ? (
        <div className="space-y-8">
          {recent.length > 0 && (
            <section aria-labelledby="recent-title">
              <div className="mb-3 flex items-center justify-between">
                <h2 id="recent-title" className="text-base font-semibold text-white">
                  Pencarian terakhir
                </h2>
                <button
                  type="button"
                  onClick={clearRecent}
                  className="text-sm text-textTertiary hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent"
                >
                  Hapus semua
                </button>
              </div>
              <div className="flex flex-wrap gap-2">
                {recent.map((term) => (
                  <Chip key={term} icon={Clock} onClick={() => runSearch(term)} onRemove={() => removeRecent(term)}>
                    {term}
                  </Chip>
                ))}
              </div>
            </section>
          )}

          <section aria-labelledby="popular-title">
            <h2 id="popular-title" className="mb-3 text-base font-semibold text-white">
              Sering dicari
            </h2>
            <div className="flex flex-wrap gap-2">
              {POPULAR.map((term) => (
                <Chip key={term} icon={Flame} onClick={() => runSearch(term)}>
                  {term}
                </Chip>
              ))}
            </div>
          </section>

          <p className="text-sm text-textTertiary">
            Tips: tekan <kbd className="rounded border border-white/15 px-1.5 text-[11px]">/</kbd> untuk langsung
            mengetik, lalu gunakan panah atas dan bawah untuk memilih saran.
          </p>
        </div>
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
                ? `Tidak ada hasil di halaman ${page} untuk “${urlQuery}”. Hasil mungkin sudah habis.`
                : `Tidak ditemukan film atau serial untuk “${urlQuery}”. Coba kata kunci lain atau ejaan yang lebih pendek.`
            }
          />
          <div className="mt-5 flex flex-wrap justify-center gap-2">
            {page > 1 ? (
              <button type="button" onClick={() => changePage(1)} className="btn-primary">
                Ke halaman 1
              </button>
            ) : (
              POPULAR.slice(0, 4).map((term) => (
                <Chip key={term} icon={Flame} onClick={() => runSearch(term)}>
                  {term}
                </Chip>
              ))
            )}
          </div>
        </>
      ) : (
        <section aria-live="polite" aria-busy={refreshing}>
          <div className="mb-5 flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between sm:gap-3">
            <h2 className="min-w-0 text-xl font-bold text-white sm:text-2xl">
              Hasil untuk <span className="break-words text-accent">“{data.query || urlQuery}”</span>
            </h2>
            <p className="flex items-center gap-2 text-xs text-textTertiary">
              {refreshing && <Loader2 className="h-3.5 w-3.5 animate-spin text-accent" aria-hidden="true" />}
              Halaman {page}, menampilkan {results.length} hasil
            </p>
          </div>

          <div className={`transition-opacity duration-200 ${refreshing ? 'pointer-events-none opacity-50' : 'opacity-100'}`}>
            <MovieGrid items={results} />
          </div>

          <Pagination
            page={page}
            hasPrev={page > 1}
            hasNext={hasMore}
            onChange={changePage}
            loading={loading}
            unit="hasil"
          />
        </section>
      )}
    </div>
  )
}

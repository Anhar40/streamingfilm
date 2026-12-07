import { useState } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { Clapperboard, Radio, Search } from 'lucide-react'

const NAV_ITEMS = [
  { to: '/', label: 'Home', end: true },
  { to: '/movies', label: 'Movies' },
  { to: '/series', label: 'Series' },
  { to: '/anime', label: 'Anime' },
  { to: '/football', label: 'Football' },
]

function NavItem({ to, label, end }) {
  return (
    <NavLink
      to={to}
      end={end}
      className={({ isActive }) =>
        `relative rounded-full px-3 py-2 text-[13px] font-medium transition ${
          isActive
            ? 'text-white after:absolute after:inset-x-3 after:-bottom-0.5 after:h-0.5 after:rounded-full after:bg-accent'
            : 'text-textSecondary hover:text-white'
        }`
      }
    >
      {label}
    </NavLink>
  )
}

export function Navbar() {
  const navigate = useNavigate()
  const [query, setQuery] = useState(() => new URLSearchParams(window.location.search).get('q') || '')

  const submit = (event) => {
    event.preventDefault()
    const value = query.trim()
    if (value) navigate(`/search?q=${encodeURIComponent(value)}`)
  }

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.07] bg-black/80 backdrop-blur-xl">
      <div className="page-shell flex h-16 items-center justify-between gap-3 sm:h-[72px] sm:gap-5">
        <div className="flex min-w-0 items-center gap-5">
          <Link to="/" className="group flex flex-shrink-0 items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-white shadow-glow transition group-hover:bg-accentHover">
              <Clapperboard className="h-[18px] w-[18px]" strokeWidth={2.4} />
            </span>
            <span className="text-[19px] font-black tracking-[-0.045em] text-white sm:text-xl">
              Nontonin <span className="text-accent">Aja</span>
            </span>
            <span className="hidden rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.16em] text-textTertiary lg:inline">
              Nonton Tanpa Ribet
            </span>
          </Link>

          <nav className="hidden items-center gap-1 md:flex" aria-label="Navigasi utama">
            {NAV_ITEMS.map((item) => (
              <NavItem key={item.to} {...item} />
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <form onSubmit={submit} className="hidden sm:block">
            <div className="group relative">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-textTertiary transition group-focus-within:text-accent" />
              <input
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                type="search"
                placeholder="Cari film atau serial..."
                aria-label="Cari film atau serial"
                className="h-10 w-48 rounded-full border border-white/10 bg-white/[0.055] pl-10 pr-4 text-[13px] text-white placeholder:text-textTertiary transition focus:w-56 focus:border-accent/60 focus:bg-black focus:outline-none focus:ring-2 focus:ring-accent/15 md:w-52 lg:w-60 lg:focus:w-64"
              />
            </div>
          </form>

          <Link
            to="/football"
            className="hidden min-h-[38px] items-center gap-2 rounded-full border border-red-500/25 bg-red-500/[0.08] px-3.5 py-1.5 text-xs font-semibold text-red-300 transition hover:border-red-400/50 hover:bg-red-500/15 sm:inline-flex"
          >
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-400 opacity-60" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
            </span>
            Live
          </Link>

          <Link
            to="/search"
            aria-label="Cari"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-white/10 bg-white/[0.045] text-textSecondary transition hover:border-white/20 hover:text-white sm:hidden"
          >
            <Search className="h-[18px] w-[18px]" />
          </Link>

          <Link
            to="/football"
            aria-label="Football live"
            className="flex h-10 w-10 items-center justify-center rounded-full border border-red-500/25 bg-red-500/[0.08] text-red-300 transition hover:bg-red-500/15 sm:hidden"
          >
            <Radio className="h-[18px] w-[18px]" />
          </Link>
        </div>
      </div>
    </header>
  )
}

export default Navbar

import { useEffect } from 'react'
import { Outlet, Link, useLocation } from 'react-router-dom'
import { ArrowUpRight } from 'lucide-react'
import Navbar from './Navbar'
import BottomNavigation from './BottomNavigation'

const FOOTER_LINKS = [
  { to: '/movies', label: 'Movies' },
  { to: '/series', label: 'TV Series' },
  { to: '/football', label: 'Football' },
  { to: '/search', label: 'Search' },
]

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'auto' })
  }, [pathname])
  return null
}

export function AppLayout() {
  const { pathname } = useLocation()
  const isPlayer = pathname.startsWith('/watch/')

  return (
    <div className="flex min-h-screen flex-col bg-bg">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[60] focus:rounded-full focus:bg-white focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-black"
      >
        Lewati ke konten utama
      </a>
      <ScrollToTop />
      {!isPlayer && <Navbar />}

      <main
        id="main-content"
        className={`page-shell flex-1 ${
          isPlayer ? 'pb-8 pt-4 sm:pt-5 lg:max-w-[1500px]' : 'pb-28 pt-5 sm:pt-7 md:pb-10 lg:pt-9'
        }`}
      >
        <Outlet />
      </main>

      {!isPlayer && (
        <>
          <footer className="border-t border-white/[0.07] bg-black/50">
            <div className="page-shell flex flex-col gap-5 py-8 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div className="flex items-center gap-2 text-sm font-semibold text-white">
                  <span className="flex h-6 w-6 items-center justify-center rounded-md bg-accent text-[11px] font-black">
                    M
                  </span>
                  MovieBox
                </div>
                <p className="mt-2 max-w-md text-xs leading-relaxed text-textTertiary">
                  Streaming film, serial, dan pertandingan pilihan. Data katalog dan jadwal
                  ditampilkan langsung dari .
                </p>
              </div>
              <div className="flex flex-col gap-3 sm:items-end">
                <nav aria-label="Navigasi footer" className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
                  {FOOTER_LINKS.map((link) => (
                    <Link
                      key={link.to}
                      to={link.to}
                      className="text-textTertiary transition hover:text-white"
                    >
                      {link.label}
                    </Link>
                  ))}
                </nav>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-textTertiary">
                  <span>MovieBox </span>
                  <span className="h-1 w-1 rounded-full bg-white/20" />
                  <span>Secure playback</span>
                  <span className="hidden items-center gap-1 sm:flex">
                    Backend lokal
                    <ArrowUpRight className="h-3 w-3" />
                  </span>
                </div>
              </div>
            </div>
          </footer>
          <BottomNavigation />
        </>
      )}
    </div>
  )
}

export default AppLayout

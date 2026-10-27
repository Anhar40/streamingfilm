import { NavLink } from 'react-router-dom'
import { Film, Home, Search, Tv, Volleyball } from 'lucide-react'

const ITEMS = [
  { to: '/', label: 'Home', icon: Home, end: true },
  { to: '/movies', label: 'Movies', icon: Film },
  { to: '/series', label: 'Series', icon: Tv },
  { to: '/football', label: 'Football', icon: Volleyball },
  { to: '/search', label: 'Search', icon: Search },
]

export function BottomNavigation() {
  return (
    <nav
      aria-label="Navigasi bawah"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.08] bg-black/90 backdrop-blur-2xl safe-area-pb md:hidden"
    >
      <div className="mx-auto flex max-w-lg items-stretch justify-between px-1.5">
        {ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            className={({ isActive }) =>
              `relative flex min-h-[62px] min-w-[56px] flex-1 flex-col items-center justify-center gap-1 px-1 py-2 text-[10px] font-medium tracking-wide transition ${
                isActive ? 'text-white' : 'text-textTertiary active:text-textSecondary'
              }`
            }
          >
            {({ isActive }) => (
              <>
                <span
                  className={`absolute top-0 h-0.5 w-7 rounded-full transition ${
                    isActive ? 'bg-accent' : 'bg-transparent'
                  }`}
                />
                <span
                  className={`flex h-7 w-9 items-center justify-center rounded-full transition ${
                    isActive ? 'bg-accent/10 text-accent' : ''
                  }`}
                >
                  <Icon className="h-[19px] w-[19px]" strokeWidth={isActive ? 2.4 : 1.9} />
                </span>
                <span>{label}</span>
              </>
            )}
          </NavLink>
        ))}
      </div>
    </nav>
  )
}

export default BottomNavigation

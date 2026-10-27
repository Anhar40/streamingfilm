import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'

export function SectionHeader({ title, subtitle, to, linkLabel = 'Lihat semua' }) {
  return (
    <div className="mb-4 flex items-end justify-between gap-3 sm:mb-5">
      <div className="min-w-0">
        <div className="flex items-center gap-3">
          <span className="h-5 w-1 rounded-full bg-accent" />
          <h2 className="truncate text-lg font-bold tracking-[-0.02em] text-white sm:text-xl lg:text-2xl">
            {title}
          </h2>
        </div>
        {subtitle && <p className="mt-1 pl-4 text-xs text-textTertiary sm:text-sm">{subtitle}</p>}
      </div>
      {to && (
        <Link
          to={to}
          className="group inline-flex flex-shrink-0 items-center gap-1.5 rounded-full px-2 py-1 text-xs font-semibold text-textSecondary transition hover:text-white sm:text-sm"
        >
          {linkLabel}
          <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
        </Link>
      )}
    </div>
  )
}

export default SectionHeader

import { useEffect } from 'react'
import { X } from 'lucide-react'
import FootballWatch from './FootballWatch'

/**
 * Modal wrapper used by surfaces that are not a dedicated watch page (e.g. the
 * football strip on the home page). The actual player UI lives in
 * `FootballWatch` so it matches the movie player page.
 */
export function MatchPlayerModal({ match, onClose }) {
  useEffect(() => {
    const handler = (event) => {
      if (event.key === 'Escape') onClose?.()
    }
    document.addEventListener('keydown', handler)
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', handler)
      document.body.style.overflow = previousOverflow
    }
  }, [onClose])

  if (!match) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/85 px-3 py-4 backdrop-blur-md sm:items-center sm:px-4 sm:py-8"
      role="dialog"
      aria-modal="true"
      aria-label={`${match.home?.name || 'Home'} vs ${match.away?.name || 'Away'}`}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose?.()
      }}
    >
      <div className="w-full max-w-5xl overflow-hidden rounded-2xl border border-white/10 bg-[#0d0d0d] p-3 shadow-cinema sm:p-4">
        <div className="mb-3 flex items-center justify-between gap-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-textTertiary">
            Pemutaran pertandingan
          </p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.045] text-textSecondary transition hover:border-white/20 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <FootballWatch match={match} bleed={false} stacked />
      </div>
    </div>
  )
}

export default MatchPlayerModal

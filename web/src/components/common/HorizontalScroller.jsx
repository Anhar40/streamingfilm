import { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'

/**
 * Presentation-only horizontal scroller used by content rows.
 * Keeps native touch scrolling while adding desktop arrow controls.
 */
export function HorizontalScroller({ children, className = '', ariaLabel = 'Konten' }) {
  const railRef = useRef(null)
  const edgeRef = useRef({ left: false, right: false })
  const [canScrollLeft, setCanScrollLeft] = useState(false)
  const [canScrollRight, setCanScrollRight] = useState(false)

  const update = useCallback(() => {
    const rail = railRef.current
    if (!rail) return
    const left = rail.scrollLeft > 4
    const right = rail.scrollLeft + rail.clientWidth < rail.scrollWidth - 4
    // Scroll events fire many times per second. Only re-render when an arrow
    // actually needs to appear or disappear.
    if (edgeRef.current.left !== left) {
      edgeRef.current.left = left
      setCanScrollLeft(left)
    }
    if (edgeRef.current.right !== right) {
      edgeRef.current.right = right
      setCanScrollRight(right)
    }
  }, [])

  useEffect(() => {
    const rail = railRef.current
    if (!rail) return undefined

    update()
    rail.addEventListener('scroll', update, { passive: true })

    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(update) : null
    observer?.observe(rail)

    return () => {
      rail.removeEventListener('scroll', update)
      observer?.disconnect()
    }
  }, [update])

  const scroll = (direction) => {
    const rail = railRef.current
    if (!rail) return
    const reduceMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    rail.scrollBy({
      left: direction * Math.max(rail.clientWidth * 0.78, 280),
      behavior: reduceMotion ? 'auto' : 'smooth',
    })
  }

  return (
    <div className="group/row relative">
      <div
        ref={railRef}
        role="region"
        aria-label={ariaLabel}
        className={`no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto scroll-smooth pb-1 sm:gap-4 ${className}`}
      >
        {children}
      </div>

      {canScrollLeft && (
        <button
          type="button"
          onClick={() => scroll(-1)}
          aria-label="Geser ke kiri"
          className="absolute -left-3 top-[38%] hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/10 bg-black/75 text-white opacity-0 shadow-xl backdrop-blur transition hover:border-white/25 hover:bg-black/90 group-hover/row:opacity-100 md:flex"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
      )}

      {canScrollRight && (
        <button
          type="button"
          onClick={() => scroll(1)}
          aria-label="Geser ke kanan"
          className="absolute -right-3 top-[38%] hidden h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full border border-white/10 bg-black/75 text-white opacity-0 shadow-xl backdrop-blur transition hover:border-white/25 hover:bg-black/90 group-hover/row:opacity-100 md:flex"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      )}
    </div>
  )
}

export default HorizontalScroller

import { useEffect, useRef, useState } from 'react'

/**
 * Observe an element and report whether it is close to the viewport.
 * Used to defer offscreen shelves, images and API work without a scroll
 * listener. Falls back to "visible" when IntersectionObserver is missing.
 */
export function useInView({
  rootMargin = '480px 0px',
  threshold = 0.01,
  once = true,
} = {}) {
  const ref = useRef(null)
  const [inView, setInView] = useState(false)

  useEffect(() => {
    const node = ref.current
    if (!node || (once && inView)) return undefined

    if (typeof IntersectionObserver === 'undefined') {
      setInView(true)
      return undefined
    }

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries.some((entry) => entry.isIntersecting)
        if (visible) {
          setInView(true)
          if (once) observer.disconnect()
        } else if (!once) {
          setInView(false)
        }
      },
      { rootMargin, threshold },
    )

    observer.observe(node)
    return () => observer.disconnect()
  }, [inView, once, rootMargin, threshold])

  return [ref, inView]
}

export default useInView

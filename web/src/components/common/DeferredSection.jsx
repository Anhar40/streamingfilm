import { useInView } from '../../hooks/useInView'

/**
 * Mounts its children only when the section approaches the viewport.
 * The fallback is rendered in the same slot so the page does not jump when
 * the real content takes over.
 */
export function DeferredSection({
  children,
  fallback = null,
  className = '',
  ariaLabel,
  rootMargin = '520px 0px',
}) {
  const [ref, inView] = useInView({ rootMargin })

  return (
    <div ref={ref} className={className} aria-label={ariaLabel}>
      {inView ? children : fallback}
    </div>
  )
}

export default DeferredSection

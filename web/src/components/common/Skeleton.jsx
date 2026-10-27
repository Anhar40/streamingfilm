export function Skeleton({ className = '' }) {
  return <div className={`animate-pulse rounded-lg bg-white/[0.075] ${className}`} />
}

export function PosterSkeleton() {
  return (
    <div className="space-y-2.5">
      <Skeleton className="aspect-[2/3] w-full rounded-xl" />
      <Skeleton className="h-3.5 w-4/5" />
      <Skeleton className="h-3 w-1/3" />
    </div>
  )
}

export function PosterRowSkeleton({ count = 6 }) {
  return (
    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
      {Array.from({ length: count }).map((_, index) => (
        <PosterSkeleton key={index} />
      ))}
    </div>
  )
}

export function PosterRailSkeleton({ count = 6 }) {
  return (
    <div className="flex gap-3 overflow-hidden" aria-hidden="true">
      {Array.from({ length: count }).map((_, index) => (
        <div
          key={index}
          className="w-[138px] flex-shrink-0 space-y-2.5 sm:w-[158px] md:w-[174px] lg:w-[190px] xl:w-[202px]"
        >
          <Skeleton className="aspect-[2/3] w-full rounded-xl" />
          <Skeleton className="h-3.5 w-4/5" />
          <Skeleton className="h-3 w-1/3" />
        </div>
      ))}
    </div>
  )
}

export function MatchSkeleton() {
  return (
    <div className="surface-card p-4">
      <Skeleton className="mb-4 h-3 w-1/2" />
      <div className="flex items-center justify-between gap-3">
        <div className="flex-1 space-y-2 text-center">
          <Skeleton className="mx-auto h-10 w-10 rounded-full" />
          <Skeleton className="mx-auto h-3 w-2/3" />
        </div>
        <Skeleton className="h-8 w-16" />
        <div className="flex-1 space-y-2 text-center">
          <Skeleton className="mx-auto h-10 w-10 rounded-full" />
          <Skeleton className="mx-auto h-3 w-2/3" />
        </div>
      </div>
      <Skeleton className="mt-4 h-6 w-full" />
    </div>
  )
}

export function LeaderSkeleton() {
  return (
    <div className="flex justify-center py-16">
      <div className="loader" />
    </div>
  )
}

export default Skeleton

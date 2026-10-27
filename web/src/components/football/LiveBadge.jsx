export function LiveBadge({ status }) {
  if (status === 'live') {
    return (
      <span className="badge-live inline-flex flex-shrink-0 items-center gap-1.5 rounded-full border border-red-500/30 bg-red-500/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-red-300">
        <span className="h-1.5 w-1.5 rounded-full bg-red-500" />
        Live
      </span>
    )
  }
  if (status === 'vs' || status === 'upcoming') {
    return (
      <span className="inline-flex flex-shrink-0 items-center rounded-full border border-white/10 bg-white/[0.045] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-textSecondary">
        Upcoming
      </span>
    )
  }
  if (!status) return null
  return (
    <span className="inline-flex flex-shrink-0 items-center rounded-full border border-white/10 bg-white/[0.045] px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-textSecondary">
      {status}
    </span>
  )
}

export default LiveBadge

import { ChevronLeft, ChevronRight } from 'lucide-react'

export function Pagination({
  page,
  totalPages,
  total,
  hasPrev,
  hasNext,
  onChange,
  loading = false,
  unit = 'item',
}) {
  if (!page || (page <= 1 && !hasNext)) return null
  const label =
    totalPages && totalPages > 1 ? `Halaman ${page} dari ${totalPages}` : `Halaman ${page}`

  return (
    <div className="mt-8 flex flex-col items-center justify-center gap-3 border-t border-white/[0.07] pt-6 sm:flex-row sm:gap-5">
      <button
        type="button"
        onClick={() => onChange(Math.max(1, page - 1))}
        disabled={!hasPrev || loading}
        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-sm font-medium text-white transition hover:border-white/20 hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-35"
      >
        <ChevronLeft className="h-4 w-4" />
        Sebelumnya
      </button>
      <span className="text-xs text-textSecondary sm:text-sm">
        {label}
        {total > 0 && (
          <span className="ml-2 text-textTertiary">
            ({total.toLocaleString()} {unit})
          </span>
        )}
      </span>
      <button
        type="button"
        onClick={() => onChange(page + 1)}
        disabled={!hasNext || loading}
        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-4 py-2 text-sm font-medium text-white transition hover:border-white/20 hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:opacity-35"
      >
        Berikutnya
        <ChevronRight className="h-4 w-4" />
      </button>
    </div>
  )
}

export default Pagination

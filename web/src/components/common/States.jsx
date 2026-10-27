import { AlertTriangle, Inbox, RefreshCw } from 'lucide-react'

export function ErrorState({ message, onRetry, compact = false }) {
  return (
    <div
      className={`surface-card flex flex-col items-center justify-center overflow-hidden text-center ${
        compact ? 'px-4 py-7' : 'px-6 py-14'
      }`}
    >
      <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-red-500/20 bg-red-500/10 text-red-400">
        <AlertTriangle className="h-5 w-5" />
      </span>
      <p className="max-w-md text-sm font-medium text-white">
        {message || 'Terjadi kesalahan saat mengambil data.'}
      </p>
      <p className="mt-1.5 text-xs text-textTertiary">Periksa koneksi ke backend lalu coba lagi.</p>
      {onRetry && (
        <button type="button" onClick={onRetry} className="btn-primary mt-5">
          <RefreshCw className="h-4 w-4" />
          Coba Lagi
        </button>
      )}
    </div>
  )
}

export function EmptyState({ title = 'Tidak ada data', message = 'Belum ada konten untuk ditampilkan.', compact = false }) {
  return (
    <div
      className={`surface-card flex flex-col items-center justify-center text-center ${
        compact ? 'px-4 py-7' : 'px-6 py-14'
      }`}
    >
      <span className="mb-4 flex h-12 w-12 items-center justify-center rounded-full border border-white/10 bg-white/[0.045] text-textTertiary">
        <Inbox className="h-5 w-5" />
      </span>
      <p className="text-sm font-semibold text-white">{title}</p>
      <p className="mt-1.5 max-w-md text-xs leading-relaxed text-textSecondary">{message}</p>
    </div>
  )
}

export default ErrorState

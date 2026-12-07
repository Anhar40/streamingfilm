import { Link } from 'react-router-dom'
import { ArrowLeft, Home } from 'lucide-react'
import { useSeo } from '../hooks/useSeo'

export default function NotFoundPage() {
  useSeo({
    title: 'Halaman Tidak Ditemukan (404)',
    description: 'Halaman yang kamu cari tidak tersedia di Nontonin Aja. Kembali ke beranda untuk melanjutkan menonton.',
    path: '/404',
    robots: 'noindex, follow',
    type: 'website',
  })

  return (
    <div className="relative flex min-h-[62vh] flex-col items-center justify-center overflow-hidden rounded-2xl border border-white/[0.07] bg-panel px-5 py-20 text-center">
      <div className="pointer-events-none absolute -top-24 h-72 w-72 rounded-full bg-accent/10 blur-3xl" />
      <p className="relative text-[92px] font-black leading-none tracking-[-0.09em] text-white/[0.08] sm:text-[140px]">
        404
      </p>
      <div className="relative -mt-5">
        <span className="eyebrow">Halaman tidak tersedia</span>
        <h1 className="mt-3 text-2xl font-bold tracking-[-0.035em] text-white sm:text-3xl">
          Kamu tersesat di luar katalog
        </h1>
        <p className="mt-2 max-w-md text-sm leading-relaxed text-textSecondary">
          Halaman yang kamu cari tidak tersedia. Kembali ke beranda untuk melanjutkan menonton.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <Link to="/" className="btn-primary">
            <Home className="h-4 w-4" />
            Kembali ke Home
          </Link>
          <button type="button" onClick={() => window.history.back()} className="btn-secondary">
            <ArrowLeft className="h-4 w-4" />
            Halaman sebelumnya
          </button>
        </div>
      </div>
    </div>
  )
}

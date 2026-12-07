import CatalogPage from '../components/movie/CatalogPage'
import { getSeries, getSeriesFilters } from '../services/seriesService'

export default function SeriesPage() {
  return (
    <CatalogPage
      title="Nonton Serial TV"
      subtitle="Serial TV terbaru dan populer, lengkap dengan season dan episode."
      loader={getSeries}
      filtersLoader={getSeriesFilters}
      cacheKey="series"
      emptyTitle="Tidak ada serial"
      emptyMessage="Katalog serial belum tersedia saat ini."
      seoTitle="Nonton Serial TV Terbaru"
      seoDescription="Nonton serial TV terbaru di Nontonin Aja: drama, komedi, dan serial populer dengan daftar season, episode, dan pemutar video."
      seoPath="/series"
    />
  )
}

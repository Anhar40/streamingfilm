import CatalogPage from '../components/movie/CatalogPage'
import { getSeries, getSeriesFilters } from '../services/seriesService'

export default function SeriesPage() {
  return (
    <CatalogPage
      title="TV Series"
      subtitle="Katalog serial TV"
      loader={getSeries}
      filtersLoader={getSeriesFilters}
      cacheKey="series"
      emptyTitle="Tidak ada serial"
      emptyMessage="Katalog serial belum tersedia saat ini."
      seoTitle="TV Series — Katalog Serial"
      seoDescription="Jelajahi katalog serial TV MovieBox: drama, komedi, dan serial populer dengan daftar season, episode, dan pemutar video."
      seoPath="/series"
    />
  )
}

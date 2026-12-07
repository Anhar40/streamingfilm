import CatalogPage from '../components/movie/CatalogPage'
import { getMovieFilters, getMovies } from '../services/movieService'

export default function MoviesPage() {
  return (
    <CatalogPage
      title="Nonton Film"
      subtitle="Film terbaru, populer, dan pilihan genre — semua di satu tempat."
      loader={getMovies}
      filtersLoader={getMovieFilters}
      cacheKey="movies"
      emptyTitle="Tidak ada film"
      emptyMessage="Katalog film belum tersedia saat ini."
      seoTitle="Nonton Film Terbaru & Populer"
      seoDescription="Nonton film terbaru dan populer di Nontonin Aja: katalog film lengkap dengan genre, detail judul, dan pemutar berkualitas hingga 1080p."
      seoPath="/movies"
    />
  )
}

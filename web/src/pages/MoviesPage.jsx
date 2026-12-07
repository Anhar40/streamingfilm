import CatalogPage from '../components/movie/CatalogPage'
import { getMovieFilters, getMovies } from '../services/movieService'

export default function MoviesPage() {
  return (
    <CatalogPage
      title="Movies"
      subtitle="Katalog film"
      loader={getMovies}
      filtersLoader={getMovieFilters}
      cacheKey="movies"
      emptyTitle="Tidak ada film"
      emptyMessage="Katalog film belum tersedia saat ini."
      seoTitle="Movies — Katalog Film"
      seoDescription="Jelajahi katalog film MovieBox: judul populer, rekomendasi, dan film terbaru dengan detail lengkap serta pemutar berkualitas hingga 1080p."
      seoPath="/movies"
    />
  )
}

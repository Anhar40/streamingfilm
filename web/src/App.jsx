import { lazy, Suspense } from 'react'
import { Route, Routes } from 'react-router-dom'
import AppLayout from './components/layout/AppLayout'
import HomePage from './pages/HomePage'

// Home stays in the initial bundle because it owns the first-paint hero.
// Every other route is split so a visitor does not download the catalog,
// search, detail, player, or football code before they need it.
const MoviesPage = lazy(() => import('./pages/MoviesPage'))
const SeriesPage = lazy(() => import('./pages/SeriesPage'))
const SearchPage = lazy(() => import('./pages/SearchPage'))
const MovieDetailPage = lazy(() => import('./pages/MovieDetailPage'))
const SeriesDetailPage = lazy(() => import('./pages/SeriesDetailPage'))
const NotFoundPage = lazy(() => import('./pages/NotFoundPage'))
const PlayerPage = lazy(() => import('./pages/PlayerPage'))
const FootballPage = lazy(() => import('./pages/FootballPage'))
const AnimePage = lazy(() => import('./pages/AnimePage'))
const AnimeDetailPage = lazy(() => import('./pages/AnimeDetailPage'))
const AnimeWatchPage = lazy(() => import('./pages/AnimeWatchPage'))

function LazyRoute({ children, label = 'Memuat halaman...' }) {
  return (
    <Suspense
      fallback={
        <div
          className="flex min-h-[60vh] flex-col items-center justify-center gap-4"
          role="status"
          aria-live="polite"
        >
          <div className="loader" />
          <p className="text-xs tracking-wide text-textTertiary">{label}</p>
        </div>
      }
    >
      {children}
    </Suspense>
  )
}

export default function App() {
  return (
    <Routes>
      <Route element={<AppLayout />}>
        <Route path="/" element={<HomePage />} />
        <Route
          path="/movies"
          element={
            <LazyRoute>
              <MoviesPage />
            </LazyRoute>
          }
        />
        <Route
          path="/series"
          element={
            <LazyRoute>
              <SeriesPage />
            </LazyRoute>
          }
        />
        <Route
          path="/search"
          element={
            <LazyRoute>
              <SearchPage />
            </LazyRoute>
          }
        />
        <Route
          path="/movie/:subjectId"
          element={
            <LazyRoute>
              <MovieDetailPage />
            </LazyRoute>
          }
        />
        <Route
          path="/series/:subjectId"
          element={
            <LazyRoute>
              <SeriesDetailPage />
            </LazyRoute>
          }
        />
        <Route
          path="/watch/:type/:subjectId"
          element={
            <LazyRoute label="Memuat pengalaman menonton...">
              <PlayerPage />
            </LazyRoute>
          }
        />
        <Route
          path="/football"
          element={
            <LazyRoute>
              <FootballPage />
            </LazyRoute>
          }
        />
        <Route
          path="/anime"
          element={
            <LazyRoute>
              <AnimePage />
            </LazyRoute>
          }
        />
        <Route
          path="/anime/detail"
          element={
            <LazyRoute>
              <AnimeDetailPage />
            </LazyRoute>
          }
        />
        <Route
          path="/anime/watch"
          element={
            <LazyRoute label="Memuat pengalaman menonton...">
              <AnimeWatchPage />
            </LazyRoute>
          }
        />
        <Route
          path="*"
          element={
            <LazyRoute>
              <NotFoundPage />
            </LazyRoute>
          }
        />
      </Route>
    </Routes>
  )
}

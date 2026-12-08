# Nontonin Aja Web

React + Vite frontend for the local Nontonin Aja API and the bundled football API proxy.

Production origin: `https://tontonin-aja.vercel.app`
API (not meant to be indexed): `https://streamingfilmapi.vercel.app` (see `backend/`)

## Requirements

- Node.js 18+
- The FastAPI backend running at `http://localhost:8000` (see the repository root README)

## Setup

```bash
cd web
npm install
copy .env.example .env   # Windows
# cp .env.example .env   # macOS/Linux
npm run dev
```

The app runs at `http://localhost:5173`.

`web/.env` only needs the backend URL:

```env
VITE_API_BASE_URL=http://localhost:8000
```

In development the app also falls back to `http://localhost:8000` when the variable is absent.

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start the Vite dev server |
| `npm run build` | Production build into `dist/` |
| `npm run preview` | Preview the production build |
| `npm run lint` | ESLint over the project |

## Pages

- `/` — home banner, search, continue watching, trending/popular rows, live football
- `/movies`, `/series` — paginated catalogs
- `/search?q=...` — debounced search, autocomplete, results
- `/movie/:id`, `/series/:id` — details, seasons, episodes, play actions
- `/watch/movie/:id`, `/watch/series/:id?se=1&ep=1` — HTML5/HLS player with quality, server, subtitles, speed, PiP, and fullscreen
- `/football` — live, upcoming, direct streams, matches by date, and leagues

## Implementation notes

- All API access goes through `src/services/` using `VITE_API_BASE_URL`.
- `useApi` provides in-memory caching, request deduplication, retries, and loading/error state.
- Search suggestions are requested only while the search field is in use.
- SRT captions are converted to WebVTT in the browser before being attached to `<video>`.
- Playback progress is stored in `localStorage` (`moviebox:continue-watching`) for full-length sources.
  Progress from trailer/sample streams is intentionally not saved.
- DASH (`.mpd`) sources are reported as unsupported because the player only handles MP4/HLS.
- Movie and episode playback goes through the backend proxy (`/api/playback` + `/api/proxy/stream`)
  so provider headers, redirects, byte ranges, and HLS manifests/segments stay server-side.
  The player surfaces proxy errors and lets you switch quality/server or retry.
- Proxy tokens are in-memory and expire after 6 hours; a backend restart invalidates existing
  playback URLs. Reload the player after restarting the API.
- Football HLS/MP4 streams use the secure backend proxy too (`stream.proxy_url`); sources that
  cannot be proxied fall back to the original stream link in the match modal.

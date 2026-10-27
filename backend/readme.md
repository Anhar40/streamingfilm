# MovieBox REST API (v2.7.0)

[![FastAPI](https://img.shields.io/badge/FastAPI-005571?style=flat-square&logo=fastapi)](https://fastapi.tiangolo.com/)
[![Python](https://img.shields.io/badge/Python-3.12-3776AB?style=flat-square&logo=python&logoColor=white)](https://www.python.org/)
[![Status](https://img.shields.io/badge/Status-1080p_Active-brightgreen?style=flat-square)](https://moviebox.ph)
[![License](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](https://opensource.org/licenses/MIT)

REST API for MovieBox with 1080p stream extraction, adaptive DASH manifests, multi-language subtitle parsing, an embedded web dashboard, and a token-protected streaming proxy.

---

## Features

- **1080p Stream Extraction**: Direct MP4 streams up to 1080p resolution and DASH manifests.
- **Signed Policy Decoder**: Decodes signed Edge-Cache-Cookie and CloudFront-Policy tokens.
- **Secure Playback Proxy**: Opaque, expiring proxy URLs for MP4/HLS with `Range`/seek support, redirect limits, public-host validation and HLS manifest rewriting.
- **Subtitles**: Multi-language SRT and VTT caption tracks with authenticated CDN URLs.
- **Search & Autocomplete**: Keyword search with suggestions and full metadata.
- **TV Series & Movies**: Deep metadata, seasons, episode breakdowns, and audio dub lists.
- **Football Live Streaming**: Live/upcoming matches, date filtering, direct (non-DRM) streams, and league listings.
- **Dashboard**: Embedded web UI at root (`/`) for testing streams, watching in-browser, and opening raw JSON endpoints.
- **Deployment-friendly**: No database, no Redis, no background workers. Bounded in-memory caches, gzip/ETag/304 for public JSON, structured logs, and a `/health` endpoint that never calls upstream.

---

## Tech Stack

- **Framework**: FastAPI
- **Networking**: `curl_cffi` (TLS/JA3 fingerprint impersonation) inside a bounded thread pool, with `httpx` fallback
- **Football data**: RapidAPI (`football-live-streaming-api`) via `httpx`
- **Streaming proxy**: `httpx.AsyncClient` (streamed, never buffered in full)
- **Server**: Uvicorn / Vercel Python runtime


---

## Getting Started

### Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/walterwhite-69/Moviebox-API.git
   cd Moviebox-API
   ```

2. Configure credentials:
   ```bash
   cp .env.example .env
   ```
   Windows PowerShell: `Copy-Item .env.example .env`

   Fill in `MOVIEBOX_SECRET_KEY_B64`, `MOVIEBOX_SECRET_KEY_ALT_B64`, and `RAPIDAPI_KEY` in `.env`. The file is gitignored and loaded automatically via `python-dotenv`; deployment platforms should set the same values as environment variables. See [Configuration](#configuration) for every optional variable.

3. Install dependencies (Python 3.12):
   ```bash
   pip install -r requirements.txt
   ```

4. Start the server:
   ```bash
   uvicorn api:app --host 0.0.0.0 --port 8000 --reload
   ```

5. Open `http://localhost:8000` in your browser.

---

## Workflow & Examples

### 1. Movie Stream Flow

Movies only require the `subject_id`:

1. **Search Title**:
   ```http
   GET /search?q=Avatar
   ```
2. **Resolve Playable Streams**:
   ```http
   GET /api/playback/8906247916759695608
   ```
   Each playable entry contains an opaque `proxy_url` such as
   `/api/proxy/stream/{token}/video.mp4`; the browser must not receive the CDN URL.
3. **Fetch Subtitles**:
   ```http
   GET /api/stream/8906247916759695608/captions
   ```

---

### 2. TV Series Episode Stream Flow

TV series require checking available seasons and episodes first, then querying with `se` (season) and `ep` (episode) query parameters:

1. **Search Series**:
   ```http
   GET /search?q=Breaking+Bad
   ```
2. **Retrieve Season & Episode Breakdown**:
   ```http
   GET /episodes/6207982430134357800
   ```
   *Response:*
   ```json
   {
     "subject_id": "6207982430134357800",
     "seasons": [
       {"season": 1, "episode_count": 7},
       {"season": 2, "episode_count": 13},
       {"season": 3, "episode_count": 13},
       {"season": 4, "episode_count": 13},
       {"season": 5, "episode_count": 16}
     ]
   }
   ```
3. **Resolve Streams for a Specific Episode** (e.g. Season 1, Episode 1):
   ```http
   GET /api/playback/6207982430134357800?se=1&ep=1
   ```
   *Querying Season 1, Episode 2:*
   ```http
   GET /api/playback/6207982430134357800?se=1&ep=2
   ```
   The legacy `/api/stream/{subject_id}` endpoint is disabled by default because it exposes
   direct upstream CDN URLs and provider headers. The bundled web client uses
   `/api/playback/{subject_id}` only. Set `ENABLE_LEGACY_STREAM=true` only for a trusted,
   private client that genuinely needs raw upstream URLs.
4. **Fetch Subtitles for that Episode**:
   ```http
   GET /api/stream/6207982430134357800/captions?se=1&ep=1
   ```

---

### 3. Football Live Streaming Flow

Football endpoints proxy the RapidAPI football service. Every match keeps the upstream fields (teams, score, league, logos, status) and adds a normalized `streams` array containing `name`, `url`, `type`, HTTP `headers` (for example `Referer`/`User-Agent` required by the stream host), and `proxy_url` when the source is a playable HLS/MP4 stream. `proxy_url` reuses the same secure, header-forwarding HLS proxy as movie playback and is what the web player uses.

1. **Currently Live**:
   ```http
   GET /football/live?page=1
   ```
2. **Upcoming Matches**:
   ```http
   GET /football/upcoming?page=1
   ```
3. **Only Direct (non-DRM) Streams**:
   ```http
   GET /football/direct?page=1
   ```
4. **Matches by Date** (`DDMMYYYY`):
   ```http
   GET /football/matches?date=01012026&page=1
   ```
5. **Available Leagues**:
   ```http
   GET /football/leagues?page=1
   ```

---

## Endpoints Summary

### Streams & Subtitles
| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/api/playback/{subject_id}` | `GET` | Preferred player endpoint. Resolves sources server-side and returns opaque proxy URLs instead of CDN URLs or provider headers. Query params: `se`, `ep`, `detail_path`. |
| `/api/proxy/stream/{token}/{filename}` | `GET`, `HEAD` | Token-protected MP4/HLS proxy. Forwards `Range`, validates redirects and public hosts, and proxies HLS manifests/segments/keys. |
| `/api/stream/{subject_id}` | `GET` | Legacy resolver; returns direct upstream URLs and headers. Disabled by default (`ENABLE_LEGACY_STREAM`). Query params: `se` (season, default 0), `ep` (episode, default 0), `detail_path`. |
| `/api/stream/{subject_id}/captions` | `GET` | Subtitle tracks (.srt/.vtt) with signed URLs. Query params: `se`, `ep`, `stream_id`. |

Proxy tokens expire after `STREAM_PROXY_TTL` seconds (default 6 hours). Set
`PROXY_TOKEN_SECRET` (32+ random characters) to make tokens stateless, encrypted and valid
across instances/restarts. Without it, tokens are stored in memory and a restart or a
different instance invalidates existing proxy URLs. DASH (`.mpd`) is returned as unsupported
because the browser player handles MP4/HLS only.

### Operations

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/health` | `GET` | Process status, version, uptime, cache/proxy stats. Never calls upstream. |
| `/` | `GET` | Embedded dashboard (HTML, gzip + ETag). |

Public JSON responses are gzip-compressed, carry a strong `ETag` and return `304` for
`If-None-Match`. Playback and proxy responses always use `Cache-Control: no-store`.

### Search & Details
| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/search?q={query}&page=1` | `GET` | Search titles with release year, ratings, and posters. |
| `/search/suggest?q={query}` | `GET` | Search autocomplete suggestions. |
| `/detail/{subject_id}` | `GET` | Title metadata, genres, audio dubs, and plot summary. |
| `/episodes/{subject_id}` | `GET` | Season breakdown and episode counts for TV Series. |

### Catalog & Discovery
| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/movies?page=1` | `GET` | Filtered movies catalog. |
| `/tv-series?page=1` | `GET` | Filtered TV series catalog. |
| `/home` | `GET` | Featured banners, trending titles, and section feeds. |

### Football Live Streaming

| Endpoint | Method | Description |
| :--- | :--- | :--- |
| `/football/live?page=1` | `GET` | Live matches with normalized `streams` (URL, type, headers, secure `proxy_url`). |
| `/football/upcoming?page=1` | `GET` | Upcoming (not started) matches. |
| `/football/direct?page=1` | `GET` | Matches filtered to direct/non-DRM streams only. |
| `/football/matches?date=DDMMYYYY&page=1` | `GET` | Matches for a specific date. Invalid dates return `422`. |
| `/football/leagues?page=1` | `GET` | Leagues with match, live, and upcoming counts. |

---

## Configuration

Copy `.env.example` to `.env`. Only the first four variables are required; everything else has
a safe default.

| Variable | Default | Purpose |
| :--- | :--- | :--- |
| `MOVIEBOX_SECRET_KEY_B64` | — (required) | MovieBox request-signing key (base64). |
| `MOVIEBOX_SECRET_KEY_ALT_B64` | — (required) | Alternate signing key (base64). |
| `RAPIDAPI_KEY` | — (required) | RapidAPI key for football data. |
| `RAPIDAPI_KEY-1`, `RAPIDAPI_KEY-2`, ... | empty | Extra RapidAPI keys. A key that returns `429` (or `401/403`) is parked and the next key is used automatically. |
| `RAPIDAPI_KEY_COOLDOWN_MAX` | `3600` | Maximum seconds a rate-limited/rejected key is parked before it is tried again. |
| `RAPIDAPI_HOST` | `football-live-streaming-api.p.rapidapi.com` | RapidAPI host. |
| `ALLOWED_ORIGINS` | empty (`*`) | Comma-separated CORS origins. Set explicit origins in production. |
| `ENABLE_LEGACY_STREAM` | `false` | Re-enables `/api/stream/{id}` (exposes upstream URLs). Keep off. |
| `TRUST_PROXY_HEADERS` | `false` | Trust `X-Forwarded-For` for rate limiting (only behind a trusted proxy). |
| `MOVIEBOX_RESOLVE_TIMEOUT` | `12` | Total resolver deadline in seconds. |
| `MOVIEBOX_MAX_CONCURRENCY` | `8` | Max concurrent blocking upstream calls per instance. |
| `MOVIEBOX_WEB_DOMAINS` | built-in list | Comma-separated web domain override. |
| `CACHE_TTL_HOME` | `60` | `/home` cache TTL (seconds). |
| `CACHE_TTL_MOVIES` | `300` | `/movies` and `/tv-series` cache TTL. |
| `CACHE_TTL_DETAIL` | `600` | `/detail` and `/episodes` cache TTL. |
| `CACHE_TTL_SEARCH` | `120` | `/search` cache TTL. |
| `CACHE_TTL_SUGGEST` | `300` | `/search/suggest` cache TTL. |
| `CACHE_TTL_PLAYBACK` | `120` | Playback metadata cache TTL. |
| `CACHE_TTL_PLAYBACK_EMPTY` | `45` | Negative cache TTL for empty playback results. |
| `CACHE_TTL_FOOTBALL_LIVE` | `15` | Live/direct/date football cache TTL. |
| `CACHE_TTL_FOOTBALL_UPCOMING` | `60` | Upcoming football cache TTL. |
| `CACHE_TTL_FOOTBALL_LEAGUES` | `3600` | League list cache TTL. |
| `CACHE_MAX_ENTRIES` | `500` | Bounded LRU size for the response cache. |
| `PROXY_TOKEN_SECRET` | empty | 32+ random chars enables stateless AES-GCM proxy tokens. |
| `STREAM_PROXY_TTL` | `21600` | Proxy token lifetime (seconds). |
| `STREAM_PROXY_MAX_ENTRIES` | `5000` | Memory-token cap (ignored in stateless mode). |
| `STREAM_PROXY_MAX_PER_TOKEN` | `4` | Concurrent upstream requests allowed per token. |
| `RATE_LIMIT_ENABLED` | `true` | Enable in-memory rate limiting. |
| `RATE_LIMIT_SEARCH_PER_MIN` | `120` | Search requests per minute per IP. |
| `RATE_LIMIT_SUGGEST_PER_MIN` | `240` | Suggest requests per minute per IP. |
| `RATE_LIMIT_PLAYBACK_PER_MIN` | `120` | Playback requests per minute per IP. |
| `RATE_LIMIT_PROXY_PER_MIN` | `2400` | Proxy requests per minute per token. |
| `LOG_LEVEL` | `INFO` | Structured JSON log level. |

---

## Deployment

### Vercel

1. Import the repository and keep the project root at the repository root.
2. Add the required variables (`MOVIEBOX_SECRET_KEY_B64`, `MOVIEBOX_SECRET_KEY_ALT_B64`,
   `RAPIDAPI_KEY`) plus `PROXY_TOKEN_SECRET` and `ALLOWED_ORIGINS` in Project Settings →
   Environment Variables.
3. Deploy. `vercel.json` targets `main.py` (which re-exports `app`), pins `maxDuration: 30`,
   and runs in the `sin1` region. `.python-version` selects Python 3.12 and
   `requirements.txt` pins every runtime dependency.
4. Do not raise `maxDuration` to hide slow upstreams. The resolver has its own ~12 s deadline
   and returns partial/empty results instead of hanging.

`maxDuration: 30` is not a performance target. A cold `/api/playback` normally completes in
about 1–3 s; warm/cached responses are tens of milliseconds.

### Railway / Render / a VM

`Procfile` and `railway.json` start `uvicorn main:app --host 0.0.0.0 --port $PORT`.
Any platform that can run Python 3.12 and install `requirements.txt` works.

### Frontend

The React app lives in `web/` and is deployed separately (see `web/vercel.json`), pointing at
this API. The backend also serves a small dashboard at `/`.

### Operational limits (by design)

- **No database / Redis / workers**: all caches are bounded in-memory, per instance. They are
  best-effort and are lost on restart or cold start.
- **Rate limiting is per instance**, not global. Use a platform-level WAF/rate limit if you
  need a hard global guarantee.
- **Empty results are cached briefly** (45 s) and reported honestly with
  `X-Error-Code: NO_SOURCE`; upstream failures are not cached as success.
- **Football** responses use `Retry-After`, a short negative cooldown, a circuit breaker and
  stale-if-error. Current RapidAPI quota can return `429`; the API reports it instead of
  pretending matches are live. When several RapidAPI keys are configured
  (`RAPIDAPI_KEY-1`, `RAPIDAPI_KEY-2`, ...), a rate-limited key is parked for its
  `Retry-After` (capped by `RAPIDAPI_KEY_COOLDOWN_MAX`) and the next key is used, all within
  one request and at most once per key. `/health` reports `football_keys` counts only, never
  key values.
- **Structured logs** include request ID, duration, cache status, resolver domain/status and
  stable error codes (`UPSTREAM_TIMEOUT`, `NO_SOURCE`, `RATE_LIMITED`, `UPSTREAM_ERROR`,
  `INVALID_STREAM_TOKEN`). Secrets and upstream URLs are not logged.
- The proxy validates hosts (public DNS only), limits redirects, forwards `Range`, rewrites
  HLS manifests/keys/segments, and streams bodies without buffering the whole video.

---

## License

Distributed under the MIT License. See `LICENSE` for details.

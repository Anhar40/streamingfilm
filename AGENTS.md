# AGENTS.md

## Layout
- API lives in `backend/` (FastAPI app). Frontend in `web/` (separate deploy).
- Backend entrypoints: `backend/api.py` defines `app` (FastAPI). `backend/main.py` re-exports `app`. `backend/Procfile` runs `uvicorn main:app --host 0.0.0.0 --port $PORT`. `backend/vercel.json` targets `main.py` with `maxDuration: 30`.

## Quickstart (run from `backend/`)
- Install: `pip install -r requirements.txt` (Python 3.12)
- Env: `cp .env.example .env` and fill required vars. `api.py` loads dotenv and fails fast if missing.
- Run: `uvicorn api:app --host 0.0.0.0 --port 8000 --reload` (or `python main.py`)

## Required env (high-signal)
- Required: `MOVIEBOX_SECRET_KEY_B64`, `MOVIEBOX_SECRET_KEY_ALT_B64`, `RAPIDAPI_KEY` (also supports `RAPIDAPI_KEY-1`, `RAPIDAPI_KEY-2`, ... with automatic failover/cooldown).
- Football: `RAPIDAPI_HOST` (default `football-live-streaming-api.p.rapidapi.com`), `RAPIDAPI_KEY_COOLDOWN_MAX` (default 3600).
- Proxy/security: `PROXY_TOKEN_SECRET` (32+ chars) makes proxy tokens stateless across restarts; without it tokens are in-memory (expire after `STREAM_PROXY_TTL`, default 6h). `ENABLE_LEGACY_STREAM=false` by default (keeps `/api/stream/{id}` off).
- Timeouts/concurrency: `MOVIEBOX_RESOLVE_TIMEOUT` (default 12s), `MOVIEBOX_MAX_CONCURRENCY` (default 8). `TRUST_PROXY_HEADERS` only if behind trusted proxy.
- Upstream tuning: `MOVIEBOX_UPSTREAM_UA` / `MOVIEBOX_WEB_UA` override User-Agent (default app/report UA), `MOVIEBOX_UPSTREAM_PROXY` routes every MovieBox call (bootstrap included) through an HTTP proxy. `/health` reports `region`, `upstream.proxy`, `upstream.ua_custom`.

## Architecture (what matters)
- Single app in `backend/api.py`: all routes/engines. Dashboard at `/` (embedded HTML). Optional web UI at `/web` if served.
- `MovieBoxEngine` (singleton): bootstraps bearer token via `BOOTSTRAP_URL` with signed headers; calls MovieBox (`NATIVE_API_BASE`/`API_BASE`). Auth headers built via HMAC-MD5 with base64-decoded dual keys (`MOVIEBOX_SECRET_KEY_B64` / `_ALT_B64`), timestamps in ms, canonical string (sorted query, body hash/length). Prefers `curl_cffi` (impersonate `chrome120`) in a bounded thread pool + semaphore; falls back to `httpx`.
- Stream resolution: tries multiple `WEB_DOMAINS` first via h5-api play endpoints with web headers; falls back to native `play-info`. DASH extracted from signed cookies/policies via `extract_policy_resource` (handles `Edge-Cache-Cookie` and `CloudFront-Policy`). Deduplicates by URL, sorts by quality desc. Resolver has its own deadline and returns partial/empty rather than hanging.
- `FootballEngine` (singleton): proxies RapidAPI football endpoints (`/football/*`), normalizes matches to include `streams` array. Playable HLS/MP4 get `proxy_url` using the same secure proxy.
- Secure playback: `/api/playback/{id}` resolves sources (caches metadata `CACHE_TTL_PLAYBACK`, default 120s), returns opaque proxy paths. `/api/proxy/stream/{token}/{filename}` validates hosts/public DNS, forwards Range/redirects, rewrites HLS manifests/child playlists/segments/keys. Tokens in-memory or stateless (AES-GCM) if `PROXY_TOKEN_SECRET` set.
- Key routes: `/search`, `/search/suggest`, `/detail/{id}`, `/episodes/{id}`, `/api/playback/{id}`, `/api/proxy/stream/{token}/{filename}`, legacy `/api/stream/{id}` (disabled by default), `/api/stream/{id}/captions`, `/movies`, `/tv-series`, `/home`, `/football/*`, `/health` (never calls upstream).

## Gotchas / constraints
- Signing is nontrivial - don't invent header/canonical string formats; dual keys + ms timestamps required.
- Stream URLs may need specific headers/referers/origins; some are DASH with signed cookies (policy decoding in-code).
- No DB/Redis/workers; all caches are in-memory per instance (bounded LRU). Rate limiting is per-instance. A restart invalidates in-memory proxy tokens.
- `maxDuration: 30` on Vercel is not a perf target; resolver has ~12s deadline. Empty results cached briefly (`CACHE_TTL_PLAYBACK_EMPTY`, default 45s) with `X-Error-Code: NO_SOURCE`.
- Football has key rotation, cooldowns, circuit breaker, stale-if-error; `/health` reports `football_keys` counts only.
- Logs are structured JSON; secrets and upstream URLs are not logged. Proxy streams without buffering full body; validates public hosts.

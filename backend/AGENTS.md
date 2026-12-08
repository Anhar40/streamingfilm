# AGENTS.md

## Quickstart
- Entry points: `api.py` defines `app` (FastAPI). `main.py` re-exports `app` (used by `Procfile`).
- Run locally: `uvicorn api:app --host 0.0.0.0 --port 8000 --reload` (see README). Procfile runs `uvicorn main:app --host 0.0.0.0 --port $PORT`.
- Install: `pip install -r requirements.txt`
- Env: copy `.env.example` to `.env`. Required: `MOVIEBOX_SECRET_KEY_B64`, `MOVIEBOX_SECRET_KEY_ALT_B64`, `RAPIDAPI_KEY`. Optional `RAPIDAPI_HOST` (default `football-live-streaming-api.p.rapidapi.com`). `api.py` loads dotenv and fails fast if required vars missing.

## Architecture (what matters)
- Single app in `api.py` (all routes/engines). Dashboard at `/` (embedded HTML), optional web UI at `/web` if `web/index.html` exists.
- `MovieBoxEngine` (singleton): bootstraps bearer token via `BOOTSTRAP_URL` (with signed headers), calls MovieBox APIs (`NATIVE_API_BASE`/`API_BASE`), builds auth headers (`x-tr-signature`, `x-client-token`, `x-client-info`) using HMAC-MD5 with base64-decoded keys. Prefers `curl_cffi` (impersonate `chrome120`) if available, else `httpx`.
- Stream resolution (`get_streams`): tries multiple `WEB_DOMAINS` first via `h5-api` play endpoints with web headers; falls back to native `play-info`. Extracts DASH MPD from signed cookies/policies via `extract_policy_resource` (handles Edge-Cache-Cookie and CloudFront-Policy). Deduplicates by URL, sorts by quality desc.
- `FootballEngine` (singleton): proxies RapidAPI football endpoints (`/matches`, `/leagues`) with `X-RapidAPI-Key/Host`, normalizes matches to include `streams` array. Playable HLS/MP4 entries also get a `proxy_url` so football playback uses the same secure stream proxy.
- Secure playback: `/api/playback/{id}` resolves sources, caches metadata for 120s, and returns opaque proxy paths instead of upstream URLs/headers. `/api/proxy/stream/{token}/{filename}` validates hosts/public DNS, forwards Range/redirects, and rewrites HLS manifests, child playlists, segments and keys. Proxy tokens are in-memory and expire after 6h; when `PROXY_TOKEN_SECRET` (>=32 chars, AES-GCM) is set they become stateless and remain valid across instances/restarts. Backend restart invalidates in-memory tokens only.
- Routes: `/search`, `/search/suggest`, `/detail/{id}`, `/episodes/{id}`, `/api/playback/{id}` and `/api/proxy/stream/{token}/{filename}`, legacy `/api/stream/{id}` (query `se`, `ep`, `detail_path`), `/api/stream/{id}/captions` (query `se`, `ep`, `stream_id`), `/movies`, `/tv-series`, `/home`, `/football/*`.

## Gotchas / constraints
- Signing is nontrivial: canonical string construction (sorted query, body hash/length), dual keys (`MOVIEBOX_SECRET_KEY_B64` vs `_ALT_B64`), timestamps in ms. Don't invent header formats.
- Stream URLs may require specific headers/referers/origins and some are DASH with signed cookies; policy decoding is implemented in-code.
- Deployment: `Procfile` targets `main:app`; `vercel.json` points to `main.py` with 30s max duration. 
- `requirements.txt` is minimal (fastapi, uvicorn[standard], httpx, curl_cffi, python-dotenv).

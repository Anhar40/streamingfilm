# AGENTS.md

Two independent packages in one repo. They are developed and deployed separately:

- `backend/` — FastAPI API (single file `api.py`). See `backend/AGENTS.md` for backend architecture, signing details, and the full endpoint/env list. Root README is `backend/readme.md`.
- `web/` — React 18 + Vite + Tailwind frontend. See `web/README.md`.

## Commands

Backend (run from `backend/`):
```bash
pip install -r requirements.txt
uvicorn api:app --host 127.0.0.1 --port 8000 --reload
```

Frontend (run from `web/`):
```bash
npm install
npm run dev      # http://localhost:5173
npm run lint     # --max-warnings 0: any warning fails the build
npm run build    # production build into dist/ (also emits robots.txt + sitemap.xml)
```

There are no tests in either package. Verification = start the backend, then `curl http://127.0.0.1:8000/health` and exercise `/api/playback/{id}`; for frontend changes, run `npm run lint` + `npm run build` and exercise the player in a browser.

## Environment

- `backend/.env` — copy from `.env.example`. Required: `MOVIEBOX_SECRET_KEY_B64`, `MOVIEBOX_SECRET_KEY_ALT_B64`, `RAPIDAPI_KEY`. The app fails fast without them.
- `web/.env` — needs `VITE_API_BASE_URL=http://127.0.0.1:8000` to point at the local backend. If it is set to a stale/production URL, the dev server will silently load streams from the wrong origin — Vite only reads `.env` at startup, so restart `npm run dev` after changing it.

## Gotchas

- **Backend restart invalidates playback.** Without `PROXY_TOKEN_SECRET` set, proxy tokens are in-memory and expire after 6h; a backend restart makes all existing player URLs fail with 404/`RATE_LIMITED`-style errors. Reload the page after restarting the API.
- **Upstream sources rate-limit.** The proxy can return 503 `RATE_LIMITED` (`Sumber video sedang membatasi permintaan`) for some titles/CDNs; this is upstream behavior, not a frontend bug. Verify by fetching the stream URL with a `Range` header — a 206 with `ftyp` bytes means the source is fine.
- **Playback must go through the proxy.** The browser must never receive upstream CDN URLs or provider headers. Use `/api/playback/{id}` (opaque `proxy_url`), never the legacy `/api/stream/{id}` (disabled unless `ENABLE_LEGACY_STREAM=true`).
- **UI copy is Indonesian** (e.g. "Putar", "Jeda", "Pengaturan", "Mundur 10 detik"). Keep new player/UI strings in Indonesian to match.
- **Tailwind theme is custom** (`web/tailwind.config.js`): colors like `bg`, `surface`, `accent`, `textSecondary`, and shadows like `shadow-cinema` are defined there, not Tailwind defaults. Player-specific CSS (`.player-root:fullscreen`, `.player-skip-cue` keyframes, reduced-motion overrides) lives in `web/src/index.css`.
- **No shared state between packages.** The web app talks to the API only via `src/services/*` using `VITE_API_BASE_URL`; never hardcode backend URLs in components.
- Deployment: backend targets `main.py` (re-exports `api.py`'s `app`) on Vercel/Railway; `web/` is deployed separately (`web/vercel.json`). Neither uses a database, Redis, or workers — all caches are bounded in-memory per instance.

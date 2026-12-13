import asyncio
import base64
import functools
import gzip
import hashlib
import hmac
import ipaddress
import json
import logging
import os
import re
import secrets
import socket
import sys
import threading
import time
import uuid
import zlib
from collections import OrderedDict
from contextlib import asynccontextmanager
from typing import Any, Dict, List, Optional, Tuple
from urllib.parse import quote, urljoin, urlsplit

import httpx
from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.exceptions import RequestValidationError
from fastapi.responses import (
    FileResponse,
    HTMLResponse,
    JSONResponse,
    PlainTextResponse,
    Response,
    StreamingResponse,
)
from starlette.exceptions import HTTPException as StarletteHTTPException

try:
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
except ImportError:  # pragma: no cover - requirements.txt pins cryptography
    AESGCM = None  # type: ignore[assignment]

try:
    from curl_cffi import requests as cr
except ImportError:
    cr = None

load_dotenv()

if sys.stdout and hasattr(sys.stdout, "reconfigure"):
    try:
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass
if sys.stderr and hasattr(sys.stderr, "reconfigure"):
    try:
        sys.stderr.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

# ---------------------------------------------------------------------------
# Configuration (environment driven, validated at import time)
# ---------------------------------------------------------------------------
LOG_LEVEL = (os.getenv("LOG_LEVEL", "INFO").strip() or "INFO").upper()
logging.basicConfig(
    level=getattr(logging, LOG_LEVEL, logging.INFO),
    format="%(message)s",
)
logger = logging.getLogger("moviebox.api")
logger.setLevel(getattr(logging, LOG_LEVEL, logging.INFO))


def _env_required(name: str) -> str:
    value = os.getenv(name, "").strip()
    if not value:
        raise RuntimeError(
            f"{name} is not set. Copy .env.example to .env and fill it in, "
            "or configure the variable in your deployment platform."
        )
    return value


def _env_int(name: str, default: int, minimum: int = 0, maximum: int | None = None) -> int:
    raw = os.getenv(name, "").strip()
    if not raw:
        return default
    try:
        value = int(raw)
    except ValueError:
        logger.warning(json.dumps({"event": "config_invalid", "name": name, "fallback": default}))
        return default
    if value < minimum:
        value = minimum
    if maximum is not None and value > maximum:
        value = maximum
    return value


def _env_str(name: str, default: str = "") -> str:
    raw = os.getenv(name, "").strip()
    return raw or default


def _safe_int(value: Any, default: int = 0) -> int:
    """Parse an upstream field that may be a string, float or missing.

    Upstream metadata is untrusted: a non-numeric ``size`` used to raise
    ``ValueError`` and turn a whole stream list into a 502.
    """
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return default


def _env_bool(name: str, default: bool = False) -> bool:
    raw = os.getenv(name, "").strip().lower()
    if not raw:
        return default
    return raw in {"1", "true", "yes", "on"}


def _env_list(name: str, default: Tuple[str, ...] = ()) -> List[str]:
    raw = os.getenv(name, "").strip()
    if not raw:
        return list(default)
    items = [item.strip() for item in raw.split(",") if item.strip()]
    return items or list(default)


SECRET_KEY_DEFAULT_B64 = _env_required("MOVIEBOX_SECRET_KEY_B64")
SECRET_KEY_ALT_B64 = _env_required("MOVIEBOX_SECRET_KEY_ALT_B64")


_RAPIDAPI_KEY_NAME = re.compile(r"^RAPIDAPI_KEY(?:[_-](\d+))?$", re.IGNORECASE)


def _load_rapidapi_keys() -> List[str]:
    """Collect every RapidAPI key so a rate-limited key can fail over to the next.

    Accepted names (order does not matter): ``RAPIDAPI_KEY`` as the primary key,
    plus numbered variants such as ``RAPIDAPI_KEY-1``, ``RAPIDAPI_KEY_2`` or
    ``RAPIDAPI_KEY3``. Numbered keys are tried in ascending numeric order after
    the primary key. Duplicates are collapsed.
    """
    primary = os.getenv("RAPIDAPI_KEY", "").strip()
    numbered: Dict[int, str] = {}
    for name, value in os.environ.items():
        match = _RAPIDAPI_KEY_NAME.match(name.strip())
        if not match:
            continue
        candidate = (value or "").strip()
        if not candidate:
            continue
        if match.group(1) is None:
            primary = primary or candidate
        else:
            numbered[int(match.group(1))] = candidate

    ordered: List[str] = []
    seen = set()
    for candidate in ([primary] if primary else []) + [numbered[i] for i in sorted(numbered)]:
        if candidate and candidate not in seen:
            seen.add(candidate)
            ordered.append(candidate)
    if not ordered:
        raise RuntimeError(
            "RAPIDAPI_KEY is not set. Copy .env.example to .env and fill it in, "
            "or configure RAPIDAPI_KEY (optionally RAPIDAPI_KEY-1, RAPIDAPI_KEY-2, ...) "
            "in your deployment platform."
        )
    return ordered


RAPIDAPI_KEYS = _load_rapidapi_keys()
RAPIDAPI_KEY = RAPIDAPI_KEYS[0]
RAPIDAPI_KEY_COOLDOWN_MAX = _env_int("RAPIDAPI_KEY_COOLDOWN_MAX", 3600, 30, 86400)
RAPIDAPI_HOST = os.getenv("RAPIDAPI_HOST", "football-live-streaming-api.p.rapidapi.com").strip()
MODERN_USER_AGENT = "com.community.mbox.in/50020130 (Linux; U; Android 14; en_IN; Pixel 8; Build/UD1A.230803.041; Cronet/145.0.7582.0)"
WEB_USER_AGENT = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/154.0.0.0 Mobile Safari/537.36"
# Overrides so the UA/proxy can be tuned from the hosting dashboard without a
# redeploy of code. The upstream serves a region-filtered search index based on
# the egress IP, so UA alone usually changes nothing; keep the app UA by default.
UPSTREAM_UA = _env_str("MOVIEBOX_UPSTREAM_UA", MODERN_USER_AGENT)
WEB_UPSTREAM_UA = _env_str("MOVIEBOX_WEB_UA", WEB_USER_AGENT)
# Optional HTTP proxy for every MovieBox call (token bootstrap included), e.g.
# ``http://user:pass@host:port``. Useful when the host's egress IP is filtered.
UPSTREAM_PROXY = _env_str("MOVIEBOX_UPSTREAM_PROXY", "")
API_BASE = "https://h5-api.aoneroom.com/wefeed-h5api-bff"
NATIVE_API_BASE = "https://api3.aoneroom.com"
BOOTSTRAP_HOST = "https://apig.inmoviebox.com"
BOOTSTRAP_URL = f"{BOOTSTRAP_HOST}/wefeed-mobile-bff/tab/ranking-list?tabId=0&categoryType=4516404531735022304&page=1&perPage=1"

DEFAULT_WEB_DOMAINS = (
    "https://123moviesfree.club",
    "https://movie-box.co",
    "https://movieboxonline.net",
    "https://sflix.film",
    "https://h5-api.aoneroom.com",
    "https://netnaija.film",
    "https://movieboxhd.net",
)
WEB_DOMAINS = _env_list("MOVIEBOX_WEB_DOMAINS", DEFAULT_WEB_DOMAINS)

ENABLE_LEGACY_STREAM = _env_bool("ENABLE_LEGACY_STREAM", False)
MOVIEBOX_RESOLVE_TIMEOUT = _env_int("MOVIEBOX_RESOLVE_TIMEOUT", 12, 3, 25)
MOVIEBOX_MAX_CONCURRENCY = _env_int("MOVIEBOX_MAX_CONCURRENCY", 8, 2, 32)

CACHE_TTL_HOME = _env_int("CACHE_TTL_HOME", 60, 5, 3600)
CACHE_TTL_CATALOG = _env_int("CACHE_TTL_MOVIES", 300, 5, 3600)
CACHE_TTL_DETAIL = _env_int("CACHE_TTL_DETAIL", 600, 5, 86400)
CACHE_TTL_SEARCH = _env_int("CACHE_TTL_SEARCH", 120, 5, 3600)
CACHE_TTL_SUGGEST = _env_int("CACHE_TTL_SUGGEST", 300, 5, 3600)
CACHE_TTL_PLAYBACK = _env_int("CACHE_TTL_PLAYBACK", 120, 5, 900)
CACHE_TTL_PLAYBACK_EMPTY = _env_int("CACHE_TTL_PLAYBACK_EMPTY", 45, 5, 300)
CACHE_TTL_FOOTBALL_LIVE = _env_int("CACHE_TTL_FOOTBALL_LIVE", 15, 5, 60)
CACHE_TTL_FOOTBALL_UPCOMING = _env_int("CACHE_TTL_FOOTBALL_UPCOMING", 60, 5, 600)
CACHE_TTL_FOOTBALL_LEAGUES = _env_int("CACHE_TTL_FOOTBALL_LEAGUES", 3600, 60, 86400)
CACHE_TTL_FILTERS = _env_int("CACHE_TTL_FILTERS", 3600, 60, 86400)
CACHE_MAX_ENTRIES = _env_int("CACHE_MAX_ENTRIES", 500, 50, 5000)

STREAM_PROXY_TTL = _env_int("STREAM_PROXY_TTL", 6 * 60 * 60, 300, 86400)
STREAM_PROXY_MAX_ENTRIES = _env_int("STREAM_PROXY_MAX_ENTRIES", 5000, 100, 20000)
STREAM_PROXY_MAX_PER_TOKEN = _env_int("STREAM_PROXY_MAX_PER_TOKEN", 2, 1, 16)
PROXY_TOKEN_SECRET = os.getenv("PROXY_TOKEN_SECRET", "").strip()

ALLOWED_ORIGINS = _env_list("ALLOWED_ORIGINS", ())
RATE_LIMIT_ENABLED = _env_bool("RATE_LIMIT_ENABLED", True)
RATE_LIMIT_SEARCH = _env_int("RATE_LIMIT_SEARCH_PER_MIN", 120, 0, 100000)
RATE_LIMIT_SUGGEST = _env_int("RATE_LIMIT_SUGGEST_PER_MIN", 240, 0, 100000)
RATE_LIMIT_PLAYBACK = _env_int("RATE_LIMIT_PLAYBACK_PER_MIN", 120, 0, 100000)
RATE_LIMIT_PROXY = _env_int("RATE_LIMIT_PROXY_PER_MIN", 2400, 0, 100000)
TRUST_PROXY_HEADERS = _env_bool("TRUST_PROXY_HEADERS", False)


# Bounded thread pool for the synchronous, TLS-impersonating upstream client.
# Async handlers never block the event loop: they await this executor.
_upstream_pool: Optional[Any] = None
_upstream_semaphore: Optional[asyncio.Semaphore] = None


def _get_upstream_pool() -> Any:
    global _upstream_pool
    if _upstream_pool is None:
        from concurrent.futures import ThreadPoolExecutor

        _upstream_pool = ThreadPoolExecutor(
            max_workers=max(4, MOVIEBOX_MAX_CONCURRENCY),
            thread_name_prefix="moviebox-upstream",
        )
    return _upstream_pool


def _get_upstream_semaphore() -> asyncio.Semaphore:
    global _upstream_semaphore
    if _upstream_semaphore is None:
        _upstream_semaphore = asyncio.Semaphore(MOVIEBOX_MAX_CONCURRENCY)
    return _upstream_semaphore


async def _run_upstream(fn: Any, *args: Any, **kwargs: Any) -> Any:
    """Run a blocking upstream call off-loop with a process-wide concurrency cap."""
    loop = asyncio.get_running_loop()
    async with _get_upstream_semaphore():
        return await loop.run_in_executor(
            _get_upstream_pool(), functools.partial(fn, *args, **kwargs)
        )


# AnimeKita uses its own blocking client and its own pool: a slow anime upstream
# must never starve the MovieBox executor above.
ANIME_MAX_CONCURRENCY = _env_int("ANIME_MAX_CONCURRENCY", 4, 1, 16)
_anime_semaphore: Optional[asyncio.Semaphore] = None


def _get_anime_semaphore() -> asyncio.Semaphore:
    global _anime_semaphore
    if _anime_semaphore is None:
        _anime_semaphore = asyncio.Semaphore(ANIME_MAX_CONCURRENCY)
    return _anime_semaphore


async def _run_anime(fn: Any, *args: Any, **kwargs: Any) -> Any:
    """Run the blocking AnimeKita call in a worker thread, never on the loop."""
    async with _get_anime_semaphore():
        return await asyncio.to_thread(functools.partial(fn, *args, **kwargs))


def _shutdown_upstream_pool() -> None:
    global _upstream_pool
    if _upstream_pool is not None:
        _upstream_pool.shutdown(wait=False, cancel_futures=True)
        _upstream_pool = None


# asyncio primitives and pooled sockets belong to the loop that created them.
# Serverless runtimes may keep the imported module alive while giving every
# invocation a brand new event loop, so cached state from a previous loop has to
# be discarded before it is reused.
_active_loop: Optional[Any] = None


def _bind_loop() -> None:
    global _active_loop, _upstream_semaphore, _anime_semaphore
    try:
        loop = asyncio.get_running_loop()
    except RuntimeError:
        return
    if _active_loop is loop:
        return
    _active_loop = loop
    _upstream_semaphore = None
    _anime_semaphore = None
    for target in (response_cache, playback_resolver, stream_proxy):
        reset = getattr(target, "reset_loop_state", None)
        if reset is None:
            continue
        try:
            reset()
        except Exception:
            pass


@asynccontextmanager
async def lifespan(_app: FastAPI):
    logger.info(json.dumps({
        "event": "startup",
        "version": "2.7.0",
        "region": os.getenv("VERCEL_REGION", ""),
        "upstream_proxy": bool(UPSTREAM_PROXY),
        "upstream_ua_custom": UPSTREAM_UA != MODERN_USER_AGENT,
    }))
    yield
    try:
        await stream_proxy.close()
    except Exception:
        pass
    try:
        football_engine.close()
    except Exception:
        pass
    try:
        animekita_engine.close()
    except Exception:
        pass
    try:
        engine.close()
    except Exception:
        pass
    _shutdown_upstream_pool()
    logger.info(json.dumps({"event": "shutdown"}))


app = FastAPI(
    title="MovieBox 1080p API",
    description="REST API for MovieBox with 1080p Stream & Subtitle Extraction",
    version="2.7.0",
    lifespan=lifespan,
)

# ---------------------------------------------------------------------------
# CORS, HTTP cache policy, observability and in-memory helpers
# ---------------------------------------------------------------------------
app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS or ["*"],
    allow_methods=["GET", "HEAD", "OPTIONS"],
    allow_headers=[
        "Accept",
        "Accept-Encoding",
        "Content-Type",
        "If-None-Match",
        "If-Range",
        "Range",
        "X-Request-ID",
    ],
    expose_headers=[
        "Accept-Ranges",
        "Content-Length",
        "Content-Range",
        "Content-Type",
        "ETag",
        "Last-Modified",
        "Retry-After",
        "X-Cache",
        "X-Error-Code",
        "X-Request-ID",
    ],
    max_age=600,
    allow_credentials=False,
)


def _cache_control_for_path(path: str) -> Optional[str]:
    """HTTP cache policy per public data type.

    Only non-personal catalog data is cacheable. Playback, proxy, subtitle and
    embedded web app responses stay out of every cache.
    """
    if path.startswith("/api/") or path.startswith("/web"):
        return "no-store"
    if path == "/":
        return "public, max-age=300, s-maxage=300"
    if path == "/health":
        return "no-store"
    if path == "/home":
        return "public, max-age=60, s-maxage=60, stale-while-revalidate=240"
    if path in ("/movies", "/tv-series"):
        return "public, max-age=300, s-maxage=300, stale-while-revalidate=900"
    if path.startswith("/detail/") or path.startswith("/episodes/"):
        return "public, max-age=600, s-maxage=600, stale-while-revalidate=1800"
    if path.startswith("/search/suggest"):
        return "public, max-age=300, s-maxage=300, stale-while-revalidate=600"
    if path.startswith("/search"):
        return "public, max-age=120, s-maxage=120, stale-while-revalidate=300"
    if path == "/football/leagues":
        return "public, max-age=3600, s-maxage=3600, stale-while-revalidate=600"
    if path.startswith("/football/"):
        return "public, max-age=15, s-maxage=15, stale-while-revalidate=30"
    return None


def _error_code_for_status(status: int) -> str:
    if status == 429:
        return "RATE_LIMITED"
    if status == 408 or status == 504:
        return "UPSTREAM_TIMEOUT"
    if status == 404:
        return "NOT_FOUND"
    if status == 422:
        return "INVALID_INPUT"
    if status == 405:
        return "METHOD_NOT_ALLOWED"
    if status >= 500:
        return "UPSTREAM_ERROR"
    return "REQUEST_ERROR"


@app.exception_handler(StarletteHTTPException)
async def _http_exception_handler(request: Request, exc: StarletteHTTPException):
    headers = dict(exc.headers or {})
    code = headers.get("X-Error-Code") or _error_code_for_status(exc.status_code)
    headers.setdefault("X-Error-Code", code)
    return JSONResponse(
        status_code=exc.status_code,
        content={"detail": exc.detail, "code": code},
        headers=headers,
    )


@app.exception_handler(RequestValidationError)
async def _validation_exception_handler(request: Request, exc: RequestValidationError):
    return JSONResponse(
        status_code=422,
        content={"detail": exc.errors(), "code": "INVALID_INPUT"},
        headers={"X-Error-Code": "INVALID_INPUT"},
    )


@app.exception_handler(Exception)
async def _unhandled_exception_handler(request: Request, exc: Exception):
    logger.error(
        json.dumps(
            {
                "event": "unhandled_error",
                "path": request.url.path,
                "error": type(exc).__name__,
            }
        )
    )
    return JSONResponse(
        status_code=500,
        content={"detail": "Internal server error", "code": "INTERNAL_ERROR"},
        headers={"X-Error-Code": "INTERNAL_ERROR"},
    )


class _RateLimiter:
    """Per-instance, best-effort rate limiting. Not a distributed limiter."""

    def __init__(self) -> None:
        self._buckets: Dict[str, List[float]] = {}
        self._last_prune = 0.0

    def allow(self, key: str, limit: int, window: float = 60.0) -> Tuple[bool, int]:
        if not RATE_LIMIT_ENABLED or limit <= 0:
            return True, 0
        now = time.monotonic()
        bucket = [stamp for stamp in self._buckets.get(key, []) if stamp > now - window]
        if len(bucket) >= limit:
            retry_after = max(1, int(window - (now - bucket[0])) + 1)
            self._buckets[key] = bucket
            return False, retry_after
        bucket.append(now)
        self._buckets[key] = bucket
        if len(self._buckets) > 5000 and now - self._last_prune > 60:
            self._last_prune = now
            for bucket_key, stamps in list(self._buckets.items()):
                if not stamps or stamps[-1] <= now - window:
                    self._buckets.pop(bucket_key, None)
        return True, 0


_rate_limiter = _RateLimiter()


def _client_ip(request: Request) -> str:
    if TRUST_PROXY_HEADERS:
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            return forwarded.split(",", 1)[0].strip()
    return request.client.host if request.client else "unknown"


def _rate_limit_rule(request: Request) -> Optional[Tuple[str, int]]:
    path = request.url.path
    if path.startswith("/api/proxy/stream/"):
        token = path[len("/api/proxy/stream/"):].split("/", 1)[0]
        return f"proxy:{token}", RATE_LIMIT_PROXY
    if path.startswith("/api/playback/"):
        return f"playback:{_client_ip(request)}", RATE_LIMIT_PLAYBACK
    if path.startswith("/search/suggest"):
        return f"suggest:{_client_ip(request)}", RATE_LIMIT_SUGGEST
    if path.startswith("/search"):
        return f"search:{_client_ip(request)}", RATE_LIMIT_SEARCH
    return None


def _json_bytes(payload: Any) -> bytes:
    return json.dumps(payload, separators=(",", ":"), ensure_ascii=False, default=str).encode("utf-8")


def _etag_for(body: bytes) -> str:
    return '"' + hashlib.sha1(body).hexdigest() + '"'


class CacheEntry:
    __slots__ = ("body", "etag", "expires")

    def __init__(self, body: bytes, etag: str, expires: float) -> None:
        self.body = body
        self.etag = etag
        self.expires = expires


class ResponseCache:
    """Bounded TTL + LRU cache with per-key single-flight loading."""

    def __init__(self, max_entries: int) -> None:
        self.max_entries = max_entries
        self._entries: "OrderedDict[str, CacheEntry]" = OrderedDict()
        self._locks: Dict[str, asyncio.Lock] = {}
        self.hits = 0
        self.misses = 0

    def get(self, key: str) -> Optional[CacheEntry]:
        entry = self._entries.get(key)
        if not entry:
            return None
        if entry.expires <= time.monotonic():
            # Keep the stale entry around so football can serve stale-if-error.
            return None
        self._entries.move_to_end(key)
        return entry

    def get_stale(self, key: str, max_age: float = 3600.0) -> Optional[CacheEntry]:
        entry = self._entries.get(key)
        if not entry:
            return None
        if entry.expires + max_age <= time.monotonic():
            self._entries.pop(key, None)
            return None
        return entry

    def set(self, key: str, body: bytes, ttl: int) -> CacheEntry:
        entry = CacheEntry(body, _etag_for(body), time.monotonic() + ttl)
        self._entries[key] = entry
        self._entries.move_to_end(key)
        while len(self._entries) > self.max_entries:
            self._entries.popitem(last=False)
        return entry

    def _lock_for(self, key: str) -> asyncio.Lock:
        lock = self._locks.get(key)
        if lock is None:
            lock = asyncio.Lock()
            self._locks[key] = lock
            if len(self._locks) > self.max_entries * 2:
                for lock_key, candidate in list(self._locks.items()):
                    if not candidate.locked():
                        self._locks.pop(lock_key, None)
        return lock

    def reset_loop_state(self) -> None:
        """Drop locks bound to a previous event loop (serverless reuse)."""
        self._locks = {}

    async def get_or_load(self, key: str, ttl: int, loader: Any) -> Tuple[CacheEntry, bool]:
        entry = self.get(key)
        if entry is not None:
            self.hits += 1
            return entry, True
        lock = self._lock_for(key)
        async with lock:
            entry = self.get(key)
            if entry is not None:
                self.hits += 1
                return entry, True
            payload = await loader()
            body = payload if isinstance(payload, bytes) else _json_bytes(payload)
            self.misses += 1
            return self.set(key, body, ttl), False

    def stats(self) -> Dict[str, int]:
        total = self.hits + self.misses
        return {
            "entries": len(self._entries),
            "max_entries": self.max_entries,
            "hits": self.hits,
            "misses": self.misses,
            "hit_ratio": round(self.hits / total, 3) if total else 0,
        }


response_cache = ResponseCache(CACHE_MAX_ENTRIES)


def _cached_response(
    request: Request,
    entry: CacheEntry,
    cache_control: str,
    cache_status: str,
) -> Response:
    headers = {
        "Cache-Control": cache_control,
        "ETag": entry.etag,
        "Vary": "Accept-Encoding",
        "X-Cache": cache_status,
    }
    if request.headers.get("if-none-match") == entry.etag:
        return Response(status_code=304, headers=headers)

    body = entry.body
    accepts_gzip = "gzip" in request.headers.get("accept-encoding", "").lower()
    if accepts_gzip and len(body) >= 1024:
        compressed = gzip.compress(body, compresslevel=6, mtime=0)
        if len(compressed) < len(body):
            headers["Content-Encoding"] = "gzip"
            headers["Content-Length"] = str(len(compressed))
            return Response(content=compressed, media_type="application/json", headers=headers)
    if request.method == "HEAD":
        headers["Content-Length"] = str(len(body))
        return Response(content=b"", media_type="application/json", headers=headers)
    return Response(content=body, media_type="application/json", headers=headers)


async def _cached_json(
    request: Request,
    cache_key: str,
    ttl: int,
    loader: Any,
    cache_control: str,
) -> Response:
    entry, hit = await response_cache.get_or_load(cache_key, ttl, loader)
    return _cached_response(request, entry, cache_control, "HIT" if hit else "MISS")


def _html_response(request: Request, html: str, cache_control: str) -> Response:
    body = html.encode("utf-8")
    entry = CacheEntry(body, _etag_for(body), 0)
    response = _cached_response(request, entry, cache_control, "STATIC")
    if response.status_code != 304:
        response.headers["Content-Type"] = "text/html; charset=utf-8"
    return response


@app.middleware("http")
async def request_middleware(request: Request, call_next):
    started = time.perf_counter()
    request_id = request.headers.get("x-request-id") or uuid.uuid4().hex[:16]
    path = request.url.path
    _bind_loop()

    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        return JSONResponse(
            status_code=405,
            content={"detail": "Method Not Allowed", "code": "METHOD_NOT_ALLOWED"},
            headers={"Allow": "GET, HEAD, OPTIONS", "X-Request-ID": request_id},
        )

    rule = _rate_limit_rule(request)
    if rule is not None:
        allowed, retry_after = _rate_limiter.allow(rule[0], rule[1])
        if not allowed:
            return JSONResponse(
                status_code=429,
                content={"detail": "Terlalu banyak permintaan. Coba lagi nanti.", "code": "RATE_LIMITED"},
                headers={
                    "Retry-After": str(retry_after),
                    "X-Request-ID": request_id,
                    "X-Error-Code": "RATE_LIMITED",
                    "Cache-Control": "no-store",
                },
            )

    response = await call_next(request)
    response.headers.setdefault("X-Robots-Tag", "noindex, nofollow")
    if request.method in {"GET", "HEAD"} and response.status_code < 400:
        policy = _cache_control_for_path(path)
        if policy:
            response.headers.setdefault("Cache-Control", policy)
    response.headers.setdefault("X-Request-ID", request_id)
    duration_ms = round((time.perf_counter() - started) * 1000, 1)

    if path.startswith("/api/proxy/stream/"):
        logger.info(
            json.dumps(
                {
                    "event": "request",
                    "request_id": request_id,
                    "method": request.method,
                    "path": "/api/proxy/stream",
                    "status": response.status_code,
                    "duration_ms": duration_ms,
                }
            )
        )
    else:
        logger.info(
            json.dumps(
                {
                    "event": "request",
                    "request_id": request_id,
                    "method": request.method,
                    "path": path,
                    "query": str(request.url.query)[:200],
                    "status": response.status_code,
                    "duration_ms": duration_ms,
                    "cache": response.headers.get("X-Cache"),
                    "error": (response.headers.get("X-Error-Code") if response.status_code >= 400 else None),
                }
            )
        )
    return response


def _b64decode(s: str) -> bytes:
    s = s.replace("-", "+").replace("_", "/")
    s += "=" * (-len(s) % 4)
    return base64.b64decode(s)

def get_secret_bytes(use_alt_key: bool = False) -> bytes:
    outer = SECRET_KEY_ALT_B64 if use_alt_key else SECRET_KEY_DEFAULT_B64
    inner = _b64decode(outer).decode("utf-8")
    return _b64decode(inner)

def md5_hex(data: bytes) -> str:
    return hashlib.md5(data).hexdigest()

def generate_device_id() -> str:
    return secrets.token_hex(16)

def generate_x_client_token(timestamp: int) -> str:
    ts_str = str(timestamp)
    reversed_ts = ts_str[::-1].encode("utf-8")
    return f"{ts_str},{md5_hex(reversed_ts)}"

def generate_client_info(device_id: str) -> str:
    return json.dumps(
        {
            "package_name": "com.community.mbox.in",
            "version_name": "4.0.03.0920.03",
            "version_code": 50020130,
            "os": "android",
            "os_version": "14",
            "device_id": device_id,
            "install_store": "official",
            "gaid": "1b2212c1-dadf-43c3-a0c8-bd6ce48ae22d",
            "brand": "Google",
            "model": "Pixel 8",
            "system_language": "en",
            "net": "NETWORK_WIFI",
            "region": "IN",
            "timezone": "Asia/Calcutta",
            "sp_code": "",
        },
        separators=(",", ":"),
    )

def build_canonical_string(method: str, accept: str | None, content_type: str | None, url: str, body: str | None, timestamp: int) -> str:
    parsed = urlsplit(url)
    path = parsed.path or "/"
    if parsed.query:
        pairs = []
        for segment in parsed.query.split("&"):
            if not segment:
                continue
            pieces = segment.split("=", 1)
            pairs.append((pieces[0], pieces[1] if len(pieces) > 1 else ""))
        pairs.sort(key=lambda kv: kv[0])
        canonical_query = "&".join(f"{k}={v}" for k, v in pairs)
        canonical_url = f"{path}?{canonical_query}"
    else:
        canonical_url = path

    body_bytes = body.encode("utf-8") if body is not None else None
    if body_bytes:
        body_length = str(len(body_bytes))
        body_hash = md5_hex(body_bytes[:102400])
    else:
        body_length = ""
        body_hash = ""

    return "\n".join(
        [
            method.upper(),
            accept or "",
            content_type or "",
            body_length,
            str(timestamp),
            body_hash,
            canonical_url,
        ]
    )

def generate_x_tr_signature(method: str, accept: str | None, content_type: str | None, url: str, body: str | None, timestamp: int, use_alt_key: bool = False) -> str:
    canonical = build_canonical_string(method, accept, content_type, url, body, timestamp)
    key = get_secret_bytes(use_alt_key)
    digest = hmac.new(key, canonical.encode("utf-8"), hashlib.md5).digest()
    sig_b64 = base64.b64encode(digest).decode("ascii")
    return f"{timestamp}|2|{sig_b64}"

def build_auth_headers(method: str, url: str, body: str | None = None, token: str | None = None, device_id: str | None = None, use_alt_key: bool = False, content_type: str = "application/json", accept: str = "application/json") -> Dict[str, str]:
    ts = int(time.time() * 1000)
    dev_id = device_id or generate_device_id()
    headers = {
        "user-agent": UPSTREAM_UA,
        "accept": accept,
        "content-type": content_type,
        "connection": "keep-alive",
        "x-client-token": generate_x_client_token(ts),
        "x-tr-signature": generate_x_tr_signature(method, accept, content_type, url, body, ts, use_alt_key),
        "x-client-info": generate_client_info(dev_id),
        "x-client-status": "0",
    }
    if token:
        headers["authorization"] = f"Bearer {token}"
    return headers

def extract_policy_resource(sign_cookie: str | None) -> str | None:
    if not sign_cookie:
        return None
    m_edge = re.search(r"Edge-Cache-Cookie=urlprefix=([^:;\s]+)", sign_cookie)
    if m_edge:
        try:
            decoded = _b64decode(m_edge.group(1)).decode("utf-8").rstrip("/")
            return decoded + "/index.mpd"
        except Exception:
            pass
    m_cf = re.search(r"CloudFront-Policy=([^;]+)", sign_cookie)
    if m_cf:
        raw = m_cf.group(1)
        for t in ("cf", "std"):
            try:
                b = raw.replace("-", "+").replace("_", "=") if t == "cf" else raw
                b += "=" * (-len(b) % 4)
                data = json.loads(base64.b64decode(b).decode("utf-8"))
                for s in data.get("Statement", []):
                    res = s.get("Resource")
                    if res:
                        return res.rstrip("*").rstrip("/") + "/index.mpd"
            except Exception:
                pass
    return None

def _build_http_session() -> Any:
    """Create the blocking upstream session, honouring the optional proxy.

    MovieBox answers with a region/content-filtered index for some egress IPs
    (for example cloud regions), so a proxy can be configured without touching
    code. The proxy applies to token bootstrap as well, which keeps the whole
    request chain on one IP and one region.
    """
    proxy = UPSTREAM_PROXY or None
    if cr:
        kwargs: Dict[str, Any] = {"impersonate": "chrome120"}
        if proxy:
            kwargs["proxies"] = {"http": proxy, "https": proxy}
        try:
            return cr.Session(**kwargs)
        except TypeError:
            logger.warning(json.dumps({"event": "upstream_proxy_unsupported", "client": "curl_cffi"}))
            return cr.Session(impersonate="chrome120")
    client_kwargs: Dict[str, Any] = {"timeout": 25, "follow_redirects": True}
    if proxy:
        client_kwargs["proxy"] = proxy
    try:
        return httpx.Client(**client_kwargs)
    except TypeError:
        client_kwargs.pop("proxy", None)
        client_kwargs["proxies"] = proxy
        return httpx.Client(**client_kwargs)


class MovieBoxEngine:
    _instance = None

    def __init__(self):
        self.device_id = generate_device_id()
        self.bearer_token: Optional[str] = None
        self._token_expires_at = 0.0
        self._token_lock = threading.Lock()
        self._local = threading.local()
        self._sessions: List[Any] = []
        self._sessions_lock = threading.Lock()
        self._domain_cooldown: Dict[str, float] = {}
        self._detail_path_cache: Dict[str, Tuple[float, str]] = {}

    @classmethod
    def get_instance(cls) -> "MovieBoxEngine":
        if cls._instance is None:
            cls._instance = MovieBoxEngine()
        return cls._instance

    @property
    def session(self):
        """One session per worker thread.

        ``curl_cffi`` sessions are not guaranteed to be thread safe, and the
        blocking client is only ever touched inside the bounded executor.
        """
        session = getattr(self._local, "session", None)
        if session is None:
            session = _build_http_session()
            self._local.session = session
            with self._sessions_lock:
                self._sessions.append(session)
        return session

    def close(self) -> None:
        with self._sessions_lock:
            sessions, self._sessions = self._sessions, []
        for session in sessions:
            try:
                session.close()
            except Exception:
                pass

    @staticmethod
    def _jwt_expiry(token: str) -> float:
        try:
            payload = token.split(".")[1]
            payload += "=" * (-len(payload) % 4)
            data = json.loads(base64.urlsafe_b64decode(payload).decode("utf-8"))
            expires = data.get("exp")
            return float(expires) if expires else 0.0
        except Exception:
            return 0.0

    def _token_is_valid(self) -> bool:
        if not self.bearer_token:
            return False
        if self._token_expires_at and time.time() >= self._token_expires_at - 60:
            return False
        return True

    def bootstrap_token(self, force: bool = False, stale_token: Optional[str] = None) -> str:
        """Single-flight token refresh with proactive expiry handling."""
        if not force and self._token_is_valid():
            return self.bearer_token  # type: ignore[return-value]
        with self._token_lock:
            # Another request may already have refreshed the token while this
            # one was waiting for the lock.
            if stale_token and self.bearer_token and self.bearer_token != stale_token:
                return self.bearer_token
            if not force and self._token_is_valid():
                return self.bearer_token  # type: ignore[return-value]
            if force and self._token_is_valid() and stale_token is None:
                return self.bearer_token  # type: ignore[return-value]
            headers = build_auth_headers("GET", BOOTSTRAP_URL, device_id=self.device_id)
            try:
                resp = self.session.get(BOOTSTRAP_URL, headers=headers, timeout=20)
            except Exception as exc:
                raise HTTPException(
                    status_code=504,
                    detail="Gagal menghubungi server autentikasi MovieBox.",
                    headers={"X-Error-Code": "UPSTREAM_TIMEOUT"},
                ) from exc
            x_user = resp.headers.get("x-user")
            if not x_user:
                raise HTTPException(
                    status_code=502,
                    detail="Failed to bootstrap MovieBox token",
                    headers={"X-Error-Code": "UPSTREAM_ERROR"},
                )
            token_data = json.loads(x_user)
            token = token_data.get("token")
            if not token:
                raise HTTPException(
                    status_code=502,
                    detail="Empty token in upstream header",
                    headers={"X-Error-Code": "UPSTREAM_ERROR"},
                )
            self.bearer_token = token
            self._token_expires_at = self._jwt_expiry(token) or (time.time() + 50 * 60)
            return token

    def api_request(
        self,
        method: str,
        path_or_url: str,
        body_dict: Optional[Dict[str, Any]] = None,
        use_token: bool = True,
        retry_auth: bool = True,
        timeout: Optional[float] = None,
    ) -> Dict[str, Any]:
        if path_or_url.startswith("http://") or path_or_url.startswith("https://"):
            full_url = path_or_url
        else:
            full_url = f"{NATIVE_API_BASE}{path_or_url}"
        token = self.bootstrap_token() if use_token else None
        body_str = json.dumps(body_dict, separators=(",", ":")) if body_dict is not None else None
        headers = build_auth_headers(
            method=method,
            url=full_url,
            body=body_str,
            token=token,
            device_id=self.device_id,
        )
        data_bytes = body_str.encode("utf-8") if body_str is not None else None
        request_timeout = timeout if timeout is not None else 25
        try:
            if method.upper() == "POST":
                resp = self.session.post(full_url, headers=headers, data=data_bytes, timeout=request_timeout)
            else:
                resp = self.session.get(full_url, headers=headers, timeout=request_timeout)
        except Exception as exc:
            raise HTTPException(
                status_code=504,
                detail="Upstream MovieBox tidak merespons tepat waktu.",
                headers={"X-Error-Code": "UPSTREAM_TIMEOUT"},
            ) from exc
        if resp.status_code in (401, 441) and retry_auth:
            self.bootstrap_token(force=True, stale_token=token)
            return self.api_request(
                method,
                path_or_url,
                body_dict,
                use_token,
                retry_auth=False,
                timeout=timeout,
            )
        if resp.status_code == 429:
            retry_after = resp.headers.get("retry-after") or "30"
            raise HTTPException(
                status_code=503,
                detail="MovieBox membatasi permintaan. Coba lagi nanti.",
                headers={"X-Error-Code": "RATE_LIMITED", "Retry-After": retry_after},
            )
        if resp.status_code != 200:
            raise HTTPException(
                status_code=502,
                detail=f"API returned HTTP {resp.status_code}",
                headers={"X-Error-Code": "UPSTREAM_ERROR"},
            )
        try:
            return resp.json()
        except ValueError as exc:
            raise HTTPException(
                status_code=502,
                detail="Upstream MovieBox mengembalikan JSON tidak valid.",
                headers={"X-Error-Code": "UPSTREAM_ERROR"},
            ) from exc

    def search_page(self, query: str, page: int = 1, per_page: int = 20) -> Dict[str, Any]:
        # Upstream rejects perPage values above 20 with HTTP 400, so clamp here
        # instead of surfacing a 502 for a perfectly reasonable request.
        safe_page = max(1, int(page or 1))
        safe_per_page = max(1, min(int(per_page or 20), 20))
        payload = {"keyword": query, "page": safe_page, "perPage": safe_per_page}
        url = "/wefeed-mobile-bff/subject-api/search"
        data = self.api_request("POST", url, body_dict=payload).get("data", {})
        raw_items = data.get("items", []) or data.get("list", [])
        results = []
        for item in raw_items:
            sub = item.get("subject", item)
            results.append({
                "subject_id": str(sub.get("subjectId")),
                "title": sub.get("title"),
                "type": "Movie" if sub.get("subjectType") == 1 else "Series",
                "subject_type": sub.get("subjectType"),
                "release_date": sub.get("releaseDate"),
                "imdb_rating": sub.get("imdbRatingValue"),
                "genre": sub.get("genre"),
                "cover": sub.get("cover", {}).get("url") if isinstance(sub.get("cover"), dict) else None,
                "detail_path": sub.get("detailPath"),
                "language": sub.get("language")
            })
        pager = data.get("pager") if isinstance(data.get("pager"), dict) else {}
        # Upstream sometimes returns a short page in the middle of the result set,
        # so only trust pager.hasMore; totalCount is too erratic to use. Fall back
        # to the page-length heuristic when the pager is missing.
        if pager and "hasMore" in pager:
            has_more = bool(pager.get("hasMore"))
        else:
            has_more = len(results) >= safe_per_page
        if not results:
            has_more = False
        return {
            "page": safe_page,
            "per_page": safe_per_page,
            "has_more": has_more,
            "results": results,
        }

    def search(self, query: str, page: int = 1, per_page: int = 20) -> List[Dict[str, Any]]:
        return self.search_page(query, page=page, per_page=per_page)["results"]

    def get_details(self, subject_id: str) -> Dict[str, Any]:
        url = f"/wefeed-mobile-bff/subject-api/get?subjectId={subject_id}"
        data = self.api_request("GET", url).get("data", {})
        detail_url_str = data.get("detailUrl", "")
        detail_path = detail_url_str.split("/")[-1] if "/" in detail_url_str else detail_url_str
        return {
            "subject_id": str(data.get("subjectId")),
            "title": data.get("title"),
            "subject_type": data.get("subjectType"),
            "type": "Movie" if data.get("subjectType") == 1 else "Series",
            "description": data.get("description"),
            "release_date": data.get("releaseDate"),
            "duration": data.get("duration"),
            "imdb_rating": data.get("imdbRatingValue"),
            "genre": data.get("genre"),
            "country": data.get("countryName"),
            "language": data.get("language"),
            "cover": data.get("cover", {}).get("url") if isinstance(data.get("cover"), dict) else None,
            "detail_path": detail_path,
            "dubs": [
                {
                    "subject_id": str(d.get("subjectId")),
                    "lang_name": d.get("lanName"),
                    "language": d.get("language"),
                }
                for d in data.get("dubs", [])
                if isinstance(d, dict)
            ]
        }

    def get_episodes(self, subject_id: str) -> List[Dict[str, Any]]:
        url = f"/wefeed-mobile-bff/subject-api/season-info?subjectId={subject_id}"
        res = self.api_request("GET", url)
        seasons = res.get("data", {}).get("seasons", [])
        season_list = []
        for s in seasons:
            season_list.append({
                "season": s.get("se", 1),
                "episode_count": s.get("maxEp", 1),
                "resolutions": s.get("resolutions", [])
            })
        return season_list

    @staticmethod
    def _quality_value(res_str: str) -> int:
        for value in (2160, 1440, 1080, 720, 480, 360, 240):
            if str(value) in res_str:
                return value
        return 0

    def _normalize_web_data(
        self,
        data: Dict[str, Any],
        domain: str,
        seen_urls: set,
    ) -> List[Dict[str, Any]]:
        streams: List[Dict[str, Any]] = []
        raw_streams = data.get("streams", []) if isinstance(data, dict) else []
        dash_items = data.get("dash", []) if isinstance(data, dict) else []

        for st in raw_streams or []:
            if not isinstance(st, dict):
                continue
            url = st.get("url")
            if not url or url in seen_urls:
                continue
            seen_urls.add(url)
            res_str = str(st.get("resolutions", "unknown"))
            quality_val = self._quality_value(res_str)
            size_bytes = _safe_int(st.get("size"))
            streams.append({
                "source": f"Web CDN ({domain})",
                "format": st.get("format", "MP4"),
                "quality": f"{quality_val}p" if quality_val else res_str,
                "quality_value": quality_val,
                "resolution_tag": res_str,
                "url": url,
                "size_mb": round(size_bytes / (1024 * 1024), 1) if size_bytes else 0,
                "codec": st.get("codecName"),
                "duration_sec": st.get("duration"),
                "headers": {
                    "User-Agent": "Mozilla/5.0",
                    "Referer": f"{domain}/",
                    "Origin": domain,
                },
            })

        for dash in dash_items or []:
            if not isinstance(dash, dict):
                continue
            url = dash.get("url")
            cookie = dash.get("signCookie")
            extracted_mpd = extract_policy_resource(cookie) if cookie else None
            final_url = extracted_mpd or url
            if not final_url or final_url in seen_urls:
                continue
            seen_urls.add(final_url)
            res_tag = str(dash.get("resolutions", "adaptive"))
            streams.append({
                "source": f"Web DASH ({domain})",
                "format": "DASH",
                "quality": "1080p (Adaptive)" if "1080" in res_tag else "Adaptive",
                "quality_value": 1080 if "1080" in res_tag else 999,
                "resolution_tag": res_tag,
                "url": final_url,
                "size_mb": 0,
                "codec": "hevc/h264",
                "duration_sec": None,
                "cookie": cookie,
                "headers": {
                    "User-Agent": "Mozilla/5.0",
                    "Referer": f"{domain}/",
                    "Origin": domain,
                },
            })
        return streams

    def _normalize_native_data(self, data: Dict[str, Any], seen_urls: set) -> List[Dict[str, Any]]:
        streams: List[Dict[str, Any]] = []
        for st in (data.get("streams", []) if isinstance(data, dict) else []) or []:
            if not isinstance(st, dict):
                continue
            raw_url = st.get("url")
            if not raw_url or "b164fbfb4347792950bdfbfb563d39d9" in raw_url:
                continue
            cookie = st.get("signCookie")
            policy_url = extract_policy_resource(cookie) if cookie else None
            final_url = policy_url or raw_url
            if final_url in seen_urls:
                continue
            seen_urls.add(final_url)
            res_str = str(st.get("resolutions", ""))
            quality_val = self._quality_value(res_str)
            size_bytes = _safe_int(st.get("size"))
            streams.append({
                "source": "Mobile Native CDN",
                "format": "DASH" if (policy_url or ".mpd" in final_url) else st.get("format", "MP4"),
                "quality": f"{quality_val}p" if quality_val else (res_str or "Default"),
                "quality_value": quality_val,
                "resolution_tag": res_str,
                "url": final_url,
                "size_mb": round(size_bytes / (1024 * 1024), 1) if size_bytes else 0,
                "codec": st.get("codecName"),
                "duration_sec": st.get("duration"),
                "headers": {
                    "User-Agent": UPSTREAM_UA,
                    "Referer": "https://api3.aoneroom.com/",
                },
            })
        return streams

    def _fetch_web_play(
        self,
        domain: str,
        subject_id: str,
        season: int,
        episode: int,
        detail_path: str,
        token: str,
    ) -> Tuple[str, Optional[Dict[str, Any]], Optional[str]]:
        play_url = (
            f"{domain}/wefeed-h5api-bff/subject/play?"
            f"subjectId={subject_id}&se={season}&ep={episode}&detailPath={quote(detail_path, safe='')}&"
            f"streamSignType=1&supportCodecs%5Bhevc%5D=1&supportCodecs%5Bh264%5D=1"
        )
        referer = f"{domain}/movies/{quote(detail_path, safe='')}?id={subject_id}&type=/movie/detail&detailSe=&detailEp=&lang=en"
        headers = {
            "User-Agent": WEB_UPSTREAM_UA,
            "Referer": referer,
            "Accept": "application/json",
            "x-client-info": '{"timezone":"Asia/Calcutta"}',
            "x-request-lang": "en",
            "x-vip-restrict": "0",
            "x-no-high-risk-restrict": "0",
            "x-source": "moviebox",
            "Authorization": f"Bearer {token}",
        }
        try:
            resp = self.session.get(
                play_url,
                headers=headers,
                timeout=min(8, max(3, MOVIEBOX_RESOLVE_TIMEOUT - 2)),
            )
        except Exception as exc:
            return domain, None, type(exc).__name__
        if resp.status_code != 200:
            return domain, None, f"HTTP {resp.status_code}"
        try:
            data = resp.json().get("data", {})
        except ValueError:
            return domain, None, "INVALID_JSON"
        if not isinstance(data, dict):
            return domain, None, "INVALID_PAYLOAD"
        return domain, data, None

    def _native_streams_sync(
        self,
        subject_id: str,
        season: int,
        episode: int,
        timeout: float,
    ) -> Optional[Dict[str, Any]]:
        native_url = f"/wefeed-mobile-bff/subject-api/play-info?subjectId={subject_id}&se={season}&ep={episode}"
        return self.api_request("GET", native_url, timeout=max(2.0, timeout)).get("data", {})

    async def _detail_path_for(self, subject_id: str) -> str:
        now = time.monotonic()
        cached = self._detail_path_cache.get(subject_id)
        if cached and cached[0] > now:
            return cached[1]
        details = await _run_upstream(self.get_details, subject_id)
        path = str(details.get("detail_path") or "")
        if len(self._detail_path_cache) > 500:
            self._detail_path_cache.clear()
        self._detail_path_cache[subject_id] = (now + 3600, path)
        return path

    async def resolve_streams(
        self,
        subject_id: str,
        season: int = 0,
        episode: int = 0,
        detail_path: Optional[str] = None,
    ) -> Tuple[List[Dict[str, Any]], str]:
        """Resolve sources with a bounded, parallel, first-success-wins race.

        Returns ``(streams, status)`` where status is one of ``ok``, ``empty``,
        ``timeout`` or ``upstream_error``.
        """
        deadline = time.monotonic() + MOVIEBOX_RESOLVE_TIMEOUT
        token = await _run_upstream(self.bootstrap_token)

        if not detail_path:
            remaining = deadline - time.monotonic()
            if remaining > 1:
                try:
                    detail_path = await asyncio.wait_for(
                        self._detail_path_for(subject_id),
                        timeout=max(1, remaining - 1),
                    )
                except Exception:
                    detail_path = ""
        detail_path = detail_path or ""

        now = time.monotonic()
        domains = sorted(
            WEB_DOMAINS,
            key=lambda domain: 1 if self._domain_cooldown.get(domain, 0) > now else 0,
        )
        streams: List[Dict[str, Any]] = []
        seen_urls: set = set()
        pending = {
            asyncio.create_task(
                _run_upstream(
                    self._fetch_web_play,
                    domain,
                    subject_id,
                    season,
                    episode,
                    detail_path,
                    token,
                )
            )
            for domain in domains
        }
        web_success = False
        timed_out = False
        failures: Dict[str, str] = {}
        used_domain: Optional[str] = None

        while pending:
            remaining = deadline - time.monotonic()
            if remaining <= 0.05:
                timed_out = True
                break
            done, pending = await asyncio.wait(
                pending,
                timeout=remaining,
                return_when=asyncio.FIRST_COMPLETED,
            )
            if not done:
                timed_out = True
                break
            for task in done:
                try:
                    domain, data, error = task.result()
                except asyncio.CancelledError:
                    continue
                except Exception as exc:
                    failures["unknown"] = type(exc).__name__
                    continue
                if error or data is None:
                    failures[domain] = error or "EMPTY_RESPONSE"
                    if error and error != "EMPTY_RESPONSE":
                        self._domain_cooldown[domain] = time.monotonic() + 120
                    continue
                normalized = self._normalize_web_data(data, domain, seen_urls)
                if normalized:
                    streams.extend(normalized)
                    web_success = True
                    used_domain = domain
                    break
            if web_success:
                break

        if pending:
            for task in pending:
                task.cancel()
            await asyncio.gather(*pending, return_exceptions=True)

        has_direct = any(
            _classify_stream_url(str(stream.get("url") or ""), stream.get("format")) in {"video", "hls"}
            for stream in streams
        )

        status = "ok" if streams else "empty"
        if not web_success or not has_direct:
            remaining = deadline - time.monotonic()
            if remaining > 0.5:
                try:
                    native_data = await asyncio.wait_for(
                        _run_upstream(
                            self._native_streams_sync,
                            subject_id,
                            season,
                            episode,
                            min(remaining, 10),
                        ),
                        timeout=remaining,
                    )
                    native_streams = self._normalize_native_data(native_data or {}, seen_urls)
                    if native_streams:
                        streams.extend(native_streams)
                        status = "ok"
                except asyncio.TimeoutError:
                    timed_out = True
                except HTTPException as exc:
                    if not streams:
                        status = "timeout" if exc.status_code in (504, 408) else "upstream_error"
                    logger.warning(
                        json.dumps(
                            {
                                "event": "native_play_info_failed",
                                "subject_id": subject_id,
                                "status": exc.status_code,
                            }
                        )
                    )
                except Exception as exc:
                    if not streams:
                        status = "upstream_error"
                    logger.warning(
                        json.dumps(
                            {
                                "event": "native_play_info_error",
                                "subject_id": subject_id,
                                "error": type(exc).__name__,
                            }
                        )
                    )

        if streams:
            status = "ok"
        elif timed_out:
            status = "timeout"

        streams.sort(key=lambda item: item["quality_value"], reverse=True)
        logger.info(
            json.dumps(
                {
                    "event": "playback_resolve",
                    "subject_id": subject_id,
                    "season": season,
                    "episode": episode,
                    "status": status,
                    "streams": len(streams),
                    "web_success": web_success,
                    "domain": used_domain,
                    "failures": list(failures.values())[:5],
                }
            )
        )
        return streams, status

    def get_subtitles(self, subject_id: str, stream_id: Optional[str] = None, season: int = 0, episode: int = 0) -> List[Dict[str, Any]]:
        subs: List[Dict[str, Any]] = []
        seen_urls = set()

        if not stream_id:
            try:
                native_url = f"/wefeed-mobile-bff/subject-api/play-info?subjectId={subject_id}&se={season}&ep={episode}"
                raw_streams = self.api_request("GET", native_url).get("data", {}).get("streams", [])
                if raw_streams and raw_streams[0].get("id"):
                    stream_id = str(raw_streams[0]["id"])
            except Exception:
                pass

        def _add_sub(item: Dict[str, Any]):
            u = item.get("url")
            if u and u not in seen_urls:
                seen_urls.add(u)
                subs.append({
                    "id": str(item.get("id", "")),
                    "language": item.get("lanName") or item.get("language") or "English",
                    "code": item.get("lan", ""),
                    "url": u,
                    "size": item.get("size")
                })

        if stream_id:
            try:
                url = f"/wefeed-mobile-bff/subject-api/get-stream-captions?subjectId={subject_id}&streamId={stream_id}"
                data = self.api_request("GET", url).get("data", {})
                captions = data if isinstance(data, list) else data.get("extCaptions") or data.get("captions") or []
                for s in captions:
                    if isinstance(s, dict):
                        _add_sub(s)
            except Exception:
                pass

        try:
            res_id = stream_id or "0"
            url = f"/wefeed-mobile-bff/subject-api/get-ext-captions?subjectId={subject_id}&resourceId={res_id}&episode={episode}"
            data = self.api_request("GET", url).get("data", {})
            ext = data if isinstance(data, list) else data.get("extCaptions") or data.get("captions") or []
            for s in ext:
                if isinstance(s, dict):
                    _add_sub(s)
        except Exception:
            pass

        return subs

engine = MovieBoxEngine.get_instance()

class FootballEngine:
    _instance = None

    def __init__(self):
        self.api_host = RAPIDAPI_HOST
        self.base_url = f"https://{self.api_host}"
        # The key is attached per request (not on the shared client headers) so a
        # rate-limited key can fail over to the next one without rebuilding clients.
        self.client = httpx.Client(
            timeout=httpx.Timeout(connect=10.0, read=20.0, write=10.0, pool=10.0),
            follow_redirects=True,
            headers={"X-RapidAPI-Host": self.api_host},
        )
        self._keys: Tuple[str, ...] = tuple(RAPIDAPI_KEYS)
        self._key_index = 0
        self._key_cooldown: Dict[int, float] = {}
        self._key_lock = threading.Lock()
        self._failures: Dict[str, List[float]] = {}
        self._open_until: Dict[str, float] = {}
        self._cooldown_until: Dict[str, float] = {}

    def _key_candidates(self, now: float) -> List[int]:
        """Return key indices to try, starting at the last working key.

        Keys that are cooling down (429/401/403) are skipped. When every key is
        cooling down an empty list is returned so no useless upstream call is made.
        """
        with self._key_lock:
            total = len(self._keys)
            start = self._key_index % total
            ordered = [(start + offset) % total for offset in range(total)]
            return [index for index in ordered if self._key_cooldown.get(index, 0) <= now]

    def _cool_key(self, index: int, seconds: int) -> None:
        with self._key_lock:
            self._key_cooldown[index] = time.monotonic() + max(1, seconds)
            if index == self._key_index:
                self._key_index = (index + 1) % len(self._keys)

    def _activate_key(self, index: int) -> None:
        with self._key_lock:
            self._key_index = index
            self._key_cooldown.pop(index, None)

    def _next_key_available_in(self, now: float) -> int:
        with self._key_lock:
            waits = [until - now for until in self._key_cooldown.values() if until > now]
        return max(1, int(min(waits))) if waits else 0

    def key_status(self) -> Dict[str, Any]:
        """Secret-free view of the key pool for /health."""
        now = time.monotonic()
        with self._key_lock:
            cooling = sum(1 for until in self._key_cooldown.values() if until > now)
            active = (self._key_index % len(self._keys)) + 1 if self._keys else 0
        return {"total": len(self._keys), "active": active, "cooling": cooling}

    @classmethod
    def get_instance(cls) -> "FootballEngine":
        if cls._instance is None:
            cls._instance = FootballEngine()
        return cls._instance

    def close(self) -> None:
        try:
            self.client.close()
        except Exception:
            pass

    @staticmethod
    def _retry_after_seconds(value: Optional[str], default: int = 30) -> int:
        if not value:
            return default
        try:
            return max(1, min(300, int(float(value))))
        except (TypeError, ValueError):
            return default

    def _record_failure(self, key: str) -> None:
        now = time.monotonic()
        recent = [stamp for stamp in self._failures.get(key, []) if stamp > now - 60]
        recent.append(now)
        self._failures[key] = recent
        if len(recent) >= 3:
            self._open_until[key] = now + 60
            logger.warning(json.dumps({"event": "football_circuit_open", "endpoint": key}))

    def _request(self, path: str, params: Dict[str, Any]) -> Dict[str, Any]:
        now = time.monotonic()
        open_until = self._open_until.get(path, 0)
        if open_until > now:
            raise HTTPException(
                status_code=503,
                detail="Football API sedang tidak tersedia. Coba lagi nanti.",
                headers={
                    "X-Error-Code": "UPSTREAM_ERROR",
                    "Retry-After": str(max(1, int(open_until - now))),
                },
            )
        cooldown = self._cooldown_until.get(path, 0)
        if cooldown > now:
            raise HTTPException(
                status_code=429,
                detail="Football API rate limit reached",
                headers={
                    "X-Error-Code": "RATE_LIMITED",
                    "Retry-After": str(max(1, int(cooldown - now))),
                },
            )
        candidates = self._key_candidates(now)
        if not candidates:
            raise HTTPException(
                status_code=429,
                detail="Football API rate limit reached",
                headers={
                    "X-Error-Code": "RATE_LIMITED",
                    "Retry-After": str(self._next_key_available_in(now)),
                },
            )

        last_retry_after = 30
        for index in candidates:
            try:
                resp = self.client.get(
                    f"{self.base_url}{path}",
                    params=params,
                    headers={"X-RapidAPI-Key": self._keys[index]},
                )
            except Exception as exc:
                self._record_failure(path)
                raise HTTPException(
                    status_code=504,
                    detail="Football API request failed",
                    headers={"X-Error-Code": "UPSTREAM_TIMEOUT"},
                ) from exc

            if resp.status_code in {401, 403}:
                # Invalid or unsubscribed key: park this slot and use the next key.
                self._cool_key(index, RAPIDAPI_KEY_COOLDOWN_MAX)
                logger.warning(
                    json.dumps(
                        {
                            "event": "football_key_unusable",
                            "key_slot": index + 1,
                            "status": resp.status_code,
                        }
                    )
                )
                continue

            if resp.status_code == 429:
                last_retry_after = self._retry_after_seconds(
                    resp.headers.get("retry-after") or resp.headers.get("x-ratelimit-reset")
                )
                self._cool_key(index, min(max(last_retry_after, 30), RAPIDAPI_KEY_COOLDOWN_MAX))
                logger.warning(
                    json.dumps(
                        {
                            "event": "football_key_limited",
                            "key_slot": index + 1,
                            "retry_after": last_retry_after,
                        }
                    )
                )
                continue

            if resp.status_code != 200:
                self._record_failure(path)
                raise HTTPException(
                    status_code=502,
                    detail=f"Football API returned HTTP {resp.status_code}",
                    headers={"X-Error-Code": "UPSTREAM_ERROR"},
                )

            try:
                data = resp.json()
            except ValueError as exc:
                self._record_failure(path)
                raise HTTPException(
                    status_code=502,
                    detail="Football API returned invalid JSON",
                    headers={"X-Error-Code": "UPSTREAM_ERROR"},
                ) from exc

            self._activate_key(index)
            self._failures.pop(path, None)
            self._cooldown_until.pop(path, None)
            return data

        # Every configured key is rate limited: remember the cooldown so the next
        # request fails fast instead of hammering upstream.
        self._cooldown_until[path] = now + min(last_retry_after, 60)
        raise HTTPException(
            status_code=429,
            detail="Football API rate limit reached",
            headers={"X-Error-Code": "RATE_LIMITED", "Retry-After": str(last_retry_after)},
        )

    @staticmethod
    def _normalize_match(match: Dict[str, Any]) -> Dict[str, Any]:
        servers = match.get("servers") or []
        streams = []
        for idx, server in enumerate(servers, start=1):
            if isinstance(server, dict):
                url = server.get("url") or server.get("stream_url")
                if not url:
                    continue
                name = server.get("name") or f"Server {idx}"
                stream_type = server.get("type")
                headers = server.get("header") or {}
            elif isinstance(server, str):
                url = server
                name = f"Server {idx}"
                stream_type = None
                headers = {}
            else:
                continue

            kind = _classify_stream_url(url, stream_type)
            if kind not in {"hls", "video"} or str(stream_type or "").lower() == "drm":
                # Page/DASH/DRM sources stay private: only proxied playable
                # streams are exposed so raw provider URLs never reach clients.
                continue
            try:
                token = stream_proxy.create_source(
                    url,
                    headers,
                    kind=kind,
                    allowed_suffixes=(),
                    reuse=True,
                )
            except ValueError:
                continue
            streams.append(
                {
                    "name": name,
                    "type": stream_type,
                    "proxy_url": stream_proxy.proxy_path(token, kind, url),
                }
            )
        # Never echo the upstream "servers" array back: it carries raw
        # provider URLs and request headers meant for the backend only.
        payload = {key: value for key, value in match.items() if key != "servers"}
        return {**payload, "streams": streams}

    def get_matches(self, page: int = 1, status: Optional[str] = None, date: Optional[str] = None, direct: bool = False) -> Dict[str, Any]:
        params: Dict[str, Any] = {"page": page}
        if status:
            params["status"] = status
        if date:
            params["date"] = date
        if direct:
            params["type"] = "direct"
        data = self._request("/matches", params)
        matches = data.get("matches") or []
        return {
            "matches": [self._normalize_match(m) for m in matches if isinstance(m, dict)],
            "pagination": data.get("pagination") or {},
        }

    def get_leagues(self, page: int = 1) -> Dict[str, Any]:
        data = self._request("/leagues", {"page": page})
        return {
            "leagues": data.get("leagues") or [],
            "pagination": data.get("pagination") or {},
        }

football_engine = FootballEngine.get_instance()

# ---------------------------------------------------------------------------
# Secure streaming proxy
# ---------------------------------------------------------------------------
# The frontend never receives upstream video URLs or provider headers. Tokens
# are opaque, short-lived references to sources supplied by the trusted API.
STREAM_PROXY_PATH = "/api/proxy/stream"
STREAM_METADATA_TTL = CACHE_TTL_PLAYBACK
STREAM_PROXY_REDIRECT_LIMIT = 4
STREAM_PROXY_MAX_MANIFEST_BYTES = 2 * 1024 * 1024
# Abort a proxied body only when the upstream stops sending data for this long.
# A total-duration cap would truncate long non-HLS playback mid-file.
STREAM_PROXY_IDLE_TIMEOUT = _env_int("STREAM_PROXY_IDLE_TIMEOUT", 60, 10, 300)
PROXY_TOKEN_PREFIX = "v1"
PROXY_TOKEN_AAD = b"moviebox-stream-proxy-v1"
MOVIEBOX_STREAM_SUFFIXES = (
    "hakunaymatata.com",
    "aoneroom.com",
    "movie-box.co",
    "moviebox.ph",
)
FORWARDED_SOURCE_HEADERS = {
    "accept-language",
    "authorization",
    "cookie",
    "origin",
    "referer",
    "user-agent",
    "x-requested-with",
}
VIDEO_PATH_EXTENSIONS = (".mp4", ".webm", ".ogv", ".mov", ".m4v", ".m4s", ".ts", ".aac")


def _host_matches_suffix(host: str, suffixes: Tuple[str, ...]) -> bool:
    clean = host.lower().rstrip(".")
    return any(clean == suffix or clean.endswith(f".{suffix}") for suffix in suffixes)


def _safe_upstream_headers(raw: Any) -> Dict[str, str]:
    headers: Dict[str, str] = {}
    if not isinstance(raw, dict):
        return headers
    for key, value in raw.items():
        name = str(key).strip().lower()
        if name not in FORWARDED_SOURCE_HEADERS:
            continue
        text = str(value).replace("\r", "").replace("\n", "").strip()
        if text:
            headers[name] = text
    return headers


def _classify_stream_url(url: str, hint: Optional[str] = None) -> str:
    hint_value = (hint or "").lower()
    path = urlsplit(url).path.lower()
    if hint_value in {"hls", "m3u8"} or path.endswith(".m3u8"):
        return "hls"
    if hint_value == "dash" or path.endswith(".mpd"):
        return "dash"
    if hint_value in {"mp4", "video"} or path.endswith(VIDEO_PATH_EXTENSIONS):
        return "video"
    if hint_value in {"segment", "key"}:
        return "segment"
    return "unknown"


def _proxy_filename(url: str, kind: str) -> str:
    basename = urlsplit(url).path.rsplit("/", 1)[-1]
    clean = re.sub(r"[^A-Za-z0-9._-]+", "", basename)
    if clean and len(clean) <= 96:
        return clean
    if kind == "hls":
        return "index.m3u8"
    if kind == "video":
        return "video.mp4"
    return "segment.bin"


def _resolve_public_host_sync(host: str, port: int) -> bool:
    try:
        infos = socket.getaddrinfo(host, port, type=socket.SOCK_STREAM)
    except (socket.gaierror, OSError, ValueError):
        return False
    if not infos:
        return False
    for info in infos:
        address = str(info[4][0]).split("%", 1)[0]
        try:
            ip = ipaddress.ip_address(address)
        except ValueError:
            return False
        if not ip.is_global:
            return False
    return True


class StreamProxy:
    def __init__(self):
        self._entries: Dict[str, Dict[str, Any]] = {}
        self._url_tokens: Dict[Tuple[str, Tuple[Tuple[str, str], ...]], str] = {}
        self._stateless_memo: Dict[Tuple[str, Tuple[Tuple[str, str], ...]], Tuple[float, str]] = {}
        self._refresh_locks: Dict[str, asyncio.Lock] = {}
        self._host_cache: Dict[Tuple[str, int], Tuple[float, bool]] = {}
        self._client: Optional[httpx.AsyncClient] = None
        self._last_prune = 0.0
        self._overrides: Dict[str, Tuple[float, Dict[str, Any]]] = {}
        self._token_semaphores: Dict[str, Tuple[float, asyncio.Semaphore]] = {}
        self._token_key: Optional[bytes] = None
        self._stateless = False
        if PROXY_TOKEN_SECRET and AESGCM is not None:
            self._token_key = hashlib.sha256(PROXY_TOKEN_SECRET.encode("utf-8")).digest()
            self._stateless = True
            logger.info(json.dumps({"event": "proxy_token_mode", "mode": "stateless"}))
        else:
            logger.warning(
                json.dumps(
                    {
                        "event": "proxy_token_mode",
                        "mode": "memory",
                        "reason": "PROXY_TOKEN_SECRET or cryptography unavailable",
                    }
                )
            )

    def _get_client(self) -> httpx.AsyncClient:
        if self._client is None:
            self._client = httpx.AsyncClient(
                timeout=httpx.Timeout(connect=15.0, read=60.0, write=20.0, pool=20.0),
                limits=httpx.Limits(max_connections=50, max_keepalive_connections=20),
                follow_redirects=False,
                trust_env=False,
            )
        return self._client

    async def close(self) -> None:
        if self._client is not None:
            await self._client.aclose()
            self._client = None

    def reset_loop_state(self) -> None:
        """Discard loop-bound state when the runtime hands us a new event loop.

        The pooled ``httpx.AsyncClient`` and the per-token semaphores hold
        references to the loop they were created on, so they cannot be reused
        after a serverless re-invocation created a fresh loop.
        """
        self._client = None
        self._refresh_locks.clear()
        self._token_semaphores.clear()

    def _reverse_key(self, url: str, headers: Dict[str, str]) -> Tuple[str, Tuple[Tuple[str, str], ...]]:
        return url, tuple(sorted(headers.items()))

    @staticmethod
    def _b64url(data: bytes) -> str:
        return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")

    @staticmethod
    def _unb64url(data: str) -> bytes:
        return base64.urlsafe_b64decode(data + "=" * (-len(data) % 4))

    def _encode_entry(self, entry: Dict[str, Any]) -> str:
        if AESGCM is None or self._token_key is None:
            raise ValueError("Stateless proxy tokens are not configured")
        payload = {
            "u": entry["url"],
            "h": entry["headers"],
            "k": entry["kind"],
            "ah": sorted(entry["allowed_hosts"]),
            "as": list(entry["allowed_suffixes"]),
            "sid": entry.get("subject_id"),
            "se": entry.get("season", 0),
            "ep": entry.get("episode", 0),
            "dp": entry.get("detail_path"),
            "src": entry.get("source", ""),
            "qv": entry.get("quality_value", 0),
            "fmt": entry.get("format", ""),
            "rf": bool(entry.get("refreshable")),
            "exp": int(time.time()) + STREAM_PROXY_TTL,
        }
        raw = zlib.compress(
            json.dumps(payload, separators=(",", ":")).encode("utf-8"),
            level=6,
        )
        nonce = os.urandom(12)
        ciphertext = AESGCM(self._token_key).encrypt(nonce, raw, PROXY_TOKEN_AAD)
        return f"{PROXY_TOKEN_PREFIX}.{self._b64url(nonce)}.{self._b64url(ciphertext)}"

    def _decode_entry(self, token: str) -> Optional[Dict[str, Any]]:
        if not self._stateless or not token.startswith(f"{PROXY_TOKEN_PREFIX}."):
            return None
        if len(token) > 16384:
            return None
        try:
            _prefix, nonce_b64, ciphertext_b64 = token.split(".", 2)
            nonce = self._unb64url(nonce_b64)
            ciphertext = self._unb64url(ciphertext_b64)
            raw = AESGCM(self._token_key).decrypt(nonce, ciphertext, PROXY_TOKEN_AAD)  # type: ignore[arg-type]
            payload = json.loads(zlib.decompress(raw).decode("utf-8"))
        except Exception:
            return None
        if not isinstance(payload, dict):
            return None
        remaining = int(payload.get("exp") or 0) - int(time.time())
        if remaining <= 0:
            return None
        url = str(payload.get("u") or "")
        parts = urlsplit(url)
        if parts.scheme not in {"http", "https"} or not parts.hostname:
            return None
        now = time.monotonic()
        allowed_hosts = {str(host).lower().rstrip(".") for host in payload.get("ah") or []}
        allowed_hosts.add(parts.hostname.lower().rstrip("."))
        return {
            "token": token,
            "url": url,
            "headers": _safe_upstream_headers(payload.get("h")),
            "kind": str(payload.get("k") or "segment"),
            "allowed_hosts": allowed_hosts,
            "allowed_suffixes": tuple(str(suffix) for suffix in payload.get("as") or []),
            "subject_id": str(payload["sid"]) if payload.get("sid") else None,
            "season": int(payload.get("se") or 0),
            "episode": int(payload.get("ep") or 0),
            "detail_path": payload.get("dp"),
            "source": payload.get("src") or "",
            "quality_value": int(payload.get("qv") or 0),
            "format": payload.get("fmt") or "",
            "refreshable": bool(payload.get("rf")),
            "last_refresh_attempt": 0.0,
            "reverse_key": None,
            "created": now,
            "expires": now + remaining,
        }

    def _prune_overrides(self, now: float) -> None:
        if len(self._overrides) > 2000:
            for token, (expires_at, _entry) in list(self._overrides.items()):
                if expires_at <= now:
                    self._overrides.pop(token, None)
            if len(self._overrides) > 2000:
                ordered = sorted(self._overrides.items(), key=lambda item: item[1][0])
                for token, _value in ordered[: len(self._overrides) - 2000]:
                    self._overrides.pop(token, None)

    def _prune_runtime_maps(self, now: float) -> None:
        """Keep best-effort maps bounded on long-lived instances."""
        if len(self._stateless_memo) > 2000:
            for key, (expires_at, _token) in list(self._stateless_memo.items()):
                if expires_at <= now:
                    self._stateless_memo.pop(key, None)
            if len(self._stateless_memo) > 2000:
                ordered = sorted(self._stateless_memo.items(), key=lambda item: item[1][0])
                for key, _value in ordered[: len(self._stateless_memo) - 2000]:
                    self._stateless_memo.pop(key, None)
        if len(self._refresh_locks) > 2000:
            for token, lock in list(self._refresh_locks.items()):
                if not lock.locked():
                    self._refresh_locks.pop(token, None)
        self._prune_overrides(now)

    def _drop(self, token: str) -> None:
        entry = self._entries.pop(token, None)
        self._overrides.pop(token, None)
        self._token_semaphores.pop(token, None)
        if not entry:
            return
        reverse_key = entry.get("reverse_key")
        if reverse_key and self._url_tokens.get(reverse_key) == token:
            self._url_tokens.pop(reverse_key, None)
        self._refresh_locks.pop(token, None)

    def _prune(self) -> None:
        now = time.monotonic()
        self._prune_runtime_maps(now)
        if len(self._entries) <= STREAM_PROXY_MAX_ENTRIES and now - self._last_prune < 5:
            return
        self._last_prune = now
        for token, entry in list(self._entries.items()):
            if entry["expires"] <= now:
                self._drop(token)
        if len(self._entries) <= STREAM_PROXY_MAX_ENTRIES:
            return
        ordered = sorted(self._entries.items(), key=lambda item: item[1]["created"])
        for token, _entry in ordered[: len(self._entries) - STREAM_PROXY_MAX_ENTRIES]:
            self._drop(token)

    def _token_semaphore(self, token: str) -> asyncio.Semaphore:
        now = time.monotonic()
        current = self._token_semaphores.get(token)
        if current is not None:
            self._token_semaphores[token] = (now, current[1])
            return current[1]
        if len(self._token_semaphores) > 5000:
            stale = sorted(self._token_semaphores.items(), key=lambda item: item[1][0])
            for key, _value in stale[:1000]:
                self._token_semaphores.pop(key, None)
        semaphore = asyncio.Semaphore(STREAM_PROXY_MAX_PER_TOKEN)
        self._token_semaphores[token] = (now, semaphore)
        return semaphore

    def get(self, token: str) -> Optional[Dict[str, Any]]:
        if self._stateless:
            entry = self._decode_entry(token)
            if entry is None:
                return None
            now = time.monotonic()
            override = self._overrides.get(token)
            if override and override[0] > now:
                entry["url"] = override[1].get("url", entry["url"])
                entry["headers"] = override[1].get("headers", entry["headers"])
                host = (urlsplit(entry["url"]).hostname or "").lower().rstrip(".")
                if host:
                    entry["allowed_hosts"].add(host)
            return entry
        entry = self._entries.get(token)
        if not entry:
            return None
        if entry["expires"] <= time.monotonic():
            self._drop(token)
            return None
        return entry

    def stats(self) -> Dict[str, Any]:
        return {
            "mode": "stateless" if self._stateless else "memory",
            "entries": len(self._entries),
            "memo": len(self._stateless_memo),
            "overrides": len(self._overrides),
            "host_cache": len(self._host_cache),
        }

    def create_source(
        self,
        url: str,
        headers: Any = None,
        *,
        kind: str,
        subject_id: Optional[str] = None,
        season: int = 0,
        episode: int = 0,
        detail_path: Optional[str] = None,
        source: str = "",
        quality_value: int = 0,
        stream_format: str = "",
        allowed_hosts: Optional[set] = None,
        allowed_suffixes: Tuple[str, ...] = MOVIEBOX_STREAM_SUFFIXES,
        refreshable: bool = False,
        reuse: bool = False,
    ) -> str:
        parts = urlsplit(url)
        if parts.scheme not in {"http", "https"} or not parts.hostname:
            raise ValueError("Unsupported stream URL")
        if parts.username or parts.password:
            raise ValueError("URLs with credentials are not allowed")
        host = parts.hostname.lower().rstrip(".")
        safe_headers = _safe_upstream_headers(headers)
        reverse_key = self._reverse_key(url, safe_headers) if reuse else None
        now = time.monotonic()

        if reverse_key:
            if self._stateless:
                memo = self._stateless_memo.get(reverse_key)
                if memo and memo[0] > now:
                    entry = self._decode_entry(memo[1])
                    if entry and entry.get("kind") == kind:
                        return memo[1]
            else:
                existing = self._url_tokens.get(reverse_key)
                if existing:
                    entry = self.get(existing)
                    if entry and entry.get("kind") == kind:
                        return existing

        self._prune()
        hosts = set(allowed_hosts or ())
        hosts.add(host)
        entry = {
            "url": url,
            "headers": safe_headers,
            "kind": kind,
            "allowed_hosts": hosts,
            "allowed_suffixes": tuple(allowed_suffixes or ()),
            "subject_id": str(subject_id) if subject_id else None,
            "season": int(season or 0),
            "episode": int(episode or 0),
            "detail_path": detail_path,
            "source": source,
            "quality_value": int(quality_value or 0),
            "format": stream_format,
            "refreshable": bool(refreshable and subject_id),
            "last_refresh_attempt": 0.0,
            "reverse_key": reverse_key,
            "created": now,
            "expires": now + STREAM_PROXY_TTL,
        }

        if self._stateless:
            token = self._encode_entry(entry)
            if reverse_key:
                self._stateless_memo[reverse_key] = (now + min(300, STREAM_PROXY_TTL), token)
            return token

        token = secrets.token_urlsafe(24)
        entry["token"] = token
        self._entries[token] = entry
        if reverse_key:
            self._url_tokens[reverse_key] = token
        return token

    def proxy_path(self, token: str, kind: str, url: str) -> str:
        filename = _proxy_filename(url, kind)
        return f"{STREAM_PROXY_PATH}/{token}/{quote(filename, safe='')}"

    def _basic_url_allowed(self, url: str, entry: Dict[str, Any]) -> bool:
        parts = urlsplit(url)
        if parts.scheme not in {"http", "https"} or not parts.hostname:
            return False
        if parts.username or parts.password:
            return False
        host = parts.hostname.lower().rstrip(".")
        if not host or host in {"localhost", "localhost.localdomain"} or host.endswith(".local"):
            return False
        if not self._host_allowed(host, entry):
            return False
        try:
            port = parts.port or (443 if parts.scheme == "https" else 80)
        except ValueError:
            return False
        return port in {80, 443}

    def _host_allowed(self, host: str, entry: Dict[str, Any]) -> bool:
        clean = host.lower().rstrip(".")
        if clean in entry["allowed_hosts"]:
            return True
        return _host_matches_suffix(clean, entry["allowed_suffixes"])

    async def _validate_url(self, url: str, entry: Dict[str, Any]) -> None:
        if not self._basic_url_allowed(url, entry):
            raise HTTPException(
                status_code=502,
                detail="Sumber stream tidak diizinkan oleh proxy.",
                headers={"X-Error-Code": "INVALID_STREAM_TOKEN"},
            )
        parts = urlsplit(url)
        host = parts.hostname.lower().rstrip(".")
        port = parts.port or (443 if parts.scheme == "https" else 80)
        cache_key = (host, port)
        now = time.monotonic()
        cached = self._host_cache.get(cache_key)
        if cached and cached[0] > now:
            valid = cached[1]
        else:
            valid = await asyncio.to_thread(_resolve_public_host_sync, host, port)
            self._host_cache[cache_key] = (now + 300, valid)
            if len(self._host_cache) > 1024:
                for key, value in list(self._host_cache.items()):
                    if value[0] <= now:
                        self._host_cache.pop(key, None)
        if not valid:
            raise HTTPException(
                status_code=502,
                detail="Sumber stream mengarah ke host privat/internal.",
                headers={"X-Error-Code": "INVALID_STREAM_TOKEN"},
            )

    async def _open(
        self,
        entry: Dict[str, Any],
        method: str,
        extra_headers: Optional[Dict[str, str]] = None,
    ) -> Tuple[httpx.Response, str]:
        url = entry["url"]
        for _redirect in range(STREAM_PROXY_REDIRECT_LIMIT + 1):
            await self._validate_url(url, entry)
            headers = dict(entry["headers"])
            if extra_headers:
                headers.update(extra_headers)
            headers.setdefault("Accept", "*/*")
            headers["Accept-Encoding"] = "identity"
            request = self._get_client().build_request(method, url, headers=headers)
            try:
                response = await self._get_client().send(request, stream=True)
            except httpx.TimeoutException as exc:
                raise HTTPException(
                    status_code=504,
                    detail="Sumber video tidak merespons tepat waktu.",
                    headers={"X-Error-Code": "UPSTREAM_TIMEOUT"},
                ) from exc
            except httpx.HTTPError as exc:
                raise HTTPException(
                    status_code=502,
                    detail="Tidak dapat menghubungi sumber video.",
                    headers={"X-Error-Code": "UPSTREAM_ERROR"},
                ) from exc

            if response.status_code in {301, 302, 303, 307, 308}:
                location = response.headers.get("location")
                await response.aclose()
                if not location:
                    raise HTTPException(
                        status_code=502,
                        detail="Sumber video mengembalikan redirect tanpa tujuan.",
                        headers={"X-Error-Code": "UPSTREAM_ERROR"},
                    )
                next_url = urljoin(url, location)
                next_parts = urlsplit(next_url)
                next_host = (next_parts.hostname or "").lower().rstrip(".")
                if not next_host or not self._host_allowed(next_host, entry):
                    raise HTTPException(
                        status_code=502,
                        detail="Redirect sumber video menuju host yang tidak diizinkan.",
                        headers={"X-Error-Code": "INVALID_STREAM_TOKEN"},
                    )
                url = next_url
                continue
            return response, url
        raise HTTPException(
            status_code=502,
            detail="Terlalu banyak redirect dari sumber video.",
            headers={"X-Error-Code": "UPSTREAM_ERROR"},
        )

    async def _refresh_entry(self, entry: Dict[str, Any]) -> bool:
        if not entry.get("refreshable") or not entry.get("subject_id"):
            return False
        token = entry["token"]
        lock = self._refresh_locks.setdefault(token, asyncio.Lock())
        async with lock:
            now = time.monotonic()
            if now - float(entry.get("last_refresh_attempt") or 0) < 15:
                return False
            entry["last_refresh_attempt"] = now
            try:
                streams, _status = await playback_resolver.get_streams(
                    entry["subject_id"],
                    season=entry["season"],
                    episode=entry["episode"],
                    detail_path=entry.get("detail_path"),
                    force=True,
                )
            except Exception as exc:
                logger.warning(
                    json.dumps(
                        {
                            "event": "proxy_refresh_failed",
                            "subject_id": entry["subject_id"],
                            "error": type(exc).__name__,
                        }
                    )
                )
                return False
            match = _match_refresh_stream(streams, entry)
            if not match or not match.get("url"):
                return False
            new_url = str(match["url"])
            new_parts = urlsplit(new_url)
            if new_parts.scheme not in {"http", "https"} or not new_parts.hostname:
                return False
            entry["url"] = new_url
            entry["headers"] = _safe_upstream_headers(match.get("headers"))
            entry["allowed_hosts"].add(new_parts.hostname.lower().rstrip("."))
            if self._stateless:
                # Stateless tokens cannot be mutated, so keep a best-effort
                # per-instance override for the lifetime of the token.
                self._overrides[token] = (
                    entry["expires"],
                    {"url": entry["url"], "headers": entry["headers"]},
                )
                self._prune_overrides(time.monotonic())
            logger.info(
                json.dumps({"event": "proxy_source_refreshed", "subject_id": entry["subject_id"]})
            )
            return True

    async def _open_with_refresh(
        self,
        entry: Dict[str, Any],
        method: str,
        extra_headers: Optional[Dict[str, str]] = None,
    ) -> Tuple[httpx.Response, str]:
        response, final_url = await self._open(entry, method, extra_headers)
        if response.status_code in {401, 403} and entry.get("refreshable"):
            # A 429 means the provider asked us to slow down; refreshing would
            # only generate more upstream traffic.
            await response.aclose()
            if await self._refresh_entry(entry):
                response, final_url = await self._open(entry, method, extra_headers)
        return response, final_url

    @staticmethod
    def _response_headers(response: httpx.Response) -> Dict[str, str]:
        headers: Dict[str, str] = {}
        for name in (
            "accept-ranges",
            "content-encoding",
            "content-length",
            "content-range",
            "content-type",
            "etag",
            "last-modified",
        ):
            value = response.headers.get(name)
            if value:
                headers[name.title()] = value
        headers["Cache-Control"] = "no-store"
        headers["X-Content-Type-Options"] = "nosniff"
        headers["Referrer-Policy"] = "no-referrer"
        headers["Access-Control-Expose-Headers"] = (
            "Accept-Ranges, Content-Length, Content-Range, Content-Type, ETag, Last-Modified"
        )
        return headers

    async def media_response(self, request: Request, entry: Dict[str, Any]) -> Response:
        extra_headers: Dict[str, str] = {}
        for name in ("range", "if-range"):
            value = request.headers.get(name)
            if value:
                extra_headers[name.title()] = value
        accept = request.headers.get("accept")
        if accept:
            extra_headers["Accept"] = accept
        method = "HEAD" if request.method == "HEAD" else "GET"

        semaphore = self._token_semaphore(entry["token"])
        await semaphore.acquire()
        try:
            response, _final_url = await self._open_with_refresh(entry, method, extra_headers)
        except BaseException:
            semaphore.release()
            raise

        if response.status_code == 416:
            headers = self._response_headers(response)
            headers.pop("Content-Length", None)
            await response.aclose()
            semaphore.release()
            return Response(status_code=416, headers=headers)

        # Logs must stay free of upstream URLs (they can carry signed tokens),
        # so diagnostics use the host only.
        upstream_host = (urlsplit(_final_url).hostname or "").lower()
        if response.status_code not in {200, 206}:
            status = response.status_code
            await response.aclose()
            semaphore.release()
            if status == 429:
                raise HTTPException(
                    status_code=503,
                    detail="Sumber video sedang membatasi permintaan. Coba lagi beberapa saat.",
                    headers={"X-Error-Code": "RATE_LIMITED", "Retry-After": "15"},
                )
            if status in {401, 403, 404}:
                raise HTTPException(
                    status_code=502,
                    detail="Sumber video menolak akses atau URL sudah kedaluwarsa.",
                    headers={"X-Error-Code": "UPSTREAM_ERROR"},
                )
            raise HTTPException(
                status_code=502,
                detail=f"Sumber video mengembalikan HTTP {status}.",
                headers={"X-Error-Code": "UPSTREAM_ERROR"},
            )

        headers = self._response_headers(response)
        headers.setdefault("Accept-Ranges", "bytes")

        if method == "HEAD":
            await response.aclose()
            semaphore.release()
            return Response(status_code=response.status_code, headers=headers)

        async def body():
            iterator = response.aiter_raw()
            try:
                while True:
                    try:
                        chunk = await asyncio.wait_for(
                            iterator.__anext__(),
                            timeout=STREAM_PROXY_IDLE_TIMEOUT,
                        )
                    except StopAsyncIteration:
                        break
                    except asyncio.TimeoutError:
                        # The upstream went silent mid-stream: stop instead of
                        # holding the connection (and the semaphore) forever.
                        logger.warning(
                            json.dumps(
                                {
                                    "event": "stream_idle_timeout",
                                    "token": entry.get("token", "unknown"),
                                    "upstream_host": upstream_host,
                                    "idle_seconds": STREAM_PROXY_IDLE_TIMEOUT,
                                }
                            )
                        )
                        break
                    if chunk:
                        yield chunk
            except asyncio.CancelledError:
                logger.info(
                    json.dumps(
                        {
                            "event": "client_disconnected",
                            "token": entry.get("token", "unknown"),
                            "upstream_host": upstream_host,
                        }
                    )
                )
                raise
            except Exception as exc:
                logger.error(
                    json.dumps(
                        {
                            "event": "stream_error",
                            "token": entry.get("token", "unknown"),
                            "upstream_host": upstream_host,
                            "error": type(exc).__name__,
                        }
                    )
                )
                raise
            finally:
                # Always release semaphore, even if streaming was interrupted
                try:
                    semaphore.release()
                except Exception:
                    pass
                # Close response to ensure resources are released
                try:
                    await response.aclose()
                except Exception:
                    pass

        return StreamingResponse(body(), status_code=response.status_code, headers=headers)

    def _rewrite_uri(
        self,
        raw_uri: str,
        manifest_entry: Dict[str, Any],
        manifest_url: str,
        forced_kind: Optional[str] = None,
    ) -> str:
        value = raw_uri.strip()
        parts = urlsplit(value)
        if parts.scheme and parts.scheme not in {"http", "https"}:
            return raw_uri
        resolved = urljoin(manifest_url, value)
        resolved_parts = urlsplit(resolved)
        host = (resolved_parts.hostname or "").lower().rstrip(".")
        if resolved_parts.scheme not in {"http", "https"} or not host:
            return raw_uri
        if not self._host_allowed(host, manifest_entry):
            # A manifest is trusted provider data. Restrict newly discovered
            # hosts to public HTTP(S) destinations and add only the exact host.
            if len(manifest_entry["allowed_hosts"]) >= 64:
                return raw_uri
            manifest_entry["allowed_hosts"].add(host)
        # Variant playlists and alternate renditions are HLS even when the
        # provider omits a .m3u8 suffix, which the URL alone cannot detect.
        kind = forced_kind or _classify_stream_url(resolved)
        try:
            token = self.create_source(
                resolved,
                manifest_entry["headers"],
                kind=kind,
                allowed_hosts=manifest_entry["allowed_hosts"],
                allowed_suffixes=manifest_entry["allowed_suffixes"],
                refreshable=False,
                reuse=True,
            )
        except ValueError:
            return raw_uri
        return self.proxy_path(token, kind, resolved)

    def _rewrite_manifest(self, text: str, entry: Dict[str, Any], manifest_url: str) -> str:
        output: List[str] = []
        uri_pattern = re.compile(r'URI="([^"]+)"')
        next_is_playlist = False

        for line in text.splitlines():
            stripped = line.strip()
            if not stripped:
                output.append(line)
                continue
            if stripped.startswith("#"):
                if 'URI="' in line:
                    # #EXT-X-MEDIA URIs point at alternate renditions (audio,
                    # subtitles) which are always nested playlists.
                    tag_kind = "hls" if stripped.startswith("#EXT-X-MEDIA") else None
                    line = uri_pattern.sub(
                        lambda match: (
                            f'URI="{self._rewrite_uri(match.group(1), entry, manifest_url, tag_kind)}"'
                        ),
                        line,
                    )
                next_is_playlist = stripped.startswith("#EXT-X-STREAM-INF")
                output.append(line)
                continue
            output.append(
                self._rewrite_uri(
                    stripped,
                    entry,
                    manifest_url,
                    "hls" if next_is_playlist else None,
                )
            )
            next_is_playlist = False
        return "\n".join(output) + "\n"

    async def manifest_response(self, entry: Dict[str, Any]) -> Response:
        semaphore = self._token_semaphore(entry["token"])
        await semaphore.acquire()
        try:
            response, final_url = await self._open_with_refresh(
                entry,
                "GET",
                {"Accept": "application/vnd.apple.mpegurl, application/x-mpegURL, */*"},
            )
            if response.status_code != 200:
                status = response.status_code
                await response.aclose()
                if status == 429:
                    raise HTTPException(
                        status_code=503,
                        detail="Manifest HLS sedang dibatasi sumbernya.",
                        headers={"X-Error-Code": "RATE_LIMITED", "Retry-After": "15"},
                    )
                raise HTTPException(
                    status_code=502,
                    detail=f"Manifest HLS mengembalikan HTTP {status}.",
                    headers={"X-Error-Code": "UPSTREAM_ERROR"},
                )
            content_length = response.headers.get("content-length")
            if content_length and content_length.isdigit() and int(content_length) > STREAM_PROXY_MAX_MANIFEST_BYTES:
                await response.aclose()
                raise HTTPException(
                    status_code=502,
                    detail="Manifest HLS terlalu besar.",
                    headers={"X-Error-Code": "UPSTREAM_ERROR"},
                )
            raw = await response.aread()
            await response.aclose()
        finally:
            semaphore.release()
        if len(raw) > STREAM_PROXY_MAX_MANIFEST_BYTES:
            raise HTTPException(
                status_code=502,
                detail="Manifest HLS terlalu besar.",
                headers={"X-Error-Code": "UPSTREAM_ERROR"},
            )
        text = raw.decode("utf-8-sig", errors="replace")
        if not text.lstrip().startswith("#EXTM3U"):
            raise HTTPException(
                status_code=502,
                detail="Respons bukan manifest HLS yang valid.",
                headers={"X-Error-Code": "UPSTREAM_ERROR"},
            )
        rewritten = self._rewrite_manifest(text, entry, final_url)
        return Response(
            content=rewritten,
            media_type="application/vnd.apple.mpegurl",
            headers={
                "Cache-Control": "no-store",
                "X-Content-Type-Options": "nosniff",
                "Referrer-Policy": "no-referrer",
                "Access-Control-Expose-Headers": "Content-Length, Content-Type",
            },
        )


def _match_refresh_stream(streams: List[Dict[str, Any]], entry: Dict[str, Any]) -> Optional[Dict[str, Any]]:
    target_format = (entry.get("format") or "").upper()
    candidates = [
        stream for stream in streams
        if (stream.get("format") or "").upper() == target_format
    ]
    if not candidates:
        return None
    exact = [
        stream for stream in candidates
        if stream.get("source") == entry.get("source")
        and int(stream.get("quality_value") or 0) == int(entry.get("quality_value") or 0)
    ]
    if exact:
        return exact[0]
    same_quality = [
        stream for stream in candidates
        if int(stream.get("quality_value") or 0) == int(entry.get("quality_value") or 0)
    ]
    return same_quality[0] if same_quality else candidates[0]


class PlaybackResolver:
    def __init__(self):
        self._cache: Dict[
            Tuple[str, int, int, str], Tuple[float, List[Dict[str, Any]], str, float]
        ] = {}
        self._locks: Dict[Tuple[str, int, int, str], asyncio.Lock] = {}

    @staticmethod
    def _key(subject_id: str, season: int, episode: int, detail_path: Optional[str]) -> Tuple[str, int, int, str]:
        return str(subject_id), int(season or 0), int(episode or 0), detail_path or ""

    def _prune(self, now: float) -> None:
        if len(self._cache) <= 500 and len(self._locks) <= 1000:
            return
        if len(self._cache) > 500:
            ordered = sorted(self._cache.items(), key=lambda item: item[1][3])
            for stale_key, _value in ordered[: max(1, len(self._cache) - 500)]:
                self._cache.pop(stale_key, None)
        if len(self._locks) > 1000:
            for lock_key, lock in list(self._locks.items()):
                if not lock.locked() and lock_key not in self._cache:
                    self._locks.pop(lock_key, None)

    async def get_streams(
        self,
        subject_id: str,
        *,
        season: int = 0,
        episode: int = 0,
        detail_path: Optional[str] = None,
        force: bool = False,
    ) -> Tuple[List[Dict[str, Any]], str]:
        key = self._key(subject_id, season, episode, detail_path)
        now = time.monotonic()
        cached = self._cache.get(key)
        if cached is not None:
            if cached[0] > now and not force:
                return cached[1], cached[2]
            # A refresh just happened for this subject; do not let multiple
            # failing segment tokens trigger a burst of upstream refreshes.
            if force and cached[3] > now - 5:
                return cached[1], cached[2]

        lock = self._locks.setdefault(key, asyncio.Lock())
        async with lock:
            now = time.monotonic()
            cached = self._cache.get(key)
            if cached is not None:
                if cached[0] > now and not force:
                    return cached[1], cached[2]
                if force and cached[3] > now - 5:
                    return cached[1], cached[2]
            try:
                streams, status = await engine.resolve_streams(
                    subject_id,
                    season=season,
                    episode=episode,
                    detail_path=detail_path,
                )
            except HTTPException:
                raise
            except Exception as exc:
                logger.warning(
                    json.dumps(
                        {
                            "event": "playback_resolve_error",
                            "subject_id": subject_id,
                            "error": type(exc).__name__,
                        }
                    )
                )
                raise HTTPException(
                    status_code=502,
                    detail="Gagal mengambil sumber stream.",
                    headers={"X-Error-Code": "UPSTREAM_ERROR"},
                ) from exc

            ttl = STREAM_METADATA_TTL if streams else CACHE_TTL_PLAYBACK_EMPTY
            self._cache[key] = (time.monotonic() + ttl, streams, status, time.monotonic())
            self._prune(time.monotonic())
            return streams, status

    def stats(self) -> Dict[str, int]:
        return {"entries": len(self._cache)}

    def reset_loop_state(self) -> None:
        """Drop per-key locks created on a previous event loop."""
        self._locks = {}


stream_proxy = StreamProxy()
playback_resolver = PlaybackResolver()


@app.get("/", response_class=HTMLResponse)
async def dashboard(request: Request):
    html_content = """<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>MovieBox API</title>
    <style>
        :root {
            --bg: #09090b;
            --surface: #121215;
            --surface-hover: #18181b;
            --border: #27272a;
            --text: #fafafa;
            --text-dim: #71717a;
            --accent: #3b82f6;
            --accent-soft: rgba(59, 130, 246, 0.12);
            --green: #10b981;
            --green-soft: rgba(16, 185, 129, 0.12);
            --radius: 8px;
            --mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
            --sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
        }
        * { box-sizing: border-box; margin: 0; padding: 0; }
        body {
            background: var(--bg);
            color: var(--text);
            font-family: var(--sans);
            font-size: 14px;
            line-height: 1.5;
            padding: 32px 20px;
        }
        .wrap {
            max-width: 980px;
            margin: 0 auto;
            display: flex;
            flex-direction: column;
            gap: 28px;
        }
        header {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding-bottom: 20px;
            border-bottom: 1px solid var(--border);
        }
        .brand {
            display: flex;
            align-items: center;
            gap: 10px;
        }
        .brand h1 {
            font-size: 18px;
            font-weight: 600;
            letter-spacing: -0.3px;
        }
        .pill {
            font-size: 11px;
            font-family: var(--mono);
            padding: 2px 7px;
            border-radius: 4px;
            background: var(--border);
            color: var(--text-dim);
        }
        .pill.active {
            background: var(--green-soft);
            color: var(--green);
        }
        .section-title {
            font-size: 13px;
            text-transform: uppercase;
            letter-spacing: 0.6px;
            color: var(--text-dim);
            margin-bottom: 12px;
            font-weight: 600;
        }
        .box {
            background: var(--surface);
            border: 1px solid var(--border);
            border-radius: var(--radius);
            padding: 18px;
        }
        .search-bar {
            display: flex;
            gap: 8px;
            position: relative;
        }
        .input-text {
            flex: 1;
            background: var(--bg);
            border: 1px solid var(--border);
            color: var(--text);
            padding: 10px 14px;
            border-radius: var(--radius);
            font-size: 14px;
            font-family: inherit;
            outline: none;
        }
        .input-text:focus {
            border-color: var(--accent);
        }
        .input-num {
            width: 80px;
            background: var(--bg);
            border: 1px solid var(--border);
            color: var(--text);
            padding: 10px 12px;
            border-radius: var(--radius);
            font-size: 14px;
            outline: none;
        }
        .btn-action {
            background: var(--text);
            color: var(--bg);
            border: none;
            padding: 10px 18px;
            border-radius: var(--radius);
            font-size: 13px;
            font-weight: 600;
            cursor: pointer;
            white-space: nowrap;
        }
        .btn-action:hover {
            opacity: 0.9;
        }
        .btn-ghost {
            background: transparent;
            color: var(--text);
            border: 1px solid var(--border);
            padding: 6px 12px;
            border-radius: 6px;
            font-size: 12px;
            font-weight: 500;
            cursor: pointer;
            text-decoration: none;
            display: inline-flex;
            align-items: center;
        }
        .btn-ghost:hover {
            background: var(--surface-hover);
        }
        .dropdown {
            position: absolute;
            top: 100%;
            left: 0;
            right: 0;
            background: var(--surface);
            border: 1px solid var(--border);
            border-radius: var(--radius);
            margin-top: 4px;
            max-height: 240px;
            overflow-y: auto;
            z-index: 50;
            display: none;
        }
        .dropdown-item {
            padding: 10px 14px;
            cursor: pointer;
            display: flex;
            justify-content: space-between;
            align-items: center;
            border-bottom: 1px solid #1c1c20;
        }
        .dropdown-item:hover {
            background: var(--surface-hover);
        }
        .media-row {
            display: flex;
            gap: 14px;
            align-items: center;
            margin-top: 16px;
            padding-top: 16px;
            border-top: 1px solid var(--border);
        }
        .media-poster {
            width: 44px;
            height: 62px;
            border-radius: 4px;
            object-fit: cover;
            background: var(--border);
        }
        .stream-row {
            display: flex;
            align-items: center;
            justify-content: space-between;
            padding: 12px 14px;
            border-bottom: 1px solid var(--border);
            font-size: 13px;
        }
        .stream-row:last-child {
            border-bottom: none;
        }
        .stream-spec {
            display: flex;
            align-items: center;
            gap: 10px;
        }
        .stream-badge {
            font-family: var(--mono);
            font-weight: 600;
            font-size: 11px;
            padding: 2px 6px;
            border-radius: 4px;
            background: var(--accent-soft);
            color: var(--accent);
        }
        .stream-badge.hd {
            background: var(--green-soft);
            color: var(--green);
        }
        .video-box {
            display: none;
            flex-direction: column;
            gap: 10px;
            margin-top: 16px;
        }
        video {
            width: 100%;
            max-height: 480px;
            background: #000;
            border-radius: var(--radius);
            border: 1px solid var(--border);
        }
        .endpoint-table {
            width: 100%;
            border-collapse: collapse;
        }
        .endpoint-table th, .endpoint-table td {
            padding: 12px 14px;
            text-align: left;
            border-bottom: 1px solid var(--border);
            font-size: 13px;
        }
        .endpoint-table tr:last-child td {
            border-bottom: none;
        }
        .endpoint-method {
            font-family: var(--mono);
            font-size: 11px;
            font-weight: 700;
            color: var(--accent);
        }
        .endpoint-path {
            font-family: var(--mono);
            color: var(--text);
        }
    </style>
</head>
<body>
    <div class="wrap">
        <header>
            <div class="brand">
                <h1>MovieBox API</h1>
                <span class="pill">v2.6.0</span>
                <span class="pill active">1080p Online</span>
            </div>
            <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                <a class="btn-ghost" href="/web" target="_blank">Web App</a>
                <a class="btn-ghost" href="/docs" target="_blank">Swagger Docs</a>
            </div>
        </header>

        <div>
            <div class="section-title">Stream & Subtitle Resolver</div>
            <div class="box">
                <div class="search-bar">
                    <input type="text" id="searchInput" class="input-text" placeholder="Search title or paste Subject ID (e.g. Avatar, 8906247916759695608)..." autocomplete="off">
                    <input type="number" id="seasonInput" class="input-num" placeholder="S" title="Season" value="0">
                    <input type="number" id="episodeInput" class="input-num" placeholder="E" title="Episode" value="0">
                    <button class="btn-action" onclick="resolveStreams()">Resolve</button>
                    <div id="dropdownList" class="dropdown"></div>
                </div>

                <div id="mediaHeader" style="display: none;" class="media-row">
                    <img id="mediaPoster" class="media-poster">
                    <div>
                        <div id="mediaTitle" style="font-weight: 600; font-size: 15px;"></div>
                        <div id="mediaMeta" style="font-size: 12px; color: var(--text-dim); margin-top: 2px;"></div>
                    </div>
                </div>

                <div class="video-box" id="playerContainer">
                    <video id="player" controls playsinline></video>
                    <div style="display: flex; justify-content: space-between; align-items: center;">
                        <span id="playerStatus" style="font-size: 12px; color: var(--text-dim); font-family: var(--mono);"></span>
                        <select id="subPicker" onchange="switchSubtitle(this.value)" class="input-text" style="max-width: 220px; padding: 6px 10px; font-size: 12px;">
                            <option value="">Subtitles Off</option>
                        </select>
                    </div>
                </div>

                <div id="streamList" style="margin-top: 14px;"></div>
            </div>
        </div>

        <div>
            <div class="section-title">Endpoints (Click Test to Open Raw JSON)</div>
            <div class="box" style="padding: 0;">
                <table class="endpoint-table">
                    <thead>
                        <tr style="color: var(--text-dim); font-size: 11px; text-transform: uppercase;">
                            <th style="width: 70px;">Method</th>
                            <th>Endpoint Path</th>
                            <th>Description</th>
                            <th style="width: 110px; text-align: right;">Action</th>
                        </tr>
                    </thead>
                    <tbody>
                        <tr>
                            <td><span class="endpoint-method">GET</span></td>
                            <td class="endpoint-path"><span class="pill" style="margin-right: 6px;">Movie</span>/api/playback/8906247916759695608</td>
                            <td style="color: var(--text-dim);">Secure playback sources with opaque proxy URLs (Avatar)</td>
                            <td style="text-align: right;"><a href="/api/playback/8906247916759695608" target="_blank" class="btn-ghost">Test</a></td>
                        </tr>
                        <tr>
                            <td><span class="endpoint-method">GET</span></td>
                            <td class="endpoint-path"><span class="pill" style="margin-right: 6px;">Movie</span>/api/stream/8906247916759695608</td>
                            <td style="color: var(--text-dim);">Legacy movie resolver with direct upstream URLs (Avatar)</td>
                            <td style="text-align: right;"><a href="/api/stream/8906247916759695608" target="_blank" class="btn-ghost">Test</a></td>
                        </tr>
                        <tr>
                            <td><span class="endpoint-method">GET</span></td>
                            <td class="endpoint-path"><span class="pill" style="margin-right: 6px;">Movie</span>/api/stream/8906247916759695608/captions</td>
                            <td style="color: var(--text-dim);">Movie Subtitle Tracks .srt (Avatar)</td>
                            <td style="text-align: right;"><a href="/api/stream/8906247916759695608/captions" target="_blank" class="btn-ghost">Test</a></td>
                        </tr>
                        <tr>
                            <td><span class="endpoint-method">GET</span></td>
                            <td class="endpoint-path"><span class="pill active" style="margin-right: 6px;">Series</span>/episodes/6207982430134357800</td>
                            <td style="color: var(--text-dim);">TV Seasons & Episode Counts (Breaking Bad)</td>
                            <td style="text-align: right;"><a href="/episodes/6207982430134357800" target="_blank" class="btn-ghost">Test</a></td>
                        </tr>
                        <tr>
                            <td><span class="endpoint-method">GET</span></td>
                            <td class="endpoint-path"><span class="pill active" style="margin-right: 6px;">Series</span>/api/stream/6207982430134357800?se=1&ep=1</td>
                            <td style="color: var(--text-dim);">TV Episode Stream: Season 1, Episode 1</td>
                            <td style="text-align: right;"><a href="/api/stream/6207982430134357800?se=1&ep=1" target="_blank" class="btn-ghost">Test</a></td>
                        </tr>
                        <tr>
                            <td><span class="endpoint-method">GET</span></td>
                            <td class="endpoint-path"><span class="pill active" style="margin-right: 6px;">Series</span>/api/stream/6207982430134357800?se=1&ep=2</td>
                            <td style="color: var(--text-dim);">TV Episode Stream: Season 1, Episode 2</td>
                            <td style="text-align: right;"><a href="/api/stream/6207982430134357800?se=1&ep=2" target="_blank" class="btn-ghost">Test</a></td>
                        </tr>
                        <tr>
                            <td><span class="endpoint-method">GET</span></td>
                            <td class="endpoint-path"><span class="pill active" style="margin-right: 6px;">Series</span>/api/stream/6207982430134357800/captions?se=1&ep=1</td>
                            <td style="color: var(--text-dim);">TV Episode Subtitles: Season 1, Episode 1</td>
                            <td style="text-align: right;"><a href="/api/stream/6207982430134357800/captions?se=1&ep=1" target="_blank" class="btn-ghost">Test</a></td>
                        </tr>
                        <tr>
                            <td><span class="endpoint-method">GET</span></td>
                            <td class="endpoint-path">/search?q=Avatar</td>
                            <td style="color: var(--text-dim);">Search catalog with metadata & IDs</td>
                            <td style="text-align: right;"><a href="/search?q=Avatar" target="_blank" class="btn-ghost">Test</a></td>
                        </tr>
                        <tr>
                            <td><span class="endpoint-method">GET</span></td>
                            <td class="endpoint-path">/search/suggest?q=Avatar</td>
                            <td style="color: var(--text-dim);">Real-time search autocomplete suggestions</td>
                            <td style="text-align: right;"><a href="/search/suggest?q=Avatar" target="_blank" class="btn-ghost">Test</a></td>
                        </tr>
                        <tr>
                            <td><span class="endpoint-method">GET</span></td>
                            <td class="endpoint-path">/detail/8906247916759695608</td>
                            <td style="color: var(--text-dim);">Deep metadata, audio dubs, and plot summary</td>
                            <td style="text-align: right;"><a href="/detail/8906247916759695608" target="_blank" class="btn-ghost">Test</a></td>
                        </tr>
                        <tr>
                            <td><span class="endpoint-method">GET</span></td>
                            <td class="endpoint-path">/movies?page=1</td>
                            <td style="color: var(--text-dim);">Paginated movie feed</td>
                            <td style="text-align: right;"><a href="/movies?page=1" target="_blank" class="btn-ghost">Test</a></td>
                        </tr>
                        <tr>
                            <td><span class="endpoint-method">GET</span></td>
                            <td class="endpoint-path">/tv-series?page=1</td>
                            <td style="color: var(--text-dim);">Paginated TV series feed</td>
                            <td style="text-align: right;"><a href="/tv-series?page=1" target="_blank" class="btn-ghost">Test</a></td>
                        </tr>
                        <tr>
                            <td><span class="endpoint-method">GET</span></td>
                            <td class="endpoint-path">/home</td>
                            <td style="color: var(--text-dim);">Banners, hot sections, and operating feeds</td>
                            <td style="text-align: right;"><a href="/home" target="_blank" class="btn-ghost">Test</a></td>
                        </tr>
                        <tr>
                            <td><span class="endpoint-method">GET</span></td>
                            <td class="endpoint-path"><span class="pill active" style="margin-right: 6px;">Football</span>/football/live</td>
                            <td style="color: var(--text-dim);">Pertandingan bola yang sedang live + link stream</td>
                            <td style="text-align: right;"><a href="/football/live" target="_blank" class="btn-ghost">Test</a></td>
                        </tr>
                        <tr>
                            <td><span class="endpoint-method">GET</span></td>
                            <td class="endpoint-path"><span class="pill active" style="margin-right: 6px;">Football</span>/football/upcoming</td>
                            <td style="color: var(--text-dim);">Pertandingan bola yang akan datang</td>
                            <td style="text-align: right;"><a href="/football/upcoming" target="_blank" class="btn-ghost">Test</a></td>
                        </tr>
                        <tr>
                            <td><span class="endpoint-method">GET</span></td>
                            <td class="endpoint-path"><span class="pill active" style="margin-right: 6px;">Football</span>/football/direct</td>
                            <td style="color: var(--text-dim);">Pertandingan dengan direct stream (non-DRM)</td>
                            <td style="text-align: right;"><a href="/football/direct" target="_blank" class="btn-ghost">Test</a></td>
                        </tr>
                        <tr>
                            <td><span class="endpoint-method">GET</span></td>
                            <td class="endpoint-path"><span class="pill active" style="margin-right: 6px;">Football</span>/football/matches?date=01012026</td>
                            <td style="color: var(--text-dim);">Pertandingan berdasarkan tanggal (DDMMYYYY)</td>
                            <td style="text-align: right;"><a href="/football/matches?date=01012026" target="_blank" class="btn-ghost">Test</a></td>
                        </tr>
                        <tr>
                            <td><span class="endpoint-method">GET</span></td>
                            <td class="endpoint-path"><span class="pill active" style="margin-right: 6px;">Football</span>/football/leagues</td>
                            <td style="color: var(--text-dim);">Daftar liga beserta jumlah pertandingan</td>
                            <td style="text-align: right;"><a href="/football/leagues" target="_blank" class="btn-ghost">Test</a></td>
                        </tr>
                    </tbody>
                </table>
            </div>
        </div>
    </div>

    <script>
        let searchTimer = null;
        let activeSubjectId = "";
        const searchInput = document.getElementById("searchInput");
        const dropdownList = document.getElementById("dropdownList");

        searchInput.addEventListener("input", (e) => {
            clearTimeout(searchTimer);
            const val = e.target.value.trim();
            if (val.length < 2) {
                dropdownList.style.display = "none";
                return;
            }
            if (/^\\d{15,}$/.test(val)) {
                activeSubjectId = val;
                dropdownList.style.display = "none";
                return;
            }
            searchTimer = setTimeout(async () => {
                try {
                    const res = await fetch(`/search/suggest?q=${encodeURIComponent(val)}`);
                    const data = await res.json();
                    const list = data.suggestions || [];
                    if (!list.length) {
                        dropdownList.style.display = "none";
                        return;
                    }
                    dropdownList.innerHTML = list.map(item => `
                        <div class="dropdown-item" onclick="selectItem('${item.subject_id}', '${item.title.replace(/'/g, "\\\\'")}')">
                            <span style="font-weight: 500;">${item.title}</span>
                            <span style="font-family: var(--mono); font-size: 11px; color: var(--text-dim);">${item.subject_id}</span>
                        </div>
                    `).join("");
                    dropdownList.style.display = "block";
                } catch (err) {}
            }, 200);
        });

        function selectItem(id, title) {
            activeSubjectId = id;
            searchInput.value = title;
            dropdownList.style.display = "none";
            resolveStreams();
        }

        async function resolveStreams() {
            const val = searchInput.value.trim();
            const subjectId = /^\\d{15,}$/.test(val) ? val : (activeSubjectId || val);
            const se = parseInt(document.getElementById("seasonInput").value) || 0;
            const ep = parseInt(document.getElementById("episodeInput").value) || 0;

            if (!subjectId) {
                alert("Please enter a title or Subject ID");
                return;
            }

            const streamList = document.getElementById("streamList");
            streamList.innerHTML = '<div style="padding: 12px; color: var(--text-dim); font-size: 13px;">Resolving streams...</div>';

            try {
                const [streamRes, capRes, detailRes] = await Promise.all([
                    fetch(`/api/playback/${subjectId}?se=${se}&ep=${ep}`).then(r => r.json()),
                    fetch(`/api/stream/${subjectId}/captions?se=${se}&ep=${ep}`).then(r => r.json()),
                    fetch(`/detail/${subjectId}`).then(r => r.json()).catch(() => null)
                ]);

                if (detailRes && detailRes.title) {
                    document.getElementById("mediaHeader").style.display = "flex";
                    document.getElementById("mediaTitle").textContent = `${detailRes.title} (${detailRes.type})`;
                    document.getElementById("mediaMeta").textContent = `${detailRes.release_date || ""} • IMDb: ${detailRes.imdb_rating || "N/A"} • ${detailRes.genre || ""}`;
                    if (detailRes.cover) {
                        const p = document.getElementById("mediaPoster");
                        p.src = detailRes.cover;
                        p.style.display = "block";
                    }
                }

                const streams = (streamRes.streams || []).filter((stream) => stream.url);
                if (!streams.length) {
                    streamList.innerHTML = '<div style="padding: 12px; color: var(--text-dim); font-size: 13px;">No playable streams found for this request.</div>';
                    return;
                }

                streamList.innerHTML = streams.map((s, idx) => `
                    <div class="stream-row">
                        <div class="stream-spec">
                            <span class="stream-badge ${s.quality.includes('1080') ? 'hd' : ''}">${s.quality}</span>
                            <span style="font-weight: 500;">${s.format}</span>
                            <span style="color: var(--text-dim); font-size: 12px;">${s.size_mb ? s.size_mb + ' MB' : 'DASH Master'}</span>
                            <span style="color: var(--text-dim); font-size: 12px;">${s.codec || ''}</span>
                        </div>
                        <div style="display: flex; gap: 6px;">
                            <button class="btn-ghost" onclick="play('${encodeURIComponent(JSON.stringify(s))}')">Play</button>
                            <a class="btn-ghost" href="${s.url}" target="_blank">Open Raw</a>
                            <button class="btn-ghost" onclick="copyUrl('${s.url}')">Copy</button>
                        </div>
                    </div>
                `).join("");

                const subs = capRes.captions || [];
                const subPicker = document.getElementById("subPicker");
                subPicker.innerHTML = '<option value="">Subtitles Off</option>' + subs.map(sub => `
                    <option value="${sub.url}">${sub.language}</option>
                `).join("");

            } catch (err) {
                streamList.innerHTML = `<div style="padding: 12px; color: #ef4444; font-size: 13px;">Failed: ${err.message}</div>`;
            }
        }

        function play(encoded) {
            const stream = JSON.parse(decodeURIComponent(encoded));
            const player = document.getElementById("player");
            const container = document.getElementById("playerContainer");
            container.style.display = "flex";
            document.getElementById("playerStatus").textContent = `Playing: ${stream.quality} ${stream.format}`;
            player.src = stream.url;
            player.play().catch(() => {});
        }

        function copyUrl(url) {
            navigator.clipboard.writeText(url).then(() => alert("Stream URL copied to clipboard!"));
        }

        function switchSubtitle(url) {
            const player = document.getElementById("player");
            player.querySelectorAll("track").forEach(t => t.remove());
            if (!url) return;
            const t = document.createElement("track");
            t.kind = "captions";
            t.label = "Selected";
            t.srclang = "en";
            t.src = url;
            t.default = true;
            player.appendChild(t);
        }
    </script>
</body>
</html>
"""
    return _html_response(
        request,
        html_content,
        "public, max-age=300, s-maxage=300",
    )

WEB_INDEX_PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), "web", "index.html")

@app.get("/web", include_in_schema=False)
@app.get("/web/", include_in_schema=False)
def web_ui():
    if not os.path.isfile(WEB_INDEX_PATH):
        raise HTTPException(status_code=404, detail="web/index.html not found")
    return FileResponse(WEB_INDEX_PATH, media_type="text/html")

SUBJECT_ID_RE = re.compile(r"^\d{1,25}$")
DETAIL_PATH_RE = re.compile(r"^[A-Za-z0-9][A-Za-z0-9._~-]{0,119}$")
SORT_RE = re.compile(r"^[A-Za-z_]{1,32}$")
GENRE_RE = re.compile(r"^[A-Za-z0-9 &'().-]{1,40}$")
APP_STARTED = time.monotonic()

CATALOG_CHANNELS: Dict[str, int] = {"movies": 1, "series": 2}
CATALOG_GENRE_CACHE_TTL = CACHE_TTL_FILTERS
_catalog_genre_cache: Dict[int, Tuple[float, List[Dict[str, str]]]] = {}
_catalog_genre_lock = threading.Lock()


def _validate_subject_id(subject_id: str) -> str:
    if not SUBJECT_ID_RE.match(subject_id or ""):
        raise HTTPException(
            status_code=422,
            detail="subject_id tidak valid.",
            headers={"X-Error-Code": "INVALID_INPUT"},
        )
    return subject_id


def _validate_detail_path(detail_path: Optional[str]) -> Optional[str]:
    if detail_path is None:
        return None
    cleaned = detail_path.strip()
    if not cleaned:
        return None
    if not DETAIL_PATH_RE.match(cleaned):
        raise HTTPException(
            status_code=422,
            detail="detail_path tidak valid.",
            headers={"X-Error-Code": "INVALID_INPUT"},
        )
    return cleaned


def _validate_sort(sort: str) -> str:
    if not SORT_RE.match(sort or ""):
        raise HTTPException(
            status_code=422,
            detail="sort tidak valid.",
            headers={"X-Error-Code": "INVALID_INPUT"},
        )
    return sort


def _normalize_genre(raw: Optional[str]) -> Optional[str]:
    if raw is None:
        return None
    cleaned = str(raw).strip()
    if not cleaned or cleaned.upper() == "ALL":
        return None
    if not GENRE_RE.match(cleaned):
        raise HTTPException(
            status_code=422,
            detail="genre tidak valid.",
            headers={"X-Error-Code": "INVALID_INPUT"},
        )
    return cleaned


def _channel_for_catalog(name: str) -> int:
    channel = CATALOG_CHANNELS.get(str(name or "").lower())
    if channel is None:
        raise HTTPException(
            status_code=422,
            detail="channel tidak valid.",
            headers={"X-Error-Code": "INVALID_INPUT"},
        )
    return channel


def _search_suggest_sync(query: str) -> List[Dict[str, Any]]:
    url = f"{API_BASE}/subject/search-suggest"
    headers = {"User-Agent": WEB_UPSTREAM_UA, "Referer": "https://moviebox.ph/"}
    try:
        resp = engine.session.post(url, headers=headers, json={"keyword": query, "perPage": 10}, timeout=15)
        if resp.status_code != 200:
            logger.warning(
                json.dumps({"event": "suggest_upstream_status", "status": resp.status_code})
            )
            return []
        raw = resp.json().get("data", {}).get("items", [])
    except Exception as exc:
        logger.warning(
            json.dumps({"event": "suggest_failed", "error": type(exc).__name__})
        )
        return []
    suggestions = []
    for item in raw:
        if not isinstance(item, dict):
            continue
        sub = item.get("subject") or {}
        suggestions.append({
            "title": sub.get("title") or item.get("word") or item.get("title"),
            "slug": sub.get("detailPath") or item.get("detailPath"),
            "subject_id": str(sub.get("subjectId") or item.get("subjectId")),
        })
    return suggestions


def _fetch_catalog_filter_options(channel_id: int) -> List[Dict[str, str]]:
    url = f"{API_BASE}/filter"
    resp = engine.session.get(
        url,
        params={"channelId": channel_id},
        headers={"User-Agent": WEB_UPSTREAM_UA, "Referer": "https://moviebox.ph/"},
        timeout=20,
    )
    if resp.status_code != 200:
        raise HTTPException(
            status_code=502,
            detail=f"Filter options upstream returned HTTP {resp.status_code}",
            headers={"X-Error-Code": "UPSTREAM_ERROR"},
        )
    data = (resp.json().get("data") or {}).get("filterItemsData") or {}
    genres: List[Dict[str, str]] = []
    seen: set[str] = set()
    for group in data.get("typeList") or []:
        if not isinstance(group, dict):
            continue
        for item in group.get("items") or []:
            if not isinstance(item, dict) or item.get("filterType") != "genre":
                continue
            for val in item.get("filterVals") or []:
                if not isinstance(val, dict):
                    continue
                gid = str(val.get("id") or "").strip()
                name = str(val.get("name") or gid).strip()
                if not gid or gid.upper() == "ALL" or gid.lower() in seen:
                    continue
                seen.add(gid.lower())
                genres.append({"id": gid, "name": name or gid})
            break
    return genres


def _get_catalog_filter_options(channel_id: int, force_refresh: bool = False) -> List[Dict[str, str]]:
    now = time.time()
    if not force_refresh:
        with _catalog_genre_lock:
            cached = _catalog_genre_cache.get(channel_id)
            if cached and now - cached[0] < CATALOG_GENRE_CACHE_TTL:
                return list(cached[1])
    options = _fetch_catalog_filter_options(channel_id)
    with _catalog_genre_lock:
        _catalog_genre_cache[channel_id] = (now, list(options))
    return options


def _resolve_catalog_genre(channel_id: int, genre: Optional[str]) -> Optional[str]:
    cleaned = _normalize_genre(genre)
    if not cleaned:
        return None
    try:
        options = _get_catalog_filter_options(channel_id)
    except Exception as exc:
        if isinstance(exc, HTTPException):
            logger.warning(
                json.dumps({"event": "catalog_filters_failed", "channel_id": channel_id, "code": exc.status_code})
            )
        else:
            logger.warning(
                json.dumps({"event": "catalog_filters_failed", "channel_id": channel_id, "error": type(exc).__name__})
            )
        # Upstream option list is advisory; allow a safe-looking genre rather than breaking the page.
        return cleaned

    for item in options:
        if cleaned.lower() == item["id"].lower() or cleaned.lower() == item["name"].lower():
            return item["id"]
    raise HTTPException(
        status_code=422,
        detail="genre tidak valid.",
        headers={"X-Error-Code": "INVALID_INPUT"},
    )


def _catalog_sync(
    channel_id: int,
    page: int,
    per_page: int,
    sort: str,
    genre: Optional[str] = None,
) -> Dict[str, Any]:
    url = f"{API_BASE}/subject/filter"
    payload: Dict[str, Any] = {
        "channelId": channel_id,
        "page": page,
        "perPage": per_page,
        "sort": sort,
    }
    if genre:
        payload["genre"] = genre
    resp = engine.session.post(
        url,
        headers={"User-Agent": WEB_UPSTREAM_UA, "Referer": "https://moviebox.ph/"},
        json=payload,
        timeout=20,
    )
    if resp.status_code != 200:
        raise HTTPException(
            status_code=502,
            detail=f"Catalog upstream returned HTTP {resp.status_code}",
            headers={"X-Error-Code": "UPSTREAM_ERROR"},
        )
    data = resp.json().get("data", {})
    raw = data.get("items") or data.get("subjects") or []
    pager = data.get("pager") if isinstance(data.get("pager"), dict) else {}
    total_raw = pager.get("totalCount")
    try:
        total = int(total_raw) if total_raw is not None else len(raw)
    except (TypeError, ValueError):
        total = len(raw)
    # Upstream returns 1_000_000 as a sentinel for "many"; don't surface it as a real count.
    total_known = total if 0 <= total < 100000 else 0
    has_more = bool(pager.get("hasMore")) if "hasMore" in pager else len(raw) >= per_page
    return {
        "page": page,
        "per_page": per_page,
        "total": total_known,
        "has_more": has_more,
        "items": [
            {
                "title": s.get("title"),
                "subject_id": str(s.get("subjectId")),
                "detail_path": s.get("detailPath"),
                "cover": s.get("cover", {}).get("url") if isinstance(s.get("cover"), dict) else None,
                "rating": s.get("imdbRatingValue"),
                "year": s.get("releaseDate", "")[:4] if s.get("releaseDate") else None,
                "genre": s.get("genre") or "",
            }
            for s in raw
            if isinstance(s, dict)
        ],
    }


def _home_sync() -> Dict[str, Any]:
    url = f"{API_BASE}/home?host=moviebox.ph"
    resp = engine.session.get(
        url,
        headers={"User-Agent": WEB_UPSTREAM_UA, "Referer": "https://moviebox.ph/"},
        timeout=20,
    )
    if resp.status_code != 200:
        raise HTTPException(
            status_code=502,
            detail=f"Home upstream returned HTTP {resp.status_code}",
            headers={"X-Error-Code": "UPSTREAM_ERROR"},
        )
    return resp.json()


async def _cached_football(
    request: Request,
    cache_key: str,
    ttl: int,
    loader: Any,
    cache_control: str,
) -> Response:
    cached = response_cache.get(cache_key)
    if cached is not None:
        return _cached_response(request, cached, cache_control, "HIT")
    try:
        entry, hit = await response_cache.get_or_load(cache_key, ttl, loader)
    except HTTPException as exc:
        stale = response_cache.get_stale(cache_key, max_age=3600)
        if stale is not None and exc.status_code in {429, 502, 503, 504}:
            response = _cached_response(request, stale, cache_control, "STALE")
            response.headers["X-Error-Code"] = "STALE_DATA"
            return response
        raise
    return _cached_response(request, entry, cache_control, "HIT" if hit else "MISS")


@app.get("/robots.txt", include_in_schema=False)
async def robots_txt() -> PlainTextResponse:
    # The API is a private data layer; search engines should index the web app
    # only, never upstream-derived JSON endpoints.
    return PlainTextResponse("User-agent: *\nDisallow: /\n")


@app.get("/health")
async def health() -> Dict[str, Any]:
    return {
        "status": "ok",
        "version": "2.7.0",
        "uptime_sec": round(time.monotonic() - APP_STARTED, 1),
        "cache": response_cache.stats(),
        "playback_cache": playback_resolver.stats(),
        "proxy": stream_proxy.stats(),
        "football_keys": football_engine.key_status(),
        "legacy_stream": ENABLE_LEGACY_STREAM,
        "region": os.getenv("VERCEL_REGION", ""),
        "upstream": {
            "proxy": bool(UPSTREAM_PROXY),
            "ua_custom": UPSTREAM_UA != MODERN_USER_AGENT,
        },
    }


@app.get("/search")
async def search(
    request: Request,
    q: str = Query(..., min_length=1, max_length=200),
    page: int = Query(1, ge=1, le=500),
    # The engine clamps to the upstream limit (20); accept a wider range here so
    # a caller asking for more gets a smaller page instead of an upstream 400.
    per_page: int = Query(20, ge=1, le=50),
):
    query = q.strip()
    cache_key = f"search:{query.lower()}:{page}:{per_page}"

    async def loader() -> Dict[str, Any]:
        data = await _run_upstream(engine.search_page, query, page=page, per_page=per_page)
        return {
            "query": query,
            "page": data.get("page", page),
            "per_page": data.get("per_page", per_page),
            "has_more": bool(data.get("has_more")),
            "results": data.get("results", []),
        }

    return await _cached_json(
        request,
        cache_key,
        CACHE_TTL_SEARCH,
        loader,
        "public, max-age=120, s-maxage=120, stale-while-revalidate=300",
    )


@app.get("/search/suggest")
async def search_suggest(
    request: Request,
    q: str = Query(..., min_length=1, max_length=200),
):
    query = q.strip()

    async def loader() -> Dict[str, Any]:
        suggestions = await _run_upstream(_search_suggest_sync, query)
        return {"suggestions": suggestions}

    return await _cached_json(
        request,
        f"suggest:{query.lower()}",
        CACHE_TTL_SUGGEST,
        loader,
        "public, max-age=300, s-maxage=300, stale-while-revalidate=600",
    )


@app.get("/detail/{subject_id}")
async def get_detail(request: Request, subject_id: str):
    subject_id = _validate_subject_id(subject_id)

    async def loader() -> Dict[str, Any]:
        return await _run_upstream(engine.get_details, subject_id)

    return await _cached_json(
        request,
        f"detail:{subject_id}",
        CACHE_TTL_DETAIL,
        loader,
        "public, max-age=600, s-maxage=600, stale-while-revalidate=1800",
    )


@app.get("/episodes/{subject_id}")
async def get_episodes(request: Request, subject_id: str):
    subject_id = _validate_subject_id(subject_id)

    async def loader() -> Dict[str, Any]:
        seasons = await _run_upstream(engine.get_episodes, subject_id)
        return {"subject_id": subject_id, "seasons": seasons}

    return await _cached_json(
        request,
        f"episodes:{subject_id}",
        CACHE_TTL_DETAIL,
        loader,
        "public, max-age=600, s-maxage=600, stale-while-revalidate=1800",
    )


@app.get("/api/stream/{subject_id}")
async def get_streams(
    subject_id: str,
    se: int = Query(0, ge=0, le=10000),
    ep: int = Query(0, ge=0, le=10000),
    detail_path: Optional[str] = None,
):
    if not ENABLE_LEGACY_STREAM:
        raise HTTPException(
            status_code=404,
            detail="Legacy endpoint disabled. Use /api/playback/{subject_id}.",
            headers={"X-Error-Code": "ENDPOINT_DISABLED"},
        )
    subject_id = _validate_subject_id(subject_id)
    detail_path = _validate_detail_path(detail_path)
    streams, _status = await playback_resolver.get_streams(
        subject_id,
        season=se,
        episode=ep,
        detail_path=detail_path,
    )
    return {
        "subject_id": subject_id,
        "season": se,
        "episode": ep,
        "count": len(streams),
        "streams": streams,
    }


@app.get("/api/playback/{subject_id}")
async def get_playback(
    subject_id: str,
    se: int = Query(0, ge=0, le=10000),
    ep: int = Query(0, ge=0, le=10000),
    detail_path: Optional[str] = None,
):
    subject_id = _validate_subject_id(subject_id)
    detail_path = _validate_detail_path(detail_path)
    streams, resolve_status = await playback_resolver.get_streams(
        subject_id,
        season=se,
        episode=ep,
        detail_path=detail_path,
    )
    safe_streams = []
    for stream in streams:
        # Provider names embed CDN hostnames ("Web CDN (cdn.example.com)").
        # Strip parenthetical details so the response never reveals where the
        # stream is coming from while keeping the generic source label.
        raw_source = str(stream.get("source") or "")
        safe_source = re.sub(r"\s*\([^)]*\)", "", raw_source).strip() or "Server"
        item = {
            "source": safe_source,
            "format": stream.get("format") or "",
            "quality": stream.get("quality") or "",
            "quality_value": int(stream.get("quality_value") or 0),
            "resolution_tag": stream.get("resolution_tag") or "",
            "size_mb": stream.get("size_mb") or 0,
            "codec": stream.get("codec") or "",
            "duration_sec": stream.get("duration_sec"),
            "url": "",
            "proxy_url": "",
            "playable": False,
        }
        upstream_url = str(stream.get("url") or "")
        kind = _classify_stream_url(upstream_url, stream.get("format"))
        if kind in {"video", "hls"}:
            try:
                token = stream_proxy.create_source(
                    upstream_url,
                    stream.get("headers"),
                    kind=kind,
                    subject_id=subject_id,
                    season=se,
                    episode=ep,
                    detail_path=detail_path,
                    source=item["source"],
                    quality_value=item["quality_value"],
                    stream_format=item["format"],
                    refreshable=True,
                )
            except ValueError:
                item["reason"] = "URL sumber tidak valid."
            else:
                proxy_path = stream_proxy.proxy_path(token, kind, upstream_url)
                item["url"] = proxy_path
                item["proxy_url"] = proxy_path
                item["playable"] = True
        elif kind == "dash":
            item["reason"] = "MPEG-DASH belum didukung pemutar HTML5."
        else:
            item["reason"] = "Format sumber tidak didukung."
        safe_streams.append(item)

    payload: Dict[str, Any] = {
        "subject_id": subject_id,
        "season": se,
        "episode": ep,
        "count": len(safe_streams),
        "streams": safe_streams,
    }
    response = JSONResponse(payload)
    if not safe_streams:
        response.headers["X-Error-Code"] = "NO_SOURCE"
        response.headers["X-Resolver-Status"] = resolve_status
    return response


@app.get("/api/proxy/stream/{token}/{filename:path}")
@app.head("/api/proxy/stream/{token}/{filename:path}")
async def proxy_stream(token: str, filename: str, request: Request):
    del filename  # The path suffix exists only so the player can detect the format.
    entry = stream_proxy.get(token)
    if not entry:
        raise HTTPException(
            status_code=404,
            detail="Sesi stream tidak ditemukan atau sudah kedaluwarsa.",
            headers={"X-Error-Code": "INVALID_STREAM_TOKEN"},
        )
    if entry.get("kind") == "hls":
        return await stream_proxy.manifest_response(entry)
    return await stream_proxy.media_response(request, entry)


@app.get("/api/stream/{subject_id}/captions")
async def get_captions(
    subject_id: str,
    se: int = Query(0, ge=0, le=10000),
    ep: int = Query(0, ge=0, le=10000),
    stream_id: Optional[str] = Query(None, max_length=64),
):
    subject_id = _validate_subject_id(subject_id)
    subs = await _run_upstream(
        engine.get_subtitles,
        subject_id,
        stream_id=stream_id,
        season=se,
        episode=ep,
    )
    # Subtitle files live on provider CDNs. Route them through the same opaque
    # proxy so the browser never sees the upstream subtitle URL.
    safe_subs = []
    for sub in subs or []:
        if not isinstance(sub, dict):
            continue
        upstream = str(sub.get("url") or "")
        if not upstream.lower().startswith(("http://", "https://")):
            continue
        try:
            token = stream_proxy.create_source(
                upstream,
                None,
                kind="video",
                reuse=True,
            )
        except ValueError:
            continue
        safe_subs.append(
            {
                "id": str(sub.get("id") or ""),
                "language": sub.get("language") or "English",
                "code": sub.get("code") or "",
                "size": sub.get("size"),
                "url": stream_proxy.proxy_path(token, "video", upstream),
            }
        )
    return {
        "subject_id": subject_id,
        "season": se,
        "episode": ep,
        "count": len(safe_subs),
        "captions": safe_subs,
    }


@app.get("/filters")
async def get_filters(
    request: Request,
    channel: str = Query("movies"),
):
    channel_id = _channel_for_catalog(channel)

    async def loader() -> Dict[str, Any]:
        options = await _run_upstream(_get_catalog_filter_options, channel_id)
        return {"channel": channel.lower(), "genres": options}

    return await _cached_json(
        request,
        f"filters:{channel_id}",
        CACHE_TTL_FILTERS,
        loader,
        "public, max-age=3600, s-maxage=3600, stale-while-revalidate=86400",
    )


@app.get("/movies")
async def get_movies(
    request: Request,
    page: int = Query(1, ge=1, le=500),
    per_page: int = Query(24, ge=1, le=100),
    sort: str = "RECOMMEND",
    genre: Optional[str] = Query(None, max_length=40),
):
    sort = _validate_sort(sort)
    genre_name = _normalize_genre(genre)
    channel_id = CATALOG_CHANNELS["movies"]

    async def loader() -> Dict[str, Any]:
        resolved_genre = await _run_upstream(_resolve_catalog_genre, channel_id, genre_name)
        return await _run_upstream(_catalog_sync, channel_id, page, per_page, sort, resolved_genre)

    cache_genre = (genre_name or "ALL").lower()
    return await _cached_json(
        request,
        f"movies:{page}:{per_page}:{sort}:{cache_genre}",
        CACHE_TTL_CATALOG,
        loader,
        "public, max-age=300, s-maxage=300, stale-while-revalidate=900",
    )


@app.get("/tv-series")
async def get_tv_series(
    request: Request,
    page: int = Query(1, ge=1, le=500),
    per_page: int = Query(24, ge=1, le=100),
    sort: str = "RECOMMEND",
    genre: Optional[str] = Query(None, max_length=40),
):
    sort = _validate_sort(sort)
    genre_name = _normalize_genre(genre)
    channel_id = CATALOG_CHANNELS["series"]

    async def loader() -> Dict[str, Any]:
        resolved_genre = await _run_upstream(_resolve_catalog_genre, channel_id, genre_name)
        return await _run_upstream(_catalog_sync, channel_id, page, per_page, sort, resolved_genre)

    cache_genre = (genre_name or "ALL").lower()
    return await _cached_json(
        request,
        f"tv-series:{page}:{per_page}:{sort}:{cache_genre}",
        CACHE_TTL_CATALOG,
        loader,
        "public, max-age=300, s-maxage=300, stale-while-revalidate=900",
    )


@app.get("/home")
async def get_home(request: Request):
    async def loader() -> Dict[str, Any]:
        return await _run_upstream(_home_sync)

    return await _cached_json(
        request,
        "home",
        CACHE_TTL_HOME,
        loader,
        "public, max-age=60, s-maxage=60, stale-while-revalidate=240",
    )


@app.get("/football/live")
async def football_live(request: Request, page: int = Query(1, ge=1, le=100)):
    async def loader() -> Dict[str, Any]:
        data = await _run_upstream(football_engine.get_matches, page=page, status="live")
        return {"status": "live", "page": page, **data}

    return await _cached_football(
        request,
        f"football:live:{page}",
        CACHE_TTL_FOOTBALL_LIVE,
        loader,
        "public, max-age=15, s-maxage=15, stale-while-revalidate=30",
    )


@app.get("/football/upcoming")
async def football_upcoming(request: Request, page: int = Query(1, ge=1, le=100)):
    async def loader() -> Dict[str, Any]:
        data = await _run_upstream(football_engine.get_matches, page=page, status="vs")
        return {"status": "vs", "page": page, **data}

    return await _cached_football(
        request,
        f"football:upcoming:{page}",
        CACHE_TTL_FOOTBALL_UPCOMING,
        loader,
        "public, max-age=60, s-maxage=60, stale-while-revalidate=120",
    )


@app.get("/football/direct")
async def football_direct(request: Request, page: int = Query(1, ge=1, le=100)):
    async def loader() -> Dict[str, Any]:
        data = await _run_upstream(football_engine.get_matches, page=page, direct=True)
        return {"status": "direct", "page": page, **data}

    return await _cached_football(
        request,
        f"football:direct:{page}",
        CACHE_TTL_FOOTBALL_LIVE,
        loader,
        "public, max-age=15, s-maxage=15, stale-while-revalidate=30",
    )


@app.get("/football/matches")
async def football_matches(
    request: Request,
    date: str = Query(..., pattern=r"^\d{8}$", description="Tanggal pertandingan format DDMMYYYY"),
    page: int = Query(1, ge=1, le=100),
):
    async def loader() -> Dict[str, Any]:
        data = await _run_upstream(football_engine.get_matches, page=page, date=date)
        return {"date": date, "page": page, **data}

    return await _cached_football(
        request,
        f"football:date:{date}:{page}",
        CACHE_TTL_FOOTBALL_LIVE,
        loader,
        "public, max-age=15, s-maxage=15, stale-while-revalidate=30",
    )


@app.get("/football/leagues")
async def football_leagues(request: Request, page: int = Query(1, ge=1, le=100)):
    async def loader() -> Dict[str, Any]:
        data = await _run_upstream(football_engine.get_leagues, page=page)
        return {"page": page, **data}

    return await _cached_football(
        request,
        f"football:leagues:{page}",
        CACHE_TTL_FOOTBALL_LEAGUES,
        loader,
        "public, max-age=3600, s-maxage=3600, stale-while-revalidate=600",
    )


class AnimeKitaEngine:
    _instance = None

    def __init__(self):
        self.base_url = "https://apps.animekita.org/api/v1.1.9"
        # Use httpx with settings that work better in serverless environments
        self.client = httpx.Client(
            timeout=httpx.Timeout(connect=15.0, read=30.0, write=15.0, pool=15.0),
            follow_redirects=True,
            headers={
                "User-Agent": "Dart/3.1 (dart:io)",
                "Accept": "application/json, text/plain, */*",
                "Accept-Encoding": "gzip, deflate",
                "Connection": "keep-alive",
                
            },
            verify=True,
        )
        self._genres = [
            'action', 'adventure', 'comedy', 'demons', 'drama', 'ecchi', 'fantasy', 'game', 'harem', 'historical', 'horror', 'josei', 'magic', 'martial-arts', 'mecha', 'military', 'music', 'mystery', 'psychological', 'parody', 'police', 'romance', 'samurai', 'school', 'sci-fi', 'seinen', 'shoujo', 'shoujo-ai', 'shounen', 'slice-of-life', 'sports', 'space', 'super-power', 'supernatural', 'thriller', 'vampire', 'yaoi', 'yuri'
        ]

    @classmethod
    def get_instance(cls) -> "AnimeKitaEngine":
        if cls._instance is None:
            cls._instance = AnimeKitaEngine()
        return cls._instance

    def close(self) -> None:
        try:
            self.client.close()
        except Exception:
            pass

    def _get(self, path: str, params: Optional[Dict[str, Any]] = None) -> Any:
        try:
            resp = self.client.get(f"{self.base_url}/{path}", params=params)
            resp.raise_for_status()
            try:
                return resp.json()
            except ValueError:
                # A WAF block or challenge page can be served as HTTP 200 HTML.
                logger.error(
                    json.dumps(
                        {
                            "event": "animekita_invalid_json",
                            "path": path,
                            "status": resp.status_code,
                            "content_type": resp.headers.get("content-type"),
                        }
                    )
                )
                raise HTTPException(status_code=502, detail="AnimeKita upstream returned an invalid response")
        except httpx.HTTPStatusError as exc:
            status = exc.response.status_code if exc.response is not None else None
            logger.error(
                json.dumps(
                    {
                        "event": "animekita_http_status_error",
                        "path": path,
                        "status": status,
                        "reason": exc.response.reason_phrase if exc.response is not None else None,
                    }
                )
            )
            if status == 403:
                raise HTTPException(status_code=403, detail="AnimeKita upstream access denied")
            elif status == 429:
                raise HTTPException(status_code=429, detail="AnimeKita rate limited")
            elif status and 500 <= status < 600:
                raise HTTPException(status_code=502, detail="AnimeKita upstream server error")
            else:
                raise HTTPException(status_code=502, detail="AnimeKita upstream error")
        except httpx.TimeoutException as exc:
            logger.error(
                json.dumps(
                    {
                        "event": "animekita_timeout",
                        "path": path,
                        "exc_type": type(exc).__name__,
                        "exc_msg": str(exc),
                    }
                )
            )
            raise HTTPException(status_code=504, detail="AnimeKita request timeout")
        except httpx.ConnectError as exc:
            logger.error(
                json.dumps(
                    {
                        "event": "animekita_connect_error",
                        "path": path,
                        "exc_type": type(exc).__name__,
                        "exc_msg": str(exc),
                    }
                )
            )
            raise HTTPException(status_code=503, detail="AnimeKita upstream unavailable")
        except httpx.ReadTimeout as exc:
            logger.error(
                json.dumps(
                    {
                        "event": "animekita_read_timeout",
                        "path": path,
                        "exc_type": type(exc).__name__,
                        "exc_msg": str(exc),
                    }
                )
            )
            raise HTTPException(status_code=504, detail="AnimeKita request timeout")
        except httpx.RemoteProtocolError as exc:
            logger.error(
                json.dumps(
                    {
                        "event": "animekita_remote_protocol_error",
                        "path": path,
                        "exc_type": type(exc).__name__,
                        "exc_msg": str(exc),
                    }
                )
            )
            raise HTTPException(status_code=502, detail="AnimeKita upstream error")
        except httpx.RequestError as exc:
            logger.error(
                json.dumps(
                    {
                        "event": "animekita_request_error",
                        "path": path,
                        "exc_type": type(exc).__name__,
                        "exc_msg": str(exc),
                    }
                )
            )
            raise HTTPException(status_code=503, detail=f"AnimeKita request failed: {exc}")

    def new_uploads(self, page: str = "1") -> Any:
        if page and not str(page).isdigit():
            raise HTTPException(status_code=400, detail="Invalid page input")
        return self._get("baruupload.php", {"page": page})

    def movie_list(self) -> Any:
        return self._get("movie.php")

    def schedule(self) -> Any:
        return self._get("jadwal.php")

    def anime_list(self) -> Any:
        return self._get("anime-list.php")

    def genre(self, genre: str, page: str = "1") -> Any:
        if genre not in self._genres:
            raise HTTPException(status_code=400, detail=f"List available genres: {', '.join(self._genres)}")
        if page and not str(page).isdigit():
            raise HTTPException(status_code=400, detail="Invalid page input")
        return self._get("genreseries.php", {"url": f"{genre}/", "page": page})

    def search(self, query: str) -> Any:
        if not query:
            raise HTTPException(status_code=400, detail="Query is required")
        return self._get("search.php", {"keyword": query})

    def detail(self, url: str) -> Any:
        if not url:
            raise HTTPException(status_code=400, detail="Url is required")
        return self._get("series.php", {"url": url})

    def episode(self, url: str, reso: str = "720p") -> Any:
        _reso = ['320p', '480p', '720p', '1080p', '4K']
        if not url:
            raise HTTPException(status_code=400, detail="Url is required")
        if reso not in _reso:
            raise HTTPException(status_code=400, detail=f"List available resolutions: {', '.join(_reso)}")
        return self._get("chapter.php", {"url": url, "reso": reso})


animekita_engine = AnimeKitaEngine.get_instance()


@app.get("/anime/new")
async def anime_new(page: str = Query("1")):
    try:
        return await _run_anime(animekita_engine.new_uploads, page)
    except HTTPException:
        raise
    except Exception as exc:
        logger.error(
            json.dumps(
                {
                    "event": "anime_route_exception",
                    "route": "/anime/new",
                    "exc_type": type(exc).__name__,
                    "exc_msg": str(exc),
                }
            )
        )
        raise HTTPException(status_code=502, detail="AnimeKita upstream error")


@app.get("/anime/movies")
async def anime_movies():
    return await _run_anime(animekita_engine.movie_list)


@app.get("/anime/schedule")
async def anime_schedule():
    return await _run_anime(animekita_engine.schedule)


@app.get("/anime/list")
async def anime_list():
    return await _run_anime(animekita_engine.anime_list)


@app.get("/anime/genre/{genre}")
async def anime_genre(genre: str, page: str = Query("1")):
    return await _run_anime(animekita_engine.genre, genre, page)


@app.get("/anime/search")
async def anime_search(q: str = Query(None), keyword: str = Query(None), query: str = Query(None), s: str = Query(None)):
    search_term = q or keyword or query or s or ""
    return await _run_anime(animekita_engine.search, search_term)


@app.get("/anime/detail")
async def anime_detail(url: str = Query(...)):
    return await _run_anime(animekita_engine.detail, url)


@app.get("/anime/episode")
async def anime_episode(url: str = Query(...), reso: str = Query("720p")):
    return await _run_anime(animekita_engine.episode, url, reso)


def _enable_head_for_get_routes(application: FastAPI) -> None:
    """Answer HEAD for every GET route.

    Starlette does not add HEAD implicitly (unlike Flask), so monitors, CDNs and
    `curl -I` used to receive 405 on otherwise cacheable endpoints. HEAD reuses
    the GET handler; the server drops the body and keeps the headers.
    """
    from fastapi.routing import APIRoute

    for route in application.router.routes:
        methods = getattr(route, "methods", None)
        if isinstance(route, APIRoute) and methods and "GET" in methods:
            methods.add("HEAD")


_enable_head_for_get_routes(app)


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("api:app", host="0.0.0.0", port=8000, reload=True)

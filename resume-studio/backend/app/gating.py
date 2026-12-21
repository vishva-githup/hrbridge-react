"""Account gate + request log, enforced for every /api call in one place.

Public (no account needed): signup, login, viewing a shared link and its
stats, the health check, and the format/theme catalogs (reference data
with no user content — the signed-out landing renders its format showcase
from them). Everything else needs a Bearer session token. Signed-out
visitors never see app UI at all — the landing page is marketing plus the
public catalog; the nav hides every app entry point until sign-in.

Every gated call is logged (method, path, account, status, latency) so
the admin portal's action feed shows real usage, not just feedback
events. Logging never breaks a request.

The auth lookup and the log insert are synchronous psycopg calls. Running
them inline in this async middleware would stall the event loop for every
concurrent request, so both run in a worker thread. Costly endpoints
(AI rewrites, scoring, rendering) carry generous per-account rate limits:
the limits exist to stop runaway loops and key abuse, not to ration
normal editing (the editor itself fires render+score+rewrite per pause).
"""
from __future__ import annotations

import threading
import time
from collections import deque

import anyio
from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app import auth
from app import db as store

_PUBLIC: tuple[tuple[str, str], ...] = (
    ("POST", "/api/auth/signup"),
    ("POST", "/api/auth/login"),
    ("POST", "/api/auth/reset-password"),
    # Public catalog: reference data with no user content. The signed-out
    # landing renders its format showcase from these; gating them would
    # bounce every visitor to login via the client's 401 handler.
    ("GET", "/api/formats"),
    ("GET", "/api/themes"),
)


def _is_public(method: str, path: str) -> bool:
    if (method, path) in _PUBLIC:
        return True
    if method == "GET" and (path == "/api/share" or path.startswith("/api/share/")):
        return True
    return False


def _token(request: Request) -> str | None:
    authorization = request.headers.get("authorization", "")
    if authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()
        return token or None
    return None


# Per-account sliding-window limits (requests per 60s) for costly classes.
# In-memory per process: with multiple workers the effective limit scales
# with worker count, which is acceptable for cost control.
_RATE_WINDOW = 60.0
_BUCKETS: dict[str, deque[float]] = {}
_BUCKETS_LOCK = threading.Lock()


def _bucket_for(method: str, path: str) -> tuple[str, int] | None:
    if method != "POST":
        return None
    if (
        path.startswith("/api/ai/")
        or path.startswith("/api/rewrite/")
        or path in ("/api/clarity", "/api/tailor-apply", "/api/tailor-check", "/api/improve")
    ):
        return ("cost", 120)
    if path == "/api/ats/score":
        return ("score", 600)
    if path in ("/api/render", "/api/export-docx"):
        return ("render", 900)
    return None


def _rate_limited(user_id: str, method: str, path: str) -> bool:
    bucket = _bucket_for(method, path)
    if bucket is None or not user_id:
        return False
    name, limit = bucket
    now = time.time()
    key = f"{user_id}:{name}"
    with _BUCKETS_LOCK:
        hits = _BUCKETS.get(key)
        if hits is None:
            hits = deque()
            _BUCKETS[key] = hits
        while hits and hits[0] <= now - _RATE_WINDOW:
            hits.popleft()
        if len(hits) >= limit:
            return True
        hits.append(now)
        if len(_BUCKETS) > 10000:  # keep the map from growing without bound
            for stale in [k for k, v in _BUCKETS.items() if not v or v[-1] <= now - _RATE_WINDOW]:
                del _BUCKETS[stale]
    return False


def install(app: FastAPI) -> None:
    @app.middleware("http")
    async def gate_and_log(request: Request, call_next):  # type: ignore[no-untyped-def]
        path = request.url.path
        if not path.startswith("/api"):
            return await call_next(request)
        started = time.time()
        user: dict | None = None
        if not _is_public(request.method, path):
            user = await anyio.to_thread.run_sync(auth.get_user_by_token, _token(request))
        if user is None and not _is_public(request.method, path):
            try:
                await anyio.to_thread.run_sync(
                    store.execute,
                    "INSERT INTO request_log (id, user_id, method, path, status, ms, created_at)"
                    " VALUES (%s, '', %s, %s, 401, 0, %s)",
                    (store.new_id("req"), request.method, path[:300], store.now()),
                )
            except Exception:  # noqa: BLE001, S110 - logging never breaks requests
                pass
            return JSONResponse(
                status_code=401,
                content={"detail": "Sign in to continue."},
            )
        if user is not None and _rate_limited(str(user.get("id") or ""), request.method, path):
            response = JSONResponse(
                status_code=429,
                content={"detail": "Too many requests. Slow down a moment, then try again."},
            )
        else:
            response = await call_next(request)
        try:
            ms = max(0, int((time.time() - started) * 1000))
            await anyio.to_thread.run_sync(
                store.execute,
                "INSERT INTO request_log (id, user_id, method, path, status, ms, created_at)"
                " VALUES (%s, %s, %s, %s, %s, %s, %s)",
                (store.new_id("req"), str((user or {}).get("id") or ""),
                 request.method, path[:300], int(response.status_code), ms, store.now()),
            )
        except Exception:  # noqa: BLE001, S110 - logging never breaks requests
            pass
        return response

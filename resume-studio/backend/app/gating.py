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
"""
from __future__ import annotations

import time

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse

from app import auth
from app import db as store

_PUBLIC: tuple[tuple[str, str], ...] = (
    ("POST", "/api/auth/signup"),
    ("POST", "/api/auth/login"),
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


def install(app: FastAPI) -> None:
    @app.middleware("http")
    async def gate_and_log(request: Request, call_next):  # type: ignore[no-untyped-def]
        path = request.url.path
        if not path.startswith("/api"):
            return await call_next(request)
        started = time.time()
        user: dict | None = None
        if not _is_public(request.method, path):
            user = auth.get_user_by_token(_token(request))
        if user is None and not _is_public(request.method, path):
            try:
                store.execute(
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
        response = await call_next(request)
        try:
            ms = max(0, int((time.time() - started) * 1000))
            store.execute(
                "INSERT INTO request_log (id, user_id, method, path, status, ms, created_at)"
                " VALUES (%s, %s, %s, %s, %s, %s, %s)",
                (store.new_id("req"), str((user or {}).get("id") or ""),
                 request.method, path[:300], int(response.status_code), ms, store.now()),
            )
        except Exception:  # noqa: BLE001, S110 - logging never breaks requests
            pass
        return response

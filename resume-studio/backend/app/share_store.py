"""Public share links with view stats and optional password.

Stored in Postgres (not process memory) so links survive restarts and
deploys — a "public link" that 404s after a restart is a broken promise.
Passwords use the same salted PBKDF2 hashing as user accounts; tokens are
128-bit secrets.
"""
from __future__ import annotations

import json
import secrets

from app import auth
from app import db as store


def create_share(resume: dict, format_id: str, theme_id: str, password: str = "") -> dict:
    token = secrets.token_urlsafe(16)
    password_hash = auth.hash_password(password) if password else ""
    store.execute(
        "INSERT INTO shares (token, resume_json, format_id, theme_id, password_hash, views, created_at)"
        " VALUES (%s, %s, %s, %s, %s, 0, %s)",
        (token, json.dumps(resume or {}), format_id, theme_id, password_hash, store.now()),
    )
    return {"token": token, "views": 0}


def get_share(token: str, password: str = "") -> dict | None:
    row = store.fetchone(
        "SELECT token, resume_json, format_id, theme_id, password_hash, views FROM shares WHERE token = %s",
        (token,),
    )
    if not row:
        return None
    if row.get("password_hash") and not auth.verify_password(password or "", str(row["password_hash"])):
        return None
    try:
        resume = json.loads(row.get("resume_json") or "{}")
    except Exception:  # noqa: BLE001 - a corrupt row reads as empty, never 500s
        resume = {}
    views = int(row.get("views") or 0) + 1
    try:
        store.execute("UPDATE shares SET views = %s WHERE token = %s", (views, token))
    except Exception:  # noqa: BLE001 - view count is metadata, never blocks the read
        pass
    return {
        "token": token,
        "resume": resume,
        "format_id": row.get("format_id") or "",
        "theme_id": row.get("theme_id") or "",
        "views": views,
    }


def share_stats(token: str) -> dict | None:
    row = store.fetchone(
        "SELECT token, format_id, theme_id, views FROM shares WHERE token = %s",
        (token,),
    )
    if not row:
        return None
    return {"token": token, "views": int(row.get("views") or 0),
            "format_id": row.get("format_id") or "", "theme_id": row.get("theme_id") or ""}

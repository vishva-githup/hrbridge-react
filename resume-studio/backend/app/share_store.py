"""Public share links with view stats and optional password.

Stored in Postgres (not process memory) so links survive restarts and
deploys — a "public link" that 404s after a restart is a broken promise.
Passwords use the same salted PBKDF2 hashing as user accounts; tokens are
128-bit secrets. Shares are owned by the creating account and can be
revoked by that account; deleting the account erases its shares.
"""
from __future__ import annotations

import json

from app import auth
from app import db as store


def create_share(resume: dict, format_id: str, theme_id: str, password: str = "",
                 user_id: str = "", options: dict | None = None) -> dict:
    import secrets as _secrets

    token = _secrets.token_urlsafe(16)
    password_hash = auth.hash_password(password) if password else ""
    store.execute(
        "INSERT INTO shares (token, user_id, resume_json, format_id, theme_id, password_hash, options_json, views, created_at)"
        " VALUES (%s, %s, %s, %s, %s, %s, %s, 0, %s)",
        (token, user_id or "", json.dumps(resume or {}), format_id, theme_id,
         password_hash, json.dumps(options or {}), store.now()),
    )
    return {"token": token, "views": 0}


def _options(row: dict) -> dict:
    try:
        parsed = json.loads(row.get("options_json") or "{}")
    except Exception:  # noqa: BLE001 - a corrupt blob reads as no options
        return {}
    return parsed if isinstance(parsed, dict) else {}


def get_share(token: str, password: str = "") -> dict | None:
    row = store.fetchone(
        "SELECT token, user_id, resume_json, format_id, theme_id, password_hash, options_json, views FROM shares WHERE token = %s",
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
    # Atomic increment: concurrent views must not lose counts.
    updated = store.fetchone(
        "UPDATE shares SET views = views + 1 WHERE token = %s RETURNING views", (token,)
    )
    views = int(updated["views"]) if updated and updated.get("views") is not None else int(row.get("views") or 0) + 1
    return {
        "token": token,
        "user_id": str(row.get("user_id") or ""),
        "resume": resume,
        "format_id": row.get("format_id") or "",
        "theme_id": row.get("theme_id") or "",
        "protected": bool(row.get("password_hash")),
        "options": _options(row),
        "views": views,
    }


def delete_share(token: str, user_id: str) -> bool:
    """Revoke one owned share. Returns False when no owned row matched."""
    row = store.fetchone("SELECT token FROM shares WHERE token = %s AND user_id = %s", (token, user_id))
    if row is None:
        return False
    store.execute("DELETE FROM shares WHERE token = %s AND user_id = %s", (token, user_id))
    return True


def delete_user_shares(user_id: str) -> None:
    """Erase every share the account created (called on account deletion)."""
    store.execute("DELETE FROM shares WHERE user_id = %s", (user_id,))


def share_stats(token: str) -> dict | None:
    row = store.fetchone(
        "SELECT token, format_id, theme_id, views FROM shares WHERE token = %s",
        (token,),
    )
    if not row:
        return None
    return {"token": token, "views": int(row.get("views") or 0),
            "format_id": row.get("format_id") or "", "theme_id": row.get("theme_id") or ""}

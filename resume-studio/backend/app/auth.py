"""Accounts, ours from top to bottom.

Passwords are PBKDF2-HMAC-SHA256 with a per-user salt (stdlib only — no
native extensions to install). Sessions are random tokens; only the
SHA-256 of a token is stored, so a database copy never contains a live
login. Tokens ride in an `Authorization: Bearer` header and live 30 days.
"""
from __future__ import annotations

import hashlib
import hmac
import os
import re
import time
from typing import Annotated

from fastapi import Depends, Header, HTTPException
from pydantic import BaseModel, Field

from app import db as store

_ITERATIONS = 600_000
_SESSION_TTL_SECONDS = 30 * 24 * 3600

_EMAIL_RE = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def valid_email(email: str) -> bool:
    return bool(_EMAIL_RE.match((email or "").strip())) and len(email.strip()) <= 254


class SignupRequest(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: str = Field(min_length=3, max_length=254)
    password: str = Field(min_length=8, max_length=128)


class LoginRequest(BaseModel):
    email: str = Field(min_length=1, max_length=254)
    password: str = Field(min_length=1, max_length=128)


class PublicUser(BaseModel):
    id: str
    name: str
    email: str
    is_admin: bool = False
    created_at: float


class AuthResponse(BaseModel):
    token: str
    user: PublicUser


def hash_password(password: str) -> str:
    salt = os.urandom(16)
    digest = hashlib.pbkdf2_hmac("sha256", password.encode(), salt, _ITERATIONS)
    return f"pbkdf2_sha256${_ITERATIONS}${salt.hex()}${digest.hex()}"


def verify_password(password: str, stored: str) -> bool:
    try:
        _, iterations, salt_hex, digest_hex = stored.split("$", 3)
        expected = hashlib.pbkdf2_hmac(
            "sha256", password.encode(), bytes.fromhex(salt_hex), int(iterations)
        )
        return hmac.compare_digest(expected.hex(), digest_hex)
    except (ValueError, TypeError):
        return False


def _token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def _to_public(row: dict) -> PublicUser:
    return PublicUser(
        id=str(row["id"]), name=str(row.get("name") or ""),
        email=str(row["email"]), is_admin=bool(row.get("is_admin") or 0),
        created_at=float(row.get("created_at") or 0),
    )


def register(name: str, email: str, password: str) -> AuthResponse:
    """Create a user and its first session. Raises ValueError on bad input."""
    clean_email = (email or "").strip().lower()
    clean_name = (name or "").strip()
    if not clean_name:
        raise ValueError("Tell us your name.")
    if not valid_email(clean_email):
        raise ValueError("That email address does not look valid.")
    if len(password) < 8:
        raise ValueError("Passwords need at least 8 characters.")
    existing = store.fetchone("SELECT id FROM users WHERE email = %s", (clean_email,))
    if existing:
        raise ValueError("That email is already registered. Try signing in.")
    user_id = store.new_id("user")
    now = store.now()
    store.execute(
        "INSERT INTO users (id, email, name, password_hash, created_at) VALUES (%s, %s, %s, %s, %s)",
        (user_id, clean_email, clean_name[:120], hash_password(password), now),
    )
    token = create_session(user_id)
    row = store.fetchone("SELECT id, name, email, is_admin, created_at FROM users WHERE id = %s", (user_id,))
    assert row is not None
    return AuthResponse(token=token, user=_to_public(row))


def authenticate(email: str, password: str) -> AuthResponse:
    """Verify credentials and open a session. Raises ValueError when wrong."""
    clean_email = (email or "").strip().lower()
    row = store.fetchone(
        "SELECT id, name, email, is_admin, created_at, password_hash FROM users WHERE email = %s",
        (clean_email,),
    )
    if row is None or not verify_password(password or "", str(row.get("password_hash") or "")):
        raise ValueError("Wrong email or password.")
    # Prune expired sessions best-effort so the table stays small.
    try:
        store.execute(
            "DELETE FROM sessions WHERE user_id = %s AND expires_at <= %s",
            (str(row["id"]), store.now()),
        )
    except Exception:  # noqa: BLE001, S110 - pruning is hygiene, never blocks login
        pass
    token = create_session(str(row["id"]))
    return AuthResponse(token=token, user=_to_public(row))


def create_session(user_id: str) -> str:
    import secrets as _secrets

    token = _secrets.token_urlsafe(32)
    now = time.time()
    store.execute(
        "INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (%s, %s, %s, %s)",
        (_token_hash(token), user_id, now, now + _SESSION_TTL_SECONDS),
    )
    return token


def get_user_by_token(token: str | None) -> dict | None:
    if not token:
        return None
    row = store.fetchone(
        "SELECT u.id, u.name, u.email, u.is_admin, u.created_at FROM users u "
        "JOIN sessions s ON s.user_id = u.id "
        "WHERE s.token_hash = %s AND s.expires_at > %s",
        (_token_hash(token), time.time()),
    )
    if row is None:
        return None
    user = dict(row)
    user["is_admin"] = bool(user.get("is_admin") or 0)
    return user


def destroy_session(token: str) -> None:
    if token:
        store.execute("DELETE FROM sessions WHERE token_hash = %s", (_token_hash(token),))


async def get_current_user(
    authorization: Annotated[str | None, Header()] = None,
) -> dict:
    token = None
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()
    user = get_user_by_token(token)
    if user is None:
        raise HTTPException(status_code=401, detail="Sign in to continue.")
    return user


async def require_admin(
    user: Annotated[dict, Depends(get_current_user)],
) -> dict:
    """Admin-only routes. The admin portal is the only place server keys,
    users, job posts and the action log can be managed."""
    if not user.get("is_admin"):
        raise HTTPException(status_code=403, detail="Admins only.")
    return user


def ensure_admin() -> dict | None:
    """Bootstrap the admin account from ADMIN_EMAIL / ADMIN_PASSWORD.

    Creates the account on first boot, promotes it if it already exists.
    Passwords are never changed here — use the portal (or rotate the env
    and delete the user) to change credentials.
    """
    email = (os.getenv("ADMIN_EMAIL") or "").strip().lower()
    password = os.getenv("ADMIN_PASSWORD") or ""
    if not email or not valid_email(email):
        return None
    row = store.fetchone(
        "SELECT id, name, email, is_admin, created_at FROM users WHERE email = %s", (email,)
    )
    if row is None:
        if len(password) < 8:
            return None
        user_id = store.new_id("user")
        store.execute(
            "INSERT INTO users (id, email, name, password_hash, is_admin, created_at)"
            " VALUES (%s, %s, %s, %s, 1, %s)",
            (user_id, email, "Admin", hash_password(password), store.now()),
        )
        return {"id": user_id, "email": email, "is_admin": True, "bootstrapped": True}
    if not row.get("is_admin"):
        store.execute("UPDATE users SET is_admin = 1 WHERE id = %s", (str(row["id"]),))
    user = dict(row)
    user["is_admin"] = True
    return user


def change_email(user_id: str, new_email: str, password: str) -> dict:
    """Move an account to a new email. The current password must match —
    email changes are account-takeover territory. Raises ValueError."""
    clean = (new_email or "").strip().lower()
    if not valid_email(clean):
        raise ValueError("That email address does not look valid.")
    row = store.fetchone("SELECT id, email, password_hash FROM users WHERE id = %s", (user_id,))
    if row is None or not verify_password(password or "", str(row.get("password_hash") or "")):
        raise ValueError("Wrong password.")
    if clean == str(row.get("email") or "").lower():
        raise ValueError("That is already your email.")
    if store.fetchone("SELECT id FROM users WHERE email = %s", (clean,)):
        raise ValueError("That email is already registered.")
    store.execute("UPDATE users SET email = %s WHERE id = %s", (clean, user_id))
    return {"email": clean}


def change_password(user_id: str, current_password: str, new_password: str) -> dict:
    """Rotate a password. Verifies the current one, then signs the account
    out everywhere — sessions are reaped so a leaked password stops working
    the moment it is changed. Raises ValueError."""
    if len(new_password or "") < 8:
        raise ValueError("Passwords need at least 8 characters.")
    row = store.fetchone("SELECT id, password_hash FROM users WHERE id = %s", (user_id,))
    if row is None or not verify_password(current_password or "", str(row.get("password_hash") or "")):
        raise ValueError("Wrong password.")
    if verify_password(new_password, str(row.get("password_hash") or "")):
        raise ValueError("The new password must be different.")
    store.execute(
        "UPDATE users SET password_hash = %s WHERE id = %s",
        (hash_password(new_password), user_id),
    )
    store.execute("DELETE FROM sessions WHERE user_id = %s", (user_id,))
    return {"ok": True}


def change_name(user_id: str, name: str) -> dict:
    """Rename the account's display name. Display-only — sessions stay
    valid, nothing security-sensitive changes. Raises ValueError."""
    clean = (name or "").strip()
    if not clean:
        raise ValueError("Tell us your name.")
    if len(clean) > 120:
        raise ValueError("Keep it under 120 characters.")
    store.execute("UPDATE users SET name = %s WHERE id = %s", (clean, user_id))
    return {"name": clean}

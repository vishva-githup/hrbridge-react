"""Admin portal API: configuration, user monitoring, job posts, action tracking.

Every route requires an admin account (see ADMIN_EMAIL / ADMIN_PASSWORD
bootstrap in app.auth). Users never see keys — the providers endpoints
return masked values only.
"""
from __future__ import annotations

import json
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app import auth, db as store, server_keys

router = APIRouter()


def _admin(user: Annotated[dict, Depends(auth.require_admin)]) -> dict:
    return user


_AdminTable = Literal["users", "resumes", "community_posts"]
_ADMIN_WHERE: dict[str, str] = {
    "users:is_admin": "is_admin = 1",
}


def _count(table: _AdminTable, where: str = "", params: tuple = ()) -> int:
    """Counts for the admin overview. Table and filter come from a fixed
    allowlist below — never from request input, so no SQL can be smuggled
    through the string interpolation."""
    try:
        clause = f" WHERE {where}" if where else ""
        row = store.fetchone(f"SELECT COUNT(*) AS c FROM {table}" + clause, params)
        return int((row or {}).get("c", 0) or 0)
    except Exception:  # noqa: BLE001 - overview never 500s on a missing table
        return 0


@router.get("/overview")
async def overview(user: dict = Depends(auth.require_admin)) -> dict:
    """One screen of workspace health: users, content, AI, traffic."""
    _ = user
    providers = server_keys.list_masked()
    try:
        recent_users = store.fetchall(
            "SELECT COUNT(*) AS c FROM users WHERE created_at > %s",
            (store.now() - 7 * 86400,),
        )
        signups_7d = int((recent_users[0] or {}).get("c", 0) or 0)
    except Exception:  # noqa: BLE001
        signups_7d = 0
    return {
        "users": _count("users"),
        "admins": _count("users", "is_admin = 1"),
        "signups_7d": signups_7d,
        "resumes": _count("resumes"),
        "community_posts": _count("community_posts"),
        "custom_formats": _count("custom_formats"),
        "job_posts": _count("job_posts", "active = 1"),
        "feedback_events": _count("ai_events"),
        "requests_24h": _count("request_log", "created_at > %s", (store.now() - 86400,)),
        "providers": [
            {"provider": p["provider"], "enabled": p["enabled"], "configured": p["configured"]}
            for p in providers
        ],
    }


class AdminToggle(BaseModel):
    is_admin: bool


@router.get("/users")
async def list_users(q: str = "", limit: int = 50, offset: int = 0,
                     user: dict = Depends(auth.require_admin)) -> dict:
    """User monitoring: who is here, what they hold, when last seen."""
    _ = user
    limit = max(1, min(int(limit or 50), 200))
    offset = max(0, int(offset or 0))
    clause: str = "1 = 1"
    params: tuple = ()
    if (q or "").strip():
        clause, params = ("(email ILIKE %s OR name ILIKE %s)", (f"%{q.strip()}%", f"%{q.strip()}%"))
    try:
        rows = store.fetchall(
            "SELECT u.id, u.name, u.email, u.is_admin, u.created_at,"
            " (SELECT COUNT(*) FROM resumes r WHERE r.user_id = u.id) AS resumes,"
            " (SELECT COUNT(*) FROM community_posts c WHERE c.user_id = u.id) AS posts,"
            " (SELECT MAX(l.created_at) FROM request_log l WHERE l.user_id = u.id) AS last_seen"
            f" FROM users u WHERE {clause} ORDER BY u.created_at DESC LIMIT %s OFFSET %s",
            params + (limit, offset),
        )
    except Exception:  # noqa: BLE001 - older DBs still list
        rows = store.fetchall(
            "SELECT id, name, email, is_admin, created_at FROM users"
            f" WHERE {clause} ORDER BY created_at DESC LIMIT %s OFFSET %s",
            params + (limit, offset),
        )
        for row in rows:
            row.setdefault("resumes", 0)
            row.setdefault("posts", 0)
            row.setdefault("last_seen", None)
    total = _count("users", clause, params)
    return {
        "total": total,
        "users": [{
            "id": str(r["id"]), "name": str(r.get("name") or ""),
            "email": str(r.get("email") or ""), "is_admin": bool(r.get("is_admin") or 0),
            "created_at": float(r.get("created_at") or 0),
            "resumes": int(r.get("resumes") or 0), "posts": int(r.get("posts") or 0),
            "last_seen": float(r.get("last_seen") or 0) if r.get("last_seen") else None,
        } for r in rows],
    }


@router.patch("/users/{user_id}")
async def set_admin(user_id: str, body: AdminToggle,
                    user: dict = Depends(auth.require_admin)) -> dict:
    """Promote or demote. Guards: never yourself, never the last admin."""
    target = store.fetchone("SELECT id, email, is_admin FROM users WHERE id = %s", (user_id,))
    if target is None:
        raise HTTPException(status_code=404, detail="User not found.")
    if str(target["id"]) == str(user["id"]) and not body.is_admin:
        raise HTTPException(status_code=422, detail="You cannot remove your own admin access.")
    if not body.is_admin and target.get("is_admin"):
        remaining = _count("users", "is_admin = 1 AND id != %s", (str(target["id"]),))
        if remaining < 1:
            raise HTTPException(status_code=422, detail="The workspace needs at least one admin.")
    store.execute(
        "UPDATE users SET is_admin = %s WHERE id = %s",
        (1 if body.is_admin else 0, str(target["id"])),
    )
    return {"ok": True, "id": str(target["id"]), "is_admin": bool(body.is_admin)}


@router.post("/users/{user_id}/reset-token")
async def create_reset_token(user_id: str, user: dict = Depends(auth.require_admin)):
    """Issue a one-hour password-reset link for a user. The plaintext token
    is returned once; the admin hands the link to the user out-of-band."""
    _ = user
    try:
        return auth.create_password_reset(user_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))


@router.get("/events")
async def list_events(kind: str = "", limit: int = 100, offset: int = 0,
                      user: dict = Depends(auth.require_admin)) -> dict:
    """User-action feed: every accept, dismiss, keyword add, format pick —
    who did what, when. Powers the 'tracking user actions' view."""
    _ = user
    limit = max(1, min(int(limit or 100), 500))
    offset = max(0, int(offset or 0))
    clause, params = ("1 = 1", ())
    if (kind or "").strip():
        clause, params = ("e.kind = %s", ((kind or "").strip().lower(),))
    rows = store.fetchall(
        "SELECT e.id, e.user_id, e.kind, e.key, e.value, e.created_at, u.email AS email"
        " FROM ai_events e LEFT JOIN users u ON u.id = e.user_id"
        f" WHERE {clause} ORDER BY e.created_at DESC LIMIT %s OFFSET %s",
        params + (limit, offset),
    )
    return {
        "total": _count("ai_events", clause.replace("e.", ""), params),
        "events": [{
            "id": str(r["id"]), "user_id": str(r.get("user_id") or ""),
            "email": str(r.get("email") or "") or None,
            "kind": str(r.get("kind") or ""), "key": str(r.get("key") or ""),
            "value": str(r.get("value") or ""), "created_at": float(r.get("created_at") or 0),
        } for r in rows],
    }


@router.get("/requests")
async def list_requests(limit: int = 100, offset: int = 0, user_id: str = "",
                        user: dict = Depends(auth.require_admin)) -> dict:
    """Raw API traffic: method, path, account, status, latency."""
    _ = user
    limit = max(1, min(int(limit or 100), 500))
    offset = max(0, int(offset or 0))
    clause, params = ("1 = 1", ())
    if (user_id or "").strip():
        clause, params = ("l.user_id = %s", ((user_id or "").strip(),))
    rows = store.fetchall(
        "SELECT l.id, l.user_id, l.method, l.path, l.status, l.ms, l.created_at, u.email AS email"
        " FROM request_log l LEFT JOIN users u ON u.id = l.user_id"
        f" WHERE {clause} ORDER BY l.created_at DESC LIMIT %s OFFSET %s",
        params + (limit, offset),
    )
    return {
        "total": _count("request_log", clause.replace("l.", ""), params),
        "requests": [{
            "id": str(r["id"]), "user_id": str(r.get("user_id") or ""),
            "email": str(r.get("email") or "") or None,
            "method": str(r.get("method") or ""), "path": str(r.get("path") or "")[:200],
            "status": int(r.get("status") or 0), "ms": int(r.get("ms") or 0),
            "created_at": float(r.get("created_at") or 0),
        } for r in rows],
    }


@router.get("/providers")
async def list_providers(user: dict = Depends(auth.require_admin)) -> dict:
    """Provider configuration with keys masked. This is the only place
    keys are readable, and even here only as ••••1234."""
    _ = user
    return {"providers": server_keys.list_masked()}


class ProviderUpdate(BaseModel):
    api_key: str | None = None
    model: str | None = None
    base_url: str | None = None
    enabled: bool | None = None


@router.put("/providers/{provider}")
async def update_provider(provider: str, body: ProviderUpdate,
                          user: dict = Depends(auth.require_admin)) -> dict:
    """Set or clear a key, pin a model/endpoint, flip the kill switch.
    Omit api_key to keep the stored key; send null/"" to clear it."""
    _ = user
    try:
        return server_keys.set_row(provider, body.api_key, body.model, body.base_url, body.enabled)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


class JobPostIn(BaseModel):
    title: str = Field(default="", max_length=160)
    company: str = Field(default="", max_length=160)
    field: str = Field(default="general", max_length=80)
    description: str = ""
    must_skills: list[str] = Field(default_factory=list)
    nice_skills: list[str] = Field(default_factory=list)
    title_words: list[str] = Field(default_factory=list)
    min_years: int = Field(default=0, ge=0, le=30)
    active: bool = True


def _row_to_post(row: dict) -> dict:
    def _parse(raw: Any) -> list[str]:
        try:
            values = json.loads(str(raw or "[]"))
            return [str(v).strip() for v in values if str(v).strip()][:40]
        except Exception:  # noqa: BLE001 - a bad row still opens
            return []
    return {
        "id": str(row["id"]), "title": str(row.get("title") or ""),
        "company": str(row.get("company") or ""), "field": str(row.get("field") or "general"),
        "description": str(row.get("description") or ""),
        "must_skills": _parse(row.get("must_skills_json")),
        "nice_skills": _parse(row.get("nice_skills_json")),
        "title_words": _parse(row.get("title_words_json")),
        "min_years": int(row.get("min_years") or 0),
        "active": bool(row.get("active") or 0),
        "created_at": float(row.get("created_at") or 0),
    }


@router.get("/job-posts")
async def list_job_posts(active_only: bool = False,
                         user: dict = Depends(auth.require_admin)) -> dict:
    """The admin-managed job board. Active posts rank in /jobs/match
    beside the built-in catalog and pasted posts."""
    _ = user
    rows = store.fetchall(
        "SELECT * FROM job_posts" + (" WHERE active = 1" if active_only else "") + " ORDER BY created_at DESC",
        (),
    )
    return {"posts": [_row_to_post(r) for r in rows]}


@router.post("/job-posts")
async def create_job_post(body: JobPostIn,
                          user: dict = Depends(auth.require_admin)) -> dict:
    """Add a hiring-now post to the board."""
    _ = user
    if not body.title.strip():
        raise HTTPException(status_code=422, detail="Title is required.")
    post_id = store.new_id("jobpost")
    store.execute(
        "INSERT INTO job_posts (id, title, company, field, description, must_skills_json,"
        " nice_skills_json, title_words_json, min_years, active, created_at)"
        " VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
        (post_id, body.title.strip()[:160], body.company.strip()[:160], body.field.strip()[:80] or "general",
         body.description.strip(), json.dumps(body.must_skills[:40]), json.dumps(body.nice_skills[:40]),
         json.dumps(body.title_words[:40]), int(body.min_years), 1 if body.active else 0, store.now()),
    )
    row = store.fetchone("SELECT * FROM job_posts WHERE id = %s", (post_id,))
    assert row is not None
    return _row_to_post(row)


@router.put("/job-posts/{post_id}")
async def update_job_post(post_id: str, body: JobPostIn,
                          user: dict = Depends(auth.require_admin)) -> dict:
    """Edit a board post (any subset — empty lists clear)."""
    _ = user
    row = store.fetchone("SELECT id FROM job_posts WHERE id = %s", (post_id,))
    if row is None:
        raise HTTPException(status_code=404, detail="Job post not found.")
    store.execute(
        "UPDATE job_posts SET title = %s, company = %s, field = %s, description = %s,"
        " must_skills_json = %s, nice_skills_json = %s, title_words_json = %s,"
        " min_years = %s, active = %s WHERE id = %s",
        (body.title.strip()[:160] or "Untitled role", body.company.strip()[:160],
         body.field.strip()[:80] or "general", body.description.strip(),
         json.dumps(body.must_skills[:40]), json.dumps(body.nice_skills[:40]),
         json.dumps(body.title_words[:40]), int(body.min_years), 1 if body.active else 0, post_id),
    )
    updated = store.fetchone("SELECT * FROM job_posts WHERE id = %s", (post_id,))
    assert updated is not None
    return _row_to_post(updated)


@router.delete("/job-posts/{post_id}")
async def delete_job_post(post_id: str, user: dict = Depends(auth.require_admin)) -> dict:
    _ = user
    store.execute("DELETE FROM job_posts WHERE id = %s", (post_id,))
    return {"ok": True}

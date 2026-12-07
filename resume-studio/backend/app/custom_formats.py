"""Community formats: users design their own, everyone benefits — with consent.

A custom format is a *recipe*, never raw HTML: layout family, section
order, skills style, summary title, and a compact toggle. Recipes render
through the same sanitized renderer as built-ins (and the same DOCX
path), so a community format can never inject markup or break export.

Consent is explicit and per-format: ``public=False`` means only the
owner's browser key ever sees it; ``public=True`` lists it in /formats
for everybody, clearly badged with its author key and votes. Votes are
one per browser key and only order the gallery — they never change
rendering.
"""
from __future__ import annotations

import json
import time

from app import db as store
from app.models import FormatInfo

LAYOUTS = ("classic", "banner", "grid", "academic", "sidebar", "columns")

CAREERS = (
    "general", "technology", "engineering", "creative", "healthcare",
    "education", "legal", "finance", "marketing", "sales", "hospitality",
    "hr", "research", "government", "leadership", "freshers",
)

SECTION_KEYS = (
    "summary", "highlights", "skills", "skills_grid", "experience",
    "experience_federal", "projects", "education", "certs", "courses",
    "publications", "awards", "languages", "scholar",
)

SKILLS_STYLES = ("chips", "grid", "inline")

# Sidebar/columns rails linearise poorly in old parsers — the gallery
# says so on the card, same as built-ins.
RISKY_LAYOUTS = ("sidebar", "columns")


def validate_recipe(recipe: dict) -> dict:
    if not isinstance(recipe, dict):
        raise ValueError("Recipe must be an object.")
    layout = recipe.get("layout", "classic")
    if layout not in LAYOUTS:
        raise ValueError(f"layout must be one of {list(LAYOUTS)}")
    order = recipe.get("order")
    if not isinstance(order, list) or not (1 <= len(order) <= len(SECTION_KEYS)):
        raise ValueError("order must list 1-12 section keys.")
    if any(key not in SECTION_KEYS for key in order) or len(set(order)) != len(order):
        raise ValueError(f"order keys must be unique members of {list(SECTION_KEYS)}")
    skills_style = recipe.get("skills_style", "chips")
    if skills_style not in SKILLS_STYLES:
        raise ValueError(f"skills_style must be one of {list(SKILLS_STYLES)}")
    summary_title = str(recipe.get("summary_title", "Professional Summary"))[:40]
    compact = bool(recipe.get("compact", False))
    return {
        "layout": layout,
        "order": list(order),
        "skills_style": skills_style,
        "summary_title": summary_title or "Professional Summary",
        "compact": compact,
        "ats_safe": layout not in RISKY_LAYOUTS,
    }


def _career(value: object) -> str:
    career = str(value or "").strip().lower()[:32]
    return career if career in CAREERS else "general"


def _ensure_career_column() -> None:
    """Older databases predate the career column — migrate best-effort."""
    try:
        store.execute("ALTER TABLE custom_formats ADD COLUMN IF NOT EXISTS career TEXT NOT NULL DEFAULT 'general'")
    except Exception:  # noqa: BLE001 - migration is best-effort; selects fall back below
        pass


def _select_rows(query: str, params: tuple) -> list[dict]:
    """Run a career-aware select, falling back for pre-migration databases."""
    try:
        return store.fetchall(query, params)
    except Exception:  # noqa: BLE001 - pre-migration DB without the career column
        fallback = query.replace(", career", "")
        rows = store.fetchall(fallback, params)
        for row in rows:
            row["career"] = "general"
        return rows


def _row_to_format(row: dict, owner_key: str = "") -> FormatInfo:
    recipe = json.loads(row["recipe_json"] or "{}")
    return FormatInfo(
        id=row["id"],
        name=row["name"],
        best_for=row["best_for"],
        description=row["description"],
        layout=recipe.get("layout", "classic"),
        ats_safe=bool(recipe.get("ats_safe", True)),
        career=_career(row.get("career", "general")),
        mine=bool(owner_key) and (row.get("owner_key", "") or "") == owner_key[:64],
    )


def submit_format(owner_key: str, name: str, best_for: str, description: str, recipe: dict, public: bool, career: str = "general") -> dict:
    _ensure_career_column()
    clean = validate_recipe(recipe)
    name, best_for, description = name.strip()[:60], best_for.strip()[:80], description.strip()[:280]
    if not name:
        raise ValueError("Give the format a name.")
    fid = store.new_id("custom")
    try:
        store.execute(
            "INSERT INTO custom_formats (id, owner_key, name, best_for, description, layout, recipe_json, public, votes, created_at, career)"
            " VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
            (fid, (owner_key or "")[:64], name, best_for, description, clean["layout"],
             json.dumps(clean), 1 if public else 0, 0, time.time(), _career(career)),
        )
    except Exception:
        # Pre-migration database without the career column.
        store.execute(
            "INSERT INTO custom_formats (id, owner_key, name, best_for, description, layout, recipe_json, public, votes, created_at)"
            " VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
            (fid, (owner_key or "")[:64], name, best_for, description, clean["layout"],
             json.dumps(clean), 1 if public else 0, 0, time.time()),
        )
    return {"id": fid, "public": bool(public)}


TEMPLATE_APP = "hrbridge-resume-studio"
TEMPLATE_VERSION = 1


def normalize_template(payload: dict) -> dict:
    """Accept an exported template file OR a bare recipe.

    Exported files look like {"app": ..., "version": 1, "template": {...}};
    a bare recipe is {"layout": ..., "order": [...], ...}. Returns
    {name, best_for, description, career, recipe, public}.
    """
    if not isinstance(payload, dict):
        raise ValueError("Template must be a JSON object.")
    inner = payload.get("template", payload)
    if not isinstance(inner, dict):
        raise ValueError("Template must be a JSON object.")
    recipe = inner.get("recipe", inner if "layout" in inner else None)
    if not isinstance(recipe, dict):
        raise ValueError("Template has no recipe (expected 'recipe' with layout/order).")
    clean = validate_recipe(recipe)
    return {
        "name": str(inner.get("name", payload.get("name", "Imported format")) or "Imported format")[:60],
        "best_for": str(inner.get("best_for", payload.get("best_for", "")) or "")[:80],
        "description": str(inner.get("description", payload.get("description", "")) or "")[:280],
        "career": _career(inner.get("career", payload.get("career", "general"))),
        "recipe": clean,
        "public": False,
    }


def export_template(format_id: str, owner_key: str) -> dict:
    """Export wrapper for Studio download / clone flows (public or owner)."""
    detail = get_detail(format_id, owner_key)
    if detail is None:
        raise ValueError("Format not found.")
    return {
        "app": TEMPLATE_APP,
        "version": TEMPLATE_VERSION,
        "template": {
            "name": detail["name"],
            "best_for": detail["best_for"],
            "description": detail["description"],
            "career": detail["career"],
            "recipe": detail["recipe"],
        },
    }


def get_detail(format_id: str, owner_key: str) -> dict | None:
    """Full detail incl. recipe for export/clone; public or owner only."""
    rows = _select_rows(
        "SELECT id, owner_key, name, best_for, description, recipe_json, public, votes, career"
        " FROM custom_formats WHERE id = %s",
        (format_id,),
    )
    if not rows:
        return None
    row = rows[0]
    if not row["public"] and (row.get("owner_key", "") or "") != (owner_key or "")[:64]:
        return None
    recipe = json.loads(row["recipe_json"] or "{}")
    return {
        "id": row["id"],
        "name": row["name"],
        "best_for": row["best_for"],
        "description": row["description"],
        "career": _career(row.get("career", "general")),
        "recipe": recipe,
        "public": bool(row["public"]),
        "votes": row["votes"],
        "mine": bool(owner_key) and (row.get("owner_key", "") or "") == owner_key[:64],
    }


def delete_format(format_id: str, owner_key: str) -> None:
    """Owners can delete their own templates (public or private)."""
    key = (owner_key or "")[:64]
    if not key:
        raise ValueError("Sign-in key required to delete a template.")
    row = store.fetchone("SELECT owner_key FROM custom_formats WHERE id = %s", (format_id,))
    if row is None:
        raise ValueError("Format not found.")
    if (row.get("owner_key", "") or "") != key:
        raise ValueError("Only the owner can delete this template.")
    store.execute("DELETE FROM custom_format_votes WHERE format_id = %s", (format_id,))
    store.execute("DELETE FROM custom_formats WHERE id = %s", (format_id,))


def list_public_formats(limit: int = 100, owner_key: str = "") -> list[FormatInfo]:
    _ensure_career_column()
    key = (owner_key or "")[:64]
    rows = _select_rows(
        "SELECT id, owner_key, name, best_for, description, recipe_json, career FROM custom_formats"
        " WHERE public = 1 ORDER BY votes DESC, created_at DESC LIMIT %s",
        (limit,),
    )
    return [_row_to_format(r, key) for r in rows]


def list_owner_formats(owner_key: str) -> list[FormatInfo]:
    if not owner_key:
        return []
    _ensure_career_column()
    rows = _select_rows(
        "SELECT id, owner_key, name, best_for, description, recipe_json, career FROM custom_formats"
        " WHERE owner_key = %s AND public = 0 ORDER BY created_at DESC",
        (owner_key[:64],),
    )
    return [_row_to_format(r, owner_key[:64]) for r in rows]


def get_recipe(format_id: str) -> dict | None:
    row = store.fetchone("SELECT recipe_json FROM custom_formats WHERE id = %s", (format_id,))
    return json.loads(row["recipe_json"]) if row else None


def upvote(format_id: str, owner_key: str) -> dict:
    row = store.fetchone("SELECT id, public FROM custom_formats WHERE id = %s", (format_id,))
    if row is None or not row["public"]:
        raise ValueError("Format not found.")
    key = (owner_key or "anon")[:64]
    try:
        store.execute(
            "INSERT INTO custom_format_votes (format_id, owner_key, created_at) VALUES (%s, %s, %s)",
            (format_id, key, time.time()),
        )
    except Exception as exc:  # noqa: BLE001 - duplicate vote is a no-op, not an error
        if "duplicate" not in str(exc).lower() and "unique" not in str(exc).lower() and "PRIMARY" not in str(exc):
            raise
        return {"ok": True, "duplicate": True}
    store.execute("UPDATE custom_formats SET votes = votes + 1 WHERE id = %s", (format_id,))
    return {"ok": True, "duplicate": False}

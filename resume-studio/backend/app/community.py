"""Community hiring stories: what got real people hired, and exactly what they changed.

Posts are created from a user's own resume + JD, but the published copy is
redacted server-side (no name, email, phone, location, links, or raw pasted
text) so strangers learn from the *changes*, never from anyone's identity.
Authors appear only by first name.
"""
from __future__ import annotations

import json
import re
from typing import Any

from app import db as store

OUTCOMES = ("hired", "offer", "interview", "screening")

OUTCOME_LABELS = {
    "hired": "Got hired",
    "offer": "Got an offer",
    "interview": "Reached interviews",
    "screening": "Passed screening",
}

# Contact/identity fields stripped from any resume snapshot before publishing.
_REDACTED_FIELDS = (
    "name", "email", "phone", "location", "linkedin", "website",
    "google_scholar", "orcid", "raw_text",
)

_EMAIL_RE = r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}"
_PHONE_RE = r"\+?\d[\d\s\-().]{7,}\d"
_URL_RE = r"https?://\S+|www\.\S+"


def _scrub_text(text: str) -> str:
    """Blank anything that looks like an email, phone number, or URL.
    Personal links (portfolio handles, publications, socials) identify a
    person just as surely as contact fields do, so they never publish."""
    text = re.sub(_URL_RE, "[link removed]", text)
    text = re.sub(_EMAIL_RE, "[redacted]", text)
    text = re.sub(_PHONE_RE, "[redacted]", text)
    return text


def _scrub_deep(value: Any) -> Any:
    if isinstance(value, str):
        return _scrub_text(value)
    if isinstance(value, list):
        return [_scrub_deep(v) for v in value]
    if isinstance(value, dict):
        return {k: _scrub_deep(v) for k, v in value.items()}
    return value


def redact_resume(resume: dict[str, Any]) -> dict[str, Any]:
    """Return a publish-safe copy of a resume dict (identity fields blanked,
    contact-looking strings scrubbed everywhere — bullets included).
    Profile handles/URLs and photos are identifying proof links, so the
    whole profiles list and photo are dropped, not just scrubbed."""
    clean = dict(resume or {})
    for field in _REDACTED_FIELDS:
        if field in clean:
            clean[field] = "" if not isinstance(clean[field], list) else []
    clean["profiles"] = []
    clean["photo"] = ""
    return _scrub_deep(clean)


def _row_to_post(row: dict[str, Any], owner_id: str = "") -> dict[str, Any]:
    try:
        resume = json.loads(row.get("resume_json") or "{}")
    except Exception:  # noqa: BLE001 - a corrupt row still opens, never 500s
        resume = {}
    try:
        changes = json.loads(row.get("changes_json") or "[]")
        if not isinstance(changes, list):
            changes = []
    except Exception:  # noqa: BLE001
        changes = []
    try:
        tips = json.loads(row.get("tips_json") or "[]")
        if not isinstance(tips, list):
            tips = []
    except Exception:  # noqa: BLE001
        tips = []
    owner = str(row.get("user_id") or "")
    # Scrub on read as well as write: rows published before link redaction
    # existed must not keep leaking URLs/profiles/photos through the API.
    return {
        "id": str(row["id"]),
        "author_name": str(row.get("author_name") or "Anonymous"),
        "company": str(row.get("company") or ""),
        "role": str(row.get("role") or ""),
        "job_description": _scrub_text(str(row.get("job_description") or "")),
        "outcome": str(row.get("outcome") or "interview"),
        "outcome_label": OUTCOME_LABELS.get(str(row.get("outcome") or ""), str(row.get("outcome") or "")),
        "story": _scrub_text(str(row.get("story") or "")),
        "changes": [_scrub_text(str(c)) for c in changes][:20],
        "tips": [_scrub_text(str(t)) for t in tips][:20],
        "resume": redact_resume(resume),
        "format_id": str(row.get("format_id") or ""),
        "theme_id": str(row.get("theme_id") or ""),
        "votes": int(row.get("votes") or 0),
        "created_at": float(row.get("created_at") or 0),
        "mine": bool(owner_id) and owner == owner_id,
    }


def create_post(user_id: str, author_name: str, company: str, role: str,
                job_description: str, outcome: str, story: str,
                changes: list[str], tips: list[str], resume: dict[str, Any],
                format_id: str = "", theme_id: str = "", include_jd: bool = True) -> dict[str, str]:
    """Publish a hiring story. Raises ValueError on bad input."""
    company = (company or "").strip()[:120]
    role = (role or "").strip()[:120]
    story = (story or "").strip()
    if not company:
        raise ValueError("Name the company this story is about.")
    if not role:
        raise ValueError("Name the role this story is about.")
    if len(story) < 40:
        raise ValueError("Tell the story in at least a sentence or two (40+ characters) — what did you actually change?")
    if (outcome or "").strip().lower() not in OUTCOMES:
        raise ValueError(f"Outcome must be one of: {', '.join(OUTCOMES)}.")
    clean_changes = [_scrub_text(str(c).strip()[:300]) for c in (changes or []) if str(c).strip()][:20]
    if not clean_changes:
        raise ValueError("List at least one specific change you made (e.g. 'Mirrored the JD's exact skill names in a Skills block').")
    clean_tips = [_scrub_text(str(t).strip()[:300]) for t in (tips or []) if str(t).strip()][:20]
    story = _scrub_text(story)
    # Authors appear by first name only — the account may hold a full name,
    # but the public copy never carries more than its first token.
    author_first = ((author_name or "").strip().split() or ["Anonymous"])[0][:60]
    post_id = store.new_id("story")
    store.execute(
        "INSERT INTO community_posts (id, user_id, author_name, company, role, job_description,"
        " outcome, story, changes_json, tips_json, resume_json, format_id, theme_id, votes, created_at)"
        " VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
        (post_id, user_id, author_first or "Anonymous", company, role,
         _scrub_text((job_description or "").strip()) if include_jd else "", outcome.strip().lower(), story,
         json.dumps(clean_changes), json.dumps(clean_tips),
         json.dumps(redact_resume(resume or {})), (format_id or "")[:64], (theme_id or "")[:64],
         0, store.now()),
    )
    return {"id": post_id}


def list_posts(company: str = "", role: str = "", q: str = "", outcome: str = "",
               limit: int = 50, offset: int = 0, owner_id: str = "") -> list[dict[str, Any]]:
    """Public feed with filters. `q` matches JD text, story, changes and tips."""
    clauses = ["1 = 1"]
    params: list[Any] = []
    if (company or "").strip():
        clauses.append("company ILIKE %s")
        params.append(f"%{(company or '').strip()}%")
    if (role or "").strip():
        clauses.append("role ILIKE %s")
        params.append(f"%{(role or '').strip()}%")
    if (outcome or "").strip().lower() in OUTCOMES:
        clauses.append("outcome = %s")
        params.append((outcome or "").strip().lower())
    if (q or "").strip():
        clauses.append("(job_description ILIKE %s OR story ILIKE %s OR changes_json ILIKE %s OR tips_json ILIKE %s)")
        like = f"%{(q or '').strip()}%"
        params.extend([like, like, like, like])
    limit = max(1, min(int(limit or 50), 100))
    offset = max(0, int(offset or 0))
    rows = store.fetchall(
        "SELECT id, user_id, author_name, company, role, job_description, outcome, story,"
        " changes_json, tips_json, resume_json, format_id, theme_id, votes, created_at"
        f" FROM community_posts WHERE {' AND '.join(clauses)}"
        " ORDER BY votes DESC, created_at DESC LIMIT %s OFFSET %s",
        tuple(params) + (limit, offset),
    )
    return [_row_to_post(r, owner_id) for r in rows]


def get_post(post_id: str, owner_id: str = "") -> dict[str, Any] | None:
    row = store.fetchone(
        "SELECT id, user_id, author_name, company, role, job_description, outcome, story,"
        " changes_json, tips_json, resume_json, format_id, theme_id, votes, created_at"
        " FROM community_posts WHERE id = %s",
        (post_id,),
    )
    return _row_to_post(row, owner_id) if row else None


def delete_post(post_id: str, user_id: str) -> None:
    row = store.fetchone("SELECT user_id FROM community_posts WHERE id = %s", (post_id,))
    if row is None:
        raise ValueError("Story not found.")
    if str(row.get("user_id") or "") != user_id:
        raise ValueError("Only the author can delete this story.")
    store.execute("DELETE FROM community_post_votes WHERE post_id = %s", (post_id,))
    store.execute("DELETE FROM community_posts WHERE id = %s", (post_id,))


def upvote(post_id: str, owner_key: str) -> dict:
    """One upvote per browser key (anonymous-friendly, mirrors formats)."""
    row = store.fetchone("SELECT id FROM community_posts WHERE id = %s", (post_id,))
    if row is None:
        raise ValueError("Story not found.")
    key = (owner_key or "anon")[:64]
    try:
        store.execute(
            "INSERT INTO community_post_votes (post_id, owner_key, created_at) VALUES (%s, %s, %s)",
            (post_id, key, store.now()),
        )
    except Exception as exc:  # noqa: BLE001 - duplicate vote is a no-op, not an error
        if "duplicate" not in str(exc).lower() and "unique" not in str(exc).lower() and "PRIMARY" not in str(exc):
            raise
        return {"ok": True, "duplicate": True}
    store.execute("UPDATE community_posts SET votes = votes + 1 WHERE id = %s", (post_id,))
    return {"ok": True, "duplicate": False}


def _tokens(text: str) -> set[str]:
    from app.ats import STOPWORDS

    words = re.findall(r"[a-z0-9+#./-]{2,}", (text or "").lower())
    return {w.strip("./-+_") for w in words if w.strip("./-+_") and w not in STOPWORDS}


def match_for_jd(company: str = "", role: str = "", job_description: str = "",
                 limit: int = 3) -> list[dict[str, Any]]:
    """Rank community stories by relevance to a target company/role/JD.

    Company match dominates, then role overlap, then JD keyword overlap with
    the post's JD + story + changes. Never raises — no matches, no evidence.
    """
    try:
        rows = store.fetchall(
            "SELECT id, user_id, author_name, company, role, job_description, outcome, story,"
            " changes_json, tips_json, resume_json, format_id, theme_id, votes, created_at"
            " FROM community_posts ORDER BY votes DESC, created_at DESC LIMIT 200",
            (),
        )
    except Exception:  # noqa: BLE001 - matching never blocks AI, falls back silently
        return []
    if not rows:
        return []
    jd_tokens = _tokens(job_description or "") | _tokens(role or "")
    target_company = (company or "").strip().lower()
    target_role = (role or "").strip().lower()
    scored: list[tuple[float, dict[str, Any]]] = []
    for row in rows:
        post_company = str(row.get("company") or "").lower()
        post_role = str(row.get("role") or "").lower()
        score = 0.0
        if target_company and post_company and (target_company in post_company or post_company in target_company):
            score += 10.0
        elif target_company and post_company and set(target_company.split()) & set(post_company.split()):
            score += 5.0
        if target_role and post_role:
            overlap = set(target_role.split()) & set(post_role.split())
            score += 3.0 * len(overlap)
        post_tokens = _tokens(f"{row.get('job_description') or ''} {row.get('story') or ''}")
        if jd_tokens and post_tokens:
            score += 2.0 * len(jd_tokens & post_tokens) / max(1, min(len(jd_tokens), 20))
        # A little credit for community validation, capped so relevance wins.
        score += min(2.0, (int(row.get("votes") or 0)) * 0.2)
        if score > 0:
            scored.append((score, _row_to_post(row)))
    scored.sort(key=lambda item: -item[0])
    return [post for _, post in scored[: max(1, min(limit, 6))]]


def evidence_block(posts: list[dict[str, Any]], max_chars: int = 2500) -> str:
    """Anonymized community evidence formatted for an AI prompt."""
    if not posts:
        return ""
    chunks: list[str] = []
    for post in posts:
        changes = "; ".join(post.get("changes", [])[:4])
        tips = "; ".join(post.get("tips", [])[:3])
        chunk = (f"- Outcome: {post.get('outcome_label', post.get('outcome', ''))} at"
                 f" {post.get('company', '')} for {post.get('role', '')}."
                 f" What they changed: {changes}."
                 + (f" Advice: {tips}." if tips else ""))
        chunks.append(chunk)
    text = "\n".join(chunks)
    return text[:max_chars]

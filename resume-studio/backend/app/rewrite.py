"""AI resume rewriting — no chatbot, no external model.

Two deterministic rewrite strategies per bullet, and the system learns
which one each user actually accepts:

* ``xyz`` — metric-first: "Cut load time 40% by migrating 200 dashboards
  to dbt." (Google's Accomplished–Measured–By formula.)
* ``action`` — verb-first and tight: "Migrated 200 dashboards to dbt,
  cutting load time 40%."

Every accept/reject is a learning signal (see ai_learn): variants that
get accepted rise to the top, per user first, then for everyone. The
summary generator works the same way — assembled from the resume's own
facts, never invented.
"""
from __future__ import annotations

import re

from app import ai_learn
from app.ats import ACTION_VERBS, NUMBER_RE
from app.models import Resume

WEAK_OPENERS = {
    "responsible", "worked", "helped", "assisted", "tasked", "involved",
    "handled", "did", "made", "got", "was", "were", "had", "have", "has",
}


def _first_word(text: str) -> str:
    words = text.strip().split()
    return words[0].lower().rstrip(",.:") if words else ""


def _metric(bullet: str) -> str | None:
    match = NUMBER_RE.search(bullet)
    return match.group(0).strip() if match else None


def _strip_leading_verb(text: str) -> str:
    words = text.strip().split()
    if not words:
        return text
    first = words[0].lower().rstrip(",.:")
    base = first.rstrip("ed").rstrip("d")
    if first in WEAK_OPENERS or first in ACTION_VERBS or base in ACTION_VERBS:
        rest = " ".join(words[1:])
        return rest[0].upper() + rest[1:] if rest else text
    return text


def _verb_for(bullet: str) -> str:
    lowered = bullet.lower()
    if re.search(r"\b(team|led|mentor|managed|coordinat|people)\b", lowered):
        return "Led"
    if re.search(r"\b(build|built|creat|develop|launch|ship|migrat|automat)\b", lowered):
        return "Built"
    if re.search(r"\b(improv|increas|reduc|cut|boost|optim|sav|faster|%|percent)\b", lowered):
        return "Drove"
    if re.search(r"\b(design|architect|plan|strateg)\b", lowered):
        return "Designed"
    return "Delivered"


def rewrite_xyz(bullet: str) -> str:
    """Metric first, action last: the Google shape."""
    metric = _metric(bullet)
    core = _strip_leading_verb(bullet).rstrip(".")
    verb = _verb_for(bullet)
    if metric:
        core_text = (core[0].lower() + core[1:]) if core else "the work"
        return f"{metric[0].upper() + metric[1:]} improvement — {verb.lower()} {core_text}."
    tail = (core[0].lower() + core[1:]) if core else "key outcomes"
    return f"{verb} {tail} [add one number: %, users, revenue, time saved]."


def rewrite_action(bullet: str) -> str:
    """Strong verb first, tight second half: the classic shape."""
    core = _strip_leading_verb(bullet).rstrip(".")
    verb = _verb_for(bullet)
    core_text = (core[0].lower() + core[1:]) if core else "key outcomes"
    metric = _metric(bullet)
    base = f"{verb} {core_text}"
    if metric and metric not in base:
        return f"{base}, achieving {metric}."
    if not metric:
        return f"{base} [add one number: %, users, revenue, time saved]."
    return base + "."


def rewrite_variants(bullet: str, user_key: str | None = None) -> list[dict]:
    """Both candidate rewrites, best-learned first."""
    options = [
        {"style": "xyz", "text": rewrite_xyz(bullet)},
        {"style": "action", "text": rewrite_action(bullet)},
    ]
    scored = []
    for option in options:
        boost = ai_learn.blended_boost(user_key, "rewrite_style", option["style"])
        scored.append((boost, option))
    scored.sort(key=lambda pair: pair[0], reverse=True)
    return [option for _, option in scored]


def rewrite_summary(resume: Resume, role_title: str = "") -> str:
    """Assemble a short summary strictly from the resume's own facts: role,
    years, skills, latest job. Returns "" when there is nothing true to say
    — callers treat empty as "not enough to draft from" and show guidance
    instead of shipping generic filler. No canned sentences, ever."""
    skills = [s.strip() for s in (resume.skills or []) if s.strip()][:6]
    jobs = [j for j in (resume.experience or []) if (j.title or "").strip() or (j.company or "").strip()]
    role = (role_title or "").strip() or (jobs[0].title.strip() if jobs else "")
    if not skills and not jobs and not role:
        return ""
    years = ""
    years_match = re.search(r"(\d+)\s*(?:\+?\s*years?|yrs?)", resume.summary + " " + " ".join(
        f"{job.title} {job.company} {job.dates}" for job in resume.experience
    ), re.IGNORECASE)
    if years_match:
        years = f" with {years_match.group(1)}+ years"
    if role and skills:
        first = f"{role.title()}{years} skilled in {', '.join(skills)}."
    elif role:
        first = f"{role.title()}{years}."
    else:
        first = f"Skilled in {', '.join(skills)}."
    if not jobs:
        return first
    latest = jobs[0]
    if role and latest.title.strip().lower() == role.lower():
        second = "Most recently"
    else:
        second = f"Most recently {latest.title.strip()}" if latest.title.strip() else "Most recently"
    if (latest.company or "").strip():
        second += f" at {latest.company.strip()}"
    if (latest.dates or "").strip():
        second += f" ({latest.dates.strip()})"
    return f"{first} {second}."


def rewrite_resume_bullets(resume: Resume, user_key: str | None, limit: int = 12) -> list[dict]:
    """Every weak bullet gets two candidate rewrites, learning-ranked."""
    out = []
    count = 0
    for job in resume.experience:
        for bullet in job.bullets:
            first = _first_word(bullet)
            weak = first in WEAK_OPENERS or first not in ACTION_VERBS
            missing_number = NUMBER_RE.search(bullet) is None
            if not (weak or missing_number):
                continue
            if count >= limit:
                break
            out.append({
                "job": job.title,
                "original": bullet,
                "variants": rewrite_variants(bullet, user_key),
            })
            count += 1
    return out

"""Clarity check: buzzwords, bloat, and passive openers — per bullet.

Flags things a recruiter's skim punishes but the ATS score does not:
hype words with no proof, bullets too long to survive a 20-second skim,
repeated openers, and ALL-CAPS shouting. Every flag names the fix.
"""
from __future__ import annotations

import re
from collections import Counter

from app.models import Resume

BUZZWORDS = [
    "synergy", "synergize", "ninja", "rockstar", "rock star", "guru",
    "hard worker", "hard-worker", "team player", "self-starter",
    "detail-oriented", "detail oriented", "results-driven", "results driven",
    "think outside the box", "move fast", "wear many hats", "self-motivated",
    "dynamic", "go-getter", "thought leader", "disrupt", "leverage",
    "utilize",
]

PASSIVE_OPENERS = {"was", "were", "is", "are", "been", "being", "got"}


def _flags_for(bullet: str, opener_counts: Counter) -> list[dict]:
    flags: list[dict] = []
    lowered = bullet.lower()
    for buzz in BUZZWORDS:
        if buzz in lowered:
            flags.append({
                "code": "buzzword", "span": buzz,
                "message": f"'{buzz}' is hype without proof — replace with the number or outcome it stands in for.",
            })
    words = bullet.split()
    if len(words) > 32:
        flags.append({
            "code": "long",
            "message": f"{len(words)} words — past ~30 the eye skips the line. Split it: outcome here, context above.",
        })
    if words:
        opener = words[0].lower().rstrip(",.:")
        if opener in PASSIVE_OPENERS:
            flags.append({
                "code": "passive",
                "message": f"Opens with '{words[0]}' — start with the result verb (Led, Built, Drove, Cut).",
            })
        if opener_counts[opener] > 2:
            flags.append({
                "code": "repeated",
                "message": f"'{words[0]}' opens {opener_counts[opener]} bullets — vary the verbs or the skim blurs.",
            })
    if bullet and bullet == bullet.upper() and len(bullet) > 12:
        flags.append({"code": "caps", "message": "ALL-CAPS reads as shouting — use normal case."})
    if re.search(r"[!]{2,}", bullet):
        flags.append({"code": "punct", "message": "Multiple exclamation marks weaken professional tone."})
    return flags


def check_clarity(resume: Resume) -> dict:
    resume = resume.plain()
    bullets = [(job.title or "Role", b) for job in resume.experience for b in job.bullets]
    opener_counts = Counter(
        b.strip().split()[0].lower().rstrip(",.:") for _, b in bullets if b.strip().split()
    )
    issues = []
    for job_title, bullet in bullets:
        flags = _flags_for(bullet, opener_counts)
        if flags:
            issues.append({"job": job_title, "bullet": bullet, "flags": flags})
    if resume.summary.strip():
        summary_flags = [f for f in _flags_for(resume.summary, Counter()) if f["code"] == "buzzword"]
        if summary_flags:
            issues.append({"job": "Summary", "bullet": resume.summary[:200], "flags": summary_flags})
    summary_words = len(resume.summary.split())
    meta = []
    if resume.summary and summary_words > 80:
        meta.append({"code": "summary_long",
                     "message": f"Summary is {summary_words} words — keep it under ~50 (two lines)."})
    return {"issues": issues[:30], "meta": meta, "checked": len(bullets)}

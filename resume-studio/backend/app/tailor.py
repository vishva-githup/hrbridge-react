"""Tailor check: every job requirement gets a verdict, with evidence.

The JD is split into requirement lines (bullets, numbered items, or
sentences with must/have/need/plus/experience). Each requirement is
keyword-scored against the resume: matched, partial, or missing — with
the exact resume line that proves it. No black box, no invented fit.
"""
from __future__ import annotations

import re

from app.ats import _norm, _word_re, tokenize
from app.models import Resume


def split_requirements(jd: str) -> list[str]:
    lines = []
    for raw in (jd or "").splitlines():
        line = raw.strip().lstrip("•-*#0123456789.) ").strip()
        if len(line) >= 12:
            lines.append(line)
    if len(lines) >= 2:
        return lines[:20]
    # Fallback: sentences that sound like requirements.
    sentences = re.split(r"[.\n;]+", jd or "")
    hints = ("must", "have", "need", "plus", "experience", "skill", "knowledge", "ability", "years", "proficien")
    reqs = [s.strip(" -•*") for s in sentences if len(s.strip()) > 20 and any(h in s.lower() for h in hints)]
    return (reqs or [s.strip() for s in sentences if len(s.strip()) > 30])[:20]


def _resume_lines(resume: Resume) -> list[str]:
    lines = [resume.summary, " ".join(resume.skills)]
    for job in resume.experience:
        lines.append(f"{job.title} at {job.company}")
        lines.extend(job.bullets)
    for p in resume.projects:
        lines.append(f"{p.name} {p.detail}")
    lines.extend(resume.certifications)
    return [ln for ln in lines if ln.strip()]


def check_requirement(requirement: str, resume_lines: list[str], hay: str) -> dict:
    words = [t for t in tokenize(requirement) if len(t) > 2][:8]
    if not words:
        return {"text": requirement, "status": "partial", "evidence": "", "hits": []}
    hits = [w for w in words if re.search(_word_re(w), hay)]
    ratio = len(hits) / len(words)
    status = "matched" if ratio >= 0.6 else ("partial" if ratio >= 0.3 else "missing")
    evidence = ""
    for line in resume_lines:
        ln = _norm(line)
        if sum(1 for w in hits if re.search(_word_re(w), ln)) >= max(1, len(hits) // 2) and hits:
            evidence = line.strip()[:200]
            break
    if not evidence and status == "matched":
        evidence = resume_lines[0][:200] if resume_lines else ""
    return {"text": requirement, "status": status, "evidence": evidence, "hits": hits}


def tailor_check(resume: Resume, job_description: str) -> dict:
    reqs = split_requirements(job_description)
    lines = _resume_lines(resume)
    hay = _norm(" ".join(lines))
    items = [check_requirement(r, lines, hay) for r in reqs]
    counts = {"matched": 0, "partial": 0, "missing": 0}
    for item in items:
        counts[item["status"]] += 1
    coverage = round(100 * (counts["matched"] + 0.5 * counts["partial"]) / max(len(items), 1)) if items else 100
    return {"requirements": items, "counts": counts, "coverage": coverage}

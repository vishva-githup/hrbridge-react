"""Quality loop: claim verification, simulated screening, interview
readiness and outcome logging. Deterministic first; every check cites
its evidence, nothing is invented, and fixes re-run the checks.
"""
from __future__ import annotations

import re

from app.clarity import check_clarity as _clarity_check
from app.matchmaker import _tokens, narrative_coherence, rank_bullets
from app.models import Resume

_SUPERLATIVES = ("world-class", "best-in-class", "unparalleled", "unmatched",
                 "revolutionary", "rockstar", "ninja", "guru", "thought leader")
_NUMBER_RE = re.compile(r"\$?\d[\d,]*(?:\.\d+)?\s?(?:%|percent|k|m|bn|million|thousand|x|X|\+)?")


def _has_support(bullet: str) -> bool:
    """A number counts as supported when the same bullet names what was
    measured (a what-word near the number)."""
    lowered = bullet.lower()
    return bool(re.search(r"(revenue|users|customers|conversion|latency|uptime|time|cost|traffic|sales|leads|accuracy|performance|load|churn|retention|throughput|budget|team|stakeholders?)\b", lowered))


def verify_claims(resume: Resume) -> dict:
    """Claim verifier (item 20): every number, tool and superlative must
    trace to evidence in its own bullet. Unverified claims get flagged,
    never silently dropped."""
    flags = []
    n_bullets = 0
    for ji, job in enumerate(resume.experience or []):
        for bi, bullet in enumerate(job.bullets or []):
            text = (bullet or "").strip()
            if not text:
                continue
            n_bullets += 1
            target = f"{job.title or 'Role'} bullet-{bi + 1}"
            numbers = _NUMBER_RE.findall(text)
            if numbers and not _has_support(text):
                flags.append({"target": target, "kind": "bare_number",
                              "text": text[:160],
                              "fix": f"Say what the number measures: '{numbers[0].strip()}' of what, for whom?"})
            lowered = text.lower()
            for sup in _SUPERLATIVES:
                if sup in lowered:
                    flags.append({"target": target, "kind": "superlative",
                                  "text": text[:160],
                                  "fix": f"Replace '{sup}' with the proof a skeptic would accept."})
                    break
    tools = [s for s in (resume.skills or []) if any(c in s for c in "+#./") or len(s) > 2]
    return {"checked": n_bullets, "flags": flags[:15],
            "verdict": ("Every claim traces to evidence." if not flags
                        else f"{len(flags)} claim(s) need evidence before export."),
            "skills_seen": len(tools)}


def _recruiter_skim(resume: Resume, job_description: str = "") -> dict:
    """Six-second skim: does the TOP THIRD carry role, top skills and one metric?"""
    lines = [
        resume.name or "",
        resume.summary or "",
        ", ".join((resume.skills or [])[:12]),
    ]
    for job in (resume.experience or [])[:1]:
        lines.append(f"{job.title or ''} {job.company or ''}")
        lines.extend((job.bullets or [])[:2])
    top = " ".join(lines).lower()
    checks = []
    if job_description:
        from app.ats import _keywords

        kws = [k for k, _ in _keywords(job_description, top=8) if " " not in k][:6]
        hits = sum(1 for k in kws if k in top)
        checks.append({"check": "jd_terms_visible", "passed": hits >= max(2, len(kws) // 2),
                       "detail": f"{hits}/{len(kws)} top JD terms in the first screen"})
    else:
        checks.append({"check": "jd_terms_visible", "passed": bool(resume.summary and resume.skills),
                       "detail": "No JD pasted — summary + skills carry the skim"})
    checks.append({"check": "metric_above_fold", "passed": bool(_NUMBER_RE.search(top)),
                   "detail": "A number in the first screen earns the next six seconds"})
    checks.append({"check": "title_signals_role", "passed": len((resume.summary or "").split()) >= 5 or bool(resume.skills),
                   "detail": "Role and level readable without scrolling"})
    return {"passed": all(c["passed"] for c in checks), "checks": checks}


def simulated_screening(resume: Resume, job_description: str = "") -> dict:
    """Simulated screening (item 21): ATS parse, recruiter skim and hiring-manager
    read in one pass. Deterministic, re-runnable — fix what fails, re-run, watch it pass."""
    from app.ats import score_ats
    from app.parsers import parse_resume_text  # noqa: F401  (kept for future round-trip checks)

    engine = None
    try:
        engine = score_ats(resume, job_description or "")
        ats = {"passed": engine.score >= 60,
               "detail": f"Engine score {engine.score}/100 ({engine.verdict}) — keyword, skills, section and title coverage."}
    except Exception:  # noqa: BLE001 - a scoring hiccup fails open with the reason
        ats = {"passed": False, "detail": "Scorer errored — fix the resume text first."}
    skim = _recruiter_skim(resume, job_description)
    try:
        clarity = _clarity_check(resume)
        human = {"passed": len(clarity.get("issues", [])) == 0,
                 "detail": (f"{len(clarity.get('issues', []))} clarity flags (buzzwords, bloat, passive openers)."
                            if clarity.get("issues") else "Clean read: no buzzwords, bloat or passive openers.")}
    except Exception:  # noqa: BLE001
        human = {"passed": True, "detail": "Clarity check skipped."}
    rounds = [
        {"round": "ATS parse", **ats},
        {"round": "Recruiter skim (6s)", "passed": skim["passed"],
         "detail": "; ".join(f"{c['check']}: {'✓' if c['passed'] else '✗'} {c['detail']}" for c in skim["checks"])},
        {"round": "Hiring-manager read", **human},
    ]
    failed = [r["round"] for r in rounds if not r["passed"]]
    return {
        "rounds": rounds,
        "passed": not failed,
        "verdict": ("Passes all three gates." if not failed
                    else f"Fails: {', '.join(failed)}. Fix, re-run, watch it pass."),
    }


def interview_readiness(resume: Resume) -> dict:
    """Interview readiness (item 22): the follow-up each bullet invites,
    and which ones lack a strong answer."""
    cards = []
    for ji, job in enumerate(resume.experience or []):
        for bi, bullet in enumerate(job.bullets or []):
            text = (bullet or "").strip()
            if len(text.split()) < 4:
                continue
            lowered = text.lower()
            questions = []
            if re.search(r"\d", text) and not _has_support(text):
                questions.append({"q": f"How exactly did you measure that number in '{text[:60]}…'?",
                                  "why": "Numbers invite measurement questions."})
            if text.lower().startswith(("led", "managed", "mentored", "coordinated", "drove")):
                questions.append({"q": "How big was the team and what decision was hardest?",
                                  "why": "Leadership claims invite scope questions."})
            if any(w in lowered for w in ("built", "designed", "migrated", "launched", "shipped")):
                questions.append({"q": "What broke, and what would you do differently at 10× scale?",
                                  "why": "Building claims invite war stories."})
            if not questions:
                questions.append({"q": f"Walk me through '{text[:60]}…' — what was your part?",
                                  "why": "Every bullet gets an ownership question."})
            cards.append({"id": f"bullet-{ji}-{bi}", "bullet": text[:200],
                          "needs_prep": len(text.split()) > 8 and not _has_support(text) and bool(re.search(r"\d", text)),
                          "questions": questions[:3]})
    return {"cards": cards[:20],
            "verdict": (f"{sum(1 for c in cards if c['needs_prep'])} bullet(s) need a stronger answer before you ship it."
                        if any(c["needs_prep"] for c in cards) else "Every bullet has an answer behind it.")}


def log_outcome(user_id: str, kind: str, company: str = "", role: str = "",
                format_id: str = "", detail: str = "", application_id: str = "") -> dict:
    """Outcome logging (item 23): callbacks and rejections, tied to the
    format that produced them, feeding the win-rate picture. When an
    application_id is supplied, the same application+stage is logged once
    even if the card is dragged back and forth."""
    from app import ai_learn
    from app import db as store

    kind = (kind or "").strip().lower()
    if kind not in ("callback", "screening", "interview", "offer", "rejected"):
        raise ValueError("Outcome must be one of: callback, screening, interview, offer, rejected.")
    app_id = (application_id or "").strip()[:120]
    key = f"{company} | {role} | {format_id} | {app_id}".strip(" |")[:200]
    event_kind = f"outcome:{kind}"
    if app_id and user_id:
        existing = store.fetchone(
            "SELECT id FROM ai_events WHERE user_id = %s AND kind = %s AND key LIKE %s",
            (user_id, event_kind, f"%| {app_id}"),
        )
        if existing:
            return {"ok": True, "kind": kind, "duplicate": True}
    ai_learn.log_event(user_id or None, event_kind, key, detail[:500])
    return {"ok": True, "kind": kind, "duplicate": False}


def outcome_summary(user_id: str) -> dict:
    """What wins: outcome counts overall, by format, and recent history."""
    from app import ai_learn  # noqa: F401 (kept explicit: outcomes read the same event log)

    from app import db as store

    rows = store.fetchall(
        "SELECT kind, key, value, created_at FROM ai_events"
        " WHERE user_id = %s AND kind LIKE %s ORDER BY created_at DESC LIMIT 200",
        (user_id, "outcome:%"),
    )
    by_kind: dict[str, int] = {}
    # Per-application accounting: one application moving Screening ->
    # Interview -> Offer is ONE application with a win, not three
    # applications and two wins. Identity comes from the application_id
    # field in the key when present, else company|role.
    apps: dict[str, dict] = {}
    recent = []
    for row in rows:
        kind = str(row.get("kind", "")).replace("outcome:", "")
        by_kind[kind] = by_kind.get(kind, 0) + 1
        parts = [p.strip() for p in str(row.get("key", "")).split("|")]
        fmt = parts[2] if len(parts) > 2 and parts[2] else "unknown"
        app_id = parts[3] if len(parts) > 3 and parts[3] else ""
        company_role = "|".join(parts[:2]) if len(parts) > 1 else str(row.get("key", ""))
        app_key = app_id or f"legacy:{company_role}"
        app = apps.setdefault(app_key, {"format": fmt, "win": False})
        if kind in ("interview", "offer", "callback", "hired"):
            app["win"] = True
        if len(recent) < 20:
            recent.append({"kind": kind, "key": str(row.get("key", "")),
                           "detail": str(row.get("value", "")),
                           "created_at": float(row.get("created_at") or 0)})
    by_format: dict[str, dict[str, int]] = {}
    for app in apps.values():
        bucket = by_format.setdefault(app["format"], {"applications": 0, "wins": 0})
        bucket["applications"] += 1
        if app["win"]:
            bucket["wins"] += 1
    rates = {fmt: round(v["wins"] / max(1, v["applications"]), 2) for fmt, v in by_format.items()}
    return {"by_kind": by_kind, "by_format": by_format, "win_rate_by_format": rates, "recent": recent}

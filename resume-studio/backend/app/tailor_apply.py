"""One-click tailor: a *proposed* resume plus the exact change list.

Honesty rules, enforced in code:
* Skills are only reordered (JD-matched first) and re-spelled to the
  JD's exact term when it names the same normalized skill
  ("React.js" -> "React" if the JD says React). Nothing is added.
* Bullets are only reworded with the existing rewrite engine, which
  appends "[add one number ...]" instead of inventing metrics.
* The summary is reassembled from the resume's own facts.
* Format/theme/page-fit are recommended, never forced.

The UI applies changes per-item or all-at-once — the endpoint only
proposes, the user disposes.
"""
from __future__ import annotations

import re

from app.ats import _norm, _word_re
from app.models import Resume
from app.rewrite import rewrite_summary, rewrite_variants
from app.templates_catalog import recommend


def _jd_skill_terms(job_description: str, resume_skills: list[str]) -> dict[str, str]:
    """Map normalized resume skill -> JD's exact spelling, when equivalent."""
    jd = job_description or ""
    mapping: dict[str, str] = {}
    for skill in resume_skills:
        base = _norm(skill).strip()
        if not base:
            continue
        for variant in {base, base.replace(".js", ""), base.replace("-", " ")}:
            if not variant:
                continue
            for match in re.finditer(r"[A-Za-z][A-Za-z0-9+#./\- ]{1,30}", jd):
                candidate = match.group(0).strip()
                if _norm(candidate) == variant and candidate != skill:
                    mapping[skill] = candidate
                    break
            if skill in mapping:
                break
    return mapping


def propose_tailor(resume: Resume, job_description: str, company: str = "", role: str = "") -> dict:
    changes: list[dict] = []
    proposed = resume.model_copy(deep=True)
    jd = job_description or ""

    # 1. Skill spelling mirrors the JD's exact terms (same skill, JD's words).
    spelling = _jd_skill_terms(jd, proposed.skills)
    if spelling:
        before = list(proposed.skills)
        proposed.skills = [spelling.get(s, s) for s in proposed.skills]
        changes.append({
            "type": "skills_spelling", "where": "Skills",
            "before": ", ".join(before), "after": ", ".join(proposed.skills),
            "why": "Same skills, spelled exactly as the job post spells them — parsers match literally.",
        })

    # 2. JD-matched skills lead; the rest keep their relative order.
    hay = _norm(jd)
    matched = [s for s in proposed.skills if re.search(_word_re(s), hay)]
    if matched and matched != proposed.skills[: len(matched)]:
        rest = [s for s in proposed.skills if s not in matched]
        before = ", ".join(proposed.skills)
        proposed.skills = matched + rest
        changes.append({
            "type": "skills_reorder", "where": "Skills",
            "before": before, "after": ", ".join(proposed.skills),
            "why": f"Leads with the {len(matched)} skills this post names — first screen, first match.",
        })

    # 3. Weak bullets get the top learned rewrite as a proposal.
    for ji, job in enumerate(proposed.experience):
        for bi, bullet in enumerate(job.bullets):
            variants = rewrite_variants(bullet)
            if not variants or variants[0]["text"] == bullet:
                continue
            first = bullet.strip().split()
            weak = len(first) < 3 or first[0].lower().rstrip(",.:") in {
                "responsible", "worked", "helped", "assisted", "tasked",
                "involved", "handled", "did", "made", "got",
            }
            if weak or len(bullet) > 140:
                changes.append({
                    "type": "bullet", "where": f"{job.title or 'Role'} · bullet {bi + 1}",
                    "job_index": ji, "bullet_index": bi,
                    "before": bullet, "after": variants[0]["text"],
                    "why": f"Rewrite ({variants[0]['style']}) tightens the verb and fronts the outcome.",
                })

    # 4. Summary reassembled from the resume's own facts, role-targeted.
    summary = rewrite_summary(proposed, role)
    if summary != proposed.summary:
        changes.append({
            "type": "summary", "where": "Summary",
            "before": proposed.summary, "after": summary,
            "why": "Two lines from your own facts, titled for this role — no invented claims.",
        })
        proposed.summary = summary

    rec = recommend(proposed, jd, company or None)
    return {
        "resume": proposed.model_dump(),
        "changes": changes[:20],
        "recommendation": {"format_id": rec.format_id, "theme_id": rec.theme_id, "reasons": rec.reasons},
    }

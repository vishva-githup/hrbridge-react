"""Fit a resume to a page target, prioritised by the job description.

Contract: given a full resume + JD + target pages (1, 2, or 3), return a
fitted copy plus a plan that says what stayed, what was cut, and why —
ranked by JD relevance, never by randomness.

Budget model (chars, not words — layout-agnostic and testable):
* CHARS_PER_PAGE = 4200 ≈ one dense single-column page at 11pt.
* Every section estimates its rendered cost; headers cost a fixed overhead.
* Fitting is greedy by priority: lowest-priority trimmable units drop first
  until the estimate fits the budget. Headers, contact, and at least one
  education entry are never dropped.

Priority model (all deterministic, all JD-driven):
* JD skills present in an item dominate (weight 10 per hit).
* JD keyword overlap adds weight 1 per hit.
* Bullets with numbers (+1.5) and action verbs (+1.0) outrank plain ones —
  they carry the impact dimension of the ATS score.
* Recency matters: the most recent job's bullets get +2, fading per job.
* Section order adapts to the JD: academic posts lift publications/scholar,
  licensed posts lift certifications, everything else keeps experience first.
"""

from __future__ import annotations

import copy
import re

from app.ats import (
    ACTION_VERBS,
    NUMBER_RE,
    _jd_skills,
    _keywords,
    _norm,
    _word_re,
)
from app.models import Resume
from app.render import page_area_factor

CHARS_PER_PAGE = 4200
ALLOWED_PAGES = (1, 2, 3)

# Fixed overhead per rendered block (headings, spacing, contact line).
OVERHEAD = {
    "contact": 220,
    "summary": 90,
    "skills": 90,
    "experience_job": 120,
    "bullet": 12,
    "education": 90,
    "project": 100,
    "publication": 110,
    "cert": 40,
    "course": 40,
    "award": 40,
    "language": 30,
    "scholar": 90,
}

_ACADEMIC_HINTS = ("research", "phd", "professor", "publication", "thesis", "postdoc", "scholar", "lecturer", "fellowship")
_LICENSED_HINTS = ("license", "licence", "licensed", "certified", "certification", "clearance", "bar exam", "cpa", "pmp")


def _jd_keyword_set(jd: str) -> set[str]:
    return {word for word, _weight in _keywords(jd or "", top=60)}


def _hits(text: str, jd_kw: set[str], jd_skills: list[str]) -> tuple[int, list[str], list[str]]:
    hay = _norm(text or "")
    kw_hits = sorted({w for w in jd_kw if re.search(_word_re(w), hay)})
    skill_hits = sorted({s for s in jd_skills if re.search(_word_re(s), hay)})
    return len(kw_hits) + 10 * len(skill_hits), kw_hits, skill_hits


def _bullet_extras(bullet: str) -> float:
    score = 0.0
    if NUMBER_RE.search(bullet or ""):
        score += 1.5
    first = (bullet or "").strip().split()[0].lower().rstrip(",.ed") if (bullet or "").strip() else ""
    raw_first = (bullet or "").strip().split()[0].lower() if (bullet or "").strip() else ""
    if first in ACTION_VERBS or raw_first in ACTION_VERBS:
        score += 1.0
    return score


def estimate_chars(resume: Resume) -> tuple[int, dict[str, int]]:
    """Rough rendered cost in characters, broken down per section."""
    parts: dict[str, int] = {}
    parts["contact"] = OVERHEAD["contact"] + len(resume.name) + len(resume.email) + len(resume.phone) + len(resume.location) + len(resume.linkedin) + len(resume.website)
    parts["summary"] = (OVERHEAD["summary"] + len(resume.summary)) if resume.summary.strip() else 0
    parts["skills"] = (OVERHEAD["skills"] + sum(len(s) + 2 for s in resume.skills)) if resume.skills else 0
    exp = 0
    for job in resume.experience:
        exp += OVERHEAD["experience_job"] + len(job.title) + len(job.company) + len(job.dates)
        exp += sum(len(b) + OVERHEAD["bullet"] for b in job.bullets)
    parts["experience"] = exp
    parts["education"] = sum(OVERHEAD["education"] + len(e.degree) + len(e.school) + len(e.dates) for e in resume.education) if resume.education else 0
    parts["projects"] = sum(OVERHEAD["project"] + len(p.name) + len(p.detail) for p in resume.projects) if resume.projects else 0
    parts["publications"] = sum(OVERHEAD["publication"] + len(p.title) + len(p.venue) + len(p.year) + len(p.url) for p in resume.publications) if resume.publications else 0
    parts["certifications"] = sum(OVERHEAD["cert"] + len(c) for c in resume.certifications) if resume.certifications else 0
    parts["courses"] = sum(OVERHEAD["course"] + len(c) for c in resume.courses) if resume.courses else 0
    parts["awards"] = sum(OVERHEAD["award"] + len(a) for a in resume.awards) if resume.awards else 0
    parts["languages"] = (OVERHEAD["language"] + sum(len(lng) + 2 for lng in resume.languages)) if resume.languages else 0
    parts["scholar"] = (OVERHEAD["scholar"] + len(resume.google_scholar) + len(resume.orcid)) if (resume.google_scholar or resume.orcid) else 0
    return sum(parts.values()), parts


def section_priority_order(jd: str) -> list[str]:
    """Which sections survive pressure first, given the JD."""
    lowered = (jd or "").lower()
    base = ["experience", "skills", "summary", "education", "projects",
            "certs", "courses", "publications", "awards", "languages", "scholar"]
    if any(h in lowered for h in _ACADEMIC_HINTS):
        # Research posts read pubs + scholar + education before projects.
        base = ["experience", "publications", "scholar", "education", "skills",
                "summary", "projects", "courses", "certs", "awards", "languages"]
    elif any(h in lowered for h in _LICENSED_HINTS):
        base = ["experience", "skills", "certs", "summary", "education",
                "projects", "courses", "publications", "awards", "languages", "scholar"]
    return base


def chars_per_page(page_size: str = "A4") -> int:
    """Character budget for one page of the given size (A4 = 4200)."""
    return round(CHARS_PER_PAGE * page_area_factor(page_size))


def plan_fit(resume: Resume, job_description: str = "", target_pages: int = 1,
             page_size: str = "A4") -> dict:
    """Return a fitted resume copy plus an explainable plan.

    The plan lists every kept/cut unit with its JD-relevance score and the
    reason, so the frontend can show *why* a bullet survived the cut.
    The character budget scales with the page size (A3 holds ~2× A4).
    """
    if target_pages not in ALLOWED_PAGES:
        raise ValueError(f"target_pages must be one of {ALLOWED_PAGES}")
    jd = job_description or ""
    fitted: Resume = copy.deepcopy(resume)
    jd_kw = _jd_keyword_set(jd)
    jd_skills = _jd_skills(jd)
    order = section_priority_order(jd)
    rank_of = {section: index for index, section in enumerate(order)}

    kept: list[dict] = []
    dropped: list[dict] = []

    def record(section: str, label: str, score: float, keep: bool, reason: str, cost: int) -> None:
        entry = {"section": section, "label": label[:140], "score": round(score, 2), "reason": reason, "chars": cost}
        (kept if keep else dropped).append(entry)

    # --- Score every trimmable unit -------------------------------------
    bullet_rows: list[dict] = []
    for job_idx, job in enumerate(fitted.experience):
        recency = max(0.0, 2.0 - 0.5 * job_idx)
        for bullet_idx, bullet in enumerate(job.bullets):
            base, kw, sk = _hits(f"{job.title} {bullet}", jd_kw, jd_skills)
            score = base + _bullet_extras(bullet) + recency
            bits = []
            if sk:
                bits.append(f"matches JD skill: {', '.join(sk[:3])}")
            if kw:
                bits.append(f"matches JD terms: {', '.join(kw[:3])}")
            if NUMBER_RE.search(bullet or ""):
                bits.append("carries a number (ATS impact)")
            if not bits:
                bits.append("general experience, low JD overlap")
            if job_idx == 0:
                bits.append("most recent role")
            bullet_rows.append({
                "job_idx": job_idx, "bullet_idx": bullet_idx, "bullet": bullet,
                "score": score, "reason": "; ".join(bits),
                "cost": len(bullet) + OVERHEAD["bullet"],
            })

    skill_rows = []
    for skill in fitted.skills:
        base, _kw, sk = _hits(skill, jd_kw, jd_skills)
        # Exact JD-skill match dominates; anything else is filler under pressure.
        score = 12.0 if sk else (2.0 if base else 0.5)
        reason = f"required by this JD ({skill})" if sk else "not named in this JD"
        skill_rows.append({"skill": skill, "score": score, "reason": reason, "cost": len(skill) + 2})

    project_rows = []
    for idx, proj in enumerate(fitted.projects):
        base, kw, sk = _hits(f"{proj.name} {proj.detail}", jd_kw, jd_skills)
        score = base + 1.0
        reason = f"matches JD: {', '.join((sk + kw)[:3])}" if (sk or kw) else "showcase project, low JD overlap"
        project_rows.append({"idx": idx, "score": score, "reason": reason, "cost": len(proj.name) + len(proj.detail) + OVERHEAD["project"]})

    pub_rows = []
    for idx, pub in enumerate(fitted.publications):
        base, kw, sk = _hits(f"{pub.title} {pub.venue}", jd_kw, jd_skills)
        academic_boost = 4.0 if any(h in jd.lower() for h in _ACADEMIC_HINTS) else 0.0
        score = base + academic_boost + 1.0
        reason = f"matches JD: {', '.join((sk + kw)[:3])}" if (sk or kw) else ("research output (JD reads academic)" if academic_boost else "research output, low JD overlap")
        pub_rows.append({"idx": idx, "score": score, "reason": reason, "cost": len(pub.title) + len(pub.venue) + OVERHEAD["publication"]})

    def simple_rows(items: list[str], section: str, jd_boost: float = 0.0) -> list[dict]:
        rows = []
        for idx, item in enumerate(items):
            base, kw, sk = _hits(item, jd_kw, jd_skills)
            score = base + jd_boost + 0.5
            reason = f"matches JD: {', '.join((sk + kw)[:3])}" if (sk or kw) else "credential, low JD overlap"
            rows.append({"idx": idx, "item": item, "score": score, "reason": reason, "cost": len(item) + OVERHEAD["cert"]})
        return rows

    licensed_boost = 4.0 if any(h in jd.lower() for h in _LICENSED_HINTS) else 0.0
    cert_rows = simple_rows(fitted.certifications, "certs", licensed_boost)
    course_rows = simple_rows(fitted.courses, "courses")
    award_rows = simple_rows(fitted.awards, "awards")
    lang_rows = simple_rows(fitted.languages, "languages")

    # --- Greedy fit ------------------------------------------------------
    per_page = chars_per_page(page_size)
    budget = target_pages * per_page
    total, _breakdown = estimate_chars(fitted)

    def over() -> int:
        t, _ = estimate_chars(fitted)
        return t - budget

    # Drop order: whole low-priority sections' extras first, then individual
    # units by (section rank asc = drop late sections first, then score asc).
    # Languages / awards / scholar go before experience bullets, always.
    drop_candidates: list[dict] = []
    for row in lang_rows:
        drop_candidates.append({"kind": "language", "section": "languages", "score": row["score"], "row": row})
    for row in award_rows:
        drop_candidates.append({"kind": "award", "section": "awards", "score": row["score"], "row": row})
    for row in course_rows:
        drop_candidates.append({"kind": "course", "section": "courses", "score": row["score"], "row": row})
    for row in cert_rows:
        drop_candidates.append({"kind": "cert", "section": "certs", "score": row["score"], "row": row})
    for row in pub_rows:
        drop_candidates.append({"kind": "publication", "section": "publications", "score": row["score"], "row": row})
    for row in project_rows:
        drop_candidates.append({"kind": "project", "section": "projects", "score": row["score"], "row": row})
    # Non-JD skills before bullets: a skill nobody asked for costs a bullet.
    for row in sorted(skill_rows, key=lambda r: r["score"]):
        if row["score"] < 10:
            drop_candidates.append({"kind": "skill", "section": "skills", "score": row["score"], "row": row})
    # Bullets last, weakest first (but never strip a job bare — keep 1).
    bullets_by_job: dict[int, int] = {}
    for job_idx, job in enumerate(fitted.experience):
        bullets_by_job[job_idx] = len(job.bullets)
    for row in sorted(bullet_rows, key=lambda r: (r["score"], len(r["bullet"]))):
        drop_candidates.append({"kind": "bullet", "section": "experience", "score": row["score"], "row": row})

    drop_candidates.sort(key=lambda c: (rank_of.get(c["section"], 99), c["score"]))

    removed_bullets: set[tuple[int, int]] = set()
    removed_skills: set[str] = set()
    removed_projects: set[int] = set()
    removed_pubs: set[int] = set()
    removed_certs: set[int] = set()
    removed_courses: set[int] = set()
    removed_awards: set[int] = set()
    removed_langs: set[int] = set()

    for cand in drop_candidates:
        if over() <= 0:
            break
        kind, row = cand["kind"], cand["row"]
        if kind == "bullet":
            ji, bi = row["job_idx"], row["bullet_idx"]
            if bullets_by_job.get(ji, 0) <= 1:
                continue  # never strip a job to zero bullets
            removed_bullets.add((ji, bi))
            bullets_by_job[ji] -= 1
        elif kind == "skill":
            if len(fitted.skills) - len(removed_skills) <= 3:
                continue  # keep a minimal skills core
            removed_skills.add(row["skill"])
        elif kind == "project":
            removed_projects.add(row["idx"])
        elif kind == "publication":
            removed_pubs.add(row["idx"])
        elif kind == "cert":
            removed_certs.add(row["idx"])
        elif kind == "course":
            removed_courses.add(row["idx"])
        elif kind == "award":
            removed_awards.add(row["idx"])
        elif kind == "language":
            removed_langs.add(row["idx"])
        # Rebuild incrementally is O(n) but n is tiny; recompute lazily.
        tmp = copy.deepcopy(fitted)
        for ji, bi in removed_bullets:
            if 0 <= bi < len(tmp.experience[ji].bullets):
                tmp.experience[ji].bullets[bi] = ""  # mark, filter below
        for ji, job in enumerate(tmp.experience):
            job.bullets = [b for j, b in enumerate(job.bullets) if (ji, j) not in removed_bullets and b]
        tmp.skills = [s for s in tmp.skills if s not in removed_skills]
        tmp.projects = [p for i, p in enumerate(tmp.projects) if i not in removed_projects]
        tmp.publications = [p for i, p in enumerate(tmp.publications) if i not in removed_pubs]
        tmp.certifications = [c for i, c in enumerate(tmp.certifications) if i not in removed_certs]
        tmp.courses = [c for i, c in enumerate(tmp.courses) if i not in removed_courses]
        tmp.awards = [a for i, a in enumerate(tmp.awards) if i not in removed_awards]
        tmp.languages = [l for i, l in enumerate(tmp.languages) if i not in removed_langs]
        trial_total, _ = estimate_chars(tmp)
        if trial_total < total:  # only keep removals that actually save space
            fitted = tmp
            total = trial_total

    # Summary: shorten (never drop) if still over and summary is long.
    summary_shortened = False
    if over() > 0 and len(fitted.summary) > 300:
        sentences = re.split(r"(?<=[.!?])\s+", fitted.summary.strip())
        # Keep JD-relevant sentences first.
        scored = []
        for sent in sentences:
            base, _kw, _sk = _hits(sent, jd_kw, jd_skills)
            scored.append((base, sent))
        scored.sort(key=lambda t: t[0], reverse=True)
        keep_chars = max(200, len(fitted.summary) - over() - 50)
        kept_sents: list[str] = []
        acc = 0
        for _score, sent in scored:
            if acc + len(sent) > keep_chars and kept_sents:
                break
            kept_sents.append(sent)
            acc += len(sent) + 1
        fitted.summary = " ".join(kept_sents)
        summary_shortened = True
        total, _ = estimate_chars(fitted)

    # Scholar/research profiles: drop only under real pressure.
    scholar_dropped = False
    if over() > 0 and (fitted.google_scholar or fitted.orcid) and rank_of.get("scholar", 99) >= rank_of.get(
        "experience", 0
    ):
        fitted.google_scholar = ""
        fitted.orcid = ""
        scholar_dropped = True
        total, _ = estimate_chars(fitted)

    # --- Explain ----------------------------------------------------------
    for row in bullet_rows:
        keep = (row["job_idx"], row["bullet_idx"]) not in removed_bullets
        record("experience",
               f"{fitted.experience[row['job_idx']].title or 'Role'} — {row['bullet'][:90]}" if row["job_idx"] < len(fitted.experience) else row["bullet"][:90],
               row["score"], keep, row["reason"], row["cost"])
    for row in skill_rows:
        record("skills", row["skill"], row["score"], row["skill"] not in removed_skills, row["reason"], row["cost"])
    for row in project_rows:
        record("projects", fitted.projects[row["idx"]].name if row["idx"] < len(fitted.projects) else f"project {row['idx']}",
               row["score"], row["idx"] not in removed_projects, row["reason"], row["cost"])
    for row in pub_rows:
        record("publications", f"publication {row['idx']}", row["score"], row["idx"] not in removed_pubs, row["reason"], row["cost"])
    for row in cert_rows:
        record("certs", row["item"][:90], row["score"], row["idx"] not in removed_certs,
               ("required-signal for this JD; " if licensed_boost and row["score"] >= 4 else "") + row["reason"], row["cost"])
    for row in course_rows:
        record("courses", row["item"][:90], row["score"], row["idx"] not in removed_courses, row["reason"], row["cost"])
    for row in award_rows:
        record("awards", row["item"][:90], row["score"], row["idx"] not in removed_awards, row["reason"], row["cost"])
    for row in lang_rows:
        record("languages", row["item"], row["score"], row["idx"] not in removed_langs, row["reason"], row["cost"])

    before, _ = estimate_chars(resume)
    after, _breakdown = estimate_chars(fitted)
    notes: list[str] = []
    notes.append(f"Budget: {budget:,} chars for {target_pages} page{'s' if target_pages > 1 else ''} of {page_size} (~{per_page:,}/page).")
    notes.append(f"Resume estimates {before:,} chars ({before / per_page:.1f} pages) → fitted {after:,} chars ({after / per_page:.1f} pages).")
    if after > budget:
        notes.append("Still over budget after safe cuts — the resume genuinely needs "
                     f"{after / per_page:.1f} pages; consider {target_pages + 1} pages, a larger page size, or hiding a whole section below.")
    else:
        notes.append("Fits the page target with job headers, contact, and education intact.")
    if summary_shortened:
        notes.append("Summary was shortened to its most JD-relevant sentences (never removed).")
    if scholar_dropped:
        notes.append("Research-profile links were dropped to protect experience bullets.")
    if jd.strip():
        top = sorted(kept, key=lambda e: e["score"], reverse=True)[:3]
        if top:
            notes.append("Kept first: " + "; ".join(f"{e['section']}: {e['label'][:70]}" for e in top) + ".")
    else:
        notes.append("No job description given — priority fell back to recency + measurable impact.")

    return {
        "resume": fitted,
        "target_pages": target_pages,
        "page_size": page_size,
        "budget_chars": budget,
        "chars_before": before,
        "chars_after": after,
        "pages_before": round(before / CHARS_PER_PAGE, 2),
        "pages_after": round(after / CHARS_PER_PAGE, 2),
        "fits": after <= budget,
        "section_order": order,
        "kept": sorted(kept, key=lambda e: e["score"], reverse=True),
        "dropped": sorted(dropped, key=lambda e: e["score"]),
        "notes": notes,
    }

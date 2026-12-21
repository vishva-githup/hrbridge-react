"""Relevant-job mapping: which roles this resume actually fits.

A built-in catalog of real, hiring-now role archetypes — each with the
skills that decide it, the title words that signal it, and the experience
it expects. Give it a resume and it ranks every role with the same
matching machinery as the ATS scorer, plus the gap list that says what is
missing for each one. Paste extra job posts and those get ranked too,
head to head with the catalog.
"""
from __future__ import annotations

from pydantic import BaseModel

from app.ats import _norm, keyword_hits, tokenize
from app.models import Resume


class RoleProfile(BaseModel):
    key: str
    title: str
    field: str
    must_skills: list[str] = []
    nice_skills: list[str] = []
    title_words: list[str] = []
    min_years: int = 0


class JobMatch(BaseModel):
    key: str
    title: str
    field: str
    score: int
    matched_skills: list[str] = []
    missing_skills: list[str] = []
    verdict: str


ROLES: list[RoleProfile] = [
    RoleProfile(key="frontend", title="Frontend Developer", field="tech",
                must_skills=["html", "css", "javascript", "react"],
                nice_skills=["typescript", "tailwind", "git", "figma"],
                title_words=["frontend", "front-end", "web", "ui"], min_years=1),
    RoleProfile(key="backend", title="Backend Developer", field="tech",
                must_skills=["python", "sql", "rest", "git"],
                nice_skills=["django", "flask", "fastapi", "docker", "postgres", "aws"],
                title_words=["backend", "back-end", "api", "server"], min_years=1),
    RoleProfile(key="fullstack", title="Full-Stack Developer", field="tech",
                must_skills=["javascript", "react", "node", "sql", "git"],
                nice_skills=["typescript", "docker", "aws", "rest"],
                title_words=["full", "stack", "web"], min_years=2),
    RoleProfile(key="data_analyst", title="Data Analyst", field="data",
                must_skills=["sql", "excel", "python"],
                nice_skills=["tableau", "power bi", "pandas", "statistics"],
                title_words=["data", "analyst", "analytics", "bi"], min_years=1),
    RoleProfile(key="data_scientist", title="Data Scientist / ML Engineer", field="data",
                must_skills=["python", "machine learning", "sql", "statistics"],
                nice_skills=["pandas", "tensorflow", "pytorch", "deep learning", "nlp"],
                title_words=["data", "scientist", "machine", "ml", "ai"], min_years=2),
    RoleProfile(key="devops", title="DevOps Engineer", field="tech",
                must_skills=["linux", "docker", "git", "ci/cd"],
                nice_skills=["kubernetes", "aws", "terraform", "jenkins"],
                title_words=["devops", "devops", "sre", "platform", "infrastructure"], min_years=2),
    RoleProfile(key="qa", title="QA / Test Engineer", field="tech",
                must_skills=["testing", "selenium", "jira"],
                nice_skills=["automation", "api", "sql", "agile"],
                title_words=["qa", "test", "quality"], min_years=0),
    RoleProfile(key="pm", title="Product Manager", field="product",
                must_skills=["roadmap", "agile", "analytics", "stakeholder"],
                nice_skills=["a/b testing", "sql", "figma", "scrum"],
                title_words=["product", "manager", "pm", "owner"], min_years=2),
    RoleProfile(key="designer", title="UI/UX Designer", field="design",
                must_skills=["figma", "ui", "ux", "wireframing"],
                nice_skills=["photoshop", "prototyping", "typography", "user research"],
                title_words=["design", "ux", "ui", "product design"], min_years=1),
    RoleProfile(key="digital_marketer", title="Digital Marketer", field="marketing",
                must_skills=["seo", "social media", "content", "analytics"],
                nice_skills=["google ads", "email marketing", "copywriting", "meta ads"],
                title_words=["market", "seo", "content", "brand", "growth"], min_years=1),
    RoleProfile(key="sales_exec", title="Sales Executive / BDR", field="sales",
                must_skills=["lead generation", "negotiation", "crm"],
                nice_skills=["cold calling", "quotas", "hubspot", "salesforce"],
                title_words=["sales", "business development", "account"], min_years=0),
    RoleProfile(key="accountant", title="Accountant", field="finance",
                must_skills=["accounting", "excel", "tally", "gst"],
                nice_skills=["audit", "financial modeling", "sap", "tax"],
                title_words=["account", "audit", "finance", "tax"], min_years=1),
    RoleProfile(key="hr_exec", title="HR Executive / Recruiter", field="hr",
                must_skills=["recruiting", "onboarding", "payroll"],
                nice_skills=["sourcing", "hr", "compliance", "talent"],
                title_words=["hr", "human", "recruit", "talent", "people"], min_years=0),
    RoleProfile(key="support", title="Customer Support / BPO Associate", field="support",
                must_skills=["customer support", "communication", "troubleshooting"],
                nice_skills=["zendesk", "crm", "sla", "escalation"],
                title_words=["support", "service", "customer", "bpo", "care"], min_years=0),
    RoleProfile(key="teacher", title="Teacher / Trainer", field="education",
                must_skills=["teaching", "lesson planning", "classroom management"],
                nice_skills=["curriculum", "pedagogy", "assessment"],
                title_words=["teach", "tutor", "faculty", "trainer", "professor"], min_years=1),
    RoleProfile(key="nurse", title="Staff Nurse", field="healthcare",
                must_skills=["patient care", "nursing", "triage", "emr"],
                nice_skills=["diagnosis", "hipaa", "phlebotomy", "icu"],
                title_words=["nurse", "nursing", "clinical", "ward"], min_years=1),
    RoleProfile(key="core_eng", title="Core Engineer (Mech/Civil/Electrical)", field="engineering",
                must_skills=["autocad", "manufacturing"],
                nice_skills=["solidworks", "quality", "safety", "maintenance"],
                title_words=["mechanical", "civil", "electrical", "engineer", "site", "plant"], min_years=1),
    RoleProfile(key="content_writer", title="Content Writer", field="marketing",
                must_skills=["content", "copywriting", "seo"],
                nice_skills=["blogging", "social media", "editing", "wordpress"],
                title_words=["content", "writer", "copy", "blog"], min_years=0),
]


def _resume_text(resume: Resume) -> str:
    parts = [resume.summary, " ".join(resume.skills)]
    for job in resume.experience:
        parts.append(f"{job.title} {job.company}")
        parts.extend(job.bullets)
    for project in resume.projects:
        parts.append(f"{project.name} {project.detail}")
    return "\n".join(parts)


def _years_experience(resume: Resume) -> float:
    import re

    text = " ".join(
        [resume.summary]
        + [f"{j.title} {j.company} {j.dates} {' '.join(j.bullets)}" for j in resume.experience]
    )
    years: list[float] = []
    for match in re.finditer(r"(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)", text, re.IGNORECASE):
        try:
            years.append(float(match.group(1)))
        except ValueError:
            continue
    return max(years) if years else 0.0


def _jd_keywords(jd: str, top: int = 25) -> list[tuple[str, int]]:
    from collections import Counter

    counts = Counter(t for t in tokenize(jd.lower()) if len(t) > 2)
    stop = {"and", "the", "for", "with", "you", "our", "will", "from", "that", "this", "are", "you will"}
    return [(w, c) for w, c in counts.most_common(top + 20) if w not in stop][:top]


def match_role(resume: Resume, role: RoleProfile) -> JobMatch:
    resume = resume.plain()
    text = _resume_text(resume)
    text = _resume_text(resume)
    hay = _norm(text)

    def present(phrase: str) -> bool:
        import re

        pattern = r"(?<![a-z0-9+#/.])" + re.escape(phrase.lower()) + r"(?![a-z0-9+#/.])"
        return re.search(pattern, hay) is not None

    matched_must = [s for s in role.must_skills if present(s)]
    missing_must = [s for s in role.must_skills if s not in matched_must]
    matched_nice = [s for s in role.nice_skills if present(s)]

    titles = " ".join([resume.summary] + [j.title for j in resume.experience]).lower()
    title_hits = sum(1 for w in role.title_words if w in titles)
    title_ratio = min(1.0, title_hits / max(len(role.title_words), 1) * 2)

    must_ratio = len(matched_must) / max(len(role.must_skills), 1)
    nice_ratio = len(matched_nice) / max(len(role.nice_skills), 1) if role.nice_skills else 0.5
    exp_years = _years_experience(resume)
    exp_ratio = 1.0 if exp_years >= role.min_years or not resume.experience else min(1.0, exp_years / max(role.min_years, 1))

    score = round(100 * (0.55 * must_ratio + 0.2 * nice_ratio + 0.15 * title_ratio + 0.1 * exp_ratio))
    if score >= 70:
        verdict = "Strong fit. Apply now."
    elif score >= 45:
        verdict = "Reachable fit. Close the gaps below first."
    else:
        verdict = "Stretch. Needs real skill building, not just keywords."
    return JobMatch(
        key=role.key, title=role.title, field=role.field, score=score,
        matched_skills=matched_must + matched_nice, missing_skills=missing_must,
        verdict=verdict,
    )


def match_all_roles(resume: Resume) -> list[JobMatch]:
    ranked = sorted((match_role(resume, role) for role in ROLES), key=lambda m: m.score, reverse=True)
    return ranked


def board_posts() -> list[dict]:
    """Admin-curated hiring-now board (active posts only). Never raises —
    an empty board simply means the catalog stands alone."""
    try:
        from app import db as store

        rows = store.fetchall(
            "SELECT title, company, description FROM job_posts WHERE active = 1 ORDER BY created_at DESC",
            (),
        )
        return [{"title": str(r.get("title") or "Open role"),
                 "company": str(r.get("company") or ""),
                 "description": str(r.get("description") or "")} for r in rows]
    except Exception:  # noqa: BLE001 - matching never blocks the board
        return []


def match_job_posts(resume: Resume, posts: list[dict]) -> list[dict]:
    """Rank user-pasted job posts head to head using the ATS keyword engine."""
    resume = resume.plain()
    text = _resume_text(resume)
    out = []
    for post in posts:
        jd = post.get("description") or post.get("text") or ""
        kws = _jd_keywords(jd)
        matched, missing, ratio = keyword_hits(text, kws)
        out.append({
            "title": post.get("title", "Pasted role"),
            "score": round(ratio * 100),
            "matched": matched[:12],
            "missing": missing[:12],
        })
    return sorted(out, key=lambda r: r["score"], reverse=True)

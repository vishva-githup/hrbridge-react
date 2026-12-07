"""Accepted-patterns library: anonymized, JD-matched guidance.

We never scrape private resumes. This is a curated set of anonymized
patterns drawn from public hiring guides (XYZ, STAR, consulting one-pager,
federal) plus role-family skill maps. /patterns/match ranks them by JD
keyword overlap so users see what *successful* resumes for this kind of
post tend to prove — then borrow the pattern with their own facts.
"""
from __future__ import annotations

import re

PATTERNS = [
    {
        "id": "sde_xyz",
        "role_family": "Software / Data Engineering",
        "jd_hints": ["software", "backend", "sde", "developer", "python", "java", "api", "microservice", "data engineer", "etl"],
        "title": "Backend XYZ pattern",
        "excerpt": "Reduced p95 latency 38% by re-architecting the billing API (Python/FastAPI + Redis cache); owned on-call for 12 services.",
        "bullets": [
            "Accomplished [X] as measured by [Y], by doing [Z]. One metric per bullet.",
            "Name the stack once per role (Python, Postgres, Kafka), then prove scale (RPS, latency, users).",
            "End senior roles with scope: team size, on-call ownership, migration leadership.",
        ],
        "skills": ["Python", "REST APIs", "PostgreSQL", "Redis", "Docker", "CI/CD", "System design"],
    },
    {
        "id": "data_analyst",
        "role_family": "Data / Product Analytics",
        "jd_hints": ["analyst", "analytics", "sql", "tableau", "power bi", "dbt", "a/b", "dashboard", "product analyst"],
        "title": "Analytics impact pattern",
        "excerpt": "Built funnel dashboards used by 40+ stakeholders; A/B test on checkout lifted conversion 6.2% (+Rs. 1.1Cr annualised).",
        "bullets": [
            "Lead with the decision the analysis drove, not the tool used.",
            "Pair every dashboard with adoption (users, cadence) and one outcome (% lift, hours saved).",
            "mirror JD verbs: funnel, cohort, retention, experimentation.",
        ],
        "skills": ["SQL", "dbt", "Tableau", "A/B testing", "Stakeholder management", "Python"],
    },
    {
        "id": "consulting_case",
        "role_family": "Consulting / Strategy",
        "jd_hints": ["consulting", "strategy", "mckinsey", "bcg", "bain", "case", "stakeholder", "deck"],
        "title": "Consulting one-pager pattern",
        "excerpt": "Education first with scores; 3 case-like bullets per role: situation → action → quantified outcome; strictly one page.",
        "bullets": [
            "Education + scores (CGPA/%) on the first third of page one.",
            "Bullets read like case outcomes: sized the prize, drove the work, banked the result.",
            "One page, zero exceptions. Cut courses before cutting numbers.",
        ],
        "skills": ["Structured problem solving", "Stakeholder management", "Excel modelling", "Client decks"],
    },
    {
        "id": "banking_conservative",
        "role_family": "Banking / Audit / Finance",
        "jd_hints": ["bank", "audit", "ca ", "credit", "risk", "goldman", "deloitte", "finance", "account"],
        "title": "Banking conservative pattern",
        "excerpt": "Cleared CA Inter (both groups, first attempt); supported statutory audit of 14 branches; flagged Rs. 2.3Cr in reconciling items.",
        "bullets": [
            "Qualifications explicit: CA/CFA/FRM stage, attempts, year.",
            "Duty + control + number: portfolio size, branches covered, exceptions closed.",
            "One page, serif, no colour experiments. Trust is the signal.",
        ],
        "skills": ["Financial modelling", "Statutory audit", "Credit appraisal", "Tally/Excel", "Regulatory reporting"],
    },
    {
        "id": "startup_scope",
        "role_family": "Startups / Product",
        "jd_hints": ["startup", "product", "growth", "0 to 1", "ownership", "roadmap", "founder"],
        "title": "Startup scope-first pattern",
        "excerpt": "Owned onboarding end-to-end (0→1); activation 31%→47% in 2 quarters; led squad of 5 eng + design.",
        "bullets": [
            "Skills snapshot first, then compact history. Range over tenure.",
            "Zero-to-one proof beats pedigree: shipped, grew, owned.",
            "Three bullets per role max; each ends with a number.",
        ],
        "skills": ["Roadmapping", "Growth loops", "SQL", "Figma", "Stakeholder management", "Agile"],
    },
    {
        "id": "federal_detail",
        "role_family": "Government / PSU / Federal",
        "jd_hints": ["federal", "government", "psu", "upsc", "ssc", "compliance", "usajobs", "public sector"],
        "title": "Federal keyword-mirror pattern",
        "excerpt": "Mirrored 22 posting keywords verbatim; listed hours/week, supervisor, clearance; 4-page detail expected, not penalised.",
        "bullets": [
            "Mirror the posting's own vocabulary word-for-word. Parsers match literally.",
            "Include hours, dates (MM/YYYY), duties, accomplishments per role.",
            "Long is correct here; completeness beats brevity.",
        ],
        "skills": ["Regulatory compliance", "Documentation", "Eligibility keywords", "Stakeholder coordination"],
    },
    {
        "id": "sales_proven",
        "role_family": "Sales / Marketing",
        "jd_hints": ["sales", "marketing", "quota", "pipeline", "brand", "campaign", "growth marketing", "b2b"],
        "title": "Revenue-proof pattern",
        "excerpt": "Carried Rs. 4.2Cr annual quota at 118% attainment; built pipeline of 340 SQLs via outbound + partnerships.",
        "bullets": [
            "Quota, attainment %, pipeline built, cycle length. Every role.",
            "Campaigns pair spend → CAC/LTV → revenue, never vanity reach.",
            "Top 3 logos named; references available on request.",
        ],
        "skills": ["Pipeline building", "Negotiation", "CRM (Salesforce/HubSpot)", "Campaign analytics"],
    },
    {
        "id": "hr_people",
        "role_family": "HR / Talent",
        "jd_hints": ["hr", "talent", "recruit", "onboard", "people", "attrition"],
        "title": "People-ops pattern",
        "excerpt": "Cut time-to-fill 34→21 days across 120 hires; onboarding NPS 62; attrition down 4 pts via stay interviews.",
        "bullets": [
            "Funnel numbers: sourced → screened → hired, plus time-to-fill.",
            "Retention proof: programs run, participation, attrition delta.",
            "Compliance + systems named (HRMS, ATS). Enterprise trusts tooling.",
        ],
        "skills": ["Sourcing", "HRMS", "Onboarding", "Employee relations", "HR analytics"],
    },
    {
        "id": "design_portfolio",
        "role_family": "Design / Creative",
        "jd_hints": ["design", "ux", "ui", "portfolio", "figma", "brand", "creative"],
        "title": "Portfolio-link pattern",
        "excerpt": "Linked 3 case studies with before/after metrics (activation +11 pts); design system cut ship time 30%.",
        "bullets": [
            "Links above the fold: portfolio, 2 best case studies, Dribbble/Behance optional.",
            "Every project pairs craft with outcome. Never pixels alone.",
            "Rail layout allowed here; keep a one-page ATS-safe twin for portals.",
        ],
        "skills": ["Figma", "Design systems", "User research", "Prototyping", "Interaction design"],
    },
    {
        "id": "support_ops",
        "role_family": "Support / Operations",
        "jd_hints": ["support", "operations", "bpo", "csat", "sla", "process", "back office"],
        "title": "Ops-reliability pattern",
        "excerpt": "Held 92% CSAT across 1,800 tickets/quarter at 98.4% SLA; authored 24 macros cutting AHT 19%.",
        "bullets": [
            "Volume + quality + SLA in the first bullet of every role.",
            "Tools named (Zendesk, Freshdesk, Excel). Ops hiring filters on them.",
            "Escalation/process wins quantified in time or error-rate deltas.",
        ],
        "skills": ["SLA management", "Zendesk", "Excel", "Process documentation", "Escalation handling"],
    },
    {
        "id": "core_engg",
        "role_family": "Core / Manufacturing Engineering",
        "jd_hints": ["mechanical", "civil", "electrical", "manufacturing", "plant", "site engineer", "autocad", "quality"],
        "title": "Plant-floor pattern",
        "excerpt": "Supervised 40-member shopfloor; cut rework 12%→4% via SPC; AutoCAD + SAP PM for preventive schedules.",
        "bullets": [
            "Scale first: manpower, machines, shifts supervised.",
            "Quality/safety deltas with standards named (ISO, Six Sigma, SOP).",
            "Drawings/tools explicit: AutoCAD, SAP, PLC basics where true.",
        ],
        "skills": ["AutoCAD", "SAP PM", "Quality control", "Preventive maintenance", "Safety compliance"],
    },
    {
        "id": "fresher_dense",
        "role_family": "Freshers / Campus",
        "jd_hints": ["fresher", "intern", "campus", "trainee", "0-1 years", "entry level"],
        "title": "Fresher dense pattern",
        "excerpt": "Education + CGPA first; 2 projects with outcome lines; internship bullets mirror the JD stack exactly.",
        "bullets": [
            "Education, scores, coursework in the top third. No summary fluff.",
            "Projects carry metrics even if academic (users, accuracy, latency).",
            "Internships written like jobs: stack + ownership + one number.",
        ],
        "skills": ["Python", "SQL", "Git", "Communication", "Coursework keywords"],
    },
]

_TOKEN = re.compile(r"[a-z0-9+/]{2,}")


def _tokens(text: str) -> set[str]:
    return set(_TOKEN.findall((text or "").lower()))


def _canon(skill: str) -> str:
    return re.sub(r"[^a-z0-9]", "", (skill or "").lower())


def _peer_blend(role_family: str, pattern_skills: list[str]) -> dict:
    """What actually got peers hired in this lane: skill frequencies from
    anonymized community stories, matched by role overlap. Best-effort —
    an empty community means empty evidence, never an error."""
    try:
        from app import community as community_store

        posts = community_store.match_for_jd("", role_family, "", limit=50)
    except Exception:  # noqa: BLE001 - peer evidence is advisory, never blocking
        return {"stories": 0, "top_skills": []}
    if not posts:
        return {"stories": 0, "top_skills": []}
    counts: dict[str, int] = {}
    canon_to_label: dict[str, str] = {}
    for post in posts:
        resume = post.get("resume") or {}
        for skill in resume.get("skills", []) or []:
            key = _canon(str(skill))
            if not key:
                continue
            counts[key] = counts.get(key, 0) + 1
            canon_to_label.setdefault(key, str(skill))
    pattern_keys = {_canon(s) for s in pattern_skills}
    ranked = sorted(counts.items(), key=lambda kv: -kv[1])
    top = [canon_to_label[k] for k, _ in ranked[:6]]
    echo = sum(1 for k, _ in ranked[:12] if k in pattern_keys)
    return {"stories": len(posts), "top_skills": top, "echo": echo}


def analyze_resume(resume: dict, job_description: str = "", limit: int = 3) -> list[dict]:
    """Rank accepted patterns against the candidate's OWN resume, not a JD.

    Scoring is the same honest overlap as match_patterns — pattern skills
    the resume already lists plus title/role-family words — so the page
    shows which proven structures fit this resume and which vocabulary is
    still missing. A JD, when given, only re-weights; it never invents.
    """
    resume = resume or {}
    mine = {_canon(s) for s in (resume.get("skills") or []) if s}
    titles = " ".join(
        str((j or {}).get("title", "")) for j in (resume.get("experience") or []) if isinstance(j, dict)
    )
    hay = _tokens(titles + " " + str(resume.get("summary", "")))
    jd = _tokens(job_description)
    scored = []
    for pat in PATTERNS:
        skill_hits = len([s for s in pat["skills"] if _canon(s) in mine])
        fam_hits = len(hay & _tokens(pat["role_family"] + " " + " ".join(pat["jd_hints"])))
        jd_hits = len(jd & _tokens(" ".join(pat["jd_hints"] + pat["skills"]))) if jd else 0
        score = skill_hits * 10 + fam_hits * 3 + jd_hits * 2
        scored.append((score, pat))
    scored.sort(key=lambda x: -x[0])
    top = [p for _, p in scored[: max(1, limit)]]
    if top and all(s == 0 for s, _ in scored[: max(1, limit)]):
        top = [next(p for p in PATTERNS if p["id"] == "fresher_dense")] + top[: max(0, limit - 1)]
    out = []
    for pat in top:
        score = next(s for s, p in scored if p["id"] == pat["id"])
        have = [s for s in pat["skills"] if _canon(s) in mine]
        missing = [s for s in pat["skills"] if _canon(s) not in mine]
        peer = _peer_blend(pat["role_family"], pat["skills"])
        have_txt = ", ".join(have[:3]) if have else "none yet"
        verb = "is" if len(have) == 1 else "are"
        why = (f"This shape fits your resume best: {len(have)} of {len(pat['skills'])} "
               f"of its typical skills ({have_txt}) {verb} already on it.")
        if peer["stories"] > 0:
            why += f" {peer['stories']} peer stor{'y' if peer['stories'] == 1 else 'ies'} won with this shape."
        out.append({**pat, "match_score": score,
                    "why": why,
                    "coverage": {"have": have, "missing": missing},
                    "peer": peer})
    return out


def match_patterns(job_description: str, limit: int = 3,
                   resume_skills: list[str] | None = None) -> list[dict]:
    jd = _tokens(job_description)
    if not jd:
        return []
    mine = {_canon(s) for s in (resume_skills or []) if s}
    scored = []
    for pat in PATTERNS:
        hint_hits = sum(1 for h in pat["jd_hints"] if h.lower() in (job_description or "").lower())
        skill_hits = len([s for s in pat["skills"] if s.lower() in (job_description or "").lower()])
        overlap = len(jd & _tokens(" ".join(pat["jd_hints"] + pat["skills"] + pat["bullets"])))
        score = hint_hits * 10 + skill_hits * 5 + overlap
        scored.append((score, pat))
    scored.sort(key=lambda x: -x[0])
    top = [p for s, p in scored[:limit]]
    # Always include the fresher pattern as a safety net if nothing matched.
    if top and all(s == 0 for s, _ in scored[:limit]):
        top = [next(p for p in PATTERNS if p["id"] == "fresher_dense")] + top[: limit - 1]
    out = []
    for pat in top:
        score = next(s for s, p in scored if p["id"] == pat["id"])
        have = [s for s in pat["skills"] if _canon(s) in mine] if mine else []
        missing = [s for s in pat["skills"] if _canon(s) not in mine] if mine else []
        peer = _peer_blend(pat["role_family"], pat["skills"])
        why = f"Ranked for {pat['role_family']}. Same skills overlap as the ATS scorer, applied to proven shapes."
        if mine:
            have_txt = ", ".join(have[:3]) if have else "none yet"
            why += f" Your resume already lists {len(have)} of {len(pat['skills'])} of its typical skills ({have_txt})."
        if peer["stories"] > 0:
            why += f" {peer['stories']} peer stor{'y' if peer['stories'] == 1 else 'ies'} in this lane."
        out.append({**pat, "match_score": score,
                    "why": why,
                    "coverage": {"have": have, "missing": missing} if mine else None,
                    "peer": peer})
    return out

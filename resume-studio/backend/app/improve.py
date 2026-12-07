"""Resume improvement: concrete, prioritised, no fluff.

Every suggestion says where the problem is, why a recruiter or an ATS
cares, and the exact fix — including a rewritten line where the fix is
mechanical (weak verb, missing metric slot). Anything requiring judgment
is framed as a prompt, not invented: the tool never fabricates numbers.
"""
from __future__ import annotations

import re

from app.ats import NUMBER_RE
from app.models import ImprovementPlan, Resume, Suggestion

WEAK_OPENERS = {"responsible", "worked", "helped", "assisted", "tasked", "involved", "part", "handled", "did", "made", "got"}


def _first_word(bullet: str) -> str:
    words = bullet.strip().split()
    return words[0].lower().rstrip(",.:") if words else ""


def _strengthen_verb(bullet: str) -> str | None:
    first = _first_word(bullet)
    if first in WEAK_OPENERS:
        rest = " ".join(bullet.strip().split()[1:])
        return f"Led {rest} [add what changed because of it]"
    return None


def build_improvements(
    resume: Resume,
    job_description: str,
    missing_keywords: list[str],
    company_rules: list[str] | None = None,
) -> ImprovementPlan:
    suggestions: list[Suggestion] = []
    quick_wins: list[str] = []

    if not resume.email or not resume.phone:
        missing = [x for x, v in (("email", resume.email), ("phone", resume.phone)) if not v]
        suggestions.append(Suggestion(
            area="Contact", priority="high",
            what=f"No {' or '.join(missing)} detected at the top of the resume.",
            why="Recruiters and parsers skip resumes they cannot contact. This alone can zero out callbacks.",
            fix=f"Add your {' and '.join(missing)} on the first line, e.g. 'Asha Sharma · asha@email.com · +91 90000 00001 · Pune'.",
        ))
        quick_wins.append(f"Add your {' and '.join(missing)} to the header.")

    if not resume.summary.strip():
        suggestions.append(Suggestion(
            area="Summary", priority="high",
            what="No professional summary found.",
            why="The summary is the 6-second pitch: title, years, and the two skills this job asks for.",
            fix="Add 2–3 lines: '{Title} with {N} years in {field}. Skilled in {skill 1}, {skill 2}. {One-line proof}.'",
        ))
    elif len(resume.summary.split()) < 20:
        suggestions.append(Suggestion(
            area="Summary", priority="medium",
            what="The summary is a single short line.",
            why="A thin summary wastes the first screen. Expand it with years, domain, and two job skills.",
            fix="Grow it to 2–3 lines covering title, years, domain, and the top two skills from the job post.",
        ))

    for kw in missing_keywords[:8]:
        suggestions.append(Suggestion(
            area="Keywords", priority="high" if kw in " ".join(missing_keywords[:3]) else "medium",
            what=f"Job keyword missing: “{kw}”.",
            why="ATS ranks on keyword overlap; a missing core term drops the resume below the cutoff.",
            fix=f"If true, add it where it belongs: skills list for tools, a bullet for experience ('…using {kw} to…'). Never stuff keywords you cannot defend in an interview.",
        ))
    if missing_keywords[:3]:
        quick_wins.append(f"Mirror the top missing terms where honestly true: {', '.join(missing_keywords[:3])}.")

    if not resume.skills:
        suggestions.append(Suggestion(
            area="Skills", priority="high",
            what="No skills section detected.",
            why="Skills are the densest keyword block on the page. Parsers read this section first.",
            fix="Add a Skills block grouped as Languages / Frameworks / Tools / Cloud, using exact terms from the job post.",
        ))
        quick_wins.append("Add a grouped Skills block with the job's exact tool names.")

    bullets = [(job.title, b) for job in resume.experience for b in job.bullets]
    weak = [(t, b) for t, b in bullets if _first_word(b) in WEAK_OPENERS]
    for title, bullet in weak[:5]:
        fixed = _strengthen_verb(bullet)
        suggestions.append(Suggestion(
            area="Bullets", priority="medium",
            what=f"Weak opener in “{title}”: “{bullet[:70]}…”.",
            why="Bullets starting with 'responsible for' or 'worked on' describe duties, not results. Recruiters skim past them.",
            fix=f"Rewrite with a result verb: “{fixed}”." if fixed else "Rewrite starting with a result verb (Led, Built, Drove, Cut) plus the outcome.",
        ))

    unmeasured = [(t, b) for t, b in bullets if not NUMBER_RE.search(b)][:6]
    if unmeasured and len(bullets) >= 2:
        sample = unmeasured[0][1][:80]
        suggestions.append(Suggestion(
            area="Impact", priority="medium",
            what=f"{len(unmeasured)} of {len(bullets)} bullets carry no number (e.g. “{sample}…”).",
            why="Numbers are proof. 'Improved performance' is a claim; 'cut load time 40%' is evidence.",
            fix="Attach a metric to each bullet: %, time saved, users, revenue, team size. Where exact figures are confidential, use ranges ('~30%', '5+ engineers').",
        ))
        quick_wins.append("Add one number to every bullet that can honestly carry one.")

    long_bullets = [(t, b) for t, b in bullets if len(b.split()) > 32][:4]
    for title, bullet in long_bullets:
        suggestions.append(Suggestion(
            area="Brevity", priority="low",
            what=f"Bullet runs {len(bullet.split())} words in “{title}”.",
            why="Past ~30 words the eye skips the line. One bullet, one result.",
            fix="Split it: keep the outcome in this bullet, move context to the line above or drop it.",
        ))

    if resume.education and not any(re.search(r"(19|20)\d{2}", e.degree) for e in resume.education):
        suggestions.append(Suggestion(
            area="Education", priority="low",
            what="Education entries carry no years.",
            why="Missing dates read as gaps and invite questions.",
            fix="Add graduation years, e.g. 'B.Tech, Computer Science (Pune University, 2021)'.",
        ))

    words = len((resume.raw_text or "").split())
    if words and (words < 200 or words > 1200):
        suggestions.append(Suggestion(
            area="Length", priority="low",
            what=f"Resume is {words} words ({'thin' if words < 200 else 'long'} for the experience shown).",
            why="Under ~200 words looks junior; over ~1200 buries the best lines on page three.",
            fix="Aim for one page under 8 years of experience, two pages beyond. Cut oldest roles first, keep results." if words > 1200 else "Flesh out each role with 2–4 result bullets instead of one-line duties.",
        ))

    if not resume.projects and resume.experience:
        suggestions.append(Suggestion(
            area="Projects", priority="medium",
            what="No projects section detected.",
            why="For engineers, designers and analysts, 1-2 projects prove hands-on ability beyond the day job, and they are dense keyword ground.",
            fix="Add 1-3 projects as 'Name: one-line outcome, tech in brackets', e.g. 'Churn predictor: flagged 200 at-risk accounts (Python, scikit-learn)'.",
        ))
    elif len(resume.projects) == 1:
        suggestions.append(Suggestion(
            area="Projects", priority="low",
            what="Only one project listed.",
            why="A single project looks incidental; two or three look like a practice.",
            fix="Add one more: a work-adjacent build, an open-source contribution, or a course capstone with a measurable outcome.",
        ))

    if not resume.certifications:
        suggestions.append(Suggestion(
            area="Certifications", priority="low",
            what="No certifications listed.",
            why="For cloud, data and PM roles, one recognised cert (AWS, GCP, PMP, Scrum) clears keyword filters outright.",
            fix="If you hold one, add a Certifications line. If not, name the cheapest credible one in your field as a next step. Do not list certs you do not hold.",
        ))

    proof_wanted = any(
        term in job_description.lower()
        for term in ("github", "portfolio", "open source", "open-source", "leetcode",
                     "hackerrank", "kaggle", "dribbble", "behance", "code sample",
                     "side project", "personal project")
    )
    has_proof = bool(
        (resume.profiles or []) or resume.website
        or "github" in " ".join(resume.skills).lower()
    )
    if proof_wanted and not has_proof:
        suggestions.append(Suggestion(
            area="Proof links", priority="medium",
            what="The job rewards checkable proof, but the resume links to none.",
            why="For builders and designers the link is the interview: reviewers click GitHub, LeetCode or a portfolio before they finish the summary.",
            fix="Add one Proof profile in the editor (GitHub for code, LeetCode/HackerRank for problem-solving, Kaggle for data, Dribbble/Behance for design): handle plus link, plain text in the header.",
        ))
        quick_wins.append("Add your GitHub / LeetCode / portfolio link to the header.")

    rules = company_rules or []
    if "xyz_bullets" in rules and resume.experience:
        flat = [b for job in resume.experience for b in job.bullets[:2]]
        if flat:
            sample = flat[0][:70]
            suggestions.append(Suggestion(
                area="XYZ format", priority="high",
                what=f"Top bullets are not in XYZ shape (e.g. “{sample}…”).",
                why="This employer's screeners are trained on Accomplished–Measured–By-doing; bullets that already read that way pass faster.",
                fix="Rewrite each bullet as: Accomplished [result] as measured by [number], by doing [action]. Example: “Cut report refresh time 60% (from 5 min to 2) by migrating 40 dashboards to dbt.”",
            ))
    if "one_page" in rules and words > 550:
        suggestions.append(Suggestion(
            area="One page", priority="high",
            what=f"Resume runs ~{words} words, over one page.",
            why="This employer's reviewers expect a single page; longer reads as unable to prioritise.",
            fix="Cut to one page: keep the last 10 years, 2–4 bullets per role, drop objectives and references. Keep every number.",
        ))
    if "education_first" in rules:
        suggestions.append(Suggestion(
            area="Education first", priority="medium",
            what="This employer's format leads with education and scores.",
            why="Screeners check school, degree and scores (GPA / CGPA / percentage) before reading a single bullet.",
            fix="Move Education directly under the header with your score: GPA, CGPA out of 10, or percentage, plus test scores if you have them. The Consulting One-Pager format does this automatically.",
        ))

    order = {"high": 0, "medium": 1, "low": 2}
    suggestions.sort(key=lambda s: order[s.priority])
    return ImprovementPlan(suggestions=suggestions[:25], quick_wins=quick_wins[:5])

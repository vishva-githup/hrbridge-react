"""Interview prep: STAR stories and likely questions, derived — not invented.

STAR stories compress the resume's own measured bullets into
Situation/Task/Action/Result. Questions come from the JD's own skills
and the resume's honest gaps, so every answer has an evidence anchor.
"""
from __future__ import annotations

import re

from app.ats import _keywords, keyword_hits
from app.models import Resume


def _split_sentence(bullet: str) -> tuple[str, str]:
    clean = bullet.strip().rstrip(".")
    metric = re.search(r"\d+\s?[%+]|\d+\s?(?:k|m|\+)?\s?(?:users|customers|revenue|sales|leads|cases|clients|projects|people|engineers|years|months)|\$\s?\d+|\d+x", clean, re.IGNORECASE)
    result = metric.group(0) if metric else "a measured outcome"
    action = clean[:160]
    return action, result


def build_star_stories(resume: Resume, limit: int = 5) -> list[dict]:
    stories = []
    for job in resume.experience:
        for bullet in job.bullets:
            if len(stories) >= limit:
                break
            action, result = _split_sentence(bullet)
            stories.append({
                "title": f"{job.title} — {result}",
                "situation": f"At {job.company or 'a previous role'} ({job.dates or 'recent'}), this needed doing: {action[:120]}.",
                "task": f"My responsibility as {job.title or 'owner'}: deliver {result}.",
                "action": action,
                "result": f"Delivered {result}. Say the number first, then the how.",
                "source_bullet": bullet,
            })
        if len(stories) >= limit:
            break
    return stories


def build_questions(resume: Resume, job_description: str, limit: int = 8) -> list[dict]:
    jd = job_description or ""
    kw = _keywords(jd, top=16)
    text = " ".join(
        [resume.summary, " ".join(resume.skills)]
        + [f"{j.title} {' '.join(j.bullets)}" for j in resume.experience]
    )
    matched, missing, _ = keyword_hits(text, kw)
    questions: list[dict] = []
    for term in matched[:4]:
        questions.append({
            "question": f"Tell me about a time you used {term}.",
            "why": "This term is in both the JD and your resume — they will probe depth, not presence.",
            "angle": f"Answer with one STAR story ending in a number involving {term}.",
        })
    for term in missing[:3]:
        questions.append({
            "question": f"How would you ramp on {term} in the first 30 days?",
            "why": "Honest gap the posting names — interviewers test learning speed here, not mastery.",
            "angle": "Name a adjacent proof, then a concrete 30-day plan (docs, mentor, first deliverable).",
        })
    questions.append({
        "question": "Walk me through your most recent role in two minutes.",
        "why": "The opener decides the interview arc — scope, scale, and one number win it.",
        "angle": "Title, scope (team/users/scale), two results with numbers, why this role next.",
    })
    return questions[:limit]


def build_prep(resume: Resume, job_description: str) -> dict:
    skills = ", ".join(resume.skills[:4]) or "the core tools of the trade"
    years = ""
    m = re.search(r"(\d+)\s*(?:\+?\s*years?|yrs?)", resume.summary, re.IGNORECASE)
    if m:
        years = f" with {m.group(1)}+ years"
    role = resume.experience[0].title if resume.experience else "professional"
    elevator = (
        f"I am a {role}{years} skilled in {skills}. "
        "My last big win is the top STAR story below — I lead with the number, then the how."
    )
    return {
        "elevator": elevator,
        "star_stories": build_star_stories(resume),
        "questions": build_questions(resume, job_description),
    }

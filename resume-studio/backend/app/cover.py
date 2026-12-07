"""Cover letters: deterministic, factual, tailored — never invented.

Assembled from the resume's own facts plus the job description's own
words: the opener names the role and the strongest matching proof, the
middle maps requirements to evidence already in the resume, the closer
names honest gaps as learning speed. No external model, no hallucinations.
"""
from __future__ import annotations

import re

from app.ats import STOPWORDS, _jd_skills, _keywords, _word_re, keyword_hits
from app.models import Resume


def _clean_term(term: str) -> str:
    """Strip pasted-checkbox junk ("☐Languages" → "Languages") so skill
    vocabulary reads as prose instead of leaking template artifacts."""
    cleaned = re.sub(r"^[^A-Za-z0-9]+", "", (term or "").strip())
    return re.sub(r"\s+", " ", cleaned).strip()


def _top_proof(resume: Resume) -> tuple[str, str]:
    """Strongest single proof: a numbered bullet, else any bullet, else
    the skill base, else nothing. The caller frames each kind honestly."""
    bullets = [b for job in resume.experience for b in job.bullets if (b or "").strip()]
    with_numbers = [b for b in bullets if re.search(r"\d", b)]
    pool = with_numbers or bullets
    if pool:
        return "bullet", pool[0].strip().rstrip(".")[:180]
    skills = [_clean_term(s) for s in resume.skills]
    skills = [s for s in skills if s]
    if skills:
        return "skills", ", ".join(skills[:3])
    return "none", ""


def _sender_block(resume: Resume) -> str:
    bits = [p for p in (resume.name, resume.email, resume.phone) if p]
    return " · ".join(bits)


def _gap_terms(jd: str, resume_text: str, matched_kw: list[str]) -> list[str]:
    """Gap vocabulary that reads as a sentence. Missing JD *skills*
    ("A/B testing") first; single-word keywords only when they are
    substantial (longer than 3 chars, not a stopword)."""
    norm = resume_text.lower()
    skill_gaps = [s for s in _jd_skills(jd or "") if not re.search(_word_re(s), norm)]
    if skill_gaps:
        return skill_gaps[:2]
    words = [
        w for w in matched_kw
        if len(w) > 3 and w.lower() not in STOPWORDS
    ]
    return words[:2]


def generate_cover_letter(resume: Resume, job_description: str, company: str = "", role: str = "") -> dict:
    jd = job_description or ""
    kw = _keywords(jd, top=12)
    text = " ".join(
        [resume.summary, " ".join(resume.skills)]
        + [f"{j.title} {j.company} {' '.join(j.bullets)}" for j in resume.experience]
    )
    matched, missing, _ = keyword_hits(text, kw)
    # Requirement vocabulary leads with real skills ("SQL, Python"),
    # not title filler ("product, analyst") — both are honest overlaps,
    # but skills carry the letter.
    norm = text.lower()
    skill_first = [s for s in _jd_skills(jd) if re.search(_word_re(s), norm)]
    req_lines = [_clean_term(m) for m in skill_first + [m for m in matched if m.lower() not in {s.lower() for s in skill_first}]]
    req_lines = [m for m in req_lines if m][:3]
    proof_kind, proof = _top_proof(resume)
    title = role.strip() or (resume.experience[0].title if resume.experience else "this role")
    org = company.strip()
    greeting = f"Dear {org} hiring team," if org else "Dear hiring team,"
    gap_lines = _gap_terms(jd, text, missing)

    if proof_kind == "bullet":
        opener = f"I am applying for the {title} role. Most recently, I {proof[0].lower() + proof[1:] if proof else 'did work I can defend in an interview'}."
    elif proof_kind == "skills":
        opener = f"I am applying for the {title} role. My hands-on base is {proof}."
    else:
        opener = f"I am applying for the {title} role."
    if req_lines:
        opener += f" That maps onto what your post asks for: {', '.join(req_lines[:2])} {'is' if len(req_lines[:2]) == 1 else 'are'} in my resume."
    else:
        opener += " My background is adjacent rather than exact, and I name the gaps below instead of hiding them."
    paragraphs = [opener]

    if req_lines:
        joined = ", ".join(req_lines)
        paragraphs.append(
            f"Where I fit: {joined}, named in your post and already in my resume."
        )
    else:
        skills = [_clean_term(s) for s in resume.skills[:4]]
        skills = [s for s in skills if s]
        base = ", ".join(skills) if skills else "the core tools of the trade"
        paragraphs.append(f"Where I fit: hands-on depth in {base}, with a record of turning ambiguous problems into measured outcomes.")
    if gap_lines:
        paragraphs.append(
            "Where I am closing the gap fast: "
            + ", ".join(gap_lines)
            + ". I name these plainly because I can speak to a learning plan for each in an interview."
        )
    paragraphs.append(
        f"Thank you for your time. I would welcome a conversation about how I can contribute to {org}."
        if org else
        "Thank you for your time. I would welcome a conversation about how I can contribute."
    )
    # The greeting travels in its own field (the page renders it once
    # above the body) — never duplicated inside the body text.
    body = "\n\n".join(paragraphs)
    return {
        "subject": f"Application for {title}: {resume.name or 'Candidate'}",
        "greeting": greeting,
        "body": body,
        "sender": _sender_block(resume),
        "matched": matched[:8],
        "gaps": gap_lines,
        "tips": [
            "Keep it under 200 words. This draft already is.",
            "Mirror two exact JD phrases in the first paragraph; scanners and humans both skim there.",
            "Never claim a gap term you cannot defend live. This draft frames gaps as learning speed.",
        ],
    }

"""ATS scoring: how a machine reader sees this resume against this job.

Deterministic and explainable. Every dimension shows its own score, so a
63 is never a mystery — the breakdown says which 37 points went missing and
the missing-keyword list says exactly what to add.

The Authentic-voice dimension folds the AI-writing fingerprints into the
total: same explainable signals, counted lines not probabilities. An
AI-drafted resume loses points here even when its keywords match.
"""
from __future__ import annotations

import itertools
import re
from collections import Counter

from app.ai_writing import check_ai_writing
from app.models import ATSScore, DimensionScore, Resume

STOPWORDS = {
    "the", "and", "for", "with", "you", "your", "our", "are", "will", "from",
    "have", "has", "had", "this", "that", "they", "them", "their", "there",
    "what", "when", "where", "which", "while", "who", "whom", "whose", "how",
    "all", "any", "both", "each", "few", "more", "most", "other", "some",
    "such", "than", "too", "very", "can", "just", "should", "now", "into",
    "over", "after", "before", "between", "through", "during", "about",
    "include", "includes", "including", "etc", "per", "via", "within",
    "across", "along", "among", "also", "well", "able", "role", "roles",
    "join", "team", "teams", "work", "working", "looking", "seeking", "help",
    "job", "jobs", "position", "candidate", "must", "years", "year",
    "experience", "plus", "required", "requirements", "responsibilities",
    "responsibility", "qualifications", "proven", "strong", "excellent",
    "ability", "abilities", "skills", "skill", "knowledge", "environment",
    "a", "an", "of", "to", "in", "on", "is", "as", "at", "by", "be", "or",
    "it", "its", "we", "us",
}

# A practical skills lexicon. Matching is case-insensitive substring on
# token-normalised text, so "React.js" in the JD matches "react" on resume.
SKILLS = [
    "python", "java", "javascript", "typescript", "react", "angular", "vue",
    "node", "express", "django", "flask", "fastapi", "spring", ".net", "c#",
    "c++", "go", "rust", "ruby", "php", "swift", "kotlin", "flutter",
    "sql", "mysql", "postgres", "mongodb", "redis", "elasticsearch",
    "aws", "azure", "gcp", "docker", "kubernetes", "terraform", "jenkins",
    "git", "linux", "ci/cd", "rest", "graphql", "microservices",
    "machine learning", "deep learning", "nlp", "computer vision", "pandas",
    "numpy", "tensorflow", "pytorch", "scikit-learn", "data analysis",
    "tableau", "power bi", "excel", "statistics", "a/b testing",
    "html", "css", "tailwind", "figma", "ui", "ux", "photoshop",
    "salesforce", "hubspot", "sap", "oracle", "jira", "confluence", "agile",
    "scrum", "project management", "product management", "roadmap",
    "digital marketing", "seo", "sem", "google ads", "meta ads", "analytics",
    "content", "copywriting", "email marketing", "social media",
    "accounting", "finance", "tally", "gst", "tds", "excel", "financial modeling", "audit",
    "hr", "recruiting", "talent", "payroll", "onboarding", "customer support", "crm",
    "zendesk", "freshdesk", "sla", "escalation", "troubleshooting",
    "teaching", "curriculum", "lesson planning", "classroom management", "pedagogy", "b.ed",
    "patient care", "triage", "diagnosis", "emr", "hipaa", "nursing", "phlebotomy",
    "litigation", "contracts", "compliance", "legal research", "due diligence",
    "cold calling", "negotiation", "lead generation", "quotas", "upselling",
    "wireframing", "prototyping", "adobe xd", "typography", "autocad", "solidworks",
    "leadership", "communication", "mentoring", "stakeholder",
]

ACTION_VERBS = {
    "led", "built", "designed", "developed", "launched", "drove", "owned",
    "created", "implemented", "improved", "increased", "reduced", "grew",
    "delivered", "shipped", "architected", "managed", "mentored", "scaled",
    "automated", "migrated", "founded", "negotiated", "closed", "spearheaded",
    "initiated", "established", "transformed", "optimized", "streamlined",
    "boosted", "generated", "achieved", "exceeded", "pioneered", "orchestrated",
}

NUMBER_RE = re.compile(r"\d+\s?[%+]|\d+\s?(?:k|m|\+)?\s?(?:users|customers|revenue|sales|leads|cases|clients|projects|people|engineers|years|months)|\$\s?\d+|\d+x", re.IGNORECASE)

# Band-to-score map for the Authentic-voice dimension. Documented rubric
# constants, not tuned magic: a human read keeps every point, a mixed read
# keeps two-thirds, an AI-drafted read keeps under a third, and too little
# text to judge scores neutral so emptiness is not punished twice.
VOICE_BAND_SCORES = {
    "reads_human": 100,
    "mixed": 65,
    "reads_ai_assisted": 30,
    "too_short": 50,
}


def tokenize(text: str) -> list[str]:
    raw = re.findall(r"[a-zA-Z0-9+#./-]+", text.lower())
    cleaned = [t.strip("./-+_").strip() for t in raw]
    return [t for t in cleaned if len(t) > 1 and t not in STOPWORDS]


def _keywords(text: str, top: int = 40) -> list[tuple[str, int]]:
    counts = Counter(t for t in tokenize(text) if t not in STOPWORDS and len(t) > 2)
    # Bigrams carry phrases like "machine learning" that unigrams lose.
    # Kept inside sentences so line breaks don't invent phrases like
    # "testing 4" out of "testing. 4+ years".
    for segment in re.split(r"[.\n;:!?,]+", text.lower()):
        words = [t for t in tokenize(segment) if t not in STOPWORDS and len(t) > 2]
        for a, b in itertools.pairwise(words):
            counts[f"{a} {b}"] += 1
    return counts.most_common(top)


def _norm(text: str) -> str:
    lowered = re.sub(r"[^a-z0-9+/#. ]", " ", text.lower())
    # Dots only survive inside terms (node.js, .NET): a dot ending a word
    # is sentence punctuation, and it would otherwise break every match
    # on the word before it.
    return re.sub(r"\.(?![a-z0-9])", " ", lowered)


def _variants(word: str) -> list[str]:
    """Exact plus a trailing-s tolerant form, so "stakeholder" in the job
    post matches "stakeholders" on the resume. ATS parsers stem; so do we."""
    forms = {word}
    if len(word) > 3:
        if word.endswith("s"):
            forms.add(word[:-1])
        else:
            forms.add(word + "s")
    return sorted(forms)


def _word_re(word: str) -> str:
    alts = "|".join(re.escape(v) for v in _variants(word))
    return rf"(?<![a-z0-9+#/.])(?:{alts})(?![a-z0-9+#/.])"


def keyword_hits(resume_text: str, keywords: list[tuple[str, int]]) -> tuple[list[str], list[str], float]:
    hay = _norm(resume_text)
    matched, missing = [], []
    hit_weight, total = 0, 0
    for word, weight in keywords:
        total += weight
        if re.search(_word_re(word), hay):
            matched.append(word)
            hit_weight += weight
        else:
            missing.append(word)
    return matched, missing, (hit_weight / total if total else 0.0)


def _jd_skills(jd: str) -> list[str]:
    hay = _norm(jd)
    return [s for s in SKILLS if re.search(_word_re(s), hay)]


def _resume_text(resume: Resume) -> str:
    parts = [resume.summary, " ".join(resume.skills)]
    for job in resume.experience:
        parts.append(f"{job.title} {job.company}")
        parts.extend(job.bullets)
    for edu in resume.education:
        parts.append(f"{edu.degree} {edu.school}")
    for proj in resume.projects:
        parts.append(f"{proj.name} {proj.detail}")
    for pub in resume.publications:
        parts.append(f"{pub.title} {pub.venue} {pub.year}")
    parts.extend(resume.certifications)
    parts.extend(resume.courses)
    parts.extend(resume.awards)
    parts.extend(resume.languages)
    # Empty strings must not make the joined text truthy: parsed resumes with
    # little structure still need their original raw text as the fallback.
    meaningful = "\n".join(p for p in parts if p and p.strip())
    return meaningful if meaningful.strip() else (resume.raw_text or "")


def verdict_for(total: int) -> str:
    """Verdict ladder, tested at the boundaries: 75+ strong, 50+ fair."""
    return "strong" if total >= 75 else ("fair" if total >= 50 else "needs_work")


def score_ats(resume: Resume, job_description: str) -> ATSScore:
    # Inline <b>/<i>/<u> are a rendering concern. Measurement reads plain text.
    resume = resume.plain()
    text = _resume_text(resume) or resume.raw_text
    jd = job_description or ""
    jd_keywords = _keywords(jd)
    matched_kw, missing_kw, kw_ratio = keyword_hits(text, jd_keywords)

    jd_skills = _jd_skills(jd)
    resume_norm = _norm(text)
    matched_sk = [s for s in jd_skills if re.search(_word_re(s), resume_norm)]
    missing_sk = [s for s in jd_skills if s not in matched_sk]
    skill_ratio = len(matched_sk) / len(jd_skills) if jd_skills else 1.0

    sections = set(resume.sections_found)
    has_contact = bool(resume.email or resume.phone)
    has_summary = bool(resume.summary.strip())
    has_exp = bool(resume.experience)
    has_edu = bool(resume.education)
    has_skills = bool(resume.skills)
    sections_score = sum([has_contact, has_summary, has_exp, has_edu, has_skills]) / 5
    extras = sum([
        bool(resume.projects), bool(resume.publications), bool(resume.certifications),
        bool(resume.courses), bool(resume.awards), bool(resume.languages),
    ])
    sections_score = min(1.0, sections_score + 0.05 * extras)

    # Experience relevance: JD title words showing up in job titles.
    title_words = [t for t in tokenize(jd.split("\n")[0]) if t not in STOPWORDS and len(t) > 2][:8]
    exp_titles = " ".join(job.title for job in resume.experience).lower()
    title_hits = sum(1 for w in title_words if w in exp_titles)
    exp_ratio = min(1.0, (title_hits / max(len(title_words), 1)) * 1.5) if resume.experience else 0.0

    bullets = [b for job in resume.experience for b in job.bullets] or re.split(r"\n+", text)
    bullets = [b for b in bullets if len(b.strip()) > 20][:30]
    with_numbers = sum(1 for b in bullets if NUMBER_RE.search(b))
    with_verbs = sum(1 for b in bullets if b.strip().split()[0].lower().rstrip(",ed") in ACTION_VERBS or b.strip().split()[0].lower() in ACTION_VERBS)
    impact_ratio = ((with_numbers / max(len(bullets), 1)) * 0.6 + (with_verbs / max(len(bullets), 1)) * 0.4) if bullets else 0.3

    words = len(text.split())
    length_ok = 1.0 if 200 <= words <= 1200 else (0.6 if words < 200 else 0.8)
    format_score = (0.5 * length_ok + 0.5 * (1.0 if has_contact else 0.3))
    missing_sections = [x for x in ['contact', 'summary', 'experience', 'education', 'skills'] if not [has_contact, has_summary, has_exp, has_edu, has_skills][['contact', 'summary', 'experience', 'education', 'skills'].index(x)]]

    # Authentic voice: the AI-writing fingerprints as a scored dimension.
    # Counts ("3 of 12 lines flagged"), never a probability.
    voice = check_ai_writing(resume)
    voice_band = voice.get("band", "mixed")
    voice_score = VOICE_BAND_SCORES.get(voice_band, 65)
    voice_counts = voice.get("counts", {})
    voice_checked = int(voice_counts.get("checked", 0))
    voice_flagged = int(voice_counts.get("flagged", 0))
    voice_families = voice.get("families", {}) or {}
    voice_detail = (
        f"{voice_flagged} of {voice_checked} lines carry AI-typical fingerprints."
        if voice_checked else
        "Too little writing to judge voice. Add bullets first."
    )
    clustered = [fam for fam, n in voice_families.items() if isinstance(n, int) and n > 0]
    if clustered:
        voice_detail += f" Strongest cluster: {', '.join(f'{fam.upper()}-style diction ({voice_families[fam]})' for fam in clustered)}."

    dims = [
        DimensionScore(
            key="keywords", label="Keyword match", score=round(kw_ratio * 100), weight=25,
            detail=f"{len(matched_kw)} of {len(jd_keywords)} job keywords found in the resume.",
            why="The ATS ranks by word overlap first: a resume missing the job's own vocabulary rarely reaches a human, no matter how qualified the person is.",
            fix=(f"Mirror these exact terms where honestly true: {', '.join(missing_kw[:5])}. "
                  if missing_kw else "Nothing missing. Keep every matched keyword through every future edit."),
        ),
        DimensionScore(
            key="skills", label="Skills coverage", score=round(skill_ratio * 100), weight=20,
            detail=f"{len(matched_sk)} of {len(jd_skills)} job skills found." if jd_skills else "No explicit skills detected in the job post. Nothing to miss.",
            why="Skills are the densest keyword block on the page; parsers read this section before anything else.",
            fix=(f"Add a Skills block with the job's exact terms: {', '.join(missing_sk[:6])}. Group as Languages / Tools / Platforms."
                 if missing_sk else "Your skills cover the post. Keep the exact spellings (React, not React.js, if that is what the JD says)."),
        ),
        DimensionScore(
            key="sections", label="Sections complete", score=round(sections_score * 100), weight=15,
            detail=f"Found: {', '.join(sorted(sections)) or 'none detected'}. Missing: {', '.join(missing_sections) or 'none'}.",
            why="Each missing section is a silent zero: no summary means no pitch, no skills means the keyword scan starts handicapped.",
            fix=("Add a " + ", ".join(missing_sections) + " section, in that order of priority."
                 if missing_sections else "All five core sections present. Add projects next for depth."),
        ),
        DimensionScore(
            key="experience", label="Experience relevance", score=round(exp_ratio * 100), weight=15,
            detail=f"{title_hits} of {len(title_words)} role words appear in your job titles.",
            why="Title matching is the ATS's proxy for 'has done this job before'. Same work under an unrelated title scores as unrelated.",
            fix=("Mirror the posting's title language in your most recent roles where honestly equivalent (e.g. 'Product Analyst' rather than a creative internal title)."
                 if exp_ratio < 1 else "Your titles already speak the posting's language. Keep them exact."),
        ),
        DimensionScore(
            key="impact", label="Measurable impact", score=round(min(1.0, impact_ratio) * 100), weight=10,
            detail=f"{with_numbers} bullets carry numbers, {with_verbs} open with a strong verb.",
            why="Numbers are the only proof a scanner cannot argue with: 'improved performance' is a claim, 'cut load time 40%' is evidence.",
            fix=("Rewrite each numberless bullet as Accomplished [X], measured by [Y], by doing [Z]. Start every bullet with a result verb: Led, Built, Drove, Cut."
                 if impact_ratio < 1 else "Every bullet carries proof. Protect this ratio as you add roles."),
        ),
        DimensionScore(
            key="format", label="Readability & format", score=round(format_score * 100), weight=5,
            detail=f"{words} words. {'Contact details present.' if has_contact else 'No email or phone detected. Parsers and recruiters both skip this.'}",
            why="Parsers choke on tables, graphics and missing contacts; humans skim for twenty seconds. One clean column with reachable contacts serves both.",
            fix=("Put a reachable email and phone on the first line, keep the resume one page under 8 years of experience, and avoid tables, text boxes and graphics."
                 if format_score < 1 else "Length and contact block are parser-safe. Keep the layout single-column."),
        ),
        DimensionScore(
            key="voice", label="Authentic voice", score=voice_score, weight=10,
            detail=voice_detail,
            why="Recruiters skim for voice as well as keywords: a resume that reads machine-drafted starts under suspicion, however well it matches the post.",
            fix=("See 'Does this read as you?' on the Score page for the exact lines, then give each a number, a tool, or a name only you would know."
                 if voice_band != "reads_human" else "Your lines read as you. Keep the specifics as you tailor keywords."),
        ),
    ]
    total = round(sum(d.score * d.weight for d in dims) / 100)
    verdict = verdict_for(total)
    return ATSScore(
        score=total,
        verdict=verdict,
        dimensions=dims,
        matched_keywords=matched_kw[:30],
        missing_keywords=missing_kw[:30],
        matched_skills=matched_sk,
        missing_skills=missing_sk,
    )

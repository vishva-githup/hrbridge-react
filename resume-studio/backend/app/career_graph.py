"""User-side career engine: deep intake, work-trail mining, hidden
strengths, a stored knowledge graph, voice profile and gap mapping.

Deterministic and honest: every question, strength and gap cites the
resume lines it came from. The graph persists per account so any future
resume assembles from evidence instead of being rewritten from scratch.
"""
from __future__ import annotations

import json as jsonlib
import re
import time
import urllib.request
from collections import Counter

from app.models import Resume

WEAK_OPENERS = ("responsible for", "helped", "worked on", "assisted", "involved in",
                "tasked with", "participated", "supported")
OUTCOME_WORDS = ("increased", "decreased", "cut", "reduced", "saved", "grew", "grew",
                 "launched", "shipped", "led to", "drove", "improved", "lifted",
                 "doubled", "tripled", "halved", "%")
_METRIC_RE = re.compile(
    r"(?P<num>\$?\d[\d,]*(?:\.\d+)?\s?(?:%|percent|k|m|bn|million|thousand)?"
    r"|(?:\d+\s?(?:x|X|\+)))"
)


def _bullets(resume: Resume) -> list[tuple[str, str, str]]:
    """(job_id, job_title, bullet) for every experience bullet."""
    out = []
    for ji, job in enumerate(resume.experience or []):
        jid = f"job-{ji}"
        for bi, bullet in enumerate(job.bullets or []):
            if (bullet or "").strip():
                out.append((jid, f"{job.title or 'Role'} @ {job.company or '?'}".strip(), bullet.strip()))
    return out


def _first_verb(bullet: str) -> str:
    words = re.findall(r"[a-zA-Z]+", bullet or "")
    return (words[0] if words else "").lower()


def build_graph(resume: Resume) -> dict:
    """Knowledge graph (item 12): experiences, skills with evidence links,
    extracted metrics, and story bullets — the raw material every future
    resume assembles from."""
    bullets = _bullets(resume)
    experiences = []
    for ji, job in enumerate(resume.experience or []):
        texts = " ".join(job.bullets or []).lower()
        skills = sorted({s for s in (resume.skills or []) if s and s.lower() in texts})
        metrics = sorted(set(_METRIC_RE.findall(" ".join(job.bullets or []))))[:10]
        experiences.append({
            "id": f"job-{ji}", "title": job.title or "", "company": job.company or "",
            "dates": job.dates or "", "bullets": list(job.bullets or [])[:12],
            "skills": skills, "metrics": metrics,
        })
    skill_evidence: dict[str, list[str]] = {}
    for ji, job in enumerate(resume.experience or []):
        texts = " ".join(job.bullets or []).lower()
        for skill in (resume.skills or []):
            if skill and skill.lower() in texts:
                skill_evidence.setdefault(skill, []).append(f"job-{ji}")
    for project in (resume.projects or [])[:12]:
        for skill in (resume.skills or []):
            if skill and skill.lower() in f"{project.name} {project.detail}".lower():
                skill_evidence.setdefault(skill, []).append(f"project:{project.name[:40]}")
    return {
        "experiences": experiences,
        "skills": [{"name": s, "evidence": skill_evidence.get(s, []),
                    "count": len(skill_evidence.get(s, []))} for s in (resume.skills or [])],
        "metrics": sorted({m for _, _, b in bullets for m in _METRIC_RE.findall(b)})[:30],
        "stories": [{"id": f"story-{i}", "job_id": jid, "job": title, "text": b}
                    for i, (jid, title, b) in enumerate(bullets)],
        "built_at": time.time(),
    }


def intake_questions(resume: Resume, limit: int = 12) -> list[dict]:
    """Adaptive intake (item 9): follow-ups that dig for scope, metrics
    and tradeoffs behind each line — asked until every item is specific."""
    questions: list[dict] = []

    def ask(target: str, question: str, why: str, kind: str) -> None:
        if len(questions) < limit:
            questions.append({"target": target, "question": question, "why": why, "kind": kind})

    for ji, job in enumerate(resume.experience or []):
        jid = f"job-{ji}"
        label = f"{job.title or 'Role'} @ {job.company or '?'}".strip()
        if not (job.dates or "").strip():
            ask(jid, f"When exactly was {label}? Month started → month ended.",
                "Recruiters discount undated work.", "scope")
        for bi, bullet in enumerate(job.bullets or []):
            text = (bullet or "").strip()
            if not text:
                continue
            target = f"{jid} bullet-{bi + 1}"
            lowered = text.lower()
            if not _METRIC_RE.search(text):
                ask(target, f"Put a number on it: how much, how many, how fast — “{text[:80]}”?",
                    "Bullets without metrics read as duties, not achievements.", "metric")
            if lowered.startswith(WEAK_OPENERS):
                ask(target, f"Who owned “{text[:80]}” — and what decision was actually yours?",
                    "Passive openers hide ownership; name the decision.", "action")
            if not any(w in lowered for w in OUTCOME_WORDS) and len(text.split()) > 6:
                ask(target, f"What changed because of “{text[:80]}” — and for whom?",
                    "No outcome stated means no reason to believe it mattered.", "result")
    if not (resume.summary or "").strip() or len((resume.summary or "").split()) < 10:
        ask("summary", "In one line: what outcome do you reliably produce for employers?",
            "A thin summary wastes the first screen.", "positioning")
    if len(resume.skills or []) > 30:
        ask("skills", f"Which 8 of these {len(resume.skills)} skills would you defend in an interview tomorrow?",
            "Long skill lists read as keyword stuffing.", "scope")
    return questions


def _github_repos(handle: str) -> tuple[list[dict], str]:
    """Best-effort public repo scan (item 10, GitHub half). Anything else
    is a checklist, not a fabrication."""
    url = f"https://api.github.com/users/{handle}/repos?per_page=100&sort=updated"
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "HRBridge-Resume-Studio", "Accept": "application/vnd.github+json"})
        with urllib.request.urlopen(req, timeout=8) as res:
            repos = jsonlib.loads(res.read().decode())
    except Exception:  # noqa: BLE001 - offline, rate-limited, or renamed: checklist instead
        return [], "GitHub lookup failed (offline, rate-limited, or renamed handle) — link the 2–3 repos that prove the role instead."
    out = []
    for repo in repos if isinstance(repos, list) else []:
        try:
            if isinstance(repo, dict) and not repo.get("fork"):
                out.append({"name": str(repo.get("name", ""))[:60],
                            "language": str(repo.get("language") or ""),
                            "stars": int(repo.get("stargazers_count") or 0),
                            "url": str(repo.get("html_url") or "")})
        except Exception:  # noqa: BLE001 - skip malformed entries
            continue
    out.sort(key=lambda r: -r["stars"])
    return out[:12], ""


def work_trail(resume: Resume) -> list[dict]:
    """Work-trail mining (item 10): evidence you forgot or undersold.
    GitHub gets a live best-effort scan; every other network gets an
    honest checklist of what to link."""
    trails = []
    for profile in (resume.profiles or []):
        network = (profile.network or "Profile").strip() or "Profile"
        handle = (profile.handle or "").strip()
        url = (profile.url or "").strip()
        trail: dict = {"network": network, "handle": handle, "url": url,
                       "repos": [], "checklist": [], "note": ""}
        lowered = network.lower()
        if "github" in lowered and handle and re.fullmatch(r"[A-Za-z0-9-]+", handle):
            repos, note = _github_repos(handle)
            trail["repos"] = repos
            trail["note"] = note
            if repos:
                langs = sorted({r["language"] for r in repos if r["language"]})
                if langs:
                    trail["note"] = f"Proven languages from live repos: {', '.join(langs[:6])}."
        else:
            trail["checklist"] = [
                f"Link the 2–3 {network} items that prove the target role (not the profile itself).",
                "For each: one line on what you built and the outcome, with numbers.",
                "Pin anything with users, stars, citations or revenue — social proof beats claims.",
            ]
        trails.append(trail)
    return trails


def hidden_strengths(resume: Resume) -> list[dict]:
    """Hidden-strength detector (item 11): transferable strengths hiding
    in plain sight, with framing for the target role."""
    haystacks = [(f"job-{ji}", f"{j.title} @ {j.company}", " ".join(j.bullets or []))
                 for ji, j in enumerate(resume.experience or [])]
    haystacks += [(f"project:{p.name[:40]}", p.name, f"{p.name} {p.detail}") for p in (resume.projects or [])[:12]]
    rules = [
        (("led", "mentor", "onboard", "coordinat", "team"), "unofficial leadership",
         "Led without the title — frame as scope owned, people influenced, decisions made.",
         "Any title gap: show the leadership verbs, not the missing word 'lead'."),
        (("tutored", "taught", "mentored", "workshop", "talk", "presented"), "communication leverage",
         "Teaching is senior signal — one line on who learned what because of you.",
         "Puts stakeholder-management claims on solid ground."),
        (("hackathon", "won ", "winner", "competition", "1st", "first place"), "competitive builder",
         "Constraints + shipped + placed: compress into one metric-first bullet.",
         "Reads as delivery speed under pressure."),
        (("open source", "contributed", "pull request", "maintainer"), "collaboration at scale",
         "Reviews survived, code merged upstream — name the repo and the change.",
         "Stronger than any teamwork adjective."),
        (("side project", "personal project", "built an app", "indie"), "ownership end to end",
         "You scoped, built and shipped it — say users, uptime or revenue, not effort.",
         "Covers the 'takes initiative' screen without claiming a job you lack."),
        (("volunteer", "community", "club", "organized", "founded"), "stakeholder wrangling",
         "Unpaid scope still counts: people moved, money raised, events shipped.",
         "Borrow the verbs for cross-functional work."),
    ]
    found = []
    for keywords, strength, framing, why in rules:
        for sid, label, text in haystacks:
            lowered = text.lower()
            if any(k in lowered for k in keywords):
                found.append({"signal": strength, "where": label, "where_id": sid,
                              "framing": framing, "why": why})
                break
    return found[:8]


def voice_profile(resume: Resume) -> dict:
    """Voice profile (item 14): how you already write, so generated
    bullets sound like you instead of generic AI."""
    bullets = [b for _, _, b in _bullets(resume)]
    opens = Counter(_first_verb(b) for b in bullets if _first_verb(b))
    metric_hits = sum(1 for b in bullets if _METRIC_RE.search(b))
    lengths = [len(b.split()) for b in bullets] or [0]
    return {
        "bullet_count": len(bullets),
        "avg_words": round(sum(lengths) / len(lengths), 1),
        "metric_density": round(metric_hits / max(1, len(bullets)), 2),
        "top_verbs": [{"verb": v, "count": c} for v, c in opens.most_common(8)],
        "active_voice_share": round(sum(1 for b in bullets if _first_verb(b).endswith("ed")) / max(1, len(bullets)), 2),
        "guidance": ("Keep your verb-first openings and metric habit in every generated line — "
                     "the copilot matches this profile so drafts arrive in your voice, not a template's."),
    }


def gap_map(resume: Resume, winning: dict, job_description: str = "") -> dict:
    """Gap map (item 13): missing skills sorted into addressable with
    evidence, bridgeable with a project, and never-claim.

    Primary source is the actual job post: its weighted keywords that the
    resume does not prove. Community winning-profile skills are merged in
    as a secondary signal, never the only one — a JD with no matching
    community stories must still produce a real gap map."""
    have = {s.lower() for s in (resume.skills or []) if s}
    resume_text = " ".join(
        [resume.summary or ""]
        + [b for _, _, b in _bullets(resume)]
        + [f"{p.name} {p.detail}" for p in (resume.projects or [])]
    ).lower()
    addressable, bridge, never = [], [], []
    terms: list[str] = []
    seen_terms: set[str] = set()
    if (job_description or "").strip():
        try:
            from app.ats import _jd_skills, _keywords

            for skill in _jd_skills(job_description):
                if skill.lower() not in seen_terms:
                    seen_terms.add(skill.lower())
                    terms.append(skill)
            for word, _weight in _keywords(job_description):
                low = word.lower()
                if low not in seen_terms and len(low) > 2:
                    seen_terms.add(low)
                    terms.append(word)
        except Exception:  # noqa: BLE001 - gap analysis must never block on JD parsing
            pass
    for item in (winning.get("typical_skills", []) or []):
        term = str(item.get("term", ""))
        if term and term.lower() not in seen_terms:
            seen_terms.add(term.lower())
            terms.append(term)
    for term in terms[:16]:
        if not term or term.lower() in have:
            continue
        if term.lower() in resume_text:
            addressable.append({"gap": term,
                                "evidence": "named in your history — promote it to Skills with a bullet to prove it"})
        elif " " not in term and len(term) > 1:
            bridge.append({"gap": term,
                           "project_idea": f"Ship one weekend build using {term} and link the repo — evidence in 2 weeks"})
        else:
            never.append({"gap": term, "why": "not in your history and not quickly provable — leave it off"})
    return {"addressable": addressable[:8], "bridge": bridge[:6], "never_claim": never[:6]}

"""Job-side research: read a posting the way a hiring manager wrote it.

Deterministic, no network, no AI key needed. Every finding carries its
basis (which posting lines it came from) so the UI can show its work and
the user can accept or reject each change (research transparency).

Covers: hidden-requirements extraction (must vs nice vs boilerplate vs
implied), language mirroring map, level calibration, role-risk flags,
similar postings (community corpus), winning-profile model (community
outcomes), company brief (house playbooks), team research brief.
"""
from __future__ import annotations

import json as jsonlib
import re
from collections import Counter

from app import ai_provider
from app.ats import STOPWORDS, tokenize

_MUST_CUES = (
    "must have", "must-have", "required", "requirement", "requirements",
    "essential", "mandatory", "need ", "needs ", "minimum", "at least",
    "non-negotiable", "must possess", "proven experience", "strong ",
)
_NICE_CUES = (
    "plus", "bonus", "nice to have", "nice-to-have", "preferred", "ideal",
    "familiarity", "exposure to", "a plus", "would be great", "helps if",
)
_BOILERPLATE_CUES = (
    "equal opportunity", "diversity", "inclusion", "belonging",
    "accommodation", "benefits", "perks", "about us", "about the company",
    "our mission", "our values", "core values", "we offer", "we provide",
    "work authorization will", "eeo",
)
_SECTION_MUST = (
    "requirement", "qualification", "must have", "must-have", "what you",
    "your background", "what we require",
)
_SECTION_NICE = ("nice to have", "preferred", "bonus", "plus", "ideal candidate")

# What the posting implies but never states. Each fires on cue words and
# is always labeled inferred — never presented as a stated requirement.
_IMPLIED_RULES: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("self-direction in ambiguity", ("fast-paced", "ambiguity", "startup", "wear many hats", "self-starter", "autonom")),
    ("cross-functional communication", ("stakeholder", "cross-functional", "partner with", "alignment", "xfn")),
    ("production ownership", ("on-call", "oncall", "production", "sla", "uptime", "incident", "pager")),
    ("mentorship / senior presence", ("mentor", "lead a team", "tech lead", "grow engineers", "staff")),
    ("customer empathy", ("customer", "user-facing", "empathy", "ux", "support tickets")),
    ("data-driven decisions", ("a/b", "experiment", "metrics", "kpi", "dashboard", "measure")),
)

_LEVEL_SIGNALS: tuple[tuple[str, tuple[str, ...], int], ...] = (
    ("executive", ("director", "vp ", "vice president", "head of", "cto", "cpo", "10+ years", "12+ years"), 5),
    ("staff", ("staff", "principal", "architect", "8+ years", "7+ years", "org-wide", "multi-team"), 4),
    ("senior", ("senior", "sr.", "5+ years", "4+ years", "6+ years", "lead", "ownership", "mentor"), 3),
    ("mid", ("3+ years", "2+ years", "mid-level", "proficient"), 2),
    ("junior", ("junior", "entry", "0-2 years", "0-1 years", "fresher", "intern", "new grad", "graduate"), 1),
)

_RISK_RULES: tuple[tuple[str, tuple[str, ...], str], ...] = (
    ("degree_gate", ("bachelor", "master", "phd", "degree in", "b.s.", "m.s.", "b.tech", "m.tech"),
     "Name the exact degree on your resume, or address the gap in one line of the cover note."),
    ("experience_floor", ("years of experience", "yoe",),
     "Mirror the band honestly in your title scope — never inflate years; show density of impact instead."),
    ("location_gate", ("onsite", "on-site", "hybrid", "relocation", "relocate"),
     "Put the city (or 'open to relocate') on line one of the header so the screen never guesses."),
    ("authorization_gate", ("sponsorship", "visa", "h-1b", "h1b", "citizenship", "clearance", "authorized to work"),
     "Answer authorization in the application itself; silence reads as a no."),
    ("exact_skill_gate", ("must have", "required:", "requirements:"),
     "Mirror the gated terms verbatim in skills — the parser matches strings, not synonyms."),
)


def _lines(jd: str) -> list[str]:
    raw = [ln.strip(" \t-•·") for ln in (jd or "").replace("\r", "").split("\n")]
    return [ln for ln in raw if ln]


def _section_of(index: int, lines: list[str]) -> str:
    """Nearest preceding heading-ish line, so requirements know their context."""
    for i in range(index, max(-1, index - 6), -1):
        lowered = lines[i].lower()
        if len(lines[i]) < 80 and any(h in lowered for h in ("requirement", "qualification", "responsibilit", "nice to", "preferred", "bonus", "about", "benefit", "perks", "what you")):
            return lines[i]
    return ""


def _sentences(text: str) -> list[str]:
    parts = re.split(r"(?<=[.!?;])\s+|\n+", text or "")
    return [p.strip(" \t-•·") for p in parts if p.strip(" \t-•·") and len(p.strip()) > 2]


def _kind_for(unit: str, section: str) -> str:
    lowered = f" {unit.lower()} "
    section_lower = section.lower()
    if any(c in lowered for c in _BOILERPLATE_CUES):
        return "boilerplate"
    # The unit's own explicit cues beat inherited section context.
    if any(c in lowered for c in _NICE_CUES):
        return "nice"
    if any(c in lowered for c in _MUST_CUES):
        return "must"
    if any(h in section_lower for h in _SECTION_MUST):
        return "must"
    if any(h in section_lower for h in _SECTION_NICE):
        return "nice"
    return "must" if len(unit.split()) <= 14 and any(
        k in lowered for k in ("experience", "skill", "knowledge", "ability", "familiar", "proficient", "years")
    ) else "boilerplate"


def extract_requirements(jd: str) -> list[dict]:
    """Split the posting into must-haves, nice-to-haves, boilerplate and
    implied-but-never-said. Each carries weight (frequency × prominence),
    a count, and the source line numbers as its basis."""
    lines = _lines(jd)
    if not lines:
        return []
    counts: dict[str, dict] = {}

    def bump(text: str, kind: str, lineno: int, prominent: bool) -> None:
        text = re.sub(r"\s+", " ", text).strip()
        if len(text) < 4 or len(text) > 280:
            return
        key = (kind, text.lower())
        entry = counts.get(key)
        if entry is None:
            entry = {"id": f"req_{len(counts)}", "text": text, "kind": kind,
                     "count": 0, "weight": 0.0, "sources": []}
            counts[key] = entry
        entry["count"] += 1
        entry["weight"] += (2.0 if prominent else 1.0)
        if lineno not in entry["sources"] and len(entry["sources"]) < 6:
            entry["sources"].append(lineno)

    title = lines[0] if lines else ""
    for i, line in enumerate(lines):
        prominent = i < 3
        section = _section_of(i, lines)
        for unit in _sentences(line):
            bump(unit, _kind_for(unit, section), i + 1, prominent or "requirement" in section.lower())
    if title:
        bump(title, "must", 1, True)

    lowered_full = f" {(jd or '').lower()} "
    for label, cues in _IMPLIED_RULES:
        if any(c in lowered_full for c in cues):
            bump(f"Implied: {label} (the posting signals it without stating it)",
                 "implied", 0, False)

    reqs = sorted(counts.values(), key=lambda r: ({"must": 0, "nice": 1, "implied": 2, "boilerplate": 3}[r["kind"]], -r["weight"]))
    for req in reqs:
        req["weight"] = round(min(10.0, req["weight"]), 1)
    return reqs


def language_map(jd: str, limit: int = 12) -> list[dict]:
    """The company's exact vocabulary: quoted phrases, acronyms,
    hyphenated compounds and repeated title-case bigrams. Mirror these
    verbatim and you match their language without stuffing keywords."""
    text = jd or ""
    found: Counter[str] = Counter()
    for m in re.findall(r'"([^"]{2,60})"', text):
        found[m.strip().lower()] += 3
    for m in re.findall(r"\b[A-Z]{2,}(?:s)?\b", text):
        if m.lower() not in STOPWORDS:
            found[m] += 2
    for m in re.findall(r"\b[a-z]+(?:-[a-z0-9]+){1,2}\b", text.lower()):
        if m not in STOPWORDS and len(m) > 3:
            found[m] += 2
    for segment in re.split(r"[.\n;:!?]+", text):
        words = re.findall(r"\b[A-Z][a-z]{2,}\b", segment)
        for a, b in zip(words, words[1:]):
            phrase = f"{a} {b}".lower()
            if phrase not in STOPWORDS:
                found[phrase] += 1
    ranked = [{"term": term, "count": count} for term, count in found.most_common(limit * 2)]
    # Prefer multi-word and distinctive terms over lone acronyms.
    ranked.sort(key=lambda r: (len(r["term"].split()) == 1 and r["term"].isupper(), -r["count"]))
    return ranked[:limit]


def calibrate_level(jd: str) -> dict:
    """Infer the true seniority bar from scope words, years and comp band."""
    lowered = f" {(jd or '').lower()} "
    years = [int(m) for m in re.findall(r"(\d+)\s*\+?\s*years?", lowered)]
    band = re.findall(r"\$ ?\d[\d,.]*\s?[kK]?", jd or "")
    evidence: list[str] = []
    level, score = "mid", 2
    for label, cues, rank in _LEVEL_SIGNALS:
        hits = [c.strip() for c in cues if c.strip() in lowered]
        if hits:
            evidence.append(f"{label}: {', '.join(hits[:3])}")
            if rank >= score:
                score, level = rank, label
    if years:
        evidence.append(f"states {max(years)}+ years")
        if max(years) >= 8 and score < 4:
            score, level = 4, "staff"
        elif max(years) >= 5 and score < 3:
            score, level = 3, "senior"
    if band:
        evidence.append(f"band hints: {', '.join(band[:2])}")
    order = ["intern", "junior", "mid", "senior", "staff", "executive"]
    return {
        "level": level,
        "confidence": "high" if len(evidence) >= 2 else ("medium" if evidence else "low"),
        "evidence": evidence[:6],
        "bar": f"Reads as {level}: your most recent title and scope should sit at or one step below {level} on paper.",
        "order": order,
    }


def role_risks(jd: str) -> list[dict]:
    """What an ATS or screener will likely filter on — and where to answer it."""
    lowered = f" {(jd or '').lower()} "
    lines = _lines(jd)
    risks = []
    for signal, cues, how in _RISK_RULES:
        hits = [c.strip() for c in cues if c.strip() in lowered]
        if not hits:
            continue
        where = next((f"line {i + 1}" for i, ln in enumerate(lines) if hits[0] in ln.lower()), "posting")
        risks.append({"signal": signal, "cue": hits[0], "where": where, "how_to_address": how})
    years = [int(m) for m in re.findall(r"(\d+)\s*\+?\s*years?", lowered)]
    if years and not any(r["signal"] == "experience_floor" for r in risks):
        risks.append({"signal": "experience_floor", "cue": f"{max(years)}+ years",
                      "where": "posting", "how_to_address": _RISK_RULES[1][2]})
    return risks


def company_brief(company: str) -> dict:
    """House playbook for the named company (item 3's offline half: the
    signals, vocabulary and format rules that win at this specific screen)."""
    from app.companies import match_company

    profile = match_company(company or None)
    return {
        "matched": bool(company and profile.key != "generic"),
        "label": profile.label,
        "format_id": profile.format_id,
        "theme_id": profile.theme_id,
        "rules": list(profile.rules),
        "tips": list(profile.tips)[:6],
    }


def similar_postings(job_description: str, limit: int = 5) -> dict:
    """Cluster the target against real community postings for the same
    kind of role (item 2, offline edition): the shared skill vocabulary
    is the market's bar, not one vague description."""
    from app import community as community_store
    from app.ats import _keywords

    posts = community_store.match_for_jd("", "", job_description or "", limit=limit)
    agg: Counter[str] = Counter()
    for post in posts:
        for kw, count in _keywords(post.get("job_description", ""), top=30):
            if " " not in kw or len(kw.split()) == 2:
                agg[kw] += count
    market = [{"term": term, "count": count} for term, count in agg.most_common(15)]
    return {
        "postings": [{
            "id": p.get("id", ""), "company": p.get("company", ""), "role": p.get("role", ""),
            "outcome": p.get("outcome_label", p.get("outcome", "")),
            "changes": (p.get("changes", []) or [])[:3],
        } for p in posts],
        "market_skills": market,
    }


def winning_profile(company: str = "", role: str = "", job_description: str = "") -> dict:
    """Who actually gets hired for this (item 7, offline edition):
    outcome mix + recurring skills across matched community stories."""
    from app import community as community_store
    from app.ats import _keywords

    posts = community_store.match_for_jd(company, role, job_description or "", limit=6)
    outcomes: Counter[str] = Counter()
    skills: Counter[str] = Counter()
    for post in posts:
        outcomes[post.get("outcome", "interview")] += 1
        for kw, count in _keywords(f"{post.get('job_description', '')} {' '.join(post.get('changes', []) or [])}", top=25):
            if " " not in kw:
                skills[kw] += count
    return {
        "sample_size": len(posts),
        "outcomes": dict(outcomes),
        "typical_skills": [{"term": t, "count": c} for t, c in skills.most_common(12)],
        "stories": [{
            "id": p.get("id", ""), "company": p.get("company", ""), "role": p.get("role", ""),
            "outcome": p.get("outcome_label", p.get("outcome", "")),
            "changes": (p.get("changes", []) or [])[:3], "tips": (p.get("tips", []) or [])[:2],
        } for p in posts[:4]],
    }


def team_brief(role: str = "", company: str = "", job_description: str = "") -> dict:
    """Team-level research brief (item 4, offline edition): the stack and
    vocabulary to verify, plus exactly where to look. No invented people —
    a checklist grounded in the posting's own terms."""
    from app.ats import _keywords

    kws = [kw for kw, _ in _keywords(job_description or "", top=20) if len(kw) > 2]
    stack = [k for k in kws if re.fullmatch(r"[a-z0-9+#./-]+", k) and any(
        c in k for c in ("sql", "python", "react", "aws", "docker", "k8s", "spark", "kafka", "go", "java",
                        "node", "typescript", "dbt", "tableau", "excel", "figma", "git", "linux", "ci", "ml"))]
    who = f"the {role.strip() or 'hiring'} team" + (f" at {company.strip()}" if (company or "").strip() else "")
    return {
        "stack_terms": stack[:10],
        "vocabulary": [kw for kw, _ in _keywords(job_description or "", top=10)],
        "checklist": [
            f"Find {who} on LinkedIn: hiring manager first, then 2–3 team members.",
            "Read their last 3 posts/recent talks — note the exact verbs they use for the work.",
            "Check the eng blog / changelog for what shipped this quarter (scaling? cost cuts? new product?).",
            "Mirror one stack term and one team verb into your summary — cited, never invented.",
        ],
    }


_PROVIDER_ORDER = ("openai", "gemini", "anthropic", "openrouter", "ollama")


def _ai_backend() -> dict | None:
    """First enabled, keyed server provider (preference order). None means
    rules-only mode — the offline briefs stand on their own."""
    from app import server_keys

    try:
        configured = {p["provider"]: p for p in server_keys.list_masked()
                      if p["enabled"] and p["configured"]}
    except Exception:  # noqa: BLE001 - AI is advisory, never blocking
        return None
    for pid in _PROVIDER_ORDER:
        if pid in configured:
            resolved = ai_provider._resolve(pid)
            if resolved["api_key"] and resolved["model"] and resolved["base_url"]:
                return resolved
    return None


def _ai_json(system: str, user: str, timeout_s: int = 40, temperature: float = 0.2) -> tuple[dict | None, str]:
    """Ask the workspace AI for a JSON dossier. Returns (parsed, provider).
    Any failure — no key, network, bad JSON — returns (None, \"\")."""
    backend = _ai_backend()
    if backend is None:
        return None, ""
    try:
        raw = ai_provider._chat_json(
            system, user, backend["provider"], backend["model"],
            backend["base_url"], backend["api_key"], timeout_s, temperature)
        if isinstance(raw, str):
            raw = jsonlib.loads(ai_provider._strip_code_fences(raw))
        if isinstance(raw, dict):
            return raw, backend["provider"]
        return None, ""
    except Exception:  # noqa: BLE001 - fall back to the offline brief
        return None, ""


def company_deep_dive(company: str = "", role: str = "", job_description: str = "",
                      playbook_tips: list[str] | None = None) -> dict | None:
    """AI company intelligence (item 3): priorities, vocabulary and mirror
    advice inferred from the posting — never invented people, URLs or
    funding events. None when no AI provider is enabled."""
    if not (company or "").strip() and not (job_description or "").strip():
        return None
    system = ("You are HRBridge Resume Studio, a corporate hiring coach. "
              "Infer what this employer cares about FROM THE POSTING TEXT ONLY plus the company name. "
              "NEVER invent named people, URLs, funding rounds, metrics or launches. "
              "Where the posting gives no evidence, say so in the basis field. "
              "Return JSON only: {\"priorities\": [{\"label\": str, \"basis\": str}], "
              "\"vocabulary\": [str], \"mirror_advice\": [str], \"watch_outs\": [str]}. "
              "At most 4 priorities, 8 vocabulary terms, 4 advice lines, 3 watch-outs.")
    user = (f"COMPANY: {(company or '').strip() or 'unknown'}\nROLE: {(role or '').strip() or 'unknown'}\n\n"
            f"POSTING:\n{(job_description or '')[:3000]}\n\n"
            f"HOUSE PLAYBOOK (extend this, do not repeat it): {'; '.join(playbook_tips or [])[:600]}")
    parsed, provider = _ai_json(system, user)
    if not isinstance(parsed, dict):
        return None
    return {
        "priorities": parsed.get("priorities", [])[:4],
        "vocabulary": [str(v) for v in parsed.get("vocabulary", [])][:8],
        "mirror_advice": [str(v) for v in parsed.get("mirror_advice", [])][:4],
        "watch_outs": [str(v) for v in parsed.get("watch_outs", [])][:3],
        "powered_by": provider,
    }


def team_deep_dive(role: str = "", company: str = "", job_description: str = "") -> dict | None:
    """AI team research (item 4): what this team will probe, in their
    words, and where to verify it. Sources are source *kinds* (eng blog,
    hiring-manager profile, recent talks) — never invented links or names."""
    if not (job_description or "").strip():
        return None
    system = ("You are HRBridge Resume Studio, a corporate hiring coach. "
              "From THIS POSTING ONLY, infer what the hiring team will probe in interviews, "
              "the vocabulary they use for the work, and where a candidate should verify it. "
              "NEVER invent named people, URLs, repos, talks or metrics. "
              "Return JSON only: {\"likely_concerns\": [str], "
              "\"questions_they_ask\": [{\"question\": str, \"why\": str}], "
              "\"vocab_to_mirror\": [str], \"research_leads\": [str]}. "
              "At most 4 concerns, 5 questions, 8 vocab terms, 4 leads.")
    user = (f"ROLE: {(role or '').strip() or 'unknown'}\nCOMPANY: {(company or '').strip() or 'unknown'}\n\n"
            f"POSTING:\n{(job_description or '')[:3000]}")
    parsed, provider = _ai_json(system, user)
    if not isinstance(parsed, dict):
        return None
    return {
        "likely_concerns": [str(v) for v in parsed.get("likely_concerns", [])][:4],
        "questions_they_ask": parsed.get("questions_they_ask", [])[:5],
        "vocab_to_mirror": [str(v) for v in parsed.get("vocab_to_mirror", [])][:8],
        "research_leads": [str(v) for v in parsed.get("research_leads", [])][:4],
        "powered_by": provider,
    }


def analyze_jd(job_description: str, company: str = "", role: str = "") -> dict:
    """Full job-side dossier: requirements, language, level, risks,
    company brief, similar postings, winning profile, team brief."""
    jd = job_description or ""
    requirements = extract_requirements(jd)
    must = [r for r in requirements if r["kind"] == "must"]
    company_info = company_brief(company)
    company_ai = company_deep_dive(company, role, jd, company_info.get("tips", []))
    team_ai = team_deep_dive(role, company, jd)
    return {
        "requirements": requirements,
        "counts": {
            "must": len(must),
            "nice": len([r for r in requirements if r["kind"] == "nice"]),
            "implied": len([r for r in requirements if r["kind"] == "implied"]),
            "boilerplate": len([r for r in requirements if r["kind"] == "boilerplate"]),
        },
        "language_map": language_map(jd),
        "level": calibrate_level(jd),
        "risks": role_risks(jd),
        "company": company_info,
        "company_ai": company_ai,
        "similar": similar_postings(jd),
        "winning_profile": winning_profile(company, role, jd),
        "team_brief": team_brief(role, company, jd),
        "team_ai": team_ai,
    }

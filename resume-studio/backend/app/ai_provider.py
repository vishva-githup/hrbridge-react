"""Server-key AI assistance: OpenAI-compatible chat with deterministic fallback.

Keys live on the server (admin portal, then environment) and are never
sent to or from the browser — the client only names a provider. Without
an enabled provider the same endpoint returns rule-based guidance, so
the UI never breaks offline.
"""
from __future__ import annotations

import json
import re
import urllib.request

from app import server_keys
from app.models import Resume

PROVIDERS = [
    {"id": "none", "label": "Built-in rules (no key)", "default_model": "", "default_base_url": "",
     "key_hint": ""},
    {"id": "openai", "label": "OpenAI", "default_model": "gpt-4o-mini", "default_base_url": "https://api.openai.com/v1",
     "key_hint": "OpenAI API key. Starts with “sk-”. Billable per token."},
    {"id": "anthropic", "label": "Anthropic (OpenAI-compatible)", "default_model": "claude-3-5-haiku-latest", "default_base_url": "https://api.anthropic.com/v1",
     "key_hint": "Anthropic console key. Starts with “sk-ant-”."},
    {"id": "gemini", "label": "Google Gemini (native API)", "default_model": "gemini-3.8-flash", "default_base_url": "https://generativelanguage.googleapis.com/v1beta",
     "key_hint": "Free key from Google AI Studio (aistudio.google.com). Starts with “AIza”. Uses Gemini’s native API; for the OpenAI-compatible endpoint instead, use a Custom provider with base URL https://generativelanguage.googleapis.com/v1beta/openai."},
    {"id": "openrouter", "label": "OpenRouter", "default_model": "openai/gpt-4o-mini", "default_base_url": "https://openrouter.ai/api/v1",
     "key_hint": "OpenRouter key. Starts with “sk-or-”. One key, many models; set model to e.g. google/gemini-2.0-flash-001."},
    {"id": "opencode", "label": "opencode Console", "default_model": "claude-haiku-5-5", "default_base_url": "https://opencode.ai/inference/openai/v1",
     "key_hint": "Console API key from opencode.ai/console. One key, every model (Haiku, Sonnet, Gemini, DeepSeek); set model to e.g. claude-sonnet-5-5."},
    {"id": "ollama", "label": "Ollama (local)", "default_model": "llama3.1", "default_base_url": "http://localhost:11434/v1",
     "key_hint": ""},
    {"id": "custom", "label": "Custom OpenAI-compatible endpoint", "default_model": "", "default_base_url": "",
     "key_hint": "Any server speaking POST {base_url}/chat/completions with a Bearer key."},
]

TASKS = {
    "review": "Review this resume against the job description. Return concrete fixes.",
    "rewrite_bullets": "Rewrite weak bullets in XYZ / STAR style without inventing facts.",
    "summary": "Draft a 2-line professional summary from the resume facts only.",
    "cover": "Draft a cover letter outline mapped to the job requirements.",
    "interview": "List likely interview questions plus STAR angles from the resume.",
    "template": "Suggest layout, section order, fonts and colours for this resume and JD.",
}


def _resume_brief(resume: Resume) -> str:
    lines = [f"Name: {resume.name}", f"Summary: {resume.summary[:600]}",
             f"Skills: {', '.join(resume.skills[:40])}"]
    if resume.profiles:
        lines.append("Proof profiles: " + "; ".join(
            f"{p.network}: {p.handle or p.url}" for p in resume.profiles[:8] if p.network or p.handle or p.url
        )[:400])
    for job in resume.experience[:6]:
        lines.append(f"- {job.title} at {job.company} ({job.dates})")
        for b in job.bullets[:5]:
            lines.append(f"  * {b[:220]}")
    lines.append(f"Education: {'; '.join(e.degree + ' @ ' + e.school for e in resume.education[:4])}")
    if resume.projects:
        lines.append("Projects: " + "; ".join(f"{p.name}: {p.detail[:120]}" for p in resume.projects[:5]))
    return "\n".join(lines)[:6000]


def _community_block(company: str = "", role: str = "", job_description: str = "", limit: int = 3) -> tuple[str, list[dict]]:
    """Anonymized peer evidence for the prompt + a structured copy for the UI.

    Never raises: no matches or a DB hiccup simply means no block.
    """
    try:
        from app import community as community_store

        posts = community_store.match_for_jd(company, role, job_description, limit=limit)
    except Exception:  # noqa: BLE001 - community evidence is advisory, never blocking
        return "", []
    if not posts:
        return "", []
    block = ("COMMUNITY EVIDENCE — anonymized stories from candidates who got interviews/offers"
             " for similar roles. Treat as proven tactics, not facts about THIS candidate:\n"
             + community_store.evidence_block(posts))
    evidence = [
        {"company": p.get("company", ""), "role": p.get("role", ""),
         "outcome": p.get("outcome", ""), "outcome_label": p.get("outcome_label", ""),
         "changes": p.get("changes", [])[:4], "tips": p.get("tips", [])[:3],
         "votes": p.get("votes", 0), "id": p.get("id", "")}
        for p in posts
    ]
    return block, evidence


def _fallback(task: str, resume: Resume, job_description: str, selection: str,
              company: str = "", role: str = "") -> dict:
    from app.rewrite import rewrite_resume_bullets, rewrite_summary

    bullets = rewrite_resume_bullets(resume, None)[:6]
    fixes = []
    if selection.strip():
        fixes.append(f"Tighten this line to one metric + one action: “{selection.strip()[:140]}”. Start with a verb, end with a number.")
    for item in bullets[:4]:
        for v in item.get("variants", [])[:1]:
            fixes.append(f"{item.get('job', '')}: try “{v.get('text', '')[:160]}”")
    if not fixes:
        fixes = ["Add one metric per bullet (%, Rs./$, users, days).", "Mirror 3-5 exact JD keywords in skills."]
    community_fixes: list[str] = []
    community_evidence: list[dict] = []
    matched = _community_block(company, role, job_description)[1]
    if matched:
        for post in matched[:2]:
            for tip in (post.get("tips", []) or [])[:1]:
                community_fixes.append(
                    f"Worked for someone hired as {post.get('role', 'a peer')} at {post.get('company', 'a similar company')}: {tip}"
                )
        community_evidence = matched
    fixes = (fixes + community_fixes)[:12]
    return {
        "mode": "rules",
        "task": task,
        "summary": rewrite_summary(resume, "") if task in ("summary", "review") else "",
        "fixes": fixes,
        "bullets": bullets if task in ("rewrite_bullets", "review") else [],
        "community": community_evidence,
        "note": ("Built-in guidance (AI is not enabled on this workspace). Nothing is invented either way."
                 + (" Includes tactics that worked for peers." if community_evidence else "")),
    }


def _strip_code_fences(text: str) -> str:
    """LLMs often wrap JSON in ```json fences despite instructions."""
    cleaned = (text or "").strip()
    if cleaned.startswith("```"):
        lines = cleaned.splitlines()
        lines = lines[1:] if len(lines) > 1 else []
        if lines and lines[-1].strip().startswith("```"):
            lines = lines[:-1]
        cleaned = "\n".join(lines).strip()
    return cleaned


def _is_gemini_native(provider: str, base_url: str) -> bool:
    """Route Gemini to its native REST API — unless the caller explicitly
    pointed at the OpenAI-compatible endpoint (…/v1beta/openai)."""
    if provider != "gemini":
        return False
    lowered = (base_url or "").lower().rstrip("/")
    if "/openai" in lowered:
        return False
    return "generativelanguage.googleapis.com" in lowered


def _call_openai_compatible(system: str, user: str, model: str, base_url: str,
                             api_key: str, timeout_s: int, temperature: float) -> dict:
    payload = json.dumps({
        "model": model,
        "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}],
        "temperature": temperature,
        "response_format": {"type": "json_object"},
    }).encode()
    req = urllib.request.Request(
        base_url + "/chat/completions", data=payload,
        headers={"Content-Type": "application/json", "Authorization": f"Bearer {api_key.strip()}"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=timeout_s) as resp:
        body = json.loads(resp.read().decode("utf-8", errors="replace"))
    content = body["choices"][0]["message"]["content"]
    parsed = json.loads(_strip_code_fences(content)) if isinstance(content, str) else content
    if not isinstance(parsed, dict):
        raise ValueError("LLM did not return a JSON object")
    return parsed


def _call_gemini_native(system: str, user: str, model: str, base_url: str,
                         api_key: str, timeout_s: int, temperature: float) -> dict:
    """Google AI Studio keys (AIza…) speak the native generateContent API,
    not /chat/completions — different URL, header, and response shape."""
    payload = json.dumps({
        "system_instruction": {"parts": [{"text": system}]},
        "contents": [{"role": "user", "parts": [{"text": user}]}],
        "generationConfig": {"temperature": temperature, "responseMimeType": "application/json"},
    }).encode()
    req = urllib.request.Request(
        f"{base_url}/models/{model}:generateContent", data=payload,
        headers={"Content-Type": "application/json", "x-goog-api-key": api_key.strip()},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=timeout_s) as resp:
        body = json.loads(resp.read().decode("utf-8", errors="replace"))
    try:
        parts = body["candidates"][0]["content"]["parts"]
        content = "".join(str(p.get("text", "")) for p in parts if isinstance(p, dict))
    except (KeyError, IndexError, TypeError) as exc:
        raise ValueError(f"Unexpected Gemini response shape: {exc}")
    parsed = json.loads(_strip_code_fences(content))
    if not isinstance(parsed, dict):
        raise ValueError("LLM did not return a JSON object")
    return parsed


def _chat_json(system: str, user: str, provider: str, model: str, base_url: str,
               api_key: str, timeout_s: int, temperature: float) -> dict:
    if _is_gemini_native(provider, base_url):
        return _call_gemini_native(system, user, model, base_url, api_key, timeout_s, temperature)
    return _call_openai_compatible(system, user, model, base_url, api_key, timeout_s, temperature)


def _resolve_auto() -> dict:
    """Pick the workspace's enabled provider when the client has no choice
    recorded yet. Explicit "none" (built-in rules) is honoured as-is."""
    for entry in PROVIDERS:
        provider_id = entry["id"]
        if provider_id in ("none", "custom"):
            continue
        cred = server_keys.resolve(provider_id)
        if cred["enabled"] and cred["api_key"].strip():
            return {
                "provider": provider_id,
                "api_key": cred["api_key"],
                "model": cred["model"] or entry["default_model"],
                "base_url": (cred["base_url"] or entry["default_base_url"]).rstrip("/"),
                "enabled": True,
            }
    return {"provider": "none", "api_key": "", "model": "", "base_url": "", "enabled": False}


def _resolve(provider: str) -> dict:
    """Effective server-side credentials for a provider.

    Admin-set row wins, then environment, then the built-in defaults for
    model/base_url. Client-sent keys are never consulted — users cannot
    see or supply keys. "auto" picks whichever provider the workspace has
    enabled.
    """
    provider = (provider or "none").strip().lower()
    if provider == "auto":
        return _resolve_auto()
    if provider == "none":
        return {"provider": "none", "api_key": "", "model": "", "base_url": "", "enabled": False}
    cred = server_keys.resolve(provider)
    default_model = next((p["default_model"] for p in PROVIDERS if p["id"] == provider), "")
    default_base = next((p["default_base_url"] for p in PROVIDERS if p["id"] == provider), "")
    return {
        "provider": provider,
        "api_key": cred["api_key"],
        "model": cred["model"] or default_model,
        "base_url": (cred["base_url"] or default_base).rstrip("/"),
        "enabled": bool(cred["enabled"]),
    }


def run_assist(resume: Resume, job_description: str = "", task: str = "review",
               selection: str = "", provider: str = "none",
               api_key: str = "", model: str = "", base_url: str = "",
               timeout_s: int = 25, company: str = "", role: str = "") -> dict:
    """Assist a user. api_key/model/base_url args are legacy leftovers and
    are ignored — credentials always resolve server-side."""
    task = task if task in TASKS else "review"
    resolved = _resolve(provider)
    provider = resolved["provider"]
    if provider == "none" or not resolved["enabled"] or not resolved["api_key"].strip():
        return _fallback(task, resume, job_description, selection, company, role)

    model = resolved["model"]
    base_url = resolved["base_url"]
    if not base_url or not model:
        return {**_fallback(task, resume, job_description, selection, company, role),
                "note": "Provider is misconfigured. Fell back to built-in rules."}

    system = ("You are HRBridge Resume Studio, a corporate hiring coach. "
              "Never invent employers, dates, degrees or metrics. Where a fact is missing, "
              "write [bracketed prompt] instead. Be concise, corporate, and actionable.")
    community_text, community_matched = _community_block(company, role, job_description)
    community_text = (f"\n\n{community_text}\nWhen relevant, ground a fix in one of these peer-proven tactics and say so"
                      " (e.g. 'this worked for a peer hired at X'). Never invent new peer stories." if community_text else "")
    user = (f"TASK: {TASKS[task]}\n\nRESUME:\n{_resume_brief(resume)}\n\n"
            f"JOB DESCRIPTION:\n{(job_description or '')[:4000]}\n\n"
            f"SELECTED TEXT:\n{(selection or '')[:1500]}"
            f"{community_text}\n\n"
            "Return JSON with keys: fixes (string[]), summary (string), bullets (array of {original, rewrite}).")
    try:
        parsed = _chat_json(system, user, provider, model, base_url, resolved["api_key"], timeout_s, 0.4)
        return {
            "mode": "ai", "task": task, "provider": provider, "model": model,
            "summary": str(parsed.get("summary", ""))[:1500],
            "fixes": [str(x)[:400] for x in parsed.get("fixes", [])][:10],
            "bullets": parsed.get("bullets", [])[:8],
            "community": community_matched,
            "note": "AI draft. Verify every fact before accepting.",
        }
    except Exception as exc:  # noqa: BLE001 - network/parse failures fall back, never 500
        return {**_fallback(task, resume, job_description, selection, company, role),
                "note": f"AI call failed ({type(exc).__name__}), used built-in rules instead."}


REVIEW_AREAS = ("format", "content", "relevance", "quality")


def _finding(area: str, severity: str, location: str, issue: str, change_basis: str, why: str) -> dict:
    return {
        "area": area if area in REVIEW_AREAS else "content",
        "severity": severity if severity in ("high", "medium", "low") else "medium",
        "location": location[:120],
        "issue": issue[:500],
        "change_basis": change_basis[:500],
        "why": why[:300],
    }


def rules_ats_review(resume: Resume, job_description: str, company: str = "", role: str = "") -> dict:
    """Deterministic ATS review: the engine's own checks as guidance findings.

    Same task the scorer runs — keyword overlap, skills, sections, titles,
    impact, length, clarity — repackaged per-area with change_basis: what
    the user should change and how to think about it. Never rewritten text.
    Anonymized community wins are appended as one finding when relevant.
    """
    from app.ats import score_ats
    from app.clarity import check_clarity
    from app.companies import match_company

    findings: list[dict] = []
    jd = job_description or ""
    try:
        scored = score_ats(resume, jd)
    except Exception:  # noqa: BLE001 - scoring never blocks the review
        scored = None

    if scored is not None:
        for dim in scored.dimensions:
            if dim.score >= 90:
                continue
            area = {
                "keywords": "relevance", "skills": "relevance",
                "sections": "format", "experience": "relevance",
                "impact": "content", "format": "format",
            }.get(dim.key, "content")
            findings.append(_finding(
                area, "high" if dim.score < 50 else "medium",
                dim.label, dim.detail, dim.fix, dim.why,
            ))
        for skill in (scored.missing_skills or [])[:4]:
            findings.append(_finding(
                "relevance", "high", "Skills",
                f"Job asks for “{skill}”. Not found on the resume.",
                f"If you have used {skill}, add it to Skills grouped with its family"
                " (Languages / Tools / Cloud) using the JD's exact spelling. If you have"
                " not, name the closest adjacent tool you can defend, or leave it out"
                " rather than stuffing a keyword you cannot defend in an interview.",
                "Skills are the densest keyword block. Parsers read this section first.",
            ))

    try:
        clarity = check_clarity(resume)
        issues = clarity.get("issues", []) if isinstance(clarity, dict) else getattr(clarity, "issues", [])
    except Exception:  # noqa: BLE001 - clarity never blocks the review
        issues = []
    for item in (issues or [])[:4]:
        if isinstance(item, dict):
            flags = item.get("flags", []) or []
            where = str(item.get("job", "") or item.get("bullet", "") or "")[:80]
            first = flags[0] if flags else {}
            message = str(first.get("message", "") if isinstance(first, dict) else first)
        else:
            where, message = "", str(item)
        if not message:
            continue
        findings.append(_finding(
            "quality", "low", f"Bullet · {where}" if where else "Bullets",
            message,
            "Rewrite the flagged line yourself: cut hype words, keep one result per"
            " line, open with what changed (Led / Built / Cut) plus the number only"
            " you know. The engine cannot know your numbers. You supply them.",
            "Recruiters skim for 20 seconds; hype without proof gets skipped.",
        ))

    if company.strip():
        try:
            profile = match_company(company)
        except Exception:  # noqa: BLE001 - playbook lookup never blocks
            profile = None
        if profile is not None and getattr(profile, "key", "generic") != "generic":
            tips = list(getattr(profile, "tips", []) or [])[:2]
            if tips:
                findings.append(_finding(
                    "format", "medium", f"Target: {getattr(profile, 'label', company)}",
                    "This employer screens for its own signals on top of the generic ATS scan.",
                    " ".join(tips) + " Apply the playbook to your own facts:"
                    " reorder sections and reshape bullets, do not invent new ones.",
                    "Big employers filter for house signals before a human ever reads.",
                ))

    contact_bits = [resume.email, resume.phone]
    if not all(contact_bits):
        findings.append(_finding(
            "format", "high", "Header",
            "No reachable email and phone on the first line.",
            "Put 'Name · email · phone · city' on line one of the header, exactly"
            " as plain text (no text boxes or graphics).",
            "Parsers and recruiters both skip resumes they cannot contact.",
        ))
    elif not (resume.linkedin or resume.website or (resume.profiles or [])):
        findings.append(_finding(
            "content", "low", "Header",
            "No portfolio, LinkedIn or proof-profile link in the header.",
            "Add the one link that proves this role: GitHub/LeetCode for builders,"
            " LinkedIn for operators, publication page for researchers. Add it as a"
            " Proof profile in the editor. Handle plus link, plain text.",
            "A link turns claims into checkable proof.",
        ))

    order = {"high": 0, "medium": 1, "low": 2}
    findings.sort(key=lambda f: (order.get(f["severity"], 1), f["area"]))
    engine_score = scored.score if scored is not None else 0
    verdict = scored.verdict if scored is not None else ""
    _, community_matched = _community_block(company, role, jd)
    if community_matched:
        peer = community_matched[0]
        peer_tip = (peer.get("tips", []) or [""])[0] if peer.get("tips") else ""
        peer_change = (peer.get("changes", []) or [""])[0] if peer.get("changes") else ""
        detail = "; ".join(x for x in [peer_change, peer_tip] if x)[:400] or "See what they changed."
        findings.append(_finding(
            "relevance", "low", f"Community · {peer.get('company', '')} {peer.get('role', '')}".strip(),
            f"Someone {peer.get('outcome_label', 'got interviews').lower()} here.",
            f"Borrow the tactic, keep your own facts: {detail}",
            "Peer-proven changes de-risk your edits. They already survived this screen.",
        ))
        findings.sort(key=lambda f: (order.get(f["severity"], 1), f["area"]))
    return {
        "mode": "rules",
        "engine_score": engine_score,
        "verdict": verdict,
        "findings": findings[:10],
        "community": community_matched,
        "note": "Built-in review from the deterministic engine (no AI key)."
        " AI review runs when the workspace enables a provider. Guidance only, either way.",
    }


def run_ats_review(resume: Resume, job_description: str = "", company: str = "", role: str = "",
                   provider: str = "none", api_key: str = "",
                   model: str = "", base_url: str = "", timeout_s: int = 30) -> dict:
    """AI-assisted ATS review: engine facts first, AI judgment second.

    The AI receives the deterministic engine's own output (score,
    dimensions, missing terms, clarity flags) plus anonymized community
    evidence, and returns findings in the same shape — area, severity,
    location, issue, change_basis, why. The prompt forbids rewriting:
    change_basis tells the user what to change and how to think about it,
    never the changed text. Client-sent keys are ignored — credentials
    always resolve server-side.
    """
    base = rules_ats_review(resume, job_description, company, role)
    resolved = _resolve(provider)
    provider = resolved["provider"]
    if provider == "none" or not resolved["enabled"] or not resolved["api_key"].strip():
        return base

    model = resolved["model"]
    base_url = resolved["base_url"]
    if not base_url or not model:
        return {**base, "note": "Provider is misconfigured. Used the built-in engine review."}

    engine_brief = {
        "engine_score": base["engine_score"],
        "verdict": base["verdict"],
        "findings": [
            {"area": f["area"], "severity": f["severity"], "location": f["location"],
             "issue": f["issue"], "change_basis": f["change_basis"]}
            for f in base["findings"]
        ],
    }
    community_text, community_matched = _community_block(company, role, job_description)
    community_text = (f"\n\n{community_text}\nWhen a peer-proven tactic applies, say so explicitly"
                      " (e.g. 'this worked for a peer hired at X') and shape the change_basis around it."
                      " Never invent peer stories beyond those listed." if community_text else "")
    system = (
        "You are HRBridge Resume Studio, a corporate hiring coach reviewing a resume"
        " against a job post. Diagnose ONLY — you MUST NOT rewrite any bullet,"
        " summary, section, or the resume, in whole or in part. For each finding return"
        " area (format|content|relevance|quality), severity (high|medium|low), location"
        " (section or bullet), issue (what is wrong, grounded in the resume text),"
        " change_basis (concrete direction the USER applies themselves: which fact to add,"
        " where it belongs, what shape it should take — never the finished sentence), and"
        " why (one line). Never invent employers, dates, degrees, metrics, or skills."
        " Where a fact is missing, say what the user must supply. At most 10 findings,"
        " most severe first. Return JSON only: {\"findings\": [...]}."
    )
    user = (
        f"RESUME:\n{_resume_brief(resume)}\n\nJOB DESCRIPTION:\n{(job_description or '')[:4000]}"
        f"\n\nTARGET COMPANY: {(company or '').strip() or 'none'}"
        f"\nTARGET ROLE: {(role or '').strip() or 'none'}\n\n"
        f"DETERMINISTIC ENGINE OUTPUT (ground your findings in this):\n{json.dumps(engine_brief)[:6000]}"
        f"{community_text}"
    )
    try:
        parsed = _chat_json(system, user, provider, model, base_url, resolved["api_key"], timeout_s, 0.3)
        raw = parsed.get("findings", []) if isinstance(parsed, dict) else []
        findings = []
        for item in raw[:10]:
            if not isinstance(item, dict):
                continue
            findings.append(_finding(
                str(item.get("area", "content")), str(item.get("severity", "medium")),
                str(item.get("location", "")), str(item.get("issue", "")),
                str(item.get("change_basis", "")), str(item.get("why", "")),
            ))
        findings = [f for f in findings if f["issue"] or f["change_basis"]]
        if not findings:
            return {**base, "note": "AI returned no usable findings. Used the built-in engine review."}
        return {
            "mode": "ai", "engine_score": base["engine_score"], "verdict": base["verdict"],
            "findings": findings,
            "community": community_matched,
            "note": f"AI second opinion ({provider} {model}) grounded in the engine score"
            ". Guidance only, nothing rewritten. Verify every fact before changing.",
        }
    except Exception as exc:  # noqa: BLE001 - network/parse failures fall back, never 500
        return {**base, "note": f"AI review failed ({type(exc).__name__}). Used the built-in engine review."}


# --------------------------------------------------------------------------
# interview answer judge
# --------------------------------------------------------------------------
# The rubric dimensions the UI draws. The AI may re-word any of them, but it
# cannot invent a new dimension and cannot drop one silently.
ANSWER_CHECK_LABELS = (
    "Structure", "Evidence", "Ownership", "Job fit", "Length", "Clutter", "Pace", "Company fit",
)

_ANSWER_SYSTEM = (
    "You are HRBridge's interview coach. You judge the candidate's spoken answer to one"
    " interview question. Be the second reader who actually knows what a strong answer"
    " contains: does it answer THAT question, does it prove the claim with something"
    " concrete, does the candidate own what they did, and would a hiring manager be"
    " convinced? You must NOT write the candidate's answer for them — never produce a"
    " model answer, a rewritten paragraph, or invented facts, employers, dates, metrics,"
    " people or URLs. If the answer claims something the resume does not support, flag"
    " it so the candidate can back it up or cut it. Keep every note short and specific"
    " to what the candidate actually wrote. Return JSON only."
)


def _resume_evidence_text(resume: Resume | None) -> str:
    """Everything the candidate can legitimately be credited with."""
    if resume is None:
        return ""
    parts: list[str] = [resume.summary or "", " ".join(resume.skills or [])]
    for job in resume.experience:
        parts.extend([job.title, job.company, *(job.bullets or [])])
    for project in resume.projects:
        parts.extend([project.name, project.detail])
    for entry in resume.education:
        parts.extend([entry.degree, entry.school])
    return "\n".join(part for part in parts if part)


def _verbatim_fact(fact: str, resume_text: str, skills: list[str]) -> bool:
    """A fact may only be shown if it comes straight from the resume."""
    cleaned = re.sub(r"\s+", " ", (fact or "").strip())
    if not cleaned:
        return False
    if cleaned.lower().startswith("skill you already list:"):
        skill = cleaned.split(":", 1)[1].strip().lower()
        return any(skill == (s or "").strip().lower() for s in skills)
    haystack = re.sub(r"\s+", " ", resume_text).lower()
    return cleaned.lower() in haystack


def _clean_answer_check(item: object) -> dict | None:
    if not isinstance(item, dict):
        return None
    label = str(item.get("label", "")).strip()
    status = str(item.get("status", "")).strip().lower()
    detail = re.sub(r"\s+", " ", str(item.get("detail", "")).strip())[:260]
    if label not in ANSWER_CHECK_LABELS or status not in ("pass", "warn", "fail") or not detail:
        return None
    return {"status": status, "label": label, "detail": detail}


def run_answer_check(question: str, answer: str, job_description: str = "", company: str = "",
                     role: str = "", resume: Resume | None = None, provider: str = "none",
                     api_key: str = "", model: str = "", base_url: str = "",
                     timeout_s: int = 30) -> dict:
    """Judge the candidate's interview answer.

    The AI does the judging: it reads the question, the answer, the job post
    and the candidate's own resume, and says whether the answer is right for
    that question. The deterministic rubric is the floor — it is what runs
    when no provider is enabled, and it is what grounds the AI's judgement
    (the AI sees the rubric's own findings). Nothing is ever rewritten for
    the candidate, and "your own facts" are only shown when they are
    verbatim from the resume.
    """
    from app.interview_bank import check_answer

    base = check_answer(question, answer, job_description, company, role, resume)
    base["checker"] = "rules"
    base["note"] = "Scored by the built-in rubric (no AI key on this workspace)."

    resolved = _resolve(provider)
    provider = resolved["provider"]
    if provider == "none" or not resolved["enabled"] or not resolved["api_key"].strip():
        return base

    model = resolved["model"]
    base_url = resolved["base_url"]
    if not base_url or not model:
        return {**base, "note": "Provider is misconfigured. Used the built-in rubric."}

    answer = (answer or "").strip()
    resume_text = _resume_evidence_text(resume)
    rubric = {
        "score": base.get("score"),
        "checks": base.get("checks", []),
        "own_facts": base.get("own_facts", []),
    }
    user = (
        f"QUESTION ASKED:\n{(question or '').strip()[:600]}\n\n"
        f"CANDIDATE'S ANSWER:\n{answer[:4000]}\n\n"
        f"TARGET COMPANY: {(company or '').strip() or 'not stated'}\n"
        f"TARGET ROLE: {(role or '').strip() or 'not stated'}\n\n"
        f"JOB DESCRIPTION:\n{(job_description or '')[:3000]}\n\n"
        f"CANDIDATE'S RESUME (the only facts they may claim):\n{(resume_text or 'none supplied')[:4000]}\n\n"
        f"BUILT-IN RUBRIC FINDINGS (ground your judgement in these, correct them if they are wrong):\n"
        f"{json.dumps(rubric)[:4000]}\n\n"
        "Return JSON only, with these keys:\n"
        '  "score": integer 0-100 (how well this answer works for this question),\n'
        '  "verdict": one sentence, plain language, addressed to the candidate,\n'
        '  "checks": array of at most 8 objects {label, status, detail} where label is one of '
        f'{list(ANSWER_CHECK_LABELS)} and status is pass|warn|fail — say whether the answer '
        "actually holds up, not just whether a keyword is present,\n"
        '  "strengths": array of up to 4 short strings (what genuinely worked),\n'
        '  "gaps": array of up to 4 short strings (what is weak or missing),\n'
        '  "next_steps": array of up to 3 short strings (what to do before the interview — '
        "instructions, never a written answer),\n"
        '  "own_facts": array of up to 4 strings QUOTED VERBATIM from the resume above that '
        "the candidate can reuse — copy them exactly, do not paraphrase,\n"
        '  "outline": array of up to 5 short strings: the beats a strong answer to THIS '
        "question needs (labels only, no sentences written for them)."
    )
    try:
        parsed = _chat_json(_ANSWER_SYSTEM, user, provider, model, base_url,
                            resolved["api_key"], timeout_s, 0.3)
    except Exception as exc:  # noqa: BLE001 - network/parse failures fall back, never 500
        return {**base, "note": f"AI check failed ({type(exc).__name__}). Used the built-in rubric."}

    if not isinstance(parsed, dict):
        return {**base, "note": "AI returned an unreadable answer. Used the built-in rubric."}

    # The AI may re-word a rubric dimension, but never drop one: the missing
    # dimensions keep the built-in finding so the checklist stays whole.
    merged: dict[str, dict] = {c["label"]: c for c in base.get("checks", [])}
    for item in parsed.get("checks", []) or []:
        clean = _clean_answer_check(item)
        if clean:
            merged[clean["label"]] = clean
    checks = [merged[label] for label in ANSWER_CHECK_LABELS if label in merged]
    if not checks:
        return {**base, "note": "AI returned no usable checks. Used the built-in rubric."}

    try:
        score = int(round(float(parsed.get("score", base.get("score", 0)))))
    except (TypeError, ValueError):
        score = int(base.get("score", 0))
    score = max(0, min(100, score))

    verdict = str(parsed.get("verdict", "")).strip()[:240] or str(base.get("verdict", ""))

    def _strings(key: str, limit: int, source: list) -> list[str]:
        raw = parsed.get(key)
        items = raw if isinstance(raw, list) else []
        out = [re.sub(r"\s+", " ", str(item)).strip()[:240] for item in items if str(item).strip()]
        return (out or list(source))[:limit]

    resume_skills = list(resume.skills) if resume is not None else []
    own_facts = [
        fact for fact in _strings("own_facts", 4, base.get("own_facts", []))
        if _verbatim_fact(fact, resume_text, resume_skills)
    ]

    return {
        "score": score,
        "verdict": verdict,
        "checks": checks,
        "strengths": _strings("strengths", 4, base.get("strengths", [])),
        "gaps": _strings("gaps", 4, base.get("gaps", [])),
        "next_steps": _strings("next_steps", 3, base.get("next_steps", [])),
        "own_facts": own_facts,
        "outline": _strings("outline", 5, base.get("outline", [])),
        "question": question,
        "checker": "ai",
        "provider": provider,
        "model": model,
        "note": f"Judged by AI ({provider} {model}) against your resume and the job post."
                " Guidance only. It never writes the answer for you.",
    }


AI_WRITING_BANDS = ("too_short", "reads_human", "mixed", "reads_ai_assisted")

AI_WRITING_SIGNALS = (
    "no_proof", "cliche", "generic_opener", "hedge", "bloated", "uniform_shape",
    "model_tell",
)

AI_WRITING_FAMILIES = ("gpt", "claude", "generic")

_AI_WRITING_SYSTEM = (
    "You are HRBridge's writing coach. You read a resume for AI-typical"
    " fingerprints: vague verbs with no object, lines with zero specifics,"
    " cliche adjectives, generic openers, hedge words, bloated lines, and"
    " uniform bullet shapes. You must NOT rewrite any line for the"
    " candidate — give the signal and a one-line humanizing hint only, never"
    " a replacement sentence. Never invent employers, dates, degrees,"
    " metrics, people or URLs. Every quote you return must be copied"
    " VERBATIM from the resume below. Return JSON only."
)


def _clean_ai_writing_flag(item: object) -> dict | None:
    if not isinstance(item, dict):
        return None
    quote = re.sub(r"\s+", " ", str(item.get("quote", "")).strip())[:240]
    section = re.sub(r"\s+", " ", str(item.get("section", "")).strip())[:80]
    signal = str(item.get("signal", "")).strip().lower()
    hint = re.sub(r"\s+", " ", str(item.get("hint", "")).strip())[:200]
    models = [m for m in (item.get("models") or []) if m in AI_WRITING_FAMILIES]
    if not quote or signal not in AI_WRITING_SIGNALS or not hint:
        return None
    return {"quote": quote, "section": section or "Resume", "signal": signal,
            "models": models or ["generic"], "hint": hint}


def run_ai_writing_check(resume: Resume, provider: str = "auto",
                         api_key: str = "", model: str = "", base_url: str = "",
                         timeout_s: int = 30) -> dict:
    """Check whether a resume reads AI-written.

    The deterministic fingerprint rubric is the floor — it runs with no
    provider and grounds the AI's judgement. The AI may confirm or soften
    the band, but every quote it returns must be verbatim from the resume
    or it is dropped. Guidance only: hints, never rewritten lines, and
    the check is advisory — it never blocks export.
    """
    from app.ai_writing import check_ai_writing

    base = check_ai_writing(resume)
    base["checker"] = "rules"

    resolved = _resolve(provider)
    provider = resolved["provider"]
    if provider == "none" or not resolved["enabled"] or not resolved["api_key"].strip():
        return base

    model = resolved["model"]
    base_url = resolved["base_url"]
    if not base_url or not model:
        return {**base, "note": "Provider is misconfigured. Used the built-in fingerprint rubric."}

    resume_text = _resume_evidence_text(resume)
    if not resume_text.strip():
        return {**base, "note": "No resume text to judge. Used the built-in fingerprint rubric."}
    skills = list(resume.skills or [])
    user = (
        "CANDIDATE'S RESUME (quote ONLY from this text):\n"
        f"{resume_text[:6000]}\n\n"
        "BUILT-IN RUBRIC FINDINGS (ground your judgement in these):\n"
        f"{json.dumps({'band': base.get('band'), 'flags': base.get('flags', [])})[:6000]}\n\n"
        "Return JSON only, with these keys:\n"
        '  "band": one of too_short, reads_human, mixed, reads_ai_assisted,\n'
        '  "verdict": one plain sentence addressed to the candidate,\n'
        '  "flags": array of at most 8 objects {quote, section, signal, models, hint} where signal is one of '
        f"{list(AI_WRITING_SIGNALS)} and models names the family whose diction the quote matches "
        "(gpt, claude, or generic) — quote must be VERBATIM from the resume, hint is a one-line "
        "humanizing instruction (name the tool, add the number), never a rewritten line."
    )
    try:
        parsed = _chat_json(_AI_WRITING_SYSTEM, user, provider, model, base_url,
                            resolved["api_key"], timeout_s, 0.3)
    except Exception as exc:  # noqa: BLE001 - network/parse failures fall back, never 500
        return {**base, "note": f"AI check failed ({type(exc).__name__}). Used the built-in fingerprint rubric."}

    if not isinstance(parsed, dict):
        return {**base, "note": "AI returned an unreadable answer. Used the built-in fingerprint rubric."}

    band = str(parsed.get("band", "")).strip().lower()
    if band not in AI_WRITING_BANDS:
        band = str(base.get("band", "mixed"))
    verdict = str(parsed.get("verdict", "")).strip()[:240] or str(base.get("verdict", ""))

    kept: list[dict] = []
    for item in (parsed.get("flags") or [])[:8]:
        clean = _clean_ai_writing_flag(item)
        if clean and _verbatim_fact(clean["quote"], resume_text, skills):
            kept.append(clean)
    if not kept:
        # An AI pass that validates nothing keeps the rubric's own flags.
        kept = list(base.get("flags", []))

    counts = dict(base.get("counts", {"checked": 0, "flagged": 0}))
    families = {"gpt": 0, "claude": 0}
    for flag in kept:
        for fam in flag.get("models", ["generic"]):
            if fam in families:
                families[fam] += 1
    return {
        "band": band,
        "verdict": verdict,
        "flags": kept[:12],
        "counts": counts,
        "families": families,
        "checker": "ai",
        "provider": provider,
        "model": model,
        "note": f"Judged by AI ({provider} {model}) against the fingerprint rubric. "
                "Advisory only. It never blocks export and never rewrites your lines.",
    }

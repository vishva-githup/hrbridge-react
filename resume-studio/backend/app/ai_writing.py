"""AI-writing fingerprints: signals that a resume reads as AI-generated.

Honest framing, stated up front in every response note: no check can
PROVE authorship. Resumes are formulaic by nature, so this module measures
transparent, explainable signals — vague accomplishment verbs with no
object, bullets with zero specifics, cliche adjectives, generic openers,
hedge words, and uniform bullet shapes — and reports a band with the
exact lines. Counts ("3 of 12 lines flagged"), never fake probabilities.

The deterministic pass is the floor: it runs with no provider, and an AI
judge may only confirm or soften it. AI-added flags must quote the resume
verbatim or they are dropped.
"""
from __future__ import annotations

import re

from app.models import Resume

# Strong per-model tells: diction studies keep finding these in one family's
# output far more than in human text. Heuristic clusters, not proof — every
# flag still shows the exact line and says "seen often in X drafts".
MODEL_TELLS: dict[str, tuple[str, ...]] = {
    "gpt": (
        "delve", "tapestry", "realm", "boast", "boasts", "furthermore",
        "moreover", "additionally", "in conclusion", "in summary",
        "vibrant", "bustling", "nestled", "testament",
        "it's important to note", "it is important to note",
    ),
    "claude": (
        "it's worth noting", "it is worth noting", "that said",
        "to that end", "multifaceted",
    ),
}

MODEL_FAMILIES = ("gpt", "claude", "generic")

# Generic model filler — no family attached, seen across models.
CLICHES = (
    "passionate",
    "unlock", "unlocked", "supercharge", "game-changer", "game changer",
    "thought leader", "ninja", "rockstar", "rock star", "guru", "synergy",
    "synergies", "utilize", "utilizes", "plethora", "fast-paced",
    "fast paced", "self-starter", "self starter", "hard worker",
    "hard-worker", "team player", "detail-oriented", "detail oriented",
    "results-driven", "results driven", "proven track record",
    "wear many hats", "think outside the box", "cutting-edge",
    "cutting edge",
)

# Openers that say a task existed, never what was done.
GENERIC_OPENERS = (
    "responsible for", "worked on", "helped with", "assisted with",
    "assisted in", "participated in", "tasked with", "handled",
    "duties included", "involved in",
)

# Hedges that dodge the number.
HEDGES = (
    "various", "multiple", "several", "numerous", "a lot", "lots of",
    "etc.",
)

_BAND_ORDER = ("too_short", "reads_human", "mixed", "reads_ai_assisted")

_VERDICTS = {
    "too_short": "Not enough writing to judge. Add bullets first, then check again.",
    "reads_human": "Reads like a person wrote it. The specifics are doing the work.",
    "mixed": "Some lines carry AI-typical fingerprints. The flagged ones below. "
              "Give each a number, a tool, or a name only you would know.",
    "reads_ai_assisted": "Much of this reads AI-drafted: vague verbs, no specifics. "
                         "A recruiter feels it too. Anchor every line in something only you did.",
}


def _has_digit(text: str) -> bool:
    return bool(re.search(r"\d", text))


def _has_proper_noun(text: str) -> bool:
    words = re.findall(r"[A-Za-z][\w+.#-]*", text)
    return any(w[0].isupper() for w in words[1:])


def _texts(resume: Resume) -> list[tuple[str, str, bool]]:
    """(section, text, is_bullet) triples worth judging: summary, bullets, projects."""
    out: list[tuple[str, str, bool]] = []
    if (resume.summary or "").strip():
        out.append(("Summary", resume.summary.strip(), False))
    for job in resume.experience or []:
        label = job.title or job.company or "Experience"
        for bullet in job.bullets or []:
            if (bullet or "").strip():
                out.append((label, bullet.strip(), True))
    for project in resume.projects or []:
        if (project.detail or "").strip():
            out.append((project.name or "Project", project.detail.strip(), False))
    return out


def _flags_for(section: str, text: str, is_bullet: bool) -> list[dict]:
    flags: list[dict] = []
    lowered = text.lower()
    words = text.split()
    if not _has_digit(text) and not _has_proper_noun(text):
        flags.append({
            "signal": "no_proof",
            "models": ["generic"],
            "message": "No number, no name, no tool. Nothing only you could have written.",
            "hint": "Add one specific: a metric, a tool, a team, or who used it.",
        })
    for family, tells in MODEL_TELLS.items():
        hit = next((t for t in tells if t in lowered), "")
        if hit:
            flags.append({
                "signal": "model_tell",
                "models": [family],
                "message": f"'{hit}' is seen often in {family.upper()} drafts. A family tic, not proof.",
                "hint": "Say it plainly in your own words, then add the outcome.",
            })
            break
    for cliche in CLICHES:
        if cliche in lowered:
            flags.append({
                "signal": "cliche",
                "message": f"'{cliche}' is model filler, not evidence.",
                "hint": "Delete it and put the outcome it stands in for.",
            })
            break
    if is_bullet:
        opener = next((o for o in GENERIC_OPENERS if lowered.startswith(o)), "")
        if opener:
            flags.append({
                "signal": "generic_opener",
                "models": ["generic"],
                "message": f"Opens with '{opener}'. A task existed, but nothing was done.",
                "hint": "Start with the result verb: Led, Built, Cut, Drove.",
            })
    for hedge in HEDGES:
        if re.search(rf"\b{re.escape(hedge)}\b", lowered):
            flags.append({
                "signal": "hedge",
                "models": ["generic"],
                "message": f"'{hedge}' dodges the number.",
                "hint": "Count it: how many, how often, how much.",
            })
            break
    if words and len(words) > 45:
        flags.append({
            "signal": "bloated",
            "models": ["generic"],
            "message": f"{len(words)} words. Models ramble, people edit.",
            "hint": "Cut to one result per line.",
        })
    return flags


def check_ai_writing(resume: Resume) -> dict:
    """Score the resume's fingerprints against the rubric — no model."""
    texts = _texts(resume)
    flags: list[dict] = []
    flagged_sections: set[int] = set()
    for i, (section, text, is_bullet) in enumerate(texts):
        for flag in _flags_for(section, text, is_bullet):
            flags.append({
                "quote": text[:240],
                "section": section,
                "signal": flag["signal"],
                "models": flag.get("models", ["generic"]),
                "message": flag["message"],
                "hint": flag["hint"],
            })
            flagged_sections.add(i)
    # Em-dashes everywhere is the most visible model tic — Claude leans on
    # them hardest. En-dashes in date ranges ("2021 – present") are normal
    # and never counted; only the true em-dash "—" trips this.
    em_count = sum(t.count("—") for _, t, _ in texts)
    if em_count >= 3:
        flags.append({
            "quote": f"{em_count} em-dashes across the resume",
            "section": "Whole resume",
            "signal": "model_tell",
            "models": ["claude"],
            "message": "Heavy em-dash use is a Claude-typical tic, and a parser-hostile one.",
            "hint": "Use commas or colons, or split the line. Keep en-dashes in date ranges.",
        })
    # Whole-resume shape: uniform bullets read machine-made.
    bullets = [t for _, t, _ in texts]
    if len(bullets) >= 5:
        lens = sorted(len(b.split()) for b in bullets)
        median = lens[len(lens) // 2]
        openers = [b.split()[0].lower().rstrip(",.:") for b in bullets if b.split()]
        same_shape = (
            median > 0
            and all(abs(n - median) <= max(3, median // 4) for n in lens)
            and len(set(openers)) <= max(2, len(openers) // 2)
        )
        if same_shape:
            flags.append({
                "quote": f"{len(bullets)} bullets, all about {median} words, opening the same way",
                "section": "Whole resume",
                "signal": "uniform_shape",
                "models": ["generic"],
                "message": "Every line is the same shape and length. Human drafts vary.",
                "hint": "Break one line: a short punchy win next to a longer story.",
            })

    checked = len(texts)
    flagged = len(flagged_sections)
    if checked == 0:
        band = "too_short"
    else:
        rate = flagged / checked
        if rate == 0:
            band = "reads_human"
        elif rate < 0.35:
            band = "mixed"
        else:
            band = "reads_ai_assisted"
    families = {"gpt": 0, "claude": 0}
    for flag in flags:
        for fam in flag.get("models", ["generic"]):
            if fam in families:
                families[fam] += 1
    return {
        "band": band,
        "verdict": _VERDICTS[band],
        "flags": flags[:12],
        "counts": {"checked": checked, "flagged": flagged},
        "families": families,
        "note": "Scored by the built-in fingerprint rubric (no AI key on this workspace).",
    }

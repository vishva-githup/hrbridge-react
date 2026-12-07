"""JD decoder: what the post actually demands, in plain buckets.

Splits the post into must-haves (must/required/need), nice-to-haves
(plus/bonus/preferred), and logistics (years, degree, location/remote,
salary signals). Red flags name what is *absent* (no salary range, no
years) rather than accusing the employer.
"""
from __future__ import annotations

import re

MUST_HINTS = ("must", "require", "need", "essential", "mandatory", "minimum")
NICE_HINTS = ("plus", "bonus", "preferred", "nice", "advantage", "ideal")


def _sentences(jd: str) -> list[str]:
    parts = re.split(r"[\n;]+", jd or "")
    out: list[str] = []
    for part in parts:
        for sentence in re.split(r"\.\s+", part):
            clean = sentence.strip(" -•*0123456789.)")
            if len(clean) > 12:
                out.append(clean)
    return out[:40]


def decode_jd(job_description: str) -> dict:
    jd = job_description or ""
    sentences = _sentences(jd)
    must, nice, other = [], [], []
    for sentence in sentences:
        lowered = sentence.lower()
        if any(h in lowered for h in MUST_HINTS):
            must.append(sentence)
        elif any(h in lowered for h in NICE_HINTS):
            nice.append(sentence)
        else:
            other.append(sentence)

    years = sorted({m.group(0) for m in re.finditer(r"\d+\s*\+?\s*(?:years?|yrs?)", jd, re.IGNORECASE)})[:3]
    degree = next((m.group(0) for m in re.finditer(
        r"\b(?:bachelor|master(?:'s)?|mba|phd|b\.?tech|m\.?tech|b\.?com|bca|mca|degree)\b[^,.\n]{0,40}",
        jd, re.IGNORECASE)), "")
    lowered = jd.lower()
    work_mode = "remote" if "remote" in lowered else ("hybrid" if "hybrid" in lowered else ("onsite" if any(
        w in lowered for w in ("onsite", "on-site", "in office", "work from office")) else ""))
    salary = next((m.group(0) for m in re.finditer(
        r"(?:₹|\$|€|£)\s?[\d,.]+\s?(?:lpa|k|m|lakh|crore)?\s*(?:-|–|to)?\s*(?:₹|\$|€|£)?\s?[\d,.]*\s?(?:lpa|k|m|lakh|crore)?",
        jd, re.IGNORECASE)), "")

    red_flags = []
    if not salary:
        red_flags.append("No salary range posted — ask early so neither side wastes a loop.")
    if not years:
        red_flags.append("No years-of-experience stated — the bar is set in interviews, not on paper.")
    if not degree:
        red_flags.append("No degree requirement stated — lead with proof, not pedigree.")

    return {
        "must_haves": must[:12],
        "nice_to_haves": nice[:8],
        "context": other[:8],
        "logistics": {"years": years, "degree": degree, "work_mode": work_mode, "salary_hint": salary},
        "red_flags": red_flags,
    }

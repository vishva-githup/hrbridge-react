"""Resume intake: PDF and Word files (plus pasted text) become structured data.

Parsing is heuristic on purpose. Real resumes vary wildly, so the parser
looks for section headers, contact patterns and bullet lines, and always
keeps the raw text around — the ATS scorer falls back to it whenever a
section is missing, instead of scoring zero for a parse miss.
"""
from __future__ import annotations

import re

from app.models import (
    EducationItem,
    ExperienceItem,
    ProfileLink,
    ProjectItem,
    PublicationItem,
    Resume,
)

EMAIL_RE = re.compile(r"[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}")
PHONE_RE = re.compile(r"(\+?\d[\d\s\-().]{7,}\d)")
LINKEDIN_RE = re.compile(r"(linkedin\.com/\S+)", re.IGNORECASE)

# Career and social profiles, in priority order. The first path
# segment after the domain is the handle ("github.com/asha-dev" → "asha-dev",
# "instagram.com/asha" → "asha").
KNOWN_PROFILE_DOMAINS = (
    ("github.com", "GitHub"),
    ("leetcode.com", "LeetCode"),
    ("hackerrank.com", "HackerRank"),
    ("codechef.com", "CodeChef"),
    ("codeforces.com", "Codeforces"),
    ("kaggle.com", "Kaggle"),
    ("stackoverflow.com", "Stack Overflow"),
    ("gitlab.com", "GitLab"),
    ("dribbble.com", "Dribbble"),
    ("behance.net", "Behance"),
    ("youtube.com", "YouTube"),
    ("instagram.com", "Instagram"),
    ("facebook.com", "Facebook"),
    ("tiktok.com", "TikTok"),
    ("x.com", "X"),
)

PROFILE_DOMAINS = {domain for domain, _ in KNOWN_PROFILE_DOMAINS}

SECTION_HEADERS = {
    "summary": ["summary", "profile", "objective", "about me", "about",
                "professional summary", "career summary", "profile summary",
                "executive summary", "career profile"],
    "experience": ["experience", "work experience", "employment", "work history",
                   "professional experience", "corporate experience", "career responsibilities",
                   "career history", "responsibilities", "work"],
    "education": ["education", "academic", "academic chronicle", "academics",
                  "academic background", "qualification"],
    "skills": ["skills", "technical skills", "core skills", "key skills", "competencies",
               "core competencies", "tech stack", "strengths", "strengths & skills",
               "key strengths", "areas of expertise", "expertise"],
    "projects": ["projects", "personal projects", "selected projects"],
    "publications": ["publications", "papers", "research", "selected publications"],
    "awards": ["awards", "honors", "honours", "achievements", "recognition",
               "awards and accolades", "awards & accolades", "accolades"],
    "languages": ["languages", "languages known", "linguistic"],
    "certifications": ["certifications", "certification", "licenses", "licences"],
    "courses": ["courses", "coursework", "training", "training & courses", "online courses"],
}

BULLET_RE = re.compile(r"^\s*[•\-\*\u2013\u2014o]\s+(.*)$")

# Headers whose content has no model field (hobbies, references,
# declarations, personal attributes): consume the header so it never
# becomes a title, bullet or degree — the words stay in raw_text for scoring.
_DROP_HEADERS = (
    "personal attributes", "interests", "hobbies", "references",
    "declaration", "declaration & signature",
)

_JOBISH = r"\b(manager|engineer|lead|assistant|specialist|executive|director|analyst|consultant|developer|designer|intern|officer|associate|architect)\b"
# Corporate markers WITHOUT "group": "Larsen & Toubro Group" is an award
# venue, not an employer — keeping "group" here would adopt award lines.
_COMPANY_MARKERS = (
    r"\b(pvt|private|ltd|limited|inc|llc|solutions|industries|services|technologies|systems|consulting|construction|corporation|company|enterprises|labs)\b"
)
_LABEL_RE = re.compile(r"^[A-Z][\w &/\-()]{2,60}:\s+\S")
_DATE_ONLY_RE = re.compile(
    r"^(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+)?((?:19|20)\d{2})\s*(?:[-–—]|to)\s*(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+)?((?:19|20)\d{2}|present|current|now)$",
    re.IGNORECASE,
)
_YEAR_ONLY_RE = re.compile(r"^(?:(?:19|20)\d{2})$")
_AWARDISH_RE = re.compile(
    r"award|achiev|quarterfinal|champion|excell|top \d|winner|finalist|\bbest\b|honou?r",
    re.IGNORECASE,
)
_CERT_MARKERS_RE = re.compile(
    r"certif|coach|licen[sc]e|posh|\blaw\b|aon\b|\bicf\b|msme|cpa\b|cfa\b|frm\b|pmp\b|six sigma|itil|aws\b|azure|diploma|degree|scrum|safe\b",
    re.IGNORECASE,
)
_DEGREE_RE = re.compile(
    r"\b(b\.?tech|b\.?e\b|m\.?tech|mba|b\.?com|m\.?com|ph\.?d|bachelor|master'?s|b\.?sc|m\.?sc|bca|mca|diploma|hsc|sslc|class\s*(xii|x\b))[\s.(]|university|college|institute\b",
    re.IGNORECASE,
)
_ACTION_VERBS = {
    "led", "built", "designed", "developed", "launched", "drove", "owned",
    "created", "implemented", "improved", "increased", "reduced", "grew",
    "delivered", "shipped", "architected", "managed", "mentored", "scaled",
    "automated", "migrated", "founded", "negotiated", "closed", "spearheaded",
    "initiated", "established", "transformed", "optimized", "streamlined",
    "boosted", "generated", "achieved", "exceeded", "pioneered", "orchestrated",
    "ran", "wrote", "fixed", "cut", "grew", "saved", "traced", "sized",
}

# Any 4-digit year: a line carrying one is treated as a complete entry, so
# joining never fuses two dated entries into one.
_YEAR_RE = re.compile(r"\b(?:19|20)\d{2}\b")

# A previous line ending with one of these words is mid-phrase ("(ACC) from
# the" + "International Coach", "Excellence in" + "Learning & Development").
_INCOMPLETE_ENDINGS = frozenset({
    "the", "a", "an", "of", "and", "&", "from", "in", "to", "for",
    "with", "on", "at", "by", "or", "de", "van", "der", "e",
})

# University words mark education lines (never employers); corporate acronyms
# (TCS, IBM) mark employer lines that carry no Ltd/Pvt-style suffix.
_UNIVERSITY_RE = re.compile(r"\b(university|college|institute|school|academy|cbse|icse|board)\b", re.IGNORECASE)
_ACRONYM_RE = re.compile(r"\b[A-Z]{2,}\b")
# A degree abbreviation starts an education entry (as opposed to a bare
# university/city line, which continues the entry above it).
_DEGREE_HEAD_RE = re.compile(
    r"\b(b\.?tech|b\.?e\b|m\.?tech|mba|b\.?com|m\.?com|ph\.?d|bachelor|master'?s|b\.?sc|m\.?sc|bca|mca|diploma|hsc|sslc)\b",
    re.IGNORECASE,
)


def _header_lookup() -> dict[str, str]:
    lookup: dict[str, str] = {}
    for key, aliases in SECTION_HEADERS.items():
        for alias in aliases:
            lookup.setdefault(alias, key)
    return lookup


def _looks_titleish(clean: str) -> bool:
    return bool(
        len(clean) < 70
        and clean[:1].isupper()
        and re.search(_JOBISH, clean, re.IGNORECASE)
    )


def _looks_companyish(clean: str) -> bool:
    return bool(len(clean) < 90 and "," in clean and re.search(_COMPANY_MARKERS, clean, re.IGNORECASE))


def _is_header_line(clean: str, header_lookup: dict[str, str]) -> bool:
    return clean.strip().lower().rstrip(":") in header_lookup and len(clean.strip()) < 40


def _join_bucket_lines(lines: list[str], header_lookup: dict[str, str]) -> list[str]:
    """Glue wrapped lines back together.

    Two-column PDFs wrap mid-sentence, so a line starting lowercase, with a
    digit (a continuation like "800+ employees, ..."), or with "(" continues
    the previous line; so does a line whose predecessor ends with "&" or a
    dangling word ("the", "of", "in", ...). Short fragments also glue when
    the result stays short: single-word tails ("Strategic Human Capital" +
    "Management"), abbreviation tails ("International Coach" +
    "Federation (ICF)"), lone-word heads ("Quarterfinalist" +
    "World Championship"), and location/year tails ("...Toubro" +
    "Group, Mumbai, 2020").

    Never glues headers, titles, companies, date ranges, lone years, label
    heads, bullets, or contact lines — those start something new. A previous
    line carrying a 4-digit year is treated as complete, so separate dated
    entries never fuse.
    """
    out: list[str] = []
    for line in lines:
        clean = line.strip()
        if out and clean:
            prev = out[-1].strip()
            prev_rstripped = prev.rstrip()
            prev_words = prev_rstripped.split()
            prev_last = prev_words[-1].lower().rstrip(",.:") if prev_words else ""
            clean_words = clean.split()
            contacty = bool(EMAIL_RE.search(clean) or PHONE_RE.search(clean) or "http" in clean.lower()
                            or EMAIL_RE.search(prev) or PHONE_RE.search(prev))
            structural_next = bool(
                _is_header_line(clean, header_lookup)
                or _DATE_ONLY_RE.match(clean)
                or _YEAR_ONLY_RE.match(clean)
                or _LABEL_RE.match(clean)
                or BULLET_RE.match(line)
                or _looks_titleish(clean)
                or _looks_companyish(clean)
            )
            structural_prev = bool(
                _is_header_line(prev, header_lookup)
                or _looks_titleish(prev)
                or _DATE_ONLY_RE.match(prev)
                or BULLET_RE.match(out[-1])
            )
            # A line ending mid-phrase ("...from the", "...Ending &") is a
            # fragment's head, not a complete entry — continuations fuse.
            prev_incomplete = bool(
                prev_rstripped.endswith("&")
                or prev_last in _INCOMPLETE_ENDINGS
                or prev_rstripped.endswith("(")
            )
            glue = False
            if (
                not contacty
                and not structural_next
                and _looks_titleish(prev)
                and not bool(_YEAR_RE.search(prev))
                and (
                    clean.startswith("(")
                    or ("(" in clean and len(clean) <= 35 and len(clean_words) <= 3)
                )
            ):
                # Abbreviation tail on a title-like fragment ("Associate
                # Certified Coach" + "(ACC) from the ...", "... International
                # Coach" + "Federation (ICF)"): the title line is a
                # fragment's head, not a complete entry.
                glue = True
            elif not contacty and not structural_next and (
                not structural_prev or (prev_incomplete and not bool(_YEAR_RE.search(prev)))
            ):
                prev_has_year = bool(_YEAR_RE.search(prev))
                first = clean[0]
                if _LABEL_RE.match(prev) and not prev_rstripped.endswith((".", "!", "?", ":")):
                    # Inside a "Label: ..." paragraph: absorb continuations
                    # (even capitalized ones like "Index by 43% ...") until
                    # terminal punctuation ends the paragraph.
                    glue = True
                elif (first.islower() or first.isdigit() or first == "(") and not prev_has_year:
                    glue = True
                elif (prev_rstripped.endswith("&") or prev_last in _INCOMPLETE_ENDINGS) and not prev_has_year:
                    glue = True
                elif (
                    not prev_has_year
                    and not prev_rstripped.endswith((")", ".", "!", "?", ":"))
                    and ":" not in clean
                    and len(prev) <= 60
                    and len(clean) <= 35
                    and (
                        (len(clean_words) == 1)  # single-word tail/head
                        or (len(prev_words) == 1)  # lone-word head
                        or ("(" in clean and len(clean_words) <= 3)  # abbreviation tail
                        or (_YEAR_RE.search(clean) and len(prev) <= 50)  # location/year tail
                    )
                ):
                    glue = True
            if glue:
                out[-1] = prev_rstripped + " " + clean
                continue
        out.append(line)
    return out


def _looks_company_adopt(clean: str) -> bool:
    """Employer line for orphan-job adoption: comma plus a corporate suffix
    or an all-caps acronym (TCS, IBM) that carries no suffix. Lines with a
    year, award words, or a label colon are entries of their own kind."""
    if len(clean) >= 90 or "," not in clean or ":" in clean:
        return False
    if _YEAR_RE.search(clean) or _AWARDISH_RE.search(clean):
        return False
    if _CERT_MARKERS_RE.search(clean):
        return False
    if re.search(_COMPANY_MARKERS, clean, re.IGNORECASE):
        return True
    return bool(_ACRONYM_RE.search(clean))


def _adopt_orphan_jobs(sections: dict[str, list[str]]) -> list[dict]:
    """Reassemble jobs whose headers landed outside the experience bucket.

    Column-interleaved extraction strands title/company/date lines in other
    buckets (awards holds the recent roles, education the earlier ones here).
    When one bucket holds equal numbers of title-like, company-like and
    date-range lines, they zip into jobs in stream order and are removed
    from that bucket. Unequal counts mean ambiguity — adopt nothing,
    preserving today's behavior exactly.
    Returns [{"title": ..., "company": ..., "dates": ..., "bucket": ...}].
    """
    adopted: list[dict] = []
    for key, lines in sections.items():
        if key in ("experience", "__preamble__"):
            continue
        titles = [ln.strip() for ln in lines
                  if ln.strip() and _looks_titleish(ln.strip())
                  and ":" not in ln
                  and not _AWARDISH_RE.search(ln.strip())]
        companies = [ln.strip() for ln in lines
                     if ln.strip() and _looks_company_adopt(ln.strip())]
        dates = [ln.strip() for ln in lines
                 if ln.strip() and _DATE_ONLY_RE.match(ln.strip()) and len(ln.strip()) < 50]
        if not titles or not (len(titles) == len(companies) == len(dates)):
            continue
        for title, company, dates_ in zip(titles, companies, dates):
            adopted.append({"title": title, "company": company, "dates": dates_, "bucket": key})
        remove = set(titles) | set(companies) | set(dates)
        sections[key] = [ln for ln in lines if ln.strip() not in remove]
    return adopted


def _rescue_drop_bucket(sections: dict[str, list[str]]) -> None:
    """Pull real content out of the hobby/reference drop bucket.

    Column interleave can strand an award ("Top 50 HR Leaders by Xobin,
    2025"), a degree, or a cert after a drop header. Those move to their
    own buckets; hobby and reference lines stay dropped (their words remain
    in raw_text for scoring).
    """
    drop = sections.get("__drop__", [])
    if not drop:
        return
    keep: list[str] = []
    for line in drop:
        clean = line.strip()
        if not clean:
            continue
        if _AWARDISH_RE.search(clean):
            sections.setdefault("awards", []).append(line)
        elif _DEGREE_RE.search(clean) or _UNIVERSITY_RE.search(clean):
            sections.setdefault("education", []).append(line)
        elif _CERT_MARKERS_RE.search(clean):
            sections.setdefault("certifications", []).append(line)
        elif _YEAR_ONLY_RE.match(clean) or _YEAR_RE.search(clean):
            # A bare year (or year-bearing fragment) stranded after a drop
            # header almost always belongs to the adjacent degree block;
            # award years travel attached to their award line.
            sections.setdefault("education", []).append(line)
        else:
            keep.append(line)
    sections["__drop__"] = keep


def normalize_spaced_lines(text: str) -> str:
    """Collapse letter-spaced extraction ("S E L V A R A J A N   J   A").

    Designer PDFs often render with per-character spacing, so pypdf hands
    us single letters separated by single spaces and real word gaps as
    multi-spaces. A line is de-spaced only when most of its tokens are
    single characters — normal prose ("Led end-to-end ...") never qualifies,
    so honest text passes through byte-identical.
    """
    out: list[str] = []
    for line in text.splitlines():
        tokens = line.split()
        if len(tokens) >= 4 and sum(1 for t in tokens if len(t) == 1) / len(tokens) > 0.6:
            line = re.sub(r"(?<! ) (?! )", "", line)
            line = re.sub(r" {2,}", " ", line)
        out.append(line)
    return "\n".join(out)


def extract_text_pdf(data: bytes) -> str:
    from io import BytesIO

    from pypdf import PdfReader

    reader = PdfReader(BytesIO(data))
    return "\n".join((page.extract_text() or "") for page in reader.pages)


def pdf_diagnostics(data: bytes) -> dict:
    """Why a PDF may not parse: page count, words per page, image-only pages.

    Never raises — a file we cannot even open is itself the diagnosis.
    Image detection is heuristic (embedded image XObjects with no text
    layer); the message says "looks like", never a certainty.
    """
    from io import BytesIO

    try:
        from pypdf import PdfReader

        reader = PdfReader(BytesIO(data))
        pages = len(reader.pages)
    except Exception:  # noqa: BLE001 - unreadable file is the diagnosis
        return {"pages": 0, "total_words": 0, "words_per_page": [], "image_pages": 0, "readable": False}
    words_per_page: list[int] = []
    image_pages = 0
    for page in reader.pages:
        try:
            text = page.extract_text() or ""
        except Exception:  # noqa: BLE001 - one bad page must not kill the diagnosis
            text = ""
        words = len(text.split())
        words_per_page.append(words)
        if words < 10:
            try:
                if len(page.images) > 0:
                    image_pages += 1
            except Exception:  # noqa: BLE001 - image listing is best-effort
                pass
    total = sum(words_per_page)
    return {
        "pages": pages,
        "total_words": total,
        "words_per_page": words_per_page,
        "image_pages": image_pages,
        "readable": total >= 30,
    }


def extract_text_docx(data: bytes) -> str:
    from io import BytesIO

    from docx import Document

    doc = Document(BytesIO(data))
    parts = [p.text for p in doc.paragraphs]
    for table in doc.tables:
        for row in table.rows:
            parts.append(" | ".join(cell.text for cell in row.cells))
    return "\n".join(parts)


# Path prefixes that are not handles ("leetcode.com/u/asha" → "asha").
_PROFILE_PREFIXES = {
    "u", "user", "users", "in", "company", "profile", "profiles",
    "c", "channel", "contest", "contests", "problems", "jobs", "talent", "hire",
}


def _find_profiles(blob: str) -> list[ProfileLink]:
    """Pull career and social profiles out of a header blob.

    Matches github.com/asha-dev, leetcode.com/u/asha-dev and friends.
    One profile per network — the first mention wins.
    """
    found: list[ProfileLink] = []
    seen: set[str] = set()
    for domain, network in KNOWN_PROFILE_DOMAINS:
        if network in seen:
            continue
        m = re.search(re.escape(domain) + r"/([^\s),\]\"']+)", blob, re.IGNORECASE)
        if not m:
            continue
        raw_path = m.group(1).strip("/").rstrip(").,")
        segments = [seg.lstrip("@~") for seg in raw_path.split("/") if seg]
        handle = ""
        if segments:
            handle = segments[1] if segments[0].lower() in _PROFILE_PREFIXES and len(segments) > 1 else segments[0]
        # Skip site roots ("github.com/" with nothing after) and junk.
        if not handle or len(handle) > 60 or "." in handle:
            continue
        seen.add(network)
        full = m.group(0).rstrip(").,")
        url = full if full.startswith("http") else "https://" + full
        found.append(ProfileLink(network=network, handle=handle, url=url))
    return found


def _find_contact(lines: list[str]) -> tuple[str, str, str, str, str, str, list[ProfileLink]]:
    name, email, phone, location = "", "", "", ""
    linkedin, website = "", ""
    # Designer layouts (photo rails, pill badges, two columns) scramble the
    # extraction order, so contact can land pages away from the top. Email
    # and phone patterns are globally unique — search everything, not a
    # 12-line window, or real resumes get rejected as non-resumes.
    blob = "\n".join(lines[:12])
    full_blob = "\n".join(lines)
    m = EMAIL_RE.search(full_blob)
    if m:
        email = m.group(0)
    # Year pills ("2021 2023 2024") look phone-shaped — skip runs made only
    # of 4-digit groups, and prefer the first remaining candidate.
    for m in PHONE_RE.finditer(full_blob):
        candidate = re.sub(r"\s+", " ", m.group(0)).strip()
        digits = re.sub(r"\D", "", candidate)
        if re.fullmatch(r"(?:\d{4}\s*)+", candidate) and len(digits) % 4 == 0:
            continue
        phone = candidate
        break
    m = LINKEDIN_RE.search(blob)
    if m:
        linkedin = m.group(1).rstrip(").,")
    profiles = _find_profiles(blob)
    profile_urls = {p.url.lower() for p in profiles}
    # Any other personal link in the header block: portfolio sites,
    # Medium, personal domains. Known proof profiles are skipped here —
    # they already live in `profiles`. The first one wins; the rest
    # live in the raw text the scorer still reads.
    for m in re.finditer(
        r"(https?://[^\s),]+|(?:www\.)?[a-zA-Z0-9-]+(?:\.[a-zA-Z0-9-]+)*\.(?:com|dev|io|me|in|design|studio|art|co|app|page)(?:/\S*)?)",
        blob,
    ):
        candidate = m.group(1).rstrip(").,")
        low = candidate.lower()
        if "linkedin" in low or "@" in candidate:
            continue
        full = candidate if candidate.startswith("http") else "https://" + candidate
        if full.lower() in profile_urls or any(d in low for d in PROFILE_DOMAINS):
            continue
        personal_tld = low.endswith((".dev", ".io", ".me", ".design", ".studio", ".art"))
        known = any(
            k in low
            for k in (
                "behance", "dribbble", "medium.com", "notion.site",
                "portfolio", "wix", "wordpress", "vercel.app", "netlify.app",
                "github.io", "my-portfolio",
            )
        )
        explicit = candidate.startswith("http") or low.startswith("www.")
        has_path = "/" in candidate.split("://")[-1]
        # Bare gmail.com-style domains are email providers, not portfolios.
        if known or personal_tld or explicit or has_path:
            website = full
            break
    for line in lines[:6]:
        clean = line.strip()
        if not clean or "@" in clean or PHONE_RE.search(clean) or "linkedin" in clean.lower():
            continue
        if len(clean.split()) <= 5 and len(clean) < 60 and not re.search(r"\d{4}", clean):
            name = clean
            break
    # Location: a "City, State/Country" looking line. Contact lines often
    # join several parts with middots, so check each segment. Searched
    # across the whole extraction (designer layouts scatter contact), but
    # company lines ("L&T Construction, Chennai") are excluded — a workplace
    # is not a hometown.
    _corp_re = re.compile(
        r"\b(pvt|private|ltd|limited|inc|llc|solutions|industries|services|technologies|systems|group|consulting|construction)\b",
        re.IGNORECASE,
    )
    for line in lines:
        for segment in re.split(r"[·|]", line):
            clean = segment.strip()
            if (
                re.match(r"^[A-Z][A-Za-z .()-]+,\s*[A-Z][A-Za-z .()-]+$", clean)
                and "@" not in clean
                and not PHONE_RE.search(clean)
                and not _corp_re.search(clean)
                and clean != name
            ):
                return name, email, phone, clean, linkedin, website, profiles
    return name, email, phone, location, linkedin, website, profiles


def _split_sections(lines: list[str]) -> dict[str, list[str]]:
    sections: dict[str, list[str]] = {}
    current: str | None = None
    buf: list[str] = []
    preamble: list[str] = []
    header_lookup = _header_lookup()

    def flush() -> None:
        if current is not None:
            sections.setdefault(current, []).extend(buf)

    for line in lines:
        clean = line.strip().lower().rstrip(":")
        if clean in _DROP_HEADERS and len(line.strip()) < 40:
            # A hobby/reference/declaration block: consume the header and
            # drop its lines — they have no model field. Words stay in
            # raw_text for keyword scoring.
            flush()
            current = "__drop__"
            buf = []
            continue
        key = header_lookup.get(clean)
        if key is not None and len(line.strip()) < 40:
            flush()
            current = key
            buf = []
        elif current is None:
            # Lines before the first header (profile paragraphs in designer
            # layouts): kept as preamble, the summary fallback.
            preamble.append(line)
        else:
            buf.append(line)
    flush()
    if preamble:
        sections["__preamble__"] = preamble
    return sections


def _bullets(lines: list[str]) -> list[str]:
    out: list[str] = []
    for line in lines:
        m = BULLET_RE.match(line)
        if m:
            out.append(m.group(1).strip())
        elif line.strip() and len(line.strip()) > 40:
            out.append(line.strip())
    return out


def _parse_experience(lines: list[str]) -> list[ExperienceItem]:
    items: list[ExperienceItem] = []
    current = ExperienceItem()
    date_re = re.compile(r"((?:19|20)\d{2}).{0,12}((?:19|20)\d{2}|present|current|now)", re.IGNORECASE)
    # A line that is ONLY a date range ("2024 – Present", "Apr 2019 - May 2021"):
    # designer resumes set dates as standalone pills/badges.
    date_only_re = re.compile(
        r"^(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+)?((?:19|20)\d{2})\s*(?:[-–—]|to)\s*(?:(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\s+)?((?:19|20)\d{2}|present|current|now)$",
        re.IGNORECASE,
    )
    # A line that is only a company ("Illumine Industries Private Limited,
    # Chennai"): corporate suffix or city comma, no date, short.
    company_only_re = re.compile(
        r"\b(pvt|private|ltd|limited|inc|llc|solutions|industries|services|technologies|systems|group|consulting|construction)\b",
        re.IGNORECASE,
    )
    for line in lines:
        clean = line.strip()
        if not clean:
            continue
        m = BULLET_RE.match(line)
        if m:
            if not current.title and items:
                items[-1].bullets.append(m.group(1).strip())
            else:
                current.bullets.append(m.group(1).strip())
            continue
        dm = date_only_re.match(clean)
        if dm and len(clean) < 50:
            if current.title and not current.dates and not current.bullets:
                current.dates = clean
            elif current.title and not current.dates and current.bullets and re.search(
                r"\b(present|current|now)\b", clean, re.IGNORECASE,
            ):
                # Open-ended range continues the current job.
                current.dates = clean
            else:
                # A closed range after completed content starts the next job,
                # so following title/company lines attach to a fresh item
                # instead of being dropped as orphans.
                if current.title or current.bullets:
                    items.append(current)
                current = ExperienceItem(dates=clean)
            continue
        # "Label: accomplishment ..." paragraphs (designer resumes use bold
        # lead-ins instead of bullets) are evidence, never titles — even
        # when short enough to look like one.
        label_m = re.match(r"^[A-Z][\w &/\-()]{2,60}:\s+\S", clean)
        if label_m:
            current.bullets.append(clean)
            continue
        dm = date_re.search(clean)
        if dm and len(clean) < 90:
            if current.title or current.bullets:
                items.append(current)
                current = ExperienceItem()
            # "Title at Company" or "Title — Company"
            parts = re.split(r"\s+(?:at|—|–|-|,|\|)\s+", clean, maxsplit=1)
            current.title = parts[0].strip(" -–—|,")
            if len(parts) > 1:
                current.company = re.sub(date_re, "", parts[1]).strip(" -–—|,()")
            current.dates = dm.group(0)
        elif (
            len(clean) < 90
            and current.title
            and not current.company
            and not current.bullets
            and ("," in clean or company_only_re.search(clean))
        ):
            current.company = clean.strip(" -–—|,()")
        elif (
            len(clean) < 90
            and not current.title
            and not current.bullets
            and clean[:1].isupper()
            # Wrapped sentence fragments pose as titles ("Diversity, Equity,
            # Inclusion & Belonging" split before its colon): a comma without
            # a job word or company marker is a fragment, not a title.
            and not ("," in clean and not re.search(
                r"\b(manager|engineer|lead|assistant|specialist|executive|director|analyst|consultant|developer|designer|intern|officer|associate|architect)\b"
                r"|(pvt|private|ltd|limited|inc|llc|solutions|industries|services|technologies|systems|group|consulting|construction)\b",
                clean, re.IGNORECASE,
            ))
            # Years, percentages and headcounts belong in bullets, not titles.
            and (not re.search(r"\d", clean) or re.search(
                r"\b(manager|engineer|lead|assistant|specialist|executive|director|analyst|consultant|developer|designer|intern|officer|associate|architect)\b|,",
                clean, re.IGNORECASE,
            ))
        ):
            parts = re.split(r"\s+(?:at|—|–|,|\|)\s+", clean, maxsplit=1)
            current.title = parts[0].strip()
            if len(parts) > 1:
                current.company = parts[1].strip()
        elif len(clean) > 40:
            current.bullets.append(clean)
    if current.title or current.bullets:
        items.append(current)
    return items


def _strip_awards_contact(bucket: list[str], name: str, location: str) -> list[str]:
    """Drop contact scatter from an awards bucket: a side column's email,
    phone, location and name echo land here in interleaved layouts."""
    name_tokens = set(name.lower().split()) if name else set()
    out: list[str] = []
    for line in bucket:
        clean = line.strip()
        if not clean:
            continue
        if "@" in clean or PHONE_RE.search(clean):
            continue
        if location and clean == location:
            continue
        if name_tokens and len(clean) < 40 and len(set(clean.lower().split()) & name_tokens) >= 2:
            continue
        out.append(line)
    return out


def _move_label_paragraphs(sections: dict[str, list[str]]) -> None:
    """Accomplishment paragraphs ("Label: evidence ...") stranded in the
    awards bucket by column interleave belong to experience."""
    awards = sections.get("awards", [])
    if not awards:
        return
    rescued = [ln for ln in awards if _LABEL_RE.match(ln.strip())]
    if not rescued:
        return
    sections["awards"] = [ln for ln in awards if ln not in rescued]
    sections.setdefault("experience", []).extend(rescued)


def _move_degree_lines(sections: dict[str, list[str]]) -> None:
    """Degree lines stranded in the experience bucket move to education."""
    exp = sections.get("experience", [])
    if not exp:
        return
    degree = [ln for ln in exp
              if len(ln.strip()) < 90
              and not _LABEL_RE.match(ln.strip())
              and not BULLET_RE.match(ln)
              and (_DEGREE_HEAD_RE.search(ln.strip()) or _UNIVERSITY_RE.search(ln.strip()))]
    if not degree:
        return
    sections["experience"] = [ln for ln in exp if ln not in degree]
    sections.setdefault("education", []).extend(degree)


def _preamble_summary(preamble: list[str], name: str, location: str) -> str:
    """Profile paragraphs sitting before the first header (designer layouts
    put the summary above any header) become the summary."""
    bits: list[str] = []
    for line in preamble:
        clean = line.strip(" -•*")
        if not clean:
            continue
        if EMAIL_RE.search(clean) or PHONE_RE.search(clean):
            continue
        if "http" in clean.lower() or "linkedin" in clean.lower():
            continue
        if location and clean == location:
            continue
        if name and clean.lower() == name.lower():
            continue
        bits.append(clean)
    if not bits:
        return ""
    # A tagline that repeats inside the paragraph ("Strategic Human Capital
    # Leader" + "A Strategic Human Capital Leader with ...") is the
    # headline, not a sentence — drop the duplicate.
    if len(bits) > 1 and bits[0].lower() in " ".join(bits[1:]).lower():
        bits = bits[1:]
    return " ".join(bits).strip()


def _group_education(lines: list[str]) -> list[EducationItem]:
    """Group degree lines: a degree abbreviation starts an entry, a bare
    university/city line or graduation year continues the entry above.
    Anything that is neither (a stranded job line adoption declined) is
    dropped — mislabeling a job as a degree is worse than omitting it."""
    items: list[EducationItem] = []
    current = ""
    for line in lines:
        clean = line.strip()
        if not clean:
            continue
        if _YEAR_ONLY_RE.match(clean):
            if current:
                current = (current + " " + clean).strip()
            continue
        if _DEGREE_HEAD_RE.search(clean):
            if current:
                items.append(EducationItem(degree=current))
            current = clean
        elif _UNIVERSITY_RE.search(clean):
            current = ((current + " " + clean).strip() if current else clean)
        elif current and len(clean) < 90:
            current = (current + " " + clean).strip()
    if current:
        items.append(EducationItem(degree=current))
    return items


def parse_resume_text(text: str) -> Resume:
    """Turn raw resume text into a structured Resume."""
    lines = [line for line in normalize_spaced_lines(text).splitlines()]
    non_empty = [line for line in lines if line.strip()]
    name, email, phone, location, linkedin, website, profiles = _find_contact(non_empty)
    sections = _split_sections(lines)
    header_lookup = _header_lookup()

    # Reassemble wrapped lines first: two-column PDFs split sentences
    # across lines, and column interleave strands content across buckets.
    # Awards, degrees and certs stranded after a hobby header belong to
    # their own buckets, and contact scatter never counts as an award —
    # both are sorted before joining so fragments fuse with the right
    # neighbors instead of with a name echo.
    if sections.get("__drop__"):
        sections["__drop__"] = _join_bucket_lines(sections["__drop__"], header_lookup)
    _rescue_drop_bucket(sections)
    if sections.get("awards"):
        sections["awards"] = _strip_awards_contact(sections["awards"], name, location)
    for key in ("experience", "awards", "certifications", "skills"):
        if sections.get(key):
            sections[key] = _join_bucket_lines(sections[key], header_lookup)

    # Degree and accomplishment lines stranded elsewhere move to their
    # buckets now that wraps are whole again.
    _move_label_paragraphs(sections)
    _move_degree_lines(sections)

    # Jobs whose headers landed outside the experience bucket (recent
    # roles in awards, earlier ones in education here) zip back together
    # in stream order — most recent first.
    adopted = _adopt_orphan_jobs(sections)
    experience = [
        ExperienceItem(
            title=job["title"].strip(" -–—|,"),
            company=job["company"].strip(" -–—|,()"),
            dates=job["dates"],
        )
        for job in adopted
    ]
    experience.extend(_parse_experience(sections.get("experience", [])))

    summary = " ".join(sections.get("summary", [])).strip()
    if not summary:
        summary = _preamble_summary(sections.get("__preamble__", []), name, location)
    skills: list[str] = []
    for line in sections.get("skills", []):
        for part in re.split(r"[,•|\n]", line):
            part = part.strip(" -•*")
            if 1 < len(part) < 45 and not part.lower().startswith("http"):
                skills.append(part)
    # Certifications bucket doubles as the skills list in header-less
    # layouts: cert-marked lines stay certs, the rest are skills.
    certifications: list[str] = []
    for line in sections.get("certifications", []):
        part = line.strip(" -•*")
        if not (1 < len(part) < 80):
            continue
        if _YEAR_ONLY_RE.match(part):
            continue
        if _CERT_MARKERS_RE.search(part):
            certifications.append(part)
        else:
            skills.append(part)
    certifications = list(dict.fromkeys(certifications))[:20]
    # De-dupe, keep order.
    seen: set[str] = set()
    skills = [s for s in skills if not (s.lower() in seen or seen.add(s.lower()))]

    education = _group_education(sections.get("education", []))

    projects: list[ProjectItem] = []
    for line in sections.get("projects", []):
        clean = line.strip()
        if not clean:
            continue
        m = re.match(r"^(.*?)\s*[—–\-:|]\s*(.+)$", clean)
        if m and len(m.group(1)) < 60:
            projects.append(ProjectItem(name=m.group(1).strip(), detail=m.group(2).strip()))
        elif projects and len(clean) > 40:
            projects[-1].detail = (projects[-1].detail + " " + clean).strip()
        elif clean:
            projects.append(ProjectItem(name=clean))

    courses: list[str] = []
    for line in sections.get("courses", []):
        for part in re.split(r"[,•|\n]", line):
            part = part.strip(" -•*")
            if 1 < len(part) < 80:
                courses.append(part)
    courses = list(dict.fromkeys(courses))[:20]

    projects_pub: list[PublicationItem] = []
    for line in sections.get("publications", []):
        clean = line.strip(" -•*")
        if not clean:
            continue
        m = re.match(r"^(.*?)[,.]?\s+(?:\.|-|—|–|:)\s*(.+)$", clean)
        if m and 3 < len(m.group(1)) < 120:
            title, rest = m.group(1).strip(), m.group(2).strip()
            year_m = re.search(r"\b(19|20)\d{2}\b", rest)
            projects_pub.append(PublicationItem(
                title=title,
                venue=re.sub(r"\b(19|20)\d{2}\b", "", rest).strip(" ,.-"),
                year=year_m.group(0) if year_m else "",
            ))
        elif clean:
            projects_pub.append(PublicationItem(title=clean[:200]))

    awards: list[str] = []
    for key in ("awards",):
        for line in sections.get(key, []):
            part = line.strip(" -•*")
            if 1 < len(part) < 120:
                awards.append(part)
    awards = list(dict.fromkeys(awards))[:15]

    languages: list[str] = []
    for line in sections.get("languages", []):
        for part in re.split(r"[,•|/\n]", line):
            part = part.strip(" -•*")
            part = re.sub(r"\s*\(.*?\)\s*", "", part).strip()
            if 1 < len(part) < 30 and not any(ch.isdigit() for ch in part):
                languages.append(part)
    languages = list(dict.fromkeys(languages))[:10]

    scholar = ""
    orcid = ""
    blob_links = " ".join(lines[:15])
    m = re.search(r"scholar\.google[^\s),]*", blob_links, re.IGNORECASE)
    if m:
        scholar = ("https://" + m.group(0)) if not m.group(0).startswith("http") else m.group(0)
        scholar = scholar.rstrip(").,")
    m = re.search(r"orcid\.org[^\s),]*", blob_links, re.IGNORECASE)
    if m:
        orcid = ("https://" + m.group(0)) if not m.group(0).startswith("http") else m.group(0)
        orcid = orcid.rstrip(").,")

    sections_found = [
        key for key, value in sections.items()
        if not key.startswith("__") and any(line.strip() for line in value)
    ]
    # Buckets can be empty while the content lives on the record (preamble
    # summary, skills rescued from a header-less list): report what's there.
    for key, present in (
        ("summary", bool(summary.strip())),
        ("skills", bool(skills)),
        ("experience", bool(experience)),
        ("education", bool(education)),
    ):
        if present and key not in sections_found:
            sections_found.append(key)
    return Resume(
        name=name,
        email=email,
        phone=phone,
        location=location,
        linkedin=linkedin,
        website=website,
        summary=summary[:2000],
        skills=skills[:80],
        experience=experience[:20],
        education=education[:10],
        projects=projects[:10],
        publications=projects_pub[:15],
        certifications=certifications,
        courses=courses,
        awards=awards,
        languages=languages,
        google_scholar=scholar,
        orcid=orcid,
        profiles=profiles,
        # Normalized, not the raw extraction: for letter-spaced PDFs the raw
        # text is single characters, which would poison the scorer fallback.
        raw_text="\n".join(lines)[:20000],
        sections_found=sections_found,
    )

"""Company interview questions, gathered from the open web, plus an answer checker.

Rules this module keeps:

* Every web question carries its source — the page title and URL it was read
  from. A page we cannot read is dropped, never paraphrased from thin air.
* When the web gives nothing (no company, blocked pages, no network), a
  role-archetype bank answers instead and says so (``origin: "pattern"``).
  The user is never shown a fake "real" question.
* The answer checker measures only the candidate's own words against the
  candidate's own resume and the pasted job post. It never invents facts,
  never writes a model answer for them, and never guesses what they did.

Search is done with plain HTTP against a public search engine; pages are
fetched politely (robots.txt honoured, one request at a time, short time
outs) and answers are cached so the same company is not re-scraped all day.
"""
from __future__ import annotations

import base64
import hashlib
import html
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request
from urllib.robotparser import RobotFileParser

from app import db as store
from app.models import Resume

BOT_UA = "HRBridgeInterviewBot/1.0 (+https://hrbridge.local/bot)"
PAGE_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36"
# The RSS flavour of the search endpoint returns plain results with the real
# target URL (no redirect to unwrap) and is not served the decoy result set
# that the HTML flavour hands to bots.
SEARCH_RSS_URL = "https://www.bing.com/search?q={query}&format=rss&count=20"
SEARCH_URL = "https://www.bing.com/search?q={query}"

CACHE_TTL_SECONDS = 7 * 24 * 3600
MAX_PAGES = 6
MAX_WEB_QUESTIONS = 14
MAX_QUESTIONS = 20
FETCH_TIMEOUT = 12
POLITE_DELAY = 0.7

# Hosts that never hold readable interview questions — skip before fetching.
_BLOCKED_HOSTS = {
    "youtube.com", "www.youtube.com", "m.youtube.com", "pinterest.com",
    "www.pinterest.com", "quora.com", "www.quora.com", "linkedin.com",
    "www.linkedin.com", "twitter.com", "x.com", "facebook.com", "instagram.com",
    "amazon.com", "www.amazon.com", "flipkart.com", "www.flipkart.com",
    "wikipedia.org", "en.wikipedia.org", "bing.com", "www.bing.com",
    # Forum threads are conversations, not question lists, and their titles
    # ("Reddit Jan 21, 2021 · ...") pollute the results.
    "reddit.com", "www.reddit.com", "old.reddit.com",
}

# Spam / SEO-farm hosts that answer every "X interview questions" query.
_SPAM_MARKERS = (
    "callbomber", "call-bomber", "smsbomber", "voice-sms", "bulk-sms", "sms-service",
    "vpn", "casino", "crypto-giveaway", "escort", "loan", "matrimony", "sex",
)

# A page must look like an interview page for this company before we trust it.
_CONTEXT_MARKERS = ("interview", "question", "preparation", "hiring", "aptitude",
                    "placement", "hr round", "fresher")

_Q_WORD = re.compile(
    r"\b(what|why|how|when|where|which|who|whose|whom|describe|explain|tell|walk|"
    r"can you|could you|would you|do you|did you|have you|are you|is there|difference|"
    r"define|give me|share|suppose|Imagine|elaborate|favorite|biggest|hardest)\b",
    re.I,
)
_NOISE = re.compile(
    r"^(cookie|cookies|sign in|log in|login|advertisement|advertise|related questions|"
    r"see also|share|home|next|previous|search|menu|subscribe|newsletter|privacy|terms|"
    r"copyright|all rights reserved|follow us|contact us|show more|show less|read more|"
    r"back to top|skip to content|accept all|reject all|settings|my account|wishlist|"
    r"cart|checkout|notifications|messages|help center|support|careers|apply now)$",
    re.I,
)
_STRIP_PREFIX = re.compile(r"^(?:q\s*\.?\s*)?\d{0,3}\s*[\.\)\:\-–]\s*", re.I)


# --------------------------------------------------------------------------
# small helpers
# --------------------------------------------------------------------------
def _http_get(url: str, timeout: int = FETCH_TIMEOUT, ua: str = PAGE_UA) -> tuple[int, str]:
    request = urllib.request.Request(url, headers={
        "User-Agent": ua,
        "Accept-Language": "en-US,en;q=0.9",
        "Accept": "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
    })
    with urllib.request.urlopen(request, timeout=timeout) as response:
        raw = response.read(900_000)
        charset = response.headers.get_content_charset() or "utf-8"
    return response.status, raw.decode(charset, "ignore")


def _decode_bing_url(url: str) -> str:
    """Bing wraps results in a redirect — unwrap it back to the real URL."""
    plain = html.unescape(url)
    match = re.search(r"[?&]u=a1([^&]+)", plain)
    if not match:
        return plain
    raw = urllib.parse.unquote(match.group(1))
    try:
        padded = raw + "=" * (-len(raw) % 4)
        return base64.urlsafe_b64decode(padded).decode("utf-8", "ignore")
    except Exception:  # noqa: BLE001 - a bad link is just skipped
        return plain


def _clean_question(text: str) -> str:
    text = html.unescape(text)
    text = text.replace("​", " ").replace("\xa0", " ")
    text = re.sub(r"\s+", " ", text).strip()
    text = _STRIP_PREFIX.sub("", text).strip()
    text = re.sub(r"^[\u2022\u25cf\u25aa\u2013\u2014\-*#]+\s*", "", text).strip()
    return text


def _is_question(text: str) -> bool:
    if not (20 <= len(text) <= 240):
        return False
    if not text.endswith("?"):
        return False
    if text.lower().count("?") > 3:
        return False
    if _NOISE.match(text):
        return False
    if not _Q_WORD.search(text):
        return False
    if re.search(r"[\u4e00-\u9fff]", text):  # non-latin noise
        return False
    if re.search(r"https?://|©|\bcookie\b", text, re.I):
        return False
    return True


def _key(text: str) -> str:
    return re.sub(r"[^a-z0-9 ]", "", text.lower())[:80]


def _robots_allowed(url: str) -> bool:
    parsed = urllib.parse.urlparse(url)
    if not parsed.scheme or not parsed.netloc:
        return False
    robots_url = f"{parsed.scheme}://{parsed.netloc}/robots.txt"
    parser = RobotFileParser()
    parser.set_url(robots_url)
    try:
        status, body = _http_get(robots_url, timeout=6, ua=BOT_UA)
        if status >= 400:
            return True  # no robots published -> nothing to obey
        parser.parse(body.splitlines())
    except Exception:  # noqa: BLE001 - unreachable robots must not break the flow
        return True
    try:
        return parser.can_fetch(BOT_UA, url) or parser.can_fetch("*", url)
    except Exception:  # noqa: BLE001
        return True


# --------------------------------------------------------------------------
# search + extraction
# --------------------------------------------------------------------------
def _is_spam(host: str, title: str, url: str) -> bool:
    haystack = f"{host} {title} {url}".lower()
    return any(marker in haystack for marker in _SPAM_MARKERS)


def _search(query: str, limit: int = 12) -> list[dict]:
    """Public web search. Returns {title, url, snippet} rows.

    The RSS flavour of the search endpoint is tried first: it returns the
    real target URL (no redirect to unwrap) and is not handed the decoy
    result set that the HTML flavour serves to bots. The HTML flavour stays
    as the fallback.
    """
    rows = _search_rss(query, limit)
    if rows:
        return rows
    return _search_html(query, limit)


def _search_rss(query: str, limit: int = 12) -> list[dict]:
    url = SEARCH_RSS_URL.format(query=urllib.parse.quote(query))
    try:
        _status, body = _http_get(url, ua=BOT_UA)
    except Exception:  # noqa: BLE001 - offline or blocked: try the HTML flavour
        return []
    results: list[dict] = []
    for item in re.findall(r"<item>(.*?)</item>", body, re.S | re.I):
        title_match = re.search(r"<title>(.*?)</title>", item, re.S | re.I)
        link_match = re.search(r"<link>(.*?)</link>", item, re.S | re.I)
        desc_match = re.search(r"<description>(.*?)</description>", item, re.S | re.I)
        if not link_match:
            continue
        href = html.unescape(link_match.group(1)).strip()
        title = html.unescape(re.sub("<[^>]+>", "", title_match.group(1))).strip() if title_match else ""
        snippet = html.unescape(re.sub("<[^>]+>", " ", desc_match.group(1))).strip() if desc_match else ""
        row = _search_row(title, href, snippet)
        if row is None:
            continue
        results.append(row)
        if len(results) >= limit:
            break
    return results


def _search_html(query: str, limit: int = 12) -> list[dict]:
    url = SEARCH_URL.format(query=urllib.parse.quote(query))
    try:
        _status, body = _http_get(url, ua=BOT_UA)
    except Exception:  # noqa: BLE001 - offline or blocked: fall back to patterns
        return []
    blocks = re.findall(r'<li class="b_algo".*?</li>', body, re.S)
    results: list[dict] = []
    for block in blocks:
        link = re.search(r'<h2>.*?<a[^>]+href="([^"]+)"[^>]*>(.*?)</a>', block, re.S)
        if not link:
            continue
        href = _decode_bing_url(link.group(1))
        title = html.unescape(re.sub("<[^>]+>", "", link.group(2))).strip()
        snippet = html.unescape(re.sub(r"\s+", " ", re.sub("<[^>]+>", " ", block))).strip()
        row = _search_row(title, href, snippet)
        if row is None:
            continue
        results.append(row)
        if len(results) >= limit:
            break
    return results


def _search_row(title: str, href: str, snippet: str) -> dict | None:
    """Validate one search hit: real URL, useful host, no spam farm."""
    parsed = urllib.parse.urlparse(href)
    if parsed.scheme not in ("http", "https"):
        return None
    host = parsed.netloc.lower()
    if any(host == bad or host.endswith("." + bad) for bad in _BLOCKED_HOSTS):
        return None
    if _is_spam(host, title, href):
        return None
    return {"title": title, "url": href, "snippet": snippet, "site": host}


def _questions_from_jsonld(body: str) -> list[str]:
    """Many question pages publish FAQPage JSON-LD — the cleanest source."""
    found: list[str] = []
    for raw in re.findall(
        r'<script[^>]+type=["\']application/ld\+json["\'][^>]*>(.*?)</script>',
        body, re.S | re.I,
    ):
        raw = raw.strip()
        try:
            data = json.loads(raw)
        except Exception:  # noqa: BLE001 - malformed JSON-LD is skipped
            continue
        stack = [data]
        while stack:
            item = stack.pop()
            if isinstance(item, list):
                stack.extend(item)
                continue
            if not isinstance(item, dict):
                continue
            if "@graph" in item:
                stack.append(item["@graph"])
            if "mainEntity" in item:
                stack.append(item["mainEntity"])
            name = item.get("name") if isinstance(item.get("name"), str) else ""
            text = _clean_question(name)
            if _is_question(text):
                found.append(text)
    return found


def _questions_from_text(body: str) -> list[str]:
    text = re.sub(r"<(script|style|noscript)[^>]*>.*?</\1>", " ", body, flags=re.S | re.I)
    text = re.sub(r"<li[^>]*>", "\n", text, flags=re.I)
    text = re.sub(r"<(p|h[1-6]|div|br|tr|td)[^>]*>", "\n", text, flags=re.I)
    text = re.sub(r"<[^>]+>", " ", text)
    text = html.unescape(text)
    found: list[str] = []
    for raw_line in text.split("\n"):
        line = _clean_question(raw_line)
        if _is_question(line):
            found.append(line)
    return found


def _harvest(url: str, title: str, site: str, company: str = "") -> list[dict]:
    if not _robots_allowed(url):
        return []
    try:
        status, body = _http_get(url)
    except urllib.error.HTTPError:
        return []
    except Exception:  # noqa: BLE001 - a dead page is simply skipped
        return []
    if status >= 400:
        return []
    plain = re.sub(r"<(script|style|noscript)[^>]*>.*?</\1>", " ", body, flags=re.S | re.I)
    plain = html.unescape(re.sub("<[^>]+>", " ", plain))
    context = f"{title} {url} {plain[:6000]}".lower()
    if not any(marker in context for marker in _CONTEXT_MARKERS):
        return []
    # The page must actually talk about this company — otherwise it is a
    # generic SEO page that merely ranked for the words.
    if company and company.strip().lower() not in plain.lower():
        return []
    questions = _questions_from_jsonld(body) + _questions_from_text(body)
    rows: list[dict] = []
    seen: set[str] = set()
    for question in questions:
        key = _key(question)
        if key in seen:
            continue
        seen.add(key)
        rows.append({
            "question": question,
            "origin": "web",
            "source_title": title,
            "source_url": url,
            "source_site": site,
        })
        if len(rows) >= 8:
            break
    return rows


def _snippet_questions(results: list[dict], company: str) -> list[dict]:
    """Search snippets sometimes carry the question itself."""
    rows: list[dict] = []
    for result in results:
        snippet = result.get("snippet", "")
        for part in re.split(r"[?!]\s+", snippet):
            candidate = _clean_question(part + ("?" if "?" not in part else ""))
            if _is_question(candidate):
                rows.append({
                    "question": candidate,
                    "origin": "web",
                    "source_title": result.get("title", ""),
                    "source_url": result.get("url", ""),
                    "source_site": result.get("site", ""),
                })
                break
    return rows


# --------------------------------------------------------------------------
# role archetypes — the honest fallback
# --------------------------------------------------------------------------
def _role_family(role: str, jd: str = "") -> str:
    text = f"{role} {jd[:400]}".lower()
    if any(word in text for word in ("engineer", "developer", "programmer", "sde", "software",
                                     "backend", "frontend", "full stack", "devops", "qa ", "data scientist")):
        return "engineering"
    if any(word in text for word in ("analyst", "analytics", "data", "scientist", "bi ", "machine learning")):
        return "analytics"
    if any(word in text for word in ("design", "ux", "ui", "creative", "brand")):
        return "design"
    if any(word in text for word in ("sales", "business development", "marketing", "growth", "account executive")):
        return "commercial"
    if any(word in text for word in ("product manager", "product owner", "program manager")):
        return "product"
    return "general"


_UNIVERSAL = [
    ("Tell me about yourself.", "The opener sets the arc — 90 seconds, most recent role first."),
    ("Why are you applying to {company}?", "They are checking that you chose them, not just any company."),
    ("Why this role, and why now?", "Connect your last result to what this team owns."),
    ("What do you know about {company}?", "Show you researched the product, the customers and the market."),
    ("What is the hardest thing you have worked on?", "They are testing how you handle real weight, not perfect work."),
    ("Tell me about a time you disagreed with a decision. What did you do?", "Shows how you handles disagreement without blaming."),
    ("Where do you want to grow in the next two years?", "They are checking whether this role is the next step, not a detour."),
    ("What salary are you expecting?", "Be ready with a number and a reason tied to the scope, not your current pay."),
    ("Do you have any questions for us?", "Ask what success looks like in the first 90 days."),
]

_BY_FAMILY = {
    "engineering": [
        ("Walk me through the hardest bug you have shipped. How did you find it?", "Debugging stories beat feature lists."),
        ("How do you test your code before it reaches users?", "They want your quality bar, spelled out."),
        ("Describe a system you designed. Why that design?", "Architecture reasoning is the real test."),
        ("How do you handle a production incident?", "Show the process: detect, mitigate, learn."),
    ],
    "analytics": [
        ("Walk me through an analysis that changed a decision. What was the data?", "They want the reasoning chain, not the chart."),
        ("How do you decide which metric matters?", "Metric choice reveals judgement."),
        ("Tell me about a time your analysis was wrong. What did you do?", "Shows calibration and honesty."),
    ],
    "design": [
        ("Walk me through a design you shipped. What did the users do after?", "They want the outcome loop, not the screens."),
        ("How do you handle conflicting feedback from users and stakeholders?", "Shows prioritisation judgement."),
        ("Show a design decision you reversed. What changed your mind?", "Iteration is the job."),
    ],
    "commercial": [
        ("Walk me through a deal or campaign you owned. What did it do for the number?", "Own the number you are given."),
        ("How do you prioritise accounts when you cannot serve all of them?", "Shows a real method, not enthusiasm."),
        ("Tell me about a time you missed a target. What did you change?", "Accountability reads as maturity."),
    ],
    "product": [
        ("Tell me about a product decision you made that users hated at first.", "They want the reasoning and the reversal."),
        ("How do you prioritise a roadmap with three competing asks?", "Prioritisation is the whole job."),
        ("Describe how you measure whether a launch worked.", "They want an outcome definition."),
    ],
    "general": [
        ("Describe a situation where you had to learn something quickly. How did you do it?", "Learning speed is the safest bet for an unknown role."),
        ("Tell me about a time you simplified a messy process.", "Shows judgement over activity."),
        ("Give an example of feedback you received and what you changed.", "They are checking coachability."),
    ],
}


def _pattern_questions(company: str, role: str, jd: str) -> list[dict]:
    family = _role_family(role, jd)
    rows: list[dict] = []
    for question, why in _UNIVERSAL:
        rows.append({
            "question": question.replace("{company}", company or "this company"),
            "origin": "pattern",
            "why": why,
            "source_title": "",
            "source_url": "",
            "source_site": "",
        })
    for question, why in _BY_FAMILY[family]:
        rows.append({
            "question": question,
            "origin": "pattern",
            "why": why,
            "source_title": "",
            "source_url": "",
            "source_site": "",
        })
    return rows


# --------------------------------------------------------------------------
# public API
# --------------------------------------------------------------------------
def _cache_key(company: str, role: str, jd: str) -> str:
    # Version prefix: when the extraction rules change, old payloads (with
    # their old sources) must not be served from cache.
    raw = f"v3|{(company or '').strip().lower()}|{(role or '').strip().lower()}|{(jd or '').strip()}"
    return hashlib.sha256(raw.encode("utf-8")).hexdigest()


def _cache_get(key: str) -> dict | None:
    try:
        row = store.fetchone(
            "SELECT payload, created_at FROM interview_cache WHERE cache_key = %s",
            (key,),
        )
    except Exception:  # noqa: BLE001 - cache is an optimisation, never a gate
        return None
    if not row:
        return None
    if time.time() - float(row.get("created_at") or 0) > CACHE_TTL_SECONDS:
        return None
    try:
        return json.loads(row.get("payload") or "{}")
    except Exception:  # noqa: BLE001
        return None


def _cache_put(key: str, payload: dict) -> None:
    try:
        store.execute(
            "INSERT INTO interview_cache (id, cache_key, payload, created_at)"
            " VALUES (%s, %s, %s, %s)"
            " ON CONFLICT (cache_key) DO UPDATE SET payload = EXCLUDED.payload,"
            " created_at = EXCLUDED.created_at",
            (store.new_id("ivq"), key, json.dumps(payload)[:400_000], time.time()),
        )
    except Exception:  # noqa: BLE001 - caching never breaks the feature
        pass


def list_cached_pairs(limit: int = 200) -> dict:
    """Distinct company/role pairs already answered and cached.

    Powers the interview dropdowns: companies and roles people actually
    asked about, most recent first. An empty or broken cache means empty
    dropdowns, never an error.
    """
    try:
        rows = store.fetchall(
            "SELECT payload FROM interview_cache ORDER BY created_at DESC LIMIT %s",
            (max(1, min(limit, 500)),),
        )
    except Exception:  # noqa: BLE001 - dropdowns are advisory, never blocking
        return {"companies": [], "roles": [], "pairs": []}
    companies: list[str] = []
    roles: list[str] = []
    pairs: list[dict] = []
    seen_c: set[str] = set()
    seen_r: set[str] = set()
    seen_p: set[str] = set()
    for row in rows or []:
        try:
            payload = json.loads((row or {}).get("payload") or "{}")
        except Exception:  # noqa: BLE001 - one bad row never blocks the list
            continue
        company = str(payload.get("company") or "").strip()
        role = str(payload.get("role") or "").strip()
        if not company and not role:
            continue
        key = f"{company.lower()}|{role.lower()}"
        if key not in seen_p:
            seen_p.add(key)
            pairs.append({"company": company, "role": role})
        if company and company.lower() not in seen_c:
            seen_c.add(company.lower())
            companies.append(company)
        if role and role.lower() not in seen_r:
            seen_r.add(role.lower())
            roles.append(role)
        if len(pairs) >= 60:
            break
    return {"companies": companies, "roles": roles, "pairs": pairs}


def _jd_keywords(jd: str, limit: int = 8) -> list[str]:
    from app.ats import _keywords  # local import keeps the module standalone

    try:
        rows = _keywords(jd or "", top=limit)
    except Exception:  # noqa: BLE001
        return []
    words: list[str] = []
    for row in rows:
        word = row[0] if isinstance(row, (tuple, list)) else row
        if isinstance(word, str) and word:
            words.append(word)
    return words


def _angle_for(question: str, jd: str, resume: Resume | None) -> str:
    """A concrete angle, built from the JD and the candidate's own facts."""
    lowered = question.lower()
    keywords = _jd_keywords(jd)
    matched = [word for word in keywords if word and word.lower() in lowered]
    if matched:
        return (f"The job post names “{matched[0]}” — answer with one story that proves it, "
                f"and say the number out loud.")
    if resume is not None:
        for job in resume.experience:
            for bullet in job.bullets:
                if bullet and any(word.lower() in bullet.lower() for word in lowered.split() if len(word) > 6):
                    return "Your resume already holds the evidence — reuse that bullet, then add what you learned."
    return "Answer in four beats: the situation, what you owned, what you did, the number it moved."


def _why_for(question: str, company: str, role: str, origin: str, site: str) -> str:
    if origin == "web":
        topic = " ".join(question.split()[:8]).rstrip("?., ").strip()
        topic = topic[:1].lower() + topic[1:] if topic else topic
        where = site or "a public interview guide"
        return f"Listed for {company or role or 'this'} interviews on {where} — about {topic}."
    return "Standard for this kind of role — expect it unless the process is unusual."


def company_questions(company: str, role: str = "", job_description: str = "",
                      resume: Resume | None = None) -> dict:
    """Interview questions for the company the candidate is aiming at.

    Web questions come first with their source attached; archetype
    questions fill the gaps and are labelled as patterns, not findings.
    """
    company = (company or "").strip()
    role = (role or "").strip()
    jd = (job_description or "").strip()
    if not company and not role:
        return {"questions": [], "searched": False, "sources": [], "note": "Type a company or role first."}

    key = _cache_key(company, role, jd)
    cached = _cache_get(key)
    if cached:
        cached["cached"] = True
        return cached

    questions: list[dict] = []
    seen: set[str] = set()
    sources: list[dict] = []
    searched = False

    if company:
        # Quoted phrases matter: an unquoted company name makes the search
        # engine answer with the company's own homepage instead of pages
        # that list the questions people were asked.
        quoted = f'"{company}"'
        queries = [f'{quoted} "interview questions"']
        if role:
            queries.append(f'{quoted} "{role} interview questions"')
        queries.append(f'{quoted} "interview experience"')
        queries.append(f'{quoted} "interview questions and answers"')
        results: list[dict] = []
        for query in queries:
            rows = _search(query)
            searched = searched or bool(rows)
            results.extend(rows)
            if len(results) >= 16:
                break
            time.sleep(0.4)

        seen_urls: set[str] = set()
        for result in results:
            url = result["url"]
            if url in seen_urls:
                continue
            seen_urls.add(url)
            if len(sources) >= MAX_PAGES:
                break
            time.sleep(POLITE_DELAY)
            harvested = _harvest(url, result.get("title", ""), result.get("site", ""), company)
            if harvested:
                sources.append({
                    "title": result.get("title", ""),
                    "url": url,
                    "site": result.get("site", ""),
                    "questions": len(harvested),
                })
                for row in harvested:
                    k = _key(row["question"])
                    if k in seen:
                        continue
                    seen.add(k)
                    row["why"] = _why_for(row["question"], company, role, "web", result.get("site", ""))
                    row["angle"] = _angle_for(row["question"], jd, resume)
                    questions.append(row)

        if len(questions) < 8:
            for row in _snippet_questions(results, company):
                k = _key(row["question"])
                if k in seen:
                    continue
                seen.add(k)
                row["why"] = _why_for(row["question"], company, role, "web", row.get("source_site", ""))
                row["angle"] = _angle_for(row["question"], jd, resume)
                questions.append(row)

    web_rows = questions[:MAX_WEB_QUESTIONS]
    for row in questions[MAX_WEB_QUESTIONS:]:
        seen.add(_key(row["question"]))

    patterns: list[dict] = []
    for row in _pattern_questions(company, role, jd):
        k = _key(row["question"])
        if k in seen:
            continue
        seen.add(k)
        row["angle"] = _angle_for(row["question"], jd, resume)
        patterns.append(row)

    # Behavioural and role-matching questions first — they are the ones a
    # candidate can actually practise; technical trivia stays behind them.
    def rank(row: dict) -> tuple:
        text = row["question"].lower()
        behavioural = any(cue in text for cue in (
            "about a time", "tell me about", "walk me through", "why", "describe a time",
            "how do you", "have you ever", "tell us", "give an example", "your greatest",
        ))
        return (0 if row["origin"] == "web" else 1, 0 if behavioural else 1)

    ordered = sorted(web_rows, key=rank) + patterns
    questions = ordered[:MAX_QUESTIONS]
    for index, row in enumerate(questions):
        row["id"] = f"q{index + 1}"

    web_count = sum(1 for row in questions if row["origin"] == "web")
    pattern_count = len(questions) - web_count
    if web_count == 0:
        note = (f"No public questions for {company or role} came back. These are the standard "
                f"questions for this role — answer them well.")
    else:
        note = (f"{web_count} question(s) read from public pages, each linked to its source. "
                f"{pattern_count} more are standard for this role.")
    payload = {
        "company": company,
        "role": role,
        "questions": questions,
        "web_count": web_count,
        "pattern_count": pattern_count,
        "sources": sources,
        "searched": searched,
        "cached": False,
        "note": note,
        "fetched_at": time.time(),
    }
    _cache_put(key, payload)
    return payload


# --------------------------------------------------------------------------
# answer checker
# --------------------------------------------------------------------------
_SITUATION_RE = re.compile(
    r"\b(when|during|because|since)\b|the (problem|goal|task|ask|request|situation|brief)\b|\bat [A-Z]", re.I
)
_ACTION_CUES = (" i ", " i'", "we ", "built", "led", "designed", "implemented", "launched",
                "migrated", "shipped", "created", "ran", "wrote", "analysed", "analyzed",
                "owned", "fixed", "reduced", "increased", "grew", "improved", "automated",
                "negotiated", "planned", "rewrote", "debugged", "delivered")
_RESULT_CUES = ("result", "impact", "which led", "so that", " ended up", "outcome",
                "saved", "cut ", "grew ", "reduced ", "increased ", "faster", "better",
                "within", "went from", "dropped", "lifted", "doubled")
_FILLER_RE = re.compile(
    r"\b(um+|uh+|erm+|basically|actually|you know|i mean|sort of|kind of|very good|very nice)\b",
    re.I,
)
# Numbers people say out loud: "six hours", "forty minutes", "three times".
_WORD_NUMBERS = {
    "one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7,
    "eight": 8, "nine": 9, "ten": 10, "eleven": 11, "twelve": 12, "fifteen": 15,
    "twenty": 20, "thirty": 30, "forty": 40, "fifty": 50, "sixty": 60, "seventy": 70,
    "eighty": 80, "ninety": 90, "hundred": 100, "thousand": 1000, "lakh": 100000,
    "million": 1000000, "billion": 1000000000, "double": 2, "triple": 3, "half": 0.5,
}


def _words(text: str) -> list[str]:
    return re.findall(r"[a-z0-9']+", text.lower())


def _sentences(text: str) -> list[str]:
    return [s.strip() for s in re.split(r"[.!?]+", text) if s.strip()]


def _check(status: str, label: str, detail: str) -> dict:
    return {"status": status, "label": label, "detail": detail}


def check_answer(question: str, answer: str, job_description: str = "", company: str = "",
                 role: str = "", resume: Resume | None = None) -> dict:
    """Score the candidate's answer against a rubric — no model, no invention."""
    answer = (answer or "").strip()
    lowered = f" {answer.lower()} "
    words = _words(answer)
    word_count = len(words)
    checks: list[dict] = []

    # 1. structure — situation, action, result
    has_situation = bool(_SITUATION_RE.search(answer))
    has_action = any(cue in lowered for cue in _ACTION_CUES)
    has_result = (bool(re.search(r"\d", answer)) or any(cue in lowered for cue in _RESULT_CUES))
    beats = sum([has_situation, has_action, has_result])
    if beats == 3:
        checks.append(_check("pass", "Structure", "Situation, action and result are all there."))
    elif beats == 2:
        missing = "the result with its number" if not has_result else (
            "the situation (where and why it mattered)" if not has_situation else "what you personally did")
        checks.append(_check("warn", "Structure", f"Missing {missing}. Interviewers notice gaps in the chain."))
    else:
        checks.append(_check("fail", "Structure", "Answer jumps to a point with no setup and no result. Use: situation → what you owned → what you did → the number."))

    # 2. evidence
    numbers = re.findall(r"\b\d[\d,\.]*\s*(?:%|percent|x|k|m|lakh|crore|rs\.?|₹|\$|usd|inr)?", answer, re.I)
    said_numbers = [word for word in re.findall(r"[a-z]+", lowered) if word in _WORD_NUMBERS]
    evidence_count = len(numbers) + len(said_numbers)
    if evidence_count >= 2:
        checks.append(_check("pass", "Evidence", f"{evidence_count} numbers found — the result is measurable."))
    elif evidence_count == 1:
        checks.append(_check("warn", "Evidence", "Only one number. Add the scale: users, revenue, time saved, error rate."))
    else:
        checks.append(_check("fail", "Evidence", "No numbers at all. Say what changed and by how much."))

    # 3. ownership
    i_count = len(re.findall(r"\bi\b", lowered))
    we_count = len(re.findall(r"\bwe\b", lowered))
    if i_count >= 1 and i_count >= we_count:
        checks.append(_check("pass", "Ownership", "You say what you did, not just what the team did."))
    elif i_count == 0 and we_count > 0:
        checks.append(_check("fail", "Ownership", "Everything is “we”. Say “I” for the part that was yours."))
    else:
        checks.append(_check("warn", "Ownership", "Mostly “we”. Make your own part explicit."))

    # 4. relevance to the job post
    keywords = _jd_keywords(job_description)
    hits = [word for word in keywords if word and word.lower() in lowered]
    if keywords:
        if len(hits) >= 2:
            checks.append(_check("pass", "Job fit", f"Uses {len(hits)} words from the job post: {', '.join(hits[:4])}."))
        elif len(hits) == 1:
            checks.append(_check("warn", "Job fit", f"Only “{hits[0]}” appears. Mirror 2–3 terms from the post."))
        else:
            checks.append(_check("fail", "Job fit", "Nothing from the job post appears. Repeat their words for the parts you did."))

    # 5. length
    if word_count < 35:
        checks.append(_check("warn", "Length", f"{word_count} words — too thin for a behavioural answer. Aim for 60–150."))
    elif word_count <= 220:
        checks.append(_check("pass", "Length", f"{word_count} words — a solid 1–2 minute answer."))
    else:
        checks.append(_check("warn", "Length", f"{word_count} words — too long. Cut to the one story that proves the point."))

    # 6. filler
    filler_hits = [hit.group(0).strip().lower() for hit in _FILLER_RE.finditer(answer)]
    if not filler_hits:
        checks.append(_check("pass", "Clutter", "No filler words."))
    elif len(filler_hits) == 1:
        checks.append(_check("warn", "Clutter", f"“{filler_hits[0]}” slipped in — drop it."))
    else:
        checks.append(_check("fail", "Clutter", f"{len(filler_hits)} filler words. Re-record without them."))

    # 7. sentence length
    longest = max((len(_words(s)) for s in _sentences(answer)), default=0)
    if longest <= 35:
        checks.append(_check("pass", "Pace", "Sentences are short enough to follow."))
    else:
        checks.append(_check("warn", "Pace", f"Longest sentence is {longest} words. Split it in two."))

    # 8. company awareness
    if company:
        if company.lower() in lowered:
            checks.append(_check("pass", "Company fit", f"You name {company} in the answer."))
        else:
            checks.append(_check("warn", "Company fit", f"{company} is never mentioned. Tie the story to why this company."))

    weights = {"pass": 1.0, "warn": 0.55, "fail": 0.15}
    score = round(100 * sum(weights[c["status"]] for c in checks) / max(len(checks), 1))
    if score >= 80:
        verdict = "Send it. This answers the question and proves it."
    elif score >= 60:
        verdict = "Close. Fix the marked gaps and this is interview-ready."
    elif score >= 35:
        verdict = "Not yet. The structure is missing — rebuild it in four beats."
    else:
        verdict = "Rewrite it. Right now there is no story, no number and no ownership."

    strengths = [c["detail"] for c in checks if c["status"] == "pass"]
    gaps = [f"{c['label']}: {c['detail']}" for c in checks if c["status"] != "pass"]

    next_steps: list[str] = []
    if not has_situation:
        next_steps.append("Open with one line: where this happened and why it mattered.")
    if not has_result:
        next_steps.append("Close with the number — what changed after your work.")
    if not has_action or i_count == 0:
        next_steps.append("Use “I”: name the two moves that were yours.")
    if keywords and len(hits) < 2:
        next_steps.append(f"Repeat the post's own words — e.g. “{keywords[0]}” — for the work you actually did.")
    if not next_steps:
        next_steps.append("Say it out loud once, then answer again with the number in the first sentence.")

    # the candidate's own facts, quoted back — nothing invented
    own_facts: list[str] = []
    if resume is not None:
        question_words = {word for word in _words(question) if len(word) > 5}
        for job in resume.experience:
            for bullet in job.bullets:
                if not bullet:
                    continue
                bullet_words = {word for word in _words(bullet) if len(word) > 5}
                if question_words & bullet_words:
                    own_facts.append(bullet)
        for skill in resume.skills:
            if skill and len(skill) > 3 and skill.lower() in lowered:
                own_facts.append(f"Skill you already list: {skill}")
    own_facts = own_facts[:4]

    return {
        "score": score,
        "verdict": verdict,
        "checks": checks,
        "strengths": strengths,
        "gaps": gaps,
        "next_steps": next_steps[:3],
        "own_facts": own_facts,
        "outline": [
            "Situation — one line: where, when, why it mattered.",
            "Task — what you owned, in your words.",
            "Action — the two moves you made (say “I”).",
            "Result — the number, then what it changed.",
        ],
        "question": question,
    }

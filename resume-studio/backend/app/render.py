"""Render a structured resume into a themed format.

Six layout families, one honest contract each:

* classic   - single column, section order varies by format. ATS-safe.
* banner    - full-width header band, then single column. ATS-safe.
* grid      - strong left rule, airy spacing, two-column skills. ATS-safe.
* academic  - centered serif name, education first. ATS-safe.
* sidebar   - contact/skills/education in a left rail. Striking, but rails
              can confuse older parsers - the format says so on its card.
* columns   - banner header, main column plus a narrow rail. Same caveat.

HTML is the preview (and the print-to-PDF path). DOCX mirrors the same
content; the two rail layouts use a real two-column table there.
Everything renders the *whole* resume - contact with links, summary,
skills, every job with every bullet, projects, education, certifications.
"""
from __future__ import annotations

import html

from app.models import Resume
from app.templates_catalog import FORMATS, THEMES

# Page sizes the resume can be laid out for. area_factor scales the
# character budget in page_fit (A4 = 1.0 by definition).
PAGE_SIZES: dict[str, dict[str, object]] = {
    "A4": {"label": "A4 (210 × 297 mm)", "width_mm": 210.0, "height_mm": 297.0, "max_width_px": 800},
    "Letter": {"label": "US Letter (8.5 × 11 in)", "width_mm": 215.9, "height_mm": 279.4, "max_width_px": 816},
    "Legal": {"label": "US Legal (8.5 × 14 in)", "width_mm": 215.9, "height_mm": 355.6, "max_width_px": 816},
    "A3": {"label": "A3 (297 × 420 mm)", "width_mm": 297.0, "height_mm": 420.0, "max_width_px": 1120},
}

_A4_AREA = 210.0 * 297.0


def normalize_page_size(page_size: str | None) -> str:
    """Validate a page-size id, defaulting to A4. Raises ValueError."""
    size = (page_size or "A4").strip()
    if size not in PAGE_SIZES:
        raise ValueError(f"page_size must be one of {sorted(PAGE_SIZES)}")
    return size


def page_area_factor(page_size: str = "A4") -> float:
    """How much content a page of this size holds, relative to A4."""
    spec = PAGE_SIZES[normalize_page_size(page_size)]
    return round(float(spec["width_mm"]) * float(spec["height_mm"]) / _A4_AREA, 2)


def page_max_width_px(page_size: str = "A4") -> int:
    return int(PAGE_SIZES[normalize_page_size(page_size)]["max_width_px"])


# Section keys the user may force-hide when a page budget overflows.
# Layout variants collapse onto the same underlying resume field.
HIDEABLE_SECTIONS = (
    "summary", "skills", "experience", "projects", "education",
    "certs", "courses", "publications", "awards", "languages", "scholar",
)

_SECTION_ALIASES = {"highlights": "summary", "skills_grid": "skills", "experience_federal": "experience"}


def normalize_hidden_sections(hidden: list[str] | tuple[str, ...] | None) -> list[str]:
    """Validate user-chosen hidden sections. Raises ValueError on unknowns."""
    if not hidden:
        return []
    seen: list[str] = []
    for key in hidden:
        canon = _SECTION_ALIASES.get(key, key)
        if canon not in HIDEABLE_SECTIONS:
            raise ValueError(f"Unknown section: {key!r}. Hideable: {list(HIDEABLE_SECTIONS)}")
        if canon not in seen:
            seen.append(canon)
    return seen


def with_hidden_sections(resume: Resume, hidden: list[str] | tuple[str, ...] | None) -> Resume:
    """Return a copy of the resume with user-hidden sections emptied.

    Hidden sections are excluded *before* page-fit, so the fitter never
    spends budget on something the user already ruled out.
    """
    import copy

    hidden_set = set(normalize_hidden_sections(hidden))
    if not hidden_set:
        return resume
    fitted: Resume = copy.deepcopy(resume)
    if "summary" in hidden_set:
        fitted.summary = ""
    if "skills" in hidden_set:
        fitted.skills = []
    if "experience" in hidden_set:
        fitted.experience = []
    if "projects" in hidden_set:
        fitted.projects = []
    if "education" in hidden_set:
        fitted.education = []
    if "certs" in hidden_set:
        fitted.certifications = []
    if "courses" in hidden_set:
        fitted.courses = []
    if "publications" in hidden_set:
        fitted.publications = []
    if "awards" in hidden_set:
        fitted.awards = []
    if "languages" in hidden_set:
        fitted.languages = []
    if "scholar" in hidden_set:
        fitted.google_scholar = ""
        fitted.orcid = ""
    return fitted


def get_format(format_id: str) -> dict:
    for fmt in FORMATS:
        if fmt.id == format_id:
            return {"id": fmt.id, "name": fmt.name, "layout": fmt.layout,
                    "ats_safe": fmt.ats_safe, "best_for": fmt.best_for,
                    "career": fmt.career}
    first = FORMATS[0]
    return {"id": first.id, "name": first.name, "layout": first.layout,
            "ats_safe": first.ats_safe, "best_for": first.best_for,
            "career": first.career}


def get_theme(theme_id: str) -> dict:
    for theme in THEMES:
        if theme.id == theme_id:
            return {
                "id": theme.id, "name": theme.name, "primary": theme.primary,
                "accent": theme.accent, "font_heading": theme.font_heading,
                "font_body": theme.font_body,
            }
    first = THEMES[0]
    return {
        "id": first.id, "name": first.name, "primary": first.primary,
        "accent": first.accent, "font_heading": first.font_heading,
        "font_body": first.font_body,
    }


def _esc(text: str | None) -> str:
    return html.escape(text or "")


def _link(href: str, text: str) -> str:
    return f'<a href="{html.escape(href, quote=True)}" style="color:inherit;">{_esc(text)}</a>'


def _web_url(value: str) -> str:
    value = (value or "").strip()
    if not value:
        return ""
    return value if value.startswith(("http://", "https://")) else "https://" + value


def _compact_url(value: str) -> str:
    """Display form of a URL: no scheme, no www., no trailing slash.

    Links stay clickable (the href keeps the full URL) but the printed
    text is the compact form recruiters expect — never a raw URL
    word-wrapped mid-slug across lines.
    """
    text = (value or "").strip()
    lowered = text.lower()
    if lowered.startswith("https://"):
        text = text[len("https://"):]
    elif lowered.startswith("http://"):
        text = text[len("http://"):]
    if text.lower().startswith("www."):
        text = text[len("www."):]
    return text.rstrip("/") or text


def _icon_svg(kind: str) -> str:
    """Tiny original 14px glyphs for profile/link icons (stroke=currentColor)."""
    if kind == "github":
        # Authentic GitHub mark (Simple Icons, CC0) — hand-drawn lookalikes read as wrong.
        return ("<svg width='14' height='14' viewBox='0 0 24 24' fill='currentColor' "
                "stroke='none' style='display:inline-block;vertical-align:-2px;' role='img' aria-hidden='true'>"
                "<path d='M12 .297c-6.63 0-12 5.373-12 12 0 5.303 3.438 9.8 8.205 11.385.6.113.82-.258.82-.577 "
                "0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7"
                "c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998."
                "108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523."
                "105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 "
                "3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 "
                "1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 22.092 24 17.592 24 12.297"
                "c0-6.627-5.373-12-12-12'/></svg>")
    open_tag = ("<svg width='14' height='14' viewBox='0 0 14 14' fill='none' "
                "stroke='currentColor' stroke-width='1.6' stroke-linecap='round' "
                "stroke-linejoin='round' style='display:inline-block;vertical-align:-2px;'>")
    if kind == "code":
        body = "<path d='M5 3.5 2 7l3 3.5M9 3.5 12 7l-3 3.5'/>"
    elif kind == "globe":
        body = ("<circle cx='7' cy='7' r='5.2'/><ellipse cx='7' cy='7' rx='2.4' ry='5.2'/>"
                "<line x1='1.8' y1='7' x2='12.2' y2='7'/>")
    elif kind == "cap":
        body = "<path d='M7 2.5 12.5 5 7 7.5 1.5 5Z'/><path d='M4 6.6v2.2c0 1 6 1 6 0V6.6'/>"
    elif kind == "badge":
        body = ("<rect x='2' y='2.5' width='10' height='9' rx='2'/>"
                "<circle cx='5.4' cy='5.8' r='1.1'/><line x1='3.4' y1='9.4' x2='7.4' y2='9.4'/>"
                "<line x1='8.4' y1='5' x2='10.6' y2='5'/><line x1='8.4' y1='7' x2='10.6' y2='7'/>")
    elif kind == "cat":
        body = ("<circle cx='7' cy='8.2' r='3.3'/>"
                "<path d='M4.7 6 3.5 3l2.7 1.2Z M9.3 6l1.2-3-2.7 1.2Z'/>"
                "<path d='M3.9 13.5c0-2 1.5-3 3.1-3s3.1 1 3.1 3'/>")
    elif kind == "mail":
        body = ("<rect x='1.5' y='3.5' width='11' height='7' rx='1.5'/>"
                "<path d='M2.5 5 7 8.8 11.5 5'/>")
    elif kind == "phone":
        body = ("<path d='M3.2 2.2h1.8l1.4 3.2-1.4 1c.9 1.9 2.3 3.3 4.2 4.2l1-1.4 3.2 1.4v1.8"
                "c0 .6-.4 1-1 1-4.9 0-9-4.1-9-9 0-.6.4-1 .8-1Z'/>")
    elif kind == "pin":
        body = ("<path d='M7 1.8c-2.8 0-4.5 2-4.5 4.3 0 3.1 4.5 6.4 4.5 6.4s4.5-3.3 4.5-6.4"
                "c0-2.3-1.7-4.3-4.5-4.3Z'/><circle cx='7' cy='6' r='1.4'/>")
    elif kind == "play":
        body = ("<rect x='1.5' y='2.5' width='11' height='9' rx='2.5'/>"
                "<path d='M6 5.2v3.6L8.8 7Z' fill='currentColor' stroke='none'/>")
    elif kind == "camera":
        body = ("<rect x='1.5' y='3.5' width='11' height='8' rx='2'/>"
                "<circle cx='7' cy='7.5' r='2.2'/><circle cx='10.4' cy='5.4' r='0.7' fill='currentColor' stroke='none'/>")
    elif kind == "share":
        body = ("<circle cx='3.6' cy='7' r='1.8'/><circle cx='10.4' cy='3.8' r='1.8'/>"
                "<circle cx='10.4' cy='10.2' r='1.8'/>"
                "<line x1='5.2' y1='6.1' x2='8.8' y2='4.6'/><line x1='5.2' y1='7.9' x2='8.8' y2='9.4'/>")
    else:  # "in" — LinkedIn-style monogram badge
        body = ("<rect x='1.5' y='1.5' width='11' height='11' rx='2.5'/>"
                "<line x1='4' y1='6.4' x2='4' y2='10.4'/><circle cx='4' cy='4.4' r='0.9' fill='currentColor' stroke='none'/>"
                "<path d='M6.2 10.4V7.8c0-1 0.7-1.7 1.7-1.7s1.7 0.7 1.7 1.7v2.6'/>")
    return open_tag + body + "</svg>"


def _icon_for(network: str, is_profile: bool) -> str:
    """Pick a glyph: code brackets for dev profiles, play for video, camera
    for photo socials, share nodes for social graphs, globe for sites."""
    name = (network or "").strip().lower()
    if "linkedin" in name:
        return "in"
    if "email" in name or "mail" in name:
        return "mail"
    if "phone" in name or "tel:" in name:
        return "phone"
    if "github" in name:
        return "github"
    if any(k in name for k in ("leetcode", "hackerrank", "kaggle", "code", "dev")):
        return "code"
    if any(k in name for k in ("youtube", "youtu", "tiktok")):
        return "play"
    if any(k in name for k in ("instagram", "insta")):
        return "camera"
    if any(k in name for k in ("facebook", "fb", "twitter", "tweet")) or name in ("x",):
        return "share"
    if "scholar" in name:
        return "cap"
    if "orcid" in name or "research" in name:
        return "badge"
    return "globe"


def _icon_link(url: str, network: str, display: str) -> str:
    """Hyperlinked icon + compact label. The href keeps the full URL. With no
    URL (e.g. an unparseable phone number) it degrades to icon + text."""
    label = f"{network}: {display}" if network and not display.lower().startswith(network.lower()) else display
    if not url:
        return f"<span>{_icon_svg(_icon_for(network, False))}{_esc(display)}</span>"
    return (f'<a href="{html.escape(url, quote=True)}" style="color:inherit;white-space:nowrap;" '
            f'aria-label="{html.escape(label, quote=True)} profile">'
            f"{_icon_svg(_icon_for(network, False))}{_esc(display)}</a>")


def _icon_only_link(url: str, label: str, kind: str, print_text: str = "") -> str:
    """Contact chip: the icon plus the address itself as visible text.
    Icons alone strand screen readers, ATS parsers and DOCX exports with
    nothing to read — the text is the content, the icon is decoration."""
    attrs = (f'class="contact-ic" title="{html.escape(label, quote=True)}" '
             f'aria-label="{html.escape(label, quote=True)}"')
    if print_text:
        attrs += f' data-print="{html.escape(print_text, quote=True)}"'
    icon = _icon_svg(kind)
    text = f"<span style='margin-left:5px;'>{_esc(print_text)}</span>" if print_text else ""
    inner = f"{icon}{text}"
    if not url:
        return f"<span {attrs}>{inner}</span>"
    return (f'<a href="{html.escape(url, quote=True)}" style="color:inherit;white-space:nowrap;" '
            f"{attrs}>{inner}</a>")


def _profile_links(resume: Resume) -> list[tuple[str, str, str]]:
    """(network, handle-or-url, absolute url) for every proof profile."""
    out: list[tuple[str, str, str]] = []
    for profile in resume.profiles or []:
        url = _web_url(profile.url)
        if not url:
            continue
        display = (profile.handle or "").strip() or _compact_url(url)
        out.append(((profile.network or "Profile").strip() or "Profile", display, url))
    return out


def _tel_url(value: str) -> str:
    """Dialable form of a phone number: digits and a leading + only."""
    digits = "".join(c for c in (value or "").strip() if c.isdigit() or c == "+")
    return f"tel:{digits}" if digits.strip("+") else ""


def _contact_line(resume: Resume) -> str:
    parts: list[str] = []
    if resume.email:
        email = resume.email.strip()
        parts.append(_icon_only_link(f"mailto:{email}", f"Email {email}", "mail", email))
    if resume.phone:
        number = resume.phone.strip()
        url = _tel_url(number)
        parts.append(_icon_only_link(url, f"Phone {number}", "phone", number) if url else _esc(number))
    if (resume.location or "").strip():
        loc = resume.location.strip()
        parts.append(_icon_only_link("", f"Located in {loc}", "pin", loc))
    if resume.linkedin:
        url = _web_url(resume.linkedin)
        if url:
            parts.append(_icon_only_link(url, "LinkedIn profile", "in", _compact_url(resume.linkedin)))
    if resume.website:
        url = _web_url(resume.website)
        if url:
            parts.append(_icon_only_link(url, "Personal website", "globe", _compact_url(resume.website)))
    for network, display, url in _profile_links(resume):
        parts.append(_icon_only_link(url, f"{network} profile", _icon_for(network, True), display))
    return " · ".join(parts)


def _section(theme: dict, title: str, body: str) -> str:
    if not body.strip():
        return ""
    return (
        f'<h2 style="font-family:{theme["font_heading"]};color:{theme["primary"]};'
        f"font-size:14px;letter-spacing:1.5px;text-transform:uppercase;"
        f'border-bottom:2px solid {theme["accent"]};padding-bottom:5px;margin:20px 0 10px;">{title}</h2>{body}'
    )


def _exp_html(resume: Resume, compact: bool = False) -> str:
    blocks = []
    for ji, job in enumerate(resume.experience):
        bullets = job.bullets if not compact else job.bullets[:3]
        items = "".join(
            f"<li style='margin-bottom:5px;line-height:1.55;' data-rf='experience.{ji}.bullets.{bi}'>{_esc(b)}</li>"
            for bi, b in enumerate(bullets)
        )
        head = f"<span data-rf='experience.{ji}.title'>{_esc(job.title)}</span>"
        if job.company:
            head += f" &nbsp;·&nbsp; <span data-rf='experience.{ji}.company'>{_esc(job.company)}</span>"
        if job.dates:
            head += f"<span style='float:right;font-weight:normal;color:#555;font-size:12px;' data-rf='experience.{ji}.dates'>{_esc(job.dates)}</span>"
        blocks.append(
            f"<div style='margin-bottom:14px;'><div style='font-size:14px;font-weight:bold;'>{head}</div>"
            f"<ul style='list-style-type:disc;margin:7px 0 0;padding-left:22px;font-size:13px;'>{items}</ul></div>"
        )
    return "".join(blocks)


def _skills_chips(resume: Resume, theme: dict) -> str:
    if not resume.skills:
        return ""
    chips = "".join(
        f'<span style="display:inline-block;background:{theme["primary"]};color:#fff;'
        f'font-size:12px;padding:4px 12px;border-radius:999px;margin:0 6px 6px 0;" data-rf=\'skills.{i}\'>{_esc(s)}</span>'
        for i, s in enumerate(resume.skills)
    )
    return _section(theme, "Skills", f"<div>{chips}</div>")


def _skills_grid(resume: Resume, theme: dict) -> str:
    """Two-column skill list for the grid layout - reading order preserved."""
    if not resume.skills:
        return ""
    items = "".join(
        f"<li style='margin-bottom:4px;list-style:none;padding-left:0;' data-rf='skills.{i}'>"
        f"<span style='color:{theme['accent']}'>▪</span> {_esc(s)}</li>" for i, s in enumerate(resume.skills)
    )
    return _section(theme, "Skills", f"<ul style='columns:2;column-gap:24px;margin:0;padding:0;font-size:13px;'>{items}</ul>")


def _skills_inline(resume: Resume, theme: dict) -> str:
    """Single-line skills for dense custom recipes — reading order kept."""
    if not resume.skills:
        return ""
    spans = ", ".join(
        "<span data-rf='skills.%d'>%s</span>" % (i, _esc(s))
        for i, s in enumerate(resume.skills)
    )
    return _section(theme, "Skills", f"<p style='font-size:13px;line-height:1.6;'>{spans}</p>")


def _edu_html(resume: Resume, theme: dict) -> str:
    if not resume.education:
        return ""
    rows = "".join(
        f"<div style='font-size:13px;margin-bottom:6px;line-height:1.55;'><b data-rf='education.{i}.degree'>{_esc(e.degree)}</b>"
        + (f" &nbsp;·&nbsp; <span data-rf='education.{i}.school'>{_esc(e.school)}</span>" if e.school else "")
        + (f" <span style='color:#555;' data-rf='education.{i}.dates'>({_esc(e.dates)})</span>" if e.dates else "")
        + "</div>"
        for i, e in enumerate(resume.education)
    )
    return _section(theme, "Education", rows)


def _projects_html(resume: Resume, theme: dict) -> str:
    if not resume.projects:
        return ""
    rows = "".join(
        f"<div style='font-size:13px;margin-bottom:10px;line-height:1.55;'><b data-rf='projects.{i}.name'>{_esc(p.name)}</b>"
        + (f" — <span data-rf='projects.{i}.detail'>{_esc(p.detail)}</span>" if p.detail else "")
        + "</div>"
        for i, p in enumerate(resume.projects)
    )
    return _section(theme, "Selected Projects", rows)


def _certs_html(resume: Resume, theme: dict) -> str:
    if not resume.certifications:
        return ""
    items = "".join(f"<li style='margin-bottom:3px;' data-rf='certifications.{i}'>{_esc(c)}</li>" for i, c in enumerate(resume.certifications))
    return _section(theme, "Certifications & Licenses", f"<ul style='list-style-type:disc;margin:0;padding-left:22px;font-size:13px;'>{items}</ul>")


def _courses_html(resume: Resume, theme: dict) -> str:
    if not resume.courses:
        return ""
    items = "".join(f"<li style='margin-bottom:3px;' data-rf='courses.{i}'>{_esc(c)}</li>" for i, c in enumerate(resume.courses))
    return _section(theme, "Courses & Training", f"<ul style='list-style-type:disc;margin:0;padding-left:22px;font-size:13px;'>{items}</ul>")


def _publications_html(resume: Resume, theme: dict) -> str:
    if not resume.publications:
        return ""
    rows = "".join(
        f"<div style='font-size:13px;margin-bottom:8px;line-height:1.55;'><b data-rf='publications.{i}.title'>{_esc(p.title)}</b>"
        + (f" — <span data-rf='publications.{i}.venue'>{_esc(p.venue)}</span>" if p.venue else "")
        + (f" <span style='color:#555;' data-rf='publications.{i}.year'>({_esc(p.year)})</span>" if p.year else "")
        + (f" — <a href='{_esc(p.url, quote=True)}' style='color:inherit;'>{_esc(p.url)}</a>" if p.url else "")
        + "</div>"
        for i, p in enumerate(resume.publications)
    )
    return _section(theme, "Publications", rows)


def _awards_html(resume: Resume, theme: dict) -> str:
    if not resume.awards:
        return ""
    items = "".join(f"<li style='margin-bottom:3px;' data-rf='awards.{i}'>{_esc(a)}</li>" for i, a in enumerate(resume.awards))
    return _section(theme, "Awards & Honors", f"<ul style='list-style-type:disc;margin:0;padding-left:22px;font-size:13px;'>{items}</ul>")


def _languages_html(resume: Resume, theme: dict) -> str:
    if not resume.languages:
        return ""
    return _section(theme, "Languages", f"<p style='font-size:13px;' data-rf='languages'>{_esc(', '.join(resume.languages))}</p>")


def _scholar_html(resume: Resume, theme: dict) -> str:
    bits = []
    if resume.google_scholar:
        bits.append(f"Google Scholar: {_link(_web_url(resume.google_scholar), _compact_url(resume.google_scholar))}")
    if resume.orcid:
        bits.append(f"ORCID: {_link(_web_url(resume.orcid), _compact_url(resume.orcid))}")
    if not bits:
        return ""
    return _section(theme, "Research Profiles", f"<p style='font-size:13px;'>{'<br>'.join(bits)}</p>")


def _summary_html(resume: Resume, theme: dict, title: str = "Professional Summary") -> str:
    if not resume.summary.strip():
        return ""
    return _section(theme, title, f"<p style='font-size:13px;line-height:1.6;' data-rf='summary'>{_esc(resume.summary)}</p>")


def _classic_head(resume: Resume, theme: dict, maxw: int = 800, size: str = "A4") -> str:
    name = _esc(resume.name) or "Your Name"
    contact = _contact_line(resume)
    return (
        f"<div data-page-size=\"{size}\" style=\"font-family:{theme['font_body']};color:#1a1a1a;max-width:{maxw}px;"
        "line-height:1.5;font-size:13px;\">"
        f"<div style='border-left:6px solid {theme['accent']};padding-left:16px;margin-bottom:6px;'>"
        f"<h1 style='font-size:28px;margin:0;'>{name}</h1>"
        + (f"<p style='font-size:13px;color:#444;margin:4px 0 0;overflow-wrap:anywhere;'>{contact}</p>" if contact else "")
        + "</div>"
    )


def _body_sections(
    resume: Resume,
    theme: dict,
    order: list[str],
    compact_exp: bool = False,
    summary_title: str = "Professional Summary",
    skills_mode: str = "chips",
) -> str:
    out: list[str] = []
    for key in order:
        if key == "summary":
            out.append(_summary_html(resume, theme, title=summary_title))
        elif key == "highlights":
            out.append(_summary_html(resume, theme, title="Highlights"))
        elif key == "skills":
            if skills_mode == "grid":
                out.append(_skills_grid(resume, theme))
            elif skills_mode == "inline":
                out.append(_skills_inline(resume, theme))
            else:
                out.append(_skills_chips(resume, theme))
        elif key == "skills_grid":
            out.append(_skills_grid(resume, theme))
        elif key == "experience":
            out.append(_section(theme, "Experience", _exp_html(resume, compact_exp)))
        elif key == "experience_federal":
            out.append(_section(theme, "Professional Experience", _exp_html(resume, False)))
        elif key == "projects":
            out.append(_projects_html(resume, theme))
        elif key == "education":
            out.append(_edu_html(resume, theme))
        elif key == "certs":
            out.append(_certs_html(resume, theme))
        elif key == "courses":
            out.append(_courses_html(resume, theme))
        elif key == "publications":
            out.append(_publications_html(resume, theme))
        elif key == "awards":
            out.append(_awards_html(resume, theme))
        elif key == "languages":
            out.append(_languages_html(resume, theme))
        elif key == "scholar":
            out.append(_scholar_html(resume, theme))
    return "".join(out)


# Per-format section orders for the non-classic families. Families share a
# default (keyed by layout name); a format id key overrides it.
_LAYOUT_ORDERS: dict[str, list[str]] = {
    "banner": ["summary", "skills", "experience", "projects", "education", "certs", "courses", "publications", "awards", "languages", "scholar"],
    "grid": ["summary", "skills_grid", "experience", "projects", "education", "certs", "courses", "publications", "awards", "languages", "scholar"],
    "academic": ["education", "summary", "projects", "experience", "skills", "certs", "courses", "publications", "awards", "languages", "scholar"],
    # Career overrides: skills-first for data, education-first for teaching.
    "brand": ["highlights", "skills", "experience", "projects", "education", "certs", "courses", "publications", "awards", "languages", "scholar"],
    "closer": ["highlights", "skills", "experience", "projects", "education", "certs", "courses", "publications", "awards", "languages", "scholar"],
    "engineer": ["skills", "summary", "experience", "projects", "education", "certs", "courses", "publications", "awards", "languages", "scholar"],
    "mentor": ["education", "certs", "summary", "experience", "skills", "projects", "courses", "publications", "awards", "languages", "scholar"],
    "counsel": ["education", "summary", "experience", "skills", "certs", "courses", "projects", "publications", "awards", "languages", "scholar"],
    # Role-family extension: case studies and titles lead for portfolios,
    # scope and deal size lead for managers and bankers, tools lead for risk.
    "uxcraft": ["summary", "projects", "experience", "skills", "education", "certs", "courses", "publications", "awards", "languages", "scholar"],
    "pixelforge": ["highlights", "projects", "skills", "experience", "education", "certs", "courses", "publications", "awards", "languages", "scholar"],
    "program": ["highlights", "skills", "experience", "projects", "education", "certs", "courses", "publications", "awards", "languages", "scholar"],
    "dealsheet": ["highlights", "experience", "projects", "skills", "education", "certs", "courses", "publications", "awards", "languages", "scholar"],
    "apex": ["highlights", "experience", "skills", "education", "certs", "courses", "projects", "publications", "awards", "languages", "scholar"],
    "mlengineer": ["highlights", "skills", "projects", "experience", "education", "certs", "courses", "publications", "awards", "languages", "scholar"],
    "demandgen": ["highlights", "skills_grid", "experience", "projects", "education", "certs", "courses", "publications", "awards", "languages", "scholar"],
    "atelier": ["summary", "projects", "skills_grid", "experience", "education", "certs", "courses", "publications", "awards", "languages", "scholar"],
    "underwrite": ["skills_grid", "summary", "experience", "education", "certs", "courses", "projects", "publications", "awards", "languages", "scholar"],
    "ledger": ["education", "certs", "summary", "experience", "skills", "projects", "courses", "publications", "awards", "languages", "scholar"],
    "peopleops": ["education", "certs", "summary", "experience", "skills", "projects", "courses", "publications", "awards", "languages", "scholar"],
    "reel": ["projects", "summary", "skills_grid", "experience", "education", "certs", "courses", "publications", "awards", "languages", "scholar"],
    "inkwell": ["skills_grid", "projects", "summary", "experience", "education", "certs", "courses", "publications", "awards", "languages", "scholar"],
}


_CLASSIC_ORDERS = {
    "harvard": ["education", "summary", "experience", "skills", "projects", "courses", "certs", "publications", "awards", "languages", "scholar"],
    "stanford": ["education", "projects", "skills", "summary", "experience", "courses", "certs", "publications", "awards", "languages", "scholar"],
    "startup": ["skills", "summary", "experience", "projects", "education", "courses", "certs", "publications", "awards", "languages", "scholar"],
    "executive": ["summary", "experience", "skills", "projects", "education", "courses", "certs", "publications", "awards", "languages", "scholar"],
    "compact": ["summary", "skills", "experience", "projects", "education", "courses", "certs", "publications", "awards", "languages", "scholar"],
    "xyz": ["highlights", "skills", "experience", "projects", "education", "courses", "certs", "publications", "awards", "languages", "scholar"],
    "consulting": ["education", "summary", "experience", "skills", "projects", "courses", "certs", "publications", "awards", "languages", "scholar"],
    "hybrid": ["skills", "summary", "experience", "projects", "education", "courses", "certs", "publications", "awards", "languages", "scholar"],
    "federal": ["summary", "skills", "experience_federal", "projects", "education", "courses", "certs", "publications", "awards", "languages", "scholar"],
    "oxford": ["education", "scholar", "summary", "publications", "projects", "experience", "skills", "courses", "certs", "awards", "languages"],
    "datawise": ["skills", "summary", "experience", "projects", "education", "courses", "certs", "publications", "awards", "languages", "scholar"],
    "medic": ["summary", "skills", "experience", "education", "certs", "courses", "projects", "publications", "awards", "languages", "scholar"],
    "host": ["summary", "experience", "skills", "education", "certs", "courses", "projects", "awards", "languages", "publications", "scholar"],
    "people": ["summary", "skills", "experience", "education", "certs", "courses", "projects", "awards", "languages", "publications", "scholar"],
    # Role-family extension: launches and builds lead for product/software,
    # scope leads for ops and sales, license and standards lead for audit.
    "roadmap": ["summary", "projects", "experience", "skills", "education", "courses", "certs", "publications", "awards", "languages", "scholar"],
    "operations": ["summary", "experience", "skills", "projects", "education", "courses", "certs", "publications", "awards", "languages", "scholar"],
    "quota": ["highlights", "experience", "skills", "projects", "education", "courses", "certs", "publications", "awards", "languages", "scholar"],
    "treasury": ["summary", "experience", "skills", "education", "certs", "courses", "projects", "publications", "awards", "languages", "scholar"],
    "fiscal": ["summary", "certs", "experience", "education", "skills", "courses", "projects", "publications", "awards", "languages", "scholar"],
    "software": ["skills", "summary", "projects", "experience", "education", "courses", "certs", "publications", "awards", "languages", "scholar"],
    "mechdesign": ["summary", "skills", "projects", "experience", "education", "courses", "certs", "publications", "awards", "languages", "scholar"],
    "chemprocess": ["summary", "experience", "skills", "projects", "education", "certs", "courses", "publications", "awards", "languages", "scholar"],
    "artdirector": ["summary", "experience", "projects", "awards", "skills", "education", "certs", "courses", "publications", "languages", "scholar"],
}


def render_html(resume: Resume, format_id: str, theme_id: str, recipe: dict | None = None,
                page_size: str = "A4") -> str:
    """Render HTML. A validated recipe (Format Studio / community format)
    overrides layout, section order, skills style, summary title, and
    compactness — built-ins behave exactly as before.

    page_size (A4/Letter/Legal/A3) sets the preview width and the @page
    rule used for print-to-PDF, so what you see is what the page holds.
    """
    size = normalize_page_size(page_size)
    maxw = page_max_width_px(size)
    theme = get_theme(theme_id)
    fmt = get_format(format_id)
    page_rule = f"<style>@page {{ size: {size}; margin: 0; }}</style>"
    layout = (recipe or {}).get("layout") or fmt.get("layout", "classic")
    summary_title = (recipe or {}).get("summary_title", "Professional Summary")
    skills_mode = (recipe or {}).get("skills_style", "chips")
    compact = bool((recipe or {}).get("compact", False))
    recipe_order = (recipe or {}).get("order")
    name = _esc(resume.name) or "Your Name"
    contact = _contact_line(resume)

    if layout == "banner":
        head = (
            f"<div data-page-size=\"{size}\" style=\"font-family:{theme['font_body']};color:#1a1a1a;max-width:{maxw}px;line-height:1.5;font-size:13px;\">"
            f"<div style='background:{theme['primary']};color:#fff;padding:28px 24px;border-radius:12px;margin-bottom:6px;'>"
            f"<h1 style='font-size:30px;margin:0;'>{name}</h1>"
            + (f"<p style='font-size:13px;margin:6px 0 0;opacity:0.92;'>{contact}</p>" if contact else "")
            + "</div>"
        )
        order = recipe_order or _LAYOUT_ORDERS.get(fmt["id"]) or _LAYOUT_ORDERS["banner"]
        return page_rule + head + _body_sections(resume, theme, order, compact_exp=compact, summary_title=summary_title, skills_mode=skills_mode) + "</div>"

    if layout == "grid":
        head = (
            f"<div data-page-size=\"{size}\" style=\"font-family:{theme['font_body']};color:#1a1a1a;max-width:{maxw}px;line-height:1.6;font-size:13px;"
            f"border-left:8px solid {theme['accent']};padding-left:28px;\">"
            f"<h1 style='font-size:32px;margin:0 0 2px;font-weight:800;'>{name}</h1>"
            + (f"<p style='font-size:13px;color:#555;margin:0 0 4px;overflow-wrap:anywhere;'>{contact}</p>" if contact else "")
        )
        order = recipe_order or _LAYOUT_ORDERS.get(fmt["id"]) or _LAYOUT_ORDERS["grid"]
        return page_rule + head + _body_sections(resume, theme, order, compact_exp=compact, summary_title=summary_title, skills_mode=skills_mode) + "</div>"

    if layout == "academic":
        head = (
            f"<div data-page-size=\"{size}\" style=\"font-family:{theme['font_heading']};color:#1a1a1a;max-width:{maxw}px;line-height:1.65;font-size:14px;text-align:left;\">"
            f"<h1 style='font-size:30px;margin:0;text-align:center;font-weight:normal;'>{name}</h1>"
            + (f"<p style='font-size:13px;color:#555;margin:6px 0 0;text-align:center;overflow-wrap:anywhere;'>{contact}</p>" if contact else "")
            + f"<hr style='border:none;border-top:1px solid {theme['accent']};margin:14px 0;'/>"
        )
        order = recipe_order or _LAYOUT_ORDERS.get(fmt["id"]) or _LAYOUT_ORDERS["academic"]
        return page_rule + head + _body_sections(resume, theme, order, compact_exp=compact, summary_title=summary_title, skills_mode=skills_mode) + "</div>"

    if layout == "sidebar":
        rail_sections = "".join(
            part for part in [
                _mini_block(theme, "Contact", contact.replace(" · ", "<br>")) if contact else "",
                _mini_block(theme, "Skills", "<br>".join(f"<span data-rf='skills.{i}'>{_esc(s)}</span>" for i, s in enumerate(resume.skills))) if resume.skills else "",
                _mini_block(theme, "Education", "<br>".join(f"<span data-rf='education.{i}.degree'>{_esc(e.degree)}</span>" + (f" — {_esc(e.school)}" if e.school else "") for i, e in enumerate(resume.education))) if resume.education else "",
                _mini_block(theme, "Certifications", "<br>".join(f"<span data-rf='certifications.{i}'>{_esc(c)}</span>" for i, c in enumerate(resume.certifications))) if resume.certifications else "",
                _mini_block(theme, "Courses", "<br>".join(f"<span data-rf='courses.{i}'>{_esc(c)}</span>" for i, c in enumerate(resume.courses))) if resume.courses else "",
                _mini_block(theme, "Languages", f"<span data-rf='languages'>{_esc(', '.join(resume.languages))}</span>") if resume.languages else "",
            ]
        )
        main = "".join([
            f"<h1 style='font-size:26px;margin:0 0 4px;'>{name}</h1>",
            _summary_html(resume, theme),
            _section(theme, "Experience", _exp_html(resume, False)),
            _projects_html(resume, theme),
            _publications_html(resume, theme),
            _certs_html(resume, theme),
            _courses_html(resume, theme),
            _awards_html(resume, theme),
            _languages_html(resume, theme),
            _scholar_html(resume, theme),
        ])
        return (
            page_rule
            + f"<div data-page-size=\"{size}\" style=\"font-family:{theme['font_body']};color:#1a1a1a;max-width:{maxw}px;line-height:1.5;font-size:13px;\">"
            f"<table style='width:100%;border-collapse:collapse;'><tr>"
            f"<td valign='top' style='width:32%;background:{theme['primary']};color:#fff;padding:20px 16px;border-radius:12px 0 0 12px;'>{rail_sections}</td>"
            f"<td valign='top' style='padding:4px 0 4px 24px;'>{main}</td>"
            "</tr></table></div>"
        )

    if layout == "columns":
        rail = "".join(
            part for part in [
                _mini_block(theme, "Skills", "<br>".join(f"<span data-rf='skills.{i}'>{_esc(s)}</span>" for i, s in enumerate(resume.skills)), dark=False) if resume.skills else "",
                _mini_block(theme, "Links", _links_block(resume), dark=False) if _links_block(resume) else "",
                _mini_block(theme, "Education", "<br>".join(f"<span data-rf='education.{i}.degree'>{_esc(e.degree)}</span>" for i, e in enumerate(resume.education)), dark=False) if resume.education else "",
            ]
        )
        main = "".join([
            _summary_html(resume, theme),
            _section(theme, "Experience", _exp_html(resume, False)),
            _projects_html(resume, theme),
            _publications_html(resume, theme),
            _certs_html(resume, theme),
            _courses_html(resume, theme),
            _awards_html(resume, theme),
            _languages_html(resume, theme),
            _scholar_html(resume, theme),
        ])
        return (
            page_rule
            + f"<div data-page-size=\"{size}\" style=\"font-family:{theme['font_body']};color:#1a1a1a;max-width:{maxw}px;line-height:1.5;font-size:13px;\">"
            f"<div style='background:{theme['primary']};color:#fff;padding:24px;border-radius:12px;margin-bottom:14px;'>"
            f"<h1 style='font-size:28px;margin:0;'>{name}</h1>"
            + (f"<p style='font-size:13px;margin:6px 0 0;opacity:0.92;overflow-wrap:anywhere;'>{contact}</p>" if contact else "")
            + "</div>"
            f"<table style='width:100%;border-collapse:collapse;'><tr>"
            f"<td valign='top' style='padding-right:24px;'>{main}</td>"
            f"<td valign='top' width='220' style='border-left:2px solid {theme['accent']};padding-left:16px;'>{rail}</td>"
            "</tr></table></div>"
        )

    # classic
    if recipe_order:
        order = recipe_order
        return page_rule + _classic_head(resume, theme, maxw, size) + _body_sections(
            resume, theme, order, compact_exp=compact,
            summary_title=summary_title, skills_mode=skills_mode,
        ) + "</div>"
    order = _CLASSIC_ORDERS.get(fmt["id"], _CLASSIC_ORDERS["harvard"])
    compact = fmt["id"] == "consulting"
    if fmt["id"] == "consulting":
        order = ["education", "summary", "experience", "skills", "projects", "courses", "certs", "publications", "awards", "languages", "scholar"]
    return page_rule + _classic_head(resume, theme, maxw, size) + _body_sections(resume, theme, order, compact_exp=compact) + "</div>"


def _mini_block(theme: dict, title: str, body: str, dark: bool = True) -> str:
    color = "#fff" if dark else theme["primary"]
    return (
        f"<div style='margin-bottom:18px;'><div style='font-size:11px;letter-spacing:1.5px;"
        f"text-transform:uppercase;color:{color};font-weight:bold;margin-bottom:6px;'>{title}</div>"
        f"<div style='font-size:12px;line-height:1.6;'>{body}</div></div>"
    )


def _links_block(resume: Resume) -> str:
    icons: list[str] = []
    linkedin_url = _web_url(resume.linkedin)
    if linkedin_url:
        icons.append(_icon_only_link(linkedin_url, "LinkedIn profile", "in", _compact_url(resume.linkedin)))
    website_url = _web_url(resume.website)
    if website_url:
        icons.append(_icon_only_link(website_url, "Personal website", "globe", _compact_url(resume.website)))
    for network, display, url in _profile_links(resume):
        icons.append(_icon_only_link(url, f"{network} profile", _icon_for(network, True), display))
    return " &nbsp; ".join(x for x in icons if x)


def _classic_head(resume: Resume, theme: dict, maxw: int = 800, size: str = "A4") -> str:
    name = _esc(resume.name) or "Your Name"
    contact = _contact_line(resume)
    return (
        f"<div data-page-size=\"{size}\" style=\"font-family:{theme['font_body']};color:#1a1a1a;max-width:{maxw}px;"
        "line-height:1.5;font-size:13px;\">"
        f"<div style='border-left:6px solid {theme['accent']};padding-left:16px;margin-bottom:6px;'>"
        f"<h1 style='font-size:28px;margin:0;'>{name}</h1>"
        + (f"<p style='font-size:13px;color:#444;margin:4px 0 0;overflow-wrap:anywhere;'>{contact}</p>" if contact else "")
        + "</div>"
    )


def render_docx(resume: Resume, format_id: str, theme_id: str, recipe: dict | None = None,
                page_size: str = "A4") -> bytes:
    from io import BytesIO

    from docx import Document
    from docx.shared import Mm, Pt, RGBColor

    size = normalize_page_size(page_size)
    spec = PAGE_SIZES[size]
    doc = Document()
    for section in doc.sections:
        section.page_width = Mm(float(spec["width_mm"]))
        section.page_height = Mm(float(spec["height_mm"]))
        section.top_margin = Pt(36)
        section.bottom_margin = Pt(36)

    theme = get_theme(theme_id)
    fmt = get_format(format_id)

    def rgb(hexcode: str) -> RGBColor:
        hexcode = hexcode.lstrip("#")
        return RGBColor(int(hexcode[0:2], 16), int(hexcode[2:4], 16), int(hexcode[4:6], 16))

    def heading(text: str) -> None:
        h = doc.add_heading(text.upper(), level=2)
        for run in h.runs:
            run.font.color.rgb = rgb(theme["primary"])
            run.font.size = Pt(11)

    def add_contact_line() -> None:
        from docx.opc.constants import RELATIONSHIP_TYPE as RT
        from docx.oxml.ns import qn
        from docx.oxml.shared import OxmlElement

        def add_hyperlink(paragraph, url: str, text: str):
            part = paragraph.part
            r_id = part.relate_to(url, RT.HYPERLINK, is_external=True)
            hyperlink = OxmlElement("w:hyperlink")
            hyperlink.set(qn("r:id"), r_id)
            new_run = OxmlElement("w:r")
            r_pr = OxmlElement("w:rPr")
            color = OxmlElement("w:color")
            color.set(qn("w:val"), "0563C1")
            r_pr.append(color)
            underline = OxmlElement("w:u")
            underline.set(qn("w:val"), "single")
            r_pr.append(underline)
            new_run.append(r_pr)
            t = OxmlElement("w:t")
            t.text = text
            new_run.append(t)
            hyperlink.append(new_run)
            paragraph._p.append(hyperlink)

        def plain_run(paragraph, text: str):
            paragraph.add_run(text)

        p = doc.add_paragraph()
        first = True
        entries: list[tuple[str, str, str]] = [
            ("email", resume.email, f"mailto:{resume.email.strip()}" if resume.email else ""),
            ("phone", resume.phone, ""),
            ("location", resume.location, ""),
            ("linkedin", _compact_url(resume.linkedin), _web_url(resume.linkedin)),
            ("website", _compact_url(resume.website), _web_url(resume.website)),
        ]
        for network, display, url in _profile_links(resume):
            entries.append((f"profile:{network}".lower(), f"{network}: {display}", url))
        for label, value, link in entries:
            if not value or not value.strip():
                continue
            if not first:
                p.add_run("  |  ")
            first = False
            if link and link.startswith(("http", "mailto:")):
                add_hyperlink(p, link, value.strip())
            else:
                plain_run(p, value.strip())

    def add_summary(title: str = "Professional Summary") -> None:
        if resume.summary.strip():
            heading(title)
            doc.add_paragraph(resume.summary)

    def add_skills() -> None:
        if resume.skills:
            heading("Skills")
            doc.add_paragraph(", ".join(resume.skills))

    def add_experience(compact: bool = False, title: str = "Experience") -> None:
        if not resume.experience:
            return
        heading(title)
        for job in resume.experience:
            head = job.title + (f" — {job.company}" if job.company else "")
            if job.dates:
                head += f"  ({job.dates})"
            p = doc.add_paragraph()
            run = p.add_run(head)
            run.bold = True
            for bullet in job.bullets if not compact else job.bullets[:3]:
                doc.add_paragraph(bullet, style="List Bullet")

    def add_projects() -> None:
        if not resume.projects:
            return
        heading("Selected Projects")
        for proj in resume.projects:
            p = doc.add_paragraph()
            run = p.add_run(proj.name)
            run.bold = True
            if proj.detail:
                p.add_run(f" — {proj.detail}")

    def add_education() -> None:
        if not resume.education:
            return
        heading("Education")
        for edu in resume.education:
            line = edu.degree + (f" — {edu.school}" if edu.school else "")
            if edu.dates:
                line += f"  ({edu.dates})"
            doc.add_paragraph(line)

    def add_certs() -> None:
        if not resume.certifications:
            return
        heading("Certifications & Licenses")
        for cert in resume.certifications:
            doc.add_paragraph(cert, style="List Bullet")

    def add_courses() -> None:
        if not resume.courses:
            return
        heading("Courses & Training")
        for course in resume.courses:
            doc.add_paragraph(course, style="List Bullet")

    def add_publications() -> None:
        if not resume.publications:
            return
        heading("Publications")
        for pub in resume.publications:
            line = pub.title
            if pub.venue:
                line += f" — {pub.venue}"
            if pub.year:
                line += f" ({pub.year})"
            p = doc.add_paragraph()
            run = p.add_run(line)
            run.bold = True
            if pub.url:
                p.add_run(f" — {pub.url}")

    def add_awards() -> None:
        if not resume.awards:
            return
        heading("Awards & Honors")
        for award in resume.awards:
            doc.add_paragraph(award, style="List Bullet")

    def add_languages() -> None:
        if not resume.languages:
            return
        heading("Languages")
        doc.add_paragraph(", ".join(resume.languages))

    def add_scholar() -> None:
        bits = [b for b in [resume.google_scholar, resume.orcid] if b]
        if not bits:
            return
        heading("Research Profiles")
        for bit in bits:
            doc.add_paragraph(bit)

    layout = (recipe or {}).get("layout") or fmt.get("layout", "classic")

    if layout in ("sidebar", "columns"):
        # Two-column table: rail first, so screen readers and parsers that
        # linearise tables still meet contact and skills before experience.
        title = doc.add_paragraph()
        run = title.add_run(resume.name or "Your Name")
        run.bold = True
        run.font.size = Pt(22)
        run.font.color.rgb = rgb(theme["primary"])
        add_contact_line()
        rail = doc.add_table(rows=1, cols=2)
        rail.autofit = True
        left, right = rail.cell(0, 0), rail.cell(0, 1)
        for cell, blocks in (
            (left, [("Contact", None), ("Skills", resume.skills), ("Education", [e.degree for e in resume.education]), ("Certifications", resume.certifications), ("Courses", resume.courses)]),
            (right, []),
        ):
            for label, items in blocks:
                if label == "Contact":
                    continue
                if not items:
                    continue
                cell.add_paragraph(label).runs[0].bold = True
                for item in items:
                    cell.add_paragraph(str(item), style="List Bullet")
        p = right.add_paragraph()
        run = p.add_run("Professional Experience")
        run.bold = True
        for job in resume.experience:
            head = job.title + (f" — {job.company}" if job.company else "")
            qp = right.add_paragraph()
            qr = qp.add_run(head)
            qr.bold = True
            for bullet in job.bullets[:4]:
                right.add_paragraph(bullet, style="List Bullet")
        if resume.summary.strip():
            p = right.add_paragraph()
            run = p.add_run("Summary")
            run.bold = True
            right.add_paragraph(resume.summary)
        if resume.projects:
            p = right.add_paragraph()
            run = p.add_run("Selected Projects")
            run.bold = True
            for proj in resume.projects:
                qp = right.add_paragraph()
                qr = qp.add_run(proj.name)
                qr.bold = True
                if proj.detail:
                    qp.add_run(f" — {proj.detail}")
    else:
        title = doc.add_paragraph()
        run = title.add_run(resume.name or "Your Name")
        run.bold = True
        run.font.size = Pt(22)
        run.font.color.rgb = rgb(theme["primary"])
        add_contact_line()
        if recipe and recipe.get("order"):
            summary_title = recipe.get("summary_title", "Professional Summary")
            compact = bool(recipe.get("compact", False))
            handlers = {
                "summary": lambda: add_summary(summary_title),
                "highlights": lambda: add_summary("Highlights"),
                "skills": add_skills,
                "skills_grid": add_skills,
                "experience": lambda: add_experience(compact=compact),
                "experience_federal": lambda: add_experience(title="Professional Experience"),
                "projects": add_projects,
                "education": add_education,
                "certs": add_certs,
                "courses": add_courses,
                "publications": add_publications,
                "awards": add_awards,
                "languages": add_languages,
                "scholar": add_scholar,
            }
            for key in recipe["order"]:
                handler = handlers.get(key)
                if handler:
                    handler()
        elif fmt["id"] in ("consulting", "oxford", "mentor", "counsel"):
            add_education()
            add_summary()
            add_experience(compact=fmt["id"] == "consulting")
            add_skills()
            add_projects()
            add_publications()
            add_courses()
            add_certs()
            add_awards()
            add_languages()
            add_scholar()
        elif fmt["id"] in ("xyz", "sydney", "brand", "closer"):
            add_summary("Highlights" if fmt["id"] in ("xyz", "brand", "closer") else "Professional Summary")
            add_skills()
            add_experience()
            add_projects()
            add_publications()
            add_courses()
            add_education()
            add_certs()
            add_awards()
            add_languages()
            add_scholar()
        elif fmt["id"] in ("hybrid", "datawise", "engineer"):
            add_skills()
            add_summary()
            add_experience()
            add_projects()
            add_publications()
            add_courses()
            add_education()
            add_certs()
            add_awards()
            add_languages()
            add_scholar()
        elif fmt["id"] in ("medic", "people", "host"):
            add_summary()
            add_skills()
            add_experience()
            add_education()
            add_certs()
            add_courses()
            add_projects()
            add_publications()
            add_awards()
            add_languages()
            add_scholar()
        elif fmt["id"] == "geneva":
            add_summary()
            add_skills()
            add_experience()
            add_projects()
            add_publications()
            add_courses()
            add_education()
            add_certs()
            add_awards()
            add_languages()
            add_scholar()
        elif fmt["id"] == "federal":
            add_summary()
            add_skills()
            add_experience(title="Professional Experience")
            add_projects()
            add_publications()
            add_courses()
            add_education()
            add_certs()
            add_awards()
            add_languages()
            add_scholar()
        else:
            add_education()
            add_summary()
            add_experience()
            add_skills()
            add_projects()
            add_publications()
            add_courses()
            add_certs()
            add_awards()
            add_languages()
            add_scholar()

    buf = BytesIO()
    doc.save(buf)
    return buf.getvalue()

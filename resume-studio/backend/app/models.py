"""Shared shapes: the parsed resume, the ATS verdict, the improvement plan."""
import re
from typing import Literal

from pydantic import BaseModel, Field


_INLINE_TAG_RE = re.compile(r"</?(?:b|i|u)>", re.IGNORECASE)


def strip_inline_markup(text: str | None) -> str:
    """Plain text back: the editor stores <b>/<i>/<u> for rendering, but
    parsers, scorers and matchers must never see the tags."""
    return _INLINE_TAG_RE.sub("", text or "")


class ExperienceItem(BaseModel):
    title: str = ""
    company: str = ""
    dates: str = ""
    bullets: list[str] = Field(default_factory=list)
    list_style: Literal["bullets", "numbers"] = "bullets"


class EducationItem(BaseModel):
    degree: str = ""
    school: str = ""
    dates: str = ""


class ProjectItem(BaseModel):
    name: str = ""
    detail: str = ""


class PublicationItem(BaseModel):
    title: str = ""
    venue: str = ""
    year: str = ""
    url: str = ""


class ProfileLink(BaseModel):
    """A career-specific proof profile: GitHub, LeetCode, HackerRank,
    CodeChef, Codeforces, Kaggle, Stack Overflow, GitLab, Dribbble,
    Behance — or anything else via network="other"."""

    network: str = ""
    handle: str = ""
    url: str = ""


class Resume(BaseModel):
    name: str = ""
    email: str = ""
    phone: str = ""
    location: str = ""
    linkedin: str = ""
    website: str = ""
    summary: str = ""
    skills: list[str] = Field(default_factory=list)
    experience: list[ExperienceItem] = Field(default_factory=list)
    education: list[EducationItem] = Field(default_factory=list)
    projects: list[ProjectItem] = Field(default_factory=list)
    publications: list[PublicationItem] = Field(default_factory=list)
    certifications: list[str] = Field(default_factory=list)
    courses: list[str] = Field(default_factory=list)
    awards: list[str] = Field(default_factory=list)
    languages: list[str] = Field(default_factory=list)
    google_scholar: str = ""
    orcid: str = ""
    photo: str = ""
    profiles: list[ProfileLink] = Field(default_factory=list)
    raw_text: str = ""
    sections_found: list[str] = Field(default_factory=list)

    def plain(self) -> "Resume":
        """Copy with inline formatting tags removed, for parsers, scorers
        and matchers. Rendering keeps the tags; measurement never sees them."""
        from copy import deepcopy

        clean = deepcopy(self)
        clean.name = strip_inline_markup(clean.name)
        clean.email = strip_inline_markup(clean.email)
        clean.phone = strip_inline_markup(clean.phone)
        clean.location = strip_inline_markup(clean.location)
        clean.linkedin = strip_inline_markup(clean.linkedin)
        clean.website = strip_inline_markup(clean.website)
        clean.summary = strip_inline_markup(clean.summary)
        clean.skills = [strip_inline_markup(s) for s in clean.skills]
        for job in clean.experience:
            job.title = strip_inline_markup(job.title)
            job.company = strip_inline_markup(job.company)
            job.bullets = [strip_inline_markup(b) for b in job.bullets]
        for edu in clean.education:
            edu.degree = strip_inline_markup(edu.degree)
            edu.school = strip_inline_markup(edu.school)
            edu.dates = strip_inline_markup(edu.dates)
        for proj in clean.projects:
            proj.name = strip_inline_markup(proj.name)
            proj.detail = strip_inline_markup(proj.detail)
        for pub in clean.publications:
            pub.title = strip_inline_markup(pub.title)
            pub.venue = strip_inline_markup(pub.venue)
            pub.year = strip_inline_markup(pub.year)
        clean.certifications = [strip_inline_markup(c) for c in clean.certifications]
        clean.courses = [strip_inline_markup(c) for c in clean.courses]
        clean.awards = [strip_inline_markup(a) for a in clean.awards]
        clean.languages = [strip_inline_markup(lang) for lang in clean.languages]
        for p in clean.profiles:
            p.network = strip_inline_markup(p.network)
            p.handle = strip_inline_markup(p.handle)
            p.url = strip_inline_markup(p.url)
        return clean


class Profile(BaseModel):
    """Reusable career defaults: contact + summary + career blocks the user
    enters once in /profile and drops into any new resume."""

    phone: str = Field(default="", max_length=40)
    location: str = Field(default="", max_length=120)
    website: str = Field(default="", max_length=200)
    linkedin: str = Field(default="", max_length=200)
    summary: str = Field(default="", max_length=2000)
    skills: list[str] = Field(default_factory=list, max_length=100)
    experience: list[ExperienceItem] = Field(default_factory=list, max_length=50)
    education: list[EducationItem] = Field(default_factory=list, max_length=20)
    projects: list[ProjectItem] = Field(default_factory=list, max_length=20)
    certifications: list[str] = Field(default_factory=list, max_length=50)


class DimensionScore(BaseModel):
    key: str
    label: str
    score: int  # 0-100 for this dimension
    weight: int  # share of the total
    detail: str  # what was measured, with the numbers
    why: str  # why this dimension decides interviews
    fix: str  # the single most valuable change for this dimension


class ATSScore(BaseModel):
    score: int  # 0-100 overall
    verdict: Literal["strong", "fair", "needs_work"]
    dimensions: list[DimensionScore]
    matched_keywords: list[str] = Field(default_factory=list)
    missing_keywords: list[str] = Field(default_factory=list)
    matched_skills: list[str] = Field(default_factory=list)
    missing_skills: list[str] = Field(default_factory=list)


class Suggestion(BaseModel):
    area: str
    priority: Literal["high", "medium", "low"]
    what: str
    why: str
    fix: str


class ImprovementPlan(BaseModel):
    suggestions: list[Suggestion]
    quick_wins: list[str] = Field(default_factory=list)


class FormatInfo(BaseModel):
    id: str
    name: str
    best_for: str
    description: str
    layout: str = "classic"
    ats_safe: bool = True
    community: bool = False
    votes: int = 0
    career: str = "general"
    mine: bool = False
    suggested_theme: str = ""


class ThemeInfo(BaseModel):
    id: str
    name: str
    primary: str
    accent: str
    font_heading: str
    font_body: str
    best_for: str


class Recommendation(BaseModel):
    format_id: str
    theme_id: str
    reasons: list[str] = Field(default_factory=list)


class AIFinding(BaseModel):
    """One AI (or rules) ATS finding: guidance only, never rewritten prose."""

    area: Literal["format", "content", "relevance", "quality"]
    severity: Literal["high", "medium", "low"]
    location: str = ""  # e.g. "Skills", "Experience · PayQ bullet 2", "Header"
    issue: str = ""
    change_basis: str = ""  # what the user should change, not the changed text
    why: str = ""


class CommunityEvidence(BaseModel):
    """Anonymized peer story surfaced alongside AI guidance."""

    id: str = ""
    company: str = ""
    role: str = ""
    outcome: str = ""
    outcome_label: str = ""
    changes: list[str] = Field(default_factory=list)
    tips: list[str] = Field(default_factory=list)
    votes: int = 0


class AIReview(BaseModel):
    mode: Literal["ai", "rules"]
    engine_score: int = 0
    verdict: str = ""
    findings: list[AIFinding] = Field(default_factory=list)
    community: list[CommunityEvidence] = Field(default_factory=list)
    note: str = ""

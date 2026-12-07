"""Shared shapes: the parsed resume, the ATS verdict, the improvement plan."""
from typing import Literal

from pydantic import BaseModel, Field


class ExperienceItem(BaseModel):
    title: str = ""
    company: str = ""
    dates: str = ""
    bullets: list[str] = Field(default_factory=list)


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
    profiles: list[ProfileLink] = Field(default_factory=list)
    raw_text: str = ""
    sections_found: list[str] = Field(default_factory=list)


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

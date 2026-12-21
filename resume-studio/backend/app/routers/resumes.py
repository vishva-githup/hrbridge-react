"""HTTP surface: upload, score, improve, formats, render, recommend."""
from __future__ import annotations

import hashlib
import json
import re
import uuid

from typing import Annotated

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, UploadFile
from fastapi.responses import Response
from pydantic import BaseModel, Field

from app import accepted_patterns, ai_learn, ai_provider, auth, career_graph, custom_formats, jd_intel, matchmaker, quality, server_keys, share_store
from app.ats import score_ats
from app.clarity import check_clarity
from app.companies import known_companies, match_company
from app.cover import generate_cover_letter
from app.improve import build_improvements
from app.interview import build_prep
from app import interview_bank
from app.jd_decode import decode_jd
from app.jobs import ROLES, board_posts, match_all_roles, match_job_posts
from app.models import (
    AIReview,
    ATSScore,
    ImprovementPlan,
    Recommendation,
    Resume,
    Suggestion,
    strip_inline_markup,
)
from app.parsers import extract_text_docx, extract_text_pdf, parse_resume_text
from app.render import get_format, get_theme, render_docx, render_html
from app.rewrite import rewrite_resume_bullets, rewrite_summary
from app.tailor import tailor_check
from app.tailor_apply import propose_tailor
from app.templates_catalog import (
    CAREER_LABELS,
    FORMATS,
    THEMES,
    effective_recipe,
    recommend,
)

router = APIRouter()

# Upload guard: a resume file is kilobytes, never gigabytes. Reading the
# whole body into memory with no cap lets one big upload OOM the worker,
# so anything over the cap is rejected before parsing starts.
MAX_UPLOAD_BYTES = 10 * 1024 * 1024


async def _read_upload(file: UploadFile) -> bytes:
    data = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(
            status_code=413,
            detail="That file is over 10 MB. Export a smaller copy (or paste the text instead) and try again.",
        )
    return data


class ScoreRequest(BaseModel):
    resume: Resume
    job_description: str = ""


class ImproveRequest(BaseModel):
    resume: Resume
    job_description: str = ""
    company: str | None = None


class RenderRequest(BaseModel):
    resume: Resume
    format_id: str = "chronological"
    theme_id: str = "minimal"
    target_pages: int | None = None
    job_description: str = ""
    recipe: dict | None = None
    page_size: str = "A4"
    hidden_sections: list[str] = Field(default_factory=list)
    section_order: list[str] = Field(default_factory=list)


class RecommendRequest(BaseModel):
    resume: Resume
    job_description: str = ""
    company: str | None = None
    role: str | None = None


class UploadResponse(BaseModel):
    id: str
    resume: Resume
    pages: int = 0
    words: int = 0


@router.post("/resumes/upload", response_model=UploadResponse)
async def upload_resume(file: UploadFile = File(...)):  # noqa: B008 - FastAPI's documented File() default
    name = (file.filename or "").lower()
    data = await _read_upload(file)
    if not data:
        raise HTTPException(status_code=422, detail="That file came through empty. Please try uploading it again.")
    try:
        if name.endswith(".pdf"):
            text = extract_text_pdf(data)
        elif name.endswith((".docx", ".doc")):
            if name.endswith(".doc"):
                raise HTTPException(
                    status_code=422,
                    detail="This is an older .doc file, which we can't read. Re-save it as .docx and try again?",
                )
            text = extract_text_docx(data)
        elif name.endswith(".txt"):
            text = data.decode("utf-8", errors="replace")
        else:
            raise HTTPException(status_code=422, detail="We can read PDF, Word (.docx) and plain text files. Which one do you have?")
    except HTTPException:
        raise
    except Exception:  # noqa: BLE001 - any parse failure is a 422, never a 500
        raise HTTPException(status_code=422, detail="We couldn't read that file. Exporting a fresh copy from Word or Google Docs usually fixes it.")
    if not text.strip():
        raise HTTPException(status_code=422, detail="We couldn't find any readable text. This looks like a scanned image. A Word version works best, or you can paste the text in directly.")
    resume = parse_resume_text(text)
    _reject_non_resume(resume)
    rid = uuid.uuid4().hex[:12]
    pages = 0
    if name.endswith(".pdf"):
        try:
            from app.parsers import pdf_diagnostics

            pages = int(pdf_diagnostics(data).get("pages", 0))
        except Exception:  # noqa: BLE001 - page count is metadata, never blocking
            pass
    from app.parsers import normalize_spaced_lines

    return UploadResponse(id=rid, resume=resume, pages=pages, words=len(normalize_spaced_lines(text).split()))


def _reject_non_resume(resume: Resume) -> None:
    """A bank statement parses as clean text — but it is not a resume.
    Statements have phone numbers and papers have author emails, so
    contact alone proves nothing: a resume needs contact details PLUS
    at least one of experience, education, skills, projects — or a real
    summary (20+ words). Designer layouts that scramble extraction still
    land here instead of rejecting, as long as a career story exists.
    Anything less is rejected loudly instead of scoring garbage."""
    has_contact = bool((resume.email or "").strip() or (resume.phone or "").strip())
    has_substance = bool(
        resume.experience or resume.education or resume.skills or resume.projects
        or len((resume.summary or "").split()) >= 20
    )
    if not (has_contact and has_substance):
        raise HTTPException(
            status_code=422,
            detail="Hmm, this doesn't look like a resume yet. We need contact details plus "
                   "experience, education, or skills to work with. If it IS your resume, the "
                   "layout may have scrambled it on the way in: try the Word version, or paste "
                   "the text in directly.",
        )


@router.post("/resumes/diagnose")
async def diagnose_resume(file: UploadFile = File(...)):  # noqa: B008 - FastAPI's documented File() default
    """Name the failure mode of an unreadable file: page count, words per
    page, image-only pages. Always 200 — a diagnosis is not an error, and
    the intake recovery card renders straight from it."""
    from app.parsers import pdf_diagnostics

    name = (file.filename or "").lower()
    data = await _read_upload(file)
    if not data:
        return {"readable": False, "pages": 0, "total_words": 0, "image_pages": 0,
                "kind": "empty",
                "message": "That file came through empty. Please try uploading it again."}
    if not name.endswith(".pdf"):
        return {"readable": True, "pages": 0, "total_words": 0, "image_pages": 0,
                "kind": "other",
                "message": "Only PDFs need diagnosing: Word and text files either read or say why."}
    diag = pdf_diagnostics(data)
    if diag["readable"]:
        return {**diag, "kind": "readable",
                "message": f"That PDF reads fine ({diag['pages']} page(s), {diag['total_words']} words). The problem is elsewhere, sorry about that."}
    if diag["pages"] > 1 and diag["image_pages"] > 0:
        message = (f"{diag['pages']} pages, almost no readable text. This looks like scanned images, "
                   "which no parser can read. A Word version works best.")
    elif diag["image_pages"] > 0:
        message = ("Almost no readable text. This looks like a scanned image, which no parser can read. "
                   "A Word version works best.")
    elif diag["pages"] > 1:
        message = (f"{diag['pages']} pages but very little text came out. Photos or graphics may be covering it. "
                   "A Word version works best.")
    else:
        message = ("Very little text came out of that PDF. Photos or graphics may be covering it. "
                   "A Word version works best.")
    return {**diag, "kind": "image_pdf", "message": message}


@router.post("/resumes/parse-text", response_model=UploadResponse)
async def parse_text(text: str = Form(...)):
    if not text.strip():
        raise HTTPException(status_code=422, detail="Paste your resume text first: anything you've got, we'll take it from there.")
    if len(text) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="That paste is over 10 MB. Trim it to the resume itself and try again.")
    resume = parse_resume_text(text)
    _reject_non_resume(resume)
    rid = uuid.uuid4().hex[:12]
    return UploadResponse(id=rid, resume=resume)


@router.post("/ats/score", response_model=ATSScore)
async def ats_score(body: ScoreRequest):
    if not body.job_description.strip():
        raise HTTPException(status_code=422, detail="Paste the job description to score against.")
    return score_ats(body.resume, body.job_description)


def _client_key(x_client_key: str | None) -> str | None:
    value = (x_client_key or "").strip()
    return value[:64] if value else None


def _area_key(area: str) -> str:
    return area.lower().replace(" ", "_")


def _optional_user(authorization: Annotated[str | None, Header()] = None) -> dict:
    """Best-effort current user for public catalog routes (never requires)."""
    if not authorization or not authorization.lower().startswith("bearer "):
        return {}
    return auth.get_user_by_token(authorization[7:].strip()) or {}


def _owner_keys(x_client_key: str | None, user_id: str = "") -> list[str]:
    """Ownership keys to try, account first: formats submitted while signed
    in are owned by the account (``user:<id>``); older browser-key records
    remain reachable from the same browser as a fallback."""
    keys: list[str] = []
    if user_id:
        keys.append(f"user:{user_id}")
    client = _client_key(x_client_key) or ""
    if client and client not in keys:
        keys.append(client)
    return keys


def _detail_for_keys(format_id: str, keys: list[str]) -> dict | None:
    for key in keys:
        detail = custom_formats.get_detail(format_id, key)
        if detail is not None:
            return detail
    return None


def _resolve_recipe(format_id: str, recipe: dict | None, owner_key: str | None, user_id: str = "") -> dict | None:
    """A recipe override (Studio preview) wins; otherwise a custom format
    id resolves only when it is public or owned by the caller (account or
    legacy browser key)."""
    if recipe is not None:
        try:
            return custom_formats.validate_recipe(recipe)
        except ValueError as exc:
            raise HTTPException(status_code=422, detail=str(exc))
    if format_id.startswith("custom_"):
        detail = _detail_for_keys(format_id, _owner_keys(owner_key, user_id))
        if detail is None:
            raise HTTPException(status_code=422, detail="Unknown custom format.")
        return detail["recipe"]
    return None


@router.post("/improve", response_model=ImprovementPlan)
async def improve(body: ImproveRequest,
                  user: Annotated[dict, Depends(auth.get_current_user)],
                  x_client_key: str | None = Header(default=None)):
    if not body.job_description.strip():
        raise HTTPException(status_code=422, detail="Paste the job description so fixes can target it.")
    scored = score_ats(body.resume, body.job_description)
    profile = match_company(body.company)
    plan = build_improvements(
        body.resume, body.job_description, scored.missing_keywords,
        company_rules=profile.rules,
    )
    if profile.key != "generic":
        plan.suggestions.insert(
            0,
            Suggestion(
                area=f"Target: {profile.label}",
                priority="high",
                what=f"You are aiming at {profile.label}.",
                why="Big employers filter for their own signals on top of the generic ATS scan.",
                fix=" / ".join(profile.tips),
            ),
        )
    # Learned ordering: what this user (and the crowd) actually applies
    # floats to the top within its priority band. Priorities never move —
    # learning reorders, it does not overrule. Identity is the account id
    # (the same scope feedback writes to), browser key only as fallback.
    user_key = str(user.get("id") or "") or _client_key(x_client_key)
    order = {"high": 0, "medium": 1, "low": 2}
    boosted = []
    for index, suggestion in enumerate(plan.suggestions):
        boost = ai_learn.blended_boost(user_key, "fix_area", _area_key(suggestion.area))
        boosted.append((order.get(suggestion.priority, 2), -boost, index, suggestion))
    boosted.sort(key=lambda item: (item[0], item[1], item[2]))
    plan.suggestions = [item[3] for item in boosted]
    return plan


@router.get("/formats")
async def list_formats(x_client_key: str | None = Header(default=None),
                       user: dict = Depends(_optional_user)):
    """Built-ins plus community formats: public ones for everybody, plus
    the caller's own private drafts (account-owned or legacy browser-key)."""
    merged = [f.model_dump() for f in FORMATS]
    seen = {f["id"] for f in merged}
    owner = _client_key(x_client_key) or ""
    for custom in custom_formats.list_public_formats(owner_key=owner):
        dumped = custom.model_dump()
        dumped["community"] = True
        if dumped["id"] not in seen:
            merged.append(dumped)
            seen.add(dumped["id"])
    for key in _owner_keys(x_client_key, str(user.get("id") or "")):
        for own in custom_formats.list_owner_formats(key):
            dumped = own.model_dump()
            dumped["community"] = True
            if dumped["id"] not in seen:
                merged.append(dumped)
                seen.add(dumped["id"])
    return {"formats": merged, "careers": CAREER_LABELS}


class CustomFormatRequest(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    best_for: str = Field(default="", max_length=80)
    description: str = Field(default="", max_length=280)
    recipe: dict
    public: bool = False
    career: str = Field(default="general", max_length=32)


@router.post("/formats/custom")
async def submit_custom_format(body: CustomFormatRequest,
                               user: Annotated[dict, Depends(auth.get_current_user)],
                               x_client_key: str | None = Header(default=None)):
    """Publish a Format-Studio recipe. ``public=True`` is explicit consent:
    the format lists for everybody. Otherwise only its account owner sees it."""
    try:
        owner = _owner_keys(x_client_key, str(user.get("id") or ""))[0]
        return custom_formats.submit_format(
            owner, body.name, body.best_for,
            body.description, body.recipe, body.public, body.career,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


class ImportTemplateRequest(BaseModel):
    template: dict


@router.post("/formats/custom/import")
async def import_template(body: ImportTemplateRequest,
                          user: Annotated[dict, Depends(auth.get_current_user)],
                          x_client_key: str | None = Header(default=None)):
    """Import a template file exported from Studio (or a bare recipe).

    Accepts {"app": "hrbridge-resume-studio", "version": 1, "template": {...}}
    as well as a bare {"layout": ..., "order": [...]} recipe. Imports are
    always private first — publish explicitly if you want to share.
    """
    try:
        normalized = custom_formats.normalize_template(body.template)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    public = bool(body.template.get("public", False)) if isinstance(body.template, dict) else False
    try:
        owner = _owner_keys(x_client_key, str(user.get("id") or ""))[0]
        return custom_formats.submit_format(
            owner, normalized["name"], normalized["best_for"],
            normalized["description"], normalized["recipe"], public, normalized["career"],
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


@router.get("/formats/{format_id}/recipe")
async def format_recipe(format_id: str,
                        user: Annotated[dict, Depends(auth.get_current_user)],
                        x_client_key: str | None = Header(default=None)):
    """The recipe a format renders as — for Studio's start-from/import flows.

    Built-ins resolve from the render defaults; custom formats resolve when
    public or owned by the caller.
    """
    if format_id.startswith("custom_"):
        detail = _detail_for_keys(format_id, _owner_keys(x_client_key, str(user.get("id") or "")))
        if detail is None:
            raise HTTPException(status_code=404, detail="Format not found.")
        return {"id": detail["id"], "name": detail["name"], "recipe": detail["recipe"],
                "career": detail["career"], "mine": detail["mine"], "public": detail["public"]}
    try:
        recipe = effective_recipe(format_id)
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))
    info = next((f for f in FORMATS if f.id == format_id), None)
    return {"id": format_id, "name": info.name if info else format_id,
            "recipe": recipe, "career": info.career if info else "general",
            "mine": False, "public": True}


@router.get("/formats/custom/{format_id}/export")
async def export_template(format_id: str,
                          user: Annotated[dict, Depends(auth.get_current_user)],
                          x_client_key: str | None = Header(default=None)):
    """Download wrapper for a custom template (public or owner only)."""
    last_exc: ValueError | None = None
    for key in _owner_keys(x_client_key, str(user.get("id") or "")):
        try:
            return custom_formats.export_template(format_id, key)
        except ValueError as exc:
            last_exc = exc
    raise HTTPException(status_code=404, detail=str(last_exc or "Format not found."))


@router.delete("/formats/custom/{format_id}")
async def delete_custom_format(format_id: str,
                               user: Annotated[dict, Depends(auth.get_current_user)],
                               x_client_key: str | None = Header(default=None)):
    """Delete your own template (public or private). Account or legacy
    browser ownership must match."""
    last_exc: ValueError | None = None
    for key in _owner_keys(x_client_key, str(user.get("id") or "")):
        try:
            custom_formats.delete_format(format_id, key)
            return {"ok": True}
        except ValueError as exc:
            last_exc = exc
    raise HTTPException(status_code=404 if last_exc and "not found" in str(last_exc).lower() else 403,
                        detail=str(last_exc or "Only the owner can delete this template."))


@router.post("/formats/custom/{format_id}/upvote")
async def upvote_custom_format(format_id: str, x_client_key: str | None = Header(default=None)):
    try:
        return custom_formats.upvote(format_id, _client_key(x_client_key) or "")
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


@router.get("/themes")
async def list_themes():
    return {"themes": [t.model_dump() for t in THEMES]}


@router.post("/recommend", response_model=Recommendation)
async def recommend_route(body: RecommendRequest):
    jd = body.job_description
    if body.role:
        jd = f"{body.role}. {jd}"
    return recommend(body.resume, jd, body.company)


@router.get("/companies")
async def list_companies():
    return {"companies": known_companies()}


@router.get("/page-sizes")
async def list_page_sizes():
    """Paper sizes the resume can be laid out for (preview + DOCX)."""
    from app.render import PAGE_SIZES, page_area_factor

    return {"page_sizes": [
        {"id": size, "label": str(spec["label"]), "width_mm": spec["width_mm"],
         "height_mm": spec["height_mm"], "area_factor": page_area_factor(size)}
        for size, spec in PAGE_SIZES.items()
    ]}


class RenderResponse(BaseModel):
    html: str
    format: dict
    theme: dict
    fitted: bool = False
    plan: dict | None = None
    page_size: str = "A4"
    hidden_sections: list[str] = Field(default_factory=list)


class FitRequest(BaseModel):
    resume: Resume
    job_description: str = ""
    target_pages: int = 1
    page_size: str = "A4"
    hidden_sections: list[str] = Field(default_factory=list)


def _prepare_resume(body: RenderRequest | FitRequest) -> tuple[Resume, str, list[str]]:
    """Validate page size + hidden sections, return (resume, size, hidden).

    User-hidden sections are emptied before page-fit so the fitter never
    spends budget on ruled-out content.
    """
    from app.render import (
        normalize_hidden_sections,
        normalize_page_size,
        with_hidden_sections,
    )

    try:
        size = normalize_page_size(body.page_size)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    try:
        hidden = normalize_hidden_sections(body.hidden_sections)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    return with_hidden_sections(body.resume, hidden), size, hidden


@router.post("/fit-to-pages")
async def fit_to_pages(body: FitRequest):
    """Map the resume onto a page budget, JD-priority first.

    Returns the fitted resume plus the kept/dropped plan with reasons.
    Respects page_size (A3 holds ~2× A4) and hidden_sections.
    """
    from app.page_fit import ALLOWED_PAGES, plan_fit

    if body.target_pages not in ALLOWED_PAGES:
        raise HTTPException(status_code=422, detail=f"target_pages must be one of {list(ALLOWED_PAGES)}")
    resume, size, _hidden = _prepare_resume(body)
    try:
        result = plan_fit(resume, body.job_description, body.target_pages, size)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    fitted = result.pop("resume")
    assert hasattr(fitted, "model_dump")
    return {"resume": fitted.model_dump(), **{k: v for k, v in result.items() if k != "resume"}}


# Render cache: the editor re-renders on every editing pause, and identical
# inputs (same resume, design, order, visibility, fit budget) recur within a
# session. Keyed by a hash of every input that changes the HTML, capped FIFO.
_RENDER_CACHE: dict[str, tuple] = {}
_RENDER_CACHE_MAX = 256


def _render_cache_key(resume, body, recipe, size, section_order, hidden) -> str:
    payload = json.dumps({
        "resume": resume.model_dump(),
        "format_id": body.format_id,
        "theme_id": body.theme_id,
        "recipe": recipe or {},
        "page_size": size,
        "section_order": section_order or [],
        "hidden": sorted(hidden),
        "target_pages": body.target_pages,
        "jd": body.job_description or "",
    }, sort_keys=True, default=str)
    return hashlib.sha256(payload.encode()).hexdigest()


@router.post("/render", response_model=RenderResponse)
async def render(body: RenderRequest,
                 user: Annotated[dict, Depends(auth.get_current_user)],
                 x_client_key: str | None = Header(default=None)):
    resume, size, hidden = _prepare_resume(body)
    recipe = _resolve_recipe(body.format_id, body.recipe, _client_key(x_client_key), str(user.get("id") or ""))
    from app.render import normalize_section_order
    section_order = normalize_section_order(body.section_order)
    cache_key = _render_cache_key(resume, body, recipe, size, section_order, hidden)
    cached = _RENDER_CACHE.get(cache_key)
    if cached is not None:
        html, fitted, plan = cached
        return RenderResponse(
            html=html,
            format=get_format(body.format_id),
            theme=get_theme(body.theme_id),
            fitted=fitted,
            plan=plan,
            page_size=size,
            hidden_sections=hidden,
        )
    plan: dict | None = None
    fitted = False
    if body.target_pages is not None:
        from app.page_fit import ALLOWED_PAGES, plan_fit

        if body.target_pages not in ALLOWED_PAGES:
            raise HTTPException(status_code=422, detail=f"target_pages must be one of {list(ALLOWED_PAGES)}")
        result = plan_fit(resume, body.job_description, body.target_pages, size)
        resume = result["resume"]
        fitted = True
        plan = {k: v for k, v in result.items() if k != "resume"}
    html = render_html(resume, body.format_id, body.theme_id, recipe, size, section_order)
    _RENDER_CACHE[cache_key] = (html, fitted, plan)
    while len(_RENDER_CACHE) > _RENDER_CACHE_MAX:
        _RENDER_CACHE.pop(next(iter(_RENDER_CACHE)))
    return RenderResponse(
        html=html,
        format=get_format(body.format_id),
        theme=get_theme(body.theme_id),
        fitted=fitted,
        plan=plan,
        page_size=size,
        hidden_sections=hidden,
    )


class MilestoneRequest(BaseModel):
    kind: str = ""
    fingerprint: str = ""


@router.post("/events/milestone")
async def log_milestone(body: MilestoneRequest,
                        user: Annotated[dict, Depends(auth.get_current_user)]):
    """First-party funnel beacon: the client reports scored/edited/designed
    and print exports, which otherwise never leave the device. Stored as
    ai_events rows (kind milestone:<kind>, key = resume fingerprint hash)."""
    kind = body.kind.strip().lower()
    if kind not in ("scored", "edited", "designed", "export_print"):
        raise HTTPException(status_code=422, detail="Unknown milestone kind.")
    ai_learn.log_event(str(user.get("id") or ""), f"milestone:{kind}", body.fingerprint.strip()[:64], "")
    return {"ok": True}


@router.post("/export-docx")
async def export_docx(body: RenderRequest,
                      user: Annotated[dict, Depends(auth.get_current_user)],
                      x_client_key: str | None = Header(default=None)):
    resume, size, _hidden = _prepare_resume(body)
    recipe = _resolve_recipe(body.format_id, body.recipe, _client_key(x_client_key), str(user.get("id") or ""))
    if body.target_pages is not None:
        from app.page_fit import ALLOWED_PAGES, plan_fit

        if body.target_pages not in ALLOWED_PAGES:
            raise HTTPException(status_code=422, detail=f"target_pages must be one of {list(ALLOWED_PAGES)}")
        resume = plan_fit(resume, body.job_description, body.target_pages, size)["resume"]
    from app.render import normalize_section_order
    section_order = normalize_section_order(body.section_order)
    data = render_docx(resume, body.format_id, body.theme_id, recipe, size, section_order)
    # Header-safe filename: ASCII slug for legacy clients plus an RFC 5987
    # filename* carrying the real (possibly non-Latin) name. Raw names with
    # quotes/newlines/non-Latin-1 chars must never reach the header value.
    import unicodedata
    from urllib.parse import quote

    raw_name = (body.resume.name or "resume").strip() or "resume"
    ascii_name = unicodedata.normalize("NFKD", raw_name).encode("ascii", "ignore").decode("ascii")
    ascii_name = re.sub(r"[^A-Za-z0-9._-]+", "_", ascii_name).strip("._").lower() or "resume"
    full_name = f"{raw_name}_{body.format_id}.docx"
    disposition = (
        f'attachment; filename="{ascii_name}_{body.format_id}.docx"; '
        f"filename*=UTF-8''{quote(full_name)}"
    )
    return Response(
        content=data,
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={"Content-Disposition": disposition},
    )


class FeedbackRequest(BaseModel):
    kind: str = Field(min_length=1, max_length=64)
    key: str = Field(default="", max_length=200)
    positive: bool = True


class JobsMatchRequest(BaseModel):
    resume: Resume
    posts: list[dict] = Field(default_factory=list)


class RewriteRequest(BaseModel):
    resume: Resume
    role: str = ""


@router.get("/ai/insights")
async def ai_insights(user: dict = Depends(_optional_user),
                      x_client_key: str | None = Header(default=None)):
    """What the system has learned so far — shown to the user, never hidden."""
    return ai_learn.insights(str(user.get("id") or "") or _client_key(x_client_key))


@router.post("/ai/feedback")
async def ai_feedback(body: FeedbackRequest,
                      user: Annotated[dict, Depends(auth.get_current_user)],
                      x_client_key: str | None = Header(default=None)):
    """One explicit verdict becomes permanent, bounded learning. Accepted
    kinds: fix_applied, fix_dismissed, rewrite_accepted, rewrite_rejected,
    rewrite_style (key xyz|action), keyword_added, format_chosen,
    theme_chosen. Attributed to the signed-in account, so the admin
    portal's action feed can show who did what."""
    kind = body.kind.strip().lower()
    if kind not in {
        "fix_applied", "fix_dismissed", "rewrite_accepted", "rewrite_rejected",
        "rewrite_style", "keyword_added", "format_chosen", "theme_chosen",
    }:
        raise HTTPException(status_code=422, detail=f"Unknown feedback kind: {body.kind}")
    user_key = str(user.get("id") or "") or _client_key(x_client_key)
    positive = body.positive
    if kind in ("fix_dismissed", "rewrite_rejected"):
        positive = False
    ai_learn.record_feedback(user_key, kind, body.key.strip().lower()[:200], positive)
    return {"ok": True}


class JDIntelRequest(BaseModel):
    job_description: str = ""
    company: str = ""
    role: str = ""


class CareerIn(BaseModel):
    resume: Resume


class CareerGapsIn(BaseModel):
    resume: Resume
    job_description: str = ""
    company: str = ""
    role: str = ""


class MatchIn(BaseModel):
    resume: Resume
    job_description: str = ""
    company: str = ""
    role: str = ""


class PickIn(BaseModel):
    resume: Resume
    job_description: str = ""
    max_bullets: int = 12


class OutcomeIn(BaseModel):
    kind: str = ""
    company: str = ""
    role: str = ""
    format_id: str = ""
    detail: str = ""
    application_id: str = ""


@router.post("/match/rank-bullets")
async def match_rank_bullets(body: MatchIn,
                             user: Annotated[dict, Depends(auth.get_current_user)]):
    """Evidence-ranked bullets (item 15): every bullet scored against the
    posting's weighted requirements, with the requirement ids as basis."""
    _ = user
    return matchmaker.rank_bullets(body.resume, body.job_description)


@router.post("/match/pick-for-pages")
async def match_pick_for_pages(body: PickIn,
                               user: Annotated[dict, Depends(auth.get_current_user)]):
    """Best bullet set for the page budget (item 15): relevance first."""
    _ = user
    return matchmaker.pick_for_pages(body.resume, body.job_description, body.max_bullets)


@router.post("/match/variants")
async def match_variants(body: MatchIn,
                         user: Annotated[dict, Depends(auth.get_current_user)]):
    """Multi-variant bullets (item 16): outcome-first, scope-first and
    technical-depth angles, structured — facts never invented."""
    _ = user
    return {"variants": matchmaker.bullet_variants(body.resume)}


@router.post("/match/positioning")
async def match_positioning(body: MatchIn,
                            user: Annotated[dict, Depends(auth.get_current_user)]):
    """Positioning statement (item 17) built from the strongest real overlap."""
    _ = user
    return matchmaker.positioning_statement(body.resume, body.job_description, body.role)


@router.post("/match/strategy")
async def match_strategy(body: MatchIn,
                         user: Annotated[dict, Depends(auth.get_current_user)]):
    """Section strategy (item 18): order and weighting with reasons."""
    _ = user
    return matchmaker.section_strategy(body.resume, body.role, body.job_description)


@router.post("/match/coherence")
async def match_coherence(body: MatchIn,
                          user: Annotated[dict, Depends(auth.get_current_user)]):
    """Narrative coherence (item 19): one story, diluters flagged."""
    _ = user
    return matchmaker.narrative_coherence(body.resume, body.role, body.job_description)


@router.post("/quality/claims")
async def quality_claims(body: MatchIn,
                         user: Annotated[dict, Depends(auth.get_current_user)]):
    """Claim verifier (item 20): numbers and superlatives must trace to evidence."""
    _ = user
    return quality.verify_claims(body.resume)


@router.post("/quality/screening")
async def quality_screening(body: MatchIn,
                            user: Annotated[dict, Depends(auth.get_current_user)]):
    """Simulated screening (item 21): ATS parse, recruiter skim, hiring-manager read."""
    _ = user
    return quality.simulated_screening(body.resume, body.job_description)


@router.post("/quality/interview-readiness")
async def quality_interview_readiness(body: MatchIn,
                                      user: Annotated[dict, Depends(auth.get_current_user)]):
    """Interview readiness (item 22): the follow-up each bullet invites."""
    _ = user
    return quality.interview_readiness(body.resume)


@router.post("/outcomes")
async def log_outcome(body: OutcomeIn,
                      user: Annotated[dict, Depends(auth.get_current_user)]):
    """Outcome learning (item 23): log callbacks and rejects per format."""
    try:
        return quality.log_outcome(str(user.get("id") or ""), body.kind,
                                   body.company, body.role, body.format_id, body.detail, body.application_id)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


@router.get("/outcomes/summary")
async def outcomes_summary(user: Annotated[dict, Depends(auth.get_current_user)]):
    """What wins: outcome counts overall and win rate by format."""
    return quality.outcome_summary(str(user.get("id") or ""))


def _career_user_id(user: dict) -> str:
    return str(user.get("id") or "")


@router.post("/career/graph")
async def career_graph_build(body: CareerIn,
                             user: Annotated[dict, Depends(auth.get_current_user)]):
    """Build and store the knowledge graph (item 12) from this resume."""
    from app import db as store

    graph = career_graph.build_graph(body.resume)
    voice = career_graph.voice_profile(body.resume)
    store.execute(
        "INSERT INTO career_graphs (user_id, graph_json, voice_json, updated_at)"
        " VALUES (%s, %s, %s, %s)"
        " ON CONFLICT (user_id) DO UPDATE SET graph_json = EXCLUDED.graph_json,"
        " voice_json = EXCLUDED.voice_json, updated_at = EXCLUDED.updated_at",
        (_career_user_id(user), json.dumps(graph), json.dumps(voice), store.now()),
    )
    return {"graph": graph, "voice": voice}


@router.get("/career/graph")
async def career_graph_get(user: Annotated[dict, Depends(auth.get_current_user)]):
    """The stored graph, or 404 with guidance to build one from the editor."""
    from app import db as store

    row = store.fetchone(
        "SELECT graph_json, voice_json, updated_at FROM career_graphs WHERE user_id = %s",
        (_career_user_id(user),),
    )
    if row is None:
        raise HTTPException(status_code=404, detail="No career graph yet. Build one from your current resume.")
    try:
        graph = json.loads(str(row.get("graph_json") or "{}"))
        voice = json.loads(str(row.get("voice_json") or "{}"))
    except Exception:  # noqa: BLE001 - a corrupt row reads empty, never 500s
        graph, voice = {}, {}
    return {"graph": graph, "voice": voice, "updated_at": float(row.get("updated_at") or 0)}


@router.post("/career/intake")
async def career_intake(body: CareerIn,
                        user: Annotated[dict, Depends(auth.get_current_user)]):
    """Adaptive intake questions (item 9) for this resume."""
    _ = user
    return {"questions": career_graph.intake_questions(body.resume)}


@router.post("/career/voice")
async def career_voice(body: CareerIn,
                       user: Annotated[dict, Depends(auth.get_current_user)]):
    """Voice profile (item 14): how you write, so drafts match it."""
    _ = user
    return {"voice": career_graph.voice_profile(body.resume)}


@router.post("/career/work-trail")
async def career_work_trail(body: CareerIn,
                            user: Annotated[dict, Depends(auth.get_current_user)]):
    """Work-trail mining (item 10): forgotten evidence + link checklist."""
    _ = user
    return {"trails": career_graph.work_trail(body.resume)}


@router.post("/career/hidden-strengths")
async def career_hidden_strengths(body: CareerIn,
                                  user: Annotated[dict, Depends(auth.get_current_user)]):
    """Hidden strengths (item 11) with framing for the target role."""
    _ = user
    return {"strengths": career_graph.hidden_strengths(body.resume)}


@router.post("/career/gaps")
async def career_gaps(body: CareerGapsIn,
                      user: Annotated[dict, Depends(auth.get_current_user)]):
    """Gap map (item 13): addressable / bridgeable / never-claim."""
    _ = user
    winning = jd_intel.winning_profile(body.company, body.role, body.job_description)
    return {"gaps": career_graph.gap_map(body.resume, winning, body.job_description),
            "winning_sample": winning["sample_size"]}


@router.post("/jd/intel")
async def jd_intel_report(body: JDIntelRequest):
    """Job-side dossier: hidden requirements, language map, level,
    role risks, company brief, similar postings, winning profile and
    team brief. Deterministic — no AI key needed, every finding cites
    the posting lines it came from."""
    return jd_intel.analyze_jd(body.job_description, body.company, body.role)


@router.post("/jobs/match")
async def jobs_match(body: JobsMatchRequest):
    """Rank the built-in role catalog, the admin-curated board and
    user-pasted posts, head to head."""

    catalog = [
        {
            "key": match.key, "title": match.title, "field": match.field,
            "score": match.score, "matched_skills": match.matched_skills,
            "missing_skills": match.missing_skills, "verdict": match.verdict,
        }
        for match in match_all_roles(body.resume)
    ]
    board = [
        {"title": f"{p['title']} · {p['company']}" if p.get("company") else p["title"],
         "description": p.get("description", "")}
        for p in board_posts()
    ]
    pasted = match_job_posts(body.resume, body.posts) if body.posts else []
    board_ranked = match_job_posts(body.resume, board) if board else []
    posts = sorted(board_ranked + pasted, key=lambda r: r["score"], reverse=True)
    return {"roles": catalog, "posts": posts}


@router.post("/rewrite/bullets")
async def rewrite_bullets(body: RewriteRequest,
                          user: Annotated[dict, Depends(auth.get_current_user)],
                          x_client_key: str | None = Header(default=None)):
    """Two candidate rewrites per weak bullet, learning-ranked, plus a
    summary assembled from the resume's own facts."""

    user_key = str(user.get("id") or "") or _client_key(x_client_key)
    return {
        "bullets": rewrite_resume_bullets(body.resume, user_key),
        "summary": rewrite_summary(body.resume, body.role),
    }


class CoverRequest(BaseModel):
    resume: Resume
    job_description: str = ""
    company: str = ""
    role: str = ""


@router.post("/cover-letter")
async def cover_letter(body: CoverRequest):
    """A tailored cover letter assembled from the resume's own facts."""
    if not body.job_description.strip():
        raise HTTPException(status_code=422, detail="Paste the job description so the letter can target it.")
    return generate_cover_letter(body.resume, body.job_description, body.company, body.role)


class InterviewRequest(BaseModel):
    resume: Resume
    job_description: str = ""


@router.post("/interview-prep")
async def interview_prep(body: InterviewRequest):
    """STAR stories from the resume's own bullets plus likely questions."""
    return build_prep(body.resume, body.job_description)


class CompanyQuestionsRequest(BaseModel):
    company: str = ""
    role: str = ""
    job_description: str = ""
    resume: Resume | None = None


@router.post("/interview/company-questions")
def company_interview_questions(body: CompanyQuestionsRequest):
    """Questions real people say they were asked at this company.

    Read from public pages with their source attached; when the web gives
    nothing, the standard questions for the role are returned and labelled
    as patterns. Nothing is written that was not found or is not a standard
    question for the role.
    """
    if not body.company.strip() and not body.role.strip():
        raise HTTPException(status_code=422, detail="Type the company you are interviewing for.")
    return interview_bank.company_questions(
        body.company, body.role, body.job_description, body.resume
    )


@router.get("/interview/companies")
def interview_cached_companies():
    """Distinct companies and roles already answered and cached — powers
    the interview dropdowns with what people actually asked about, plus
    the full role catalog so the list never depends on cache hits."""
    cached = interview_bank.list_cached_pairs()
    catalog = [r.title for r in ROLES]
    return {**cached, "catalog_roles": catalog}


class AnswerCheckRequest(BaseModel):
    question: str = ""
    answer: str = ""
    job_description: str = ""
    company: str = ""
    role: str = ""
    resume: Resume | None = None
    provider: str = "auto"
    api_key: str = ""
    model: str = ""
    base_url: str = ""


@router.post("/interview/check-answer")
def check_interview_answer(body: AnswerCheckRequest):
    """Judge the candidate's own answer.

    The AI reads the question, the answer, the job post and the candidate's
    own resume, and says whether the answer holds up for that question. The
    built-in rubric is the floor: it grounds the AI's judgement and runs
    on its own when no provider is enabled. Nothing is written for the
    candidate, and facts quoted back are verbatim from their resume.
    """
    if not body.answer.strip():
        raise HTTPException(status_code=422, detail="Write your answer first. The checker reads your words.")
    if not body.question.strip():
        raise HTTPException(status_code=422, detail="The checker needs the question it is judging.")
    return ai_provider.run_answer_check(
        body.question, body.answer, body.job_description, body.company, body.role,
        body.resume, body.provider, body.api_key, body.model, body.base_url,
    )


class TailorRequest(BaseModel):
    resume: Resume
    job_description: str = ""


@router.post("/tailor-check")
async def tailor_check_route(body: TailorRequest):
    """Per-requirement fit: matched / partial / missing with evidence."""
    if not body.job_description.strip():
        raise HTTPException(status_code=422, detail="Paste the job description to check against.")
    return tailor_check(body.resume, body.job_description)


class TailorApplyRequest(BaseModel):
    resume: Resume
    job_description: str = ""
    company: str = ""
    role: str = ""


@router.post("/tailor-apply")
async def tailor_apply(body: TailorApplyRequest):
    """One-click honest tailor: a proposed resume plus the change list.
    Nothing is invented — the user accepts per change in the UI."""
    if not body.job_description.strip():
        raise HTTPException(status_code=422, detail="Paste the job description to tailor against.")
    return propose_tailor(body.resume, body.job_description, body.company, body.role)


class ClarityRequest(BaseModel):
    resume: Resume


@router.post("/clarity")
async def clarity(body: ClarityRequest):
    """Buzzwords, bloat, and passive openers — per bullet, with fixes."""
    return check_clarity(body.resume)


class JdDecodeRequest(BaseModel):
    job_description: str = ""


@router.post("/jd/decode")
async def jd_decode(body: JdDecodeRequest):
    """What the post actually demands: must-haves, nice-to-haves, logistics."""
    if not body.job_description.strip():
        raise HTTPException(status_code=422, detail="Paste the job description to decode.")
    return decode_jd(body.job_description)


@router.post("/ats/parser-view")
async def parser_view(body: ScoreRequest):
    """How the ATS reads this resume: plain text, word count, sections."""
    from app.ats import _resume_text

    text = _resume_text(body.resume) or body.resume.raw_text
    words = len(text.split())
    return {
        "text": text[:8000],
        "words": words,
        "sections": body.resume.sections_found,
        "one_page": words <= 600,
    }


class AssistRequest(BaseModel):
    resume: Resume
    job_description: str = ""
    task: str = "review"
    selection: str = ""
    provider: str = "none"
    api_key: str = ""
    model: str = ""
    base_url: str = ""
    company: str = ""
    role: str = ""


@router.get("/ai/providers")
async def ai_providers():
    """Assistant providers with server-side keys. Only *enabled* providers
    are listed, and never with key material — model names and labels only."""
    enabled = {p["provider"] for p in server_keys.list_masked() if p["enabled"]}
    public = [
        {k: v for k, v in p.items() if k != "key_hint"}
        for p in ai_provider.PROVIDERS
        if p["id"] == "none" or p["id"] in enabled
    ]
    return {"providers": public, "tasks": ai_provider.TASKS}


@router.post("/ai/assist")
async def ai_assist(body: AssistRequest):
    """Docked AI copilot: review / rewrite / summary / cover / interview /
    template guidance. Falls back to built-in rules with no key."""
    return ai_provider.run_assist(
        body.resume, body.job_description, body.task, body.selection,
        body.provider, body.api_key, body.model, body.base_url,
        company=body.company, role=body.role,
    )


class AIReviewRequest(BaseModel):
    resume: Resume
    job_description: str = ""
    company: str = ""
    role: str = ""
    provider: str = "none"
    api_key: str = ""
    model: str = ""
    base_url: str = ""


@router.post("/ats/ai-review", response_model=AIReview)
async def ats_ai_review(body: AIReviewRequest):
    """AI-assisted ATS review: engine facts first, AI judgment second.

    Returns per-area findings (format, content, relevance, quality) with
    change_basis guidance — what to change and how to think about it.
    Never rewritten prose: the user always supplies the words and numbers.
    """
    return ai_provider.run_ats_review(
        body.resume, body.job_description, body.company, body.role,
        body.provider, body.api_key, body.model, body.base_url,
    )


class AIWritingRequest(BaseModel):
    resume: Resume
    provider: str = "auto"
    api_key: str = ""
    model: str = ""
    base_url: str = ""


@router.post("/content/ai-writing")
def content_ai_writing(body: AIWritingRequest):
    """Check whether the resume reads AI-written.

    The fingerprint rubric is the floor: it runs with no provider and
    grounds the AI's judgement. The response is advisory — bands with
    reasons and verbatim quotes, never a fake probability, never
    rewritten lines, and it never blocks export.
    """
    return ai_provider.run_ai_writing_check(
        body.resume, body.provider, body.api_key, body.model, body.base_url,
    )


class PatternsRequest(BaseModel):
    job_description: str = ""
    limit: int = 3
    resume_skills: list[str] = Field(default_factory=list)


@router.get("/patterns/library")
async def patterns_library():
    """Anonymized accepted-patterns library (no personal data, ever)."""
    return {"patterns": accepted_patterns.PATTERNS}


@router.post("/patterns/match")
async def patterns_match(body: PatternsRequest):
    """Rank anonymized successful-resume patterns by JD similarity, measured
    against the candidate's own skills and blended with peer hiring evidence."""
    if not body.job_description.strip():
        raise HTTPException(status_code=422, detail="Paste the job description to match patterns.")
    return {"patterns": accepted_patterns.match_patterns(
        body.job_description, max(1, min(body.limit, 6)), body.resume_skills)}


class PatternsAnalyzeRequest(BaseModel):
    resume: dict
    job_description: str = ""
    limit: int = 3


@router.post("/patterns/analyze")
async def patterns_analyze(body: PatternsAnalyzeRequest):
    """Rank anonymized accepted patterns against the candidate's own resume:
    which proven structures fit, which vocabulary is still missing."""
    if not isinstance(body.resume, dict) or not body.resume:
        raise HTTPException(status_code=422, detail="Send the resume to analyze.")
    return {"patterns": accepted_patterns.analyze_resume(
        body.resume, body.job_description or "", max(1, min(body.limit, 6)))}


class ShareRequest(BaseModel):
    resume: Resume
    format_id: str = "bridge"
    theme_id: str = "hrbridge"
    password: str = ""
    hidden_sections: list[str] = Field(default_factory=list)
    section_order: list[str] = Field(default_factory=list)
    page_size: str = "A4"
    target_pages: int | None = None


class ShareUnlockRequest(BaseModel):
    password: str = ""


@router.post("/share")
async def create_share_link(body: ShareRequest,
                            user: Annotated[dict, Depends(auth.get_current_user)]):
    """Public share link for a resume snapshot. Optional password; view stats.
    Owned by the creating account so it can be revoked later."""
    options = {
        "hidden_sections": body.hidden_sections,
        "section_order": body.section_order,
        "page_size": body.page_size,
        "target_pages": body.target_pages,
    }
    result = share_store.create_share(
        body.resume.model_dump(), body.format_id, body.theme_id, body.password or "",
        str(user.get("id") or ""), options,
    )
    return {**result, "path": f"/share/{result['token']}"}


def _shared_payload(entry: dict) -> dict:
    """Public payload: the snapshot plus server-rendered HTML, so recipients
    never need an authenticated render call of their own."""
    options = entry.get("options") or {}
    resume = Resume.model_validate(entry["resume"] if isinstance(entry["resume"], dict) else {})
    html = ""
    try:
        from app.render import normalize_hidden_sections, normalize_page_size, normalize_section_order, with_hidden_sections

        size = normalize_page_size(str(options.get("page_size") or "A4"))
        hidden = normalize_hidden_sections([str(s) for s in (options.get("hidden_sections") or [])])
        fitted = with_hidden_sections(resume, hidden)
        target_pages = options.get("target_pages")
        if target_pages is not None:
            from app.page_fit import ALLOWED_PAGES, plan_fit

            if int(target_pages) in ALLOWED_PAGES:
                fitted = plan_fit(fitted, "", int(target_pages), size)["resume"]
        order = normalize_section_order([str(s) for s in (options.get("section_order") or [])])
        fmt_id = entry["format_id"] or "bridge"
        recipe = None
        if fmt_id.startswith("custom_") and entry.get("user_id"):
            detail = _detail_for_keys(fmt_id, [f"user:{entry['user_id']}"])
            recipe = detail["recipe"] if detail else None
        html = render_html(fitted, fmt_id, entry["theme_id"] or "hrbridge", recipe, size, order)
    except Exception:  # noqa: BLE001 - a broken design must not break the share read
        html = ""
    return {"resume": entry["resume"], "format_id": entry["format_id"],
            "theme_id": entry["theme_id"], "views": entry["views"],
            "html": html, "protected": bool(entry.get("protected")),
            "options": options}



@router.get("/share/{token}")
async def get_shared(token: str, password: str = ""):
    entry = share_store.get_share(token, password)
    if not entry:
        raise HTTPException(status_code=404, detail="Share link not found (or wrong password).")
    return _shared_payload(entry)


@router.post("/share/{token}/unlock")
async def unlock_shared(token: str, body: ShareUnlockRequest):
    """Password unlock without putting the password in the URL."""
    entry = share_store.get_share(token, body.password or "")
    if not entry:
        raise HTTPException(status_code=404, detail="Share link not found (or wrong password).")
    return _shared_payload(entry)


@router.delete("/share/{token}")
async def revoke_shared(token: str,
                        user: Annotated[dict, Depends(auth.get_current_user)]):
    """Revoke one owned share link immediately."""
    if not share_store.delete_share(token, str(user.get("id") or "")):
        raise HTTPException(status_code=404, detail="Share link not found.")
    return {"ok": True}


@router.get("/share/{token}/stats")
async def shared_stats(token: str):
    entry = share_store.share_stats(token)
    if not entry:
        raise HTTPException(status_code=404, detail="Share link not found.")
    return entry


class ExportMarkdownRequest(BaseModel):
    resume: Resume
    format_id: str = "bridge"
    hidden_sections: list[str] = Field(default_factory=list)
    section_order: list[str] = Field(default_factory=list)


@router.post("/export-markdown")
async def export_markdown(body: ExportMarkdownRequest):
    """Portable Markdown export (Reactive Resume parity: MD + JSON).
    Honors the same hidden sections and section order as the preview."""
    from app.render import apply_section_order, normalize_hidden_sections, normalize_section_order, with_hidden_sections

    try:
        hidden = normalize_hidden_sections(body.hidden_sections)
        r = with_hidden_sections(body.resume, hidden)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    lines = [f"# {r.name or 'Resume'}"]
    contact_bits = [x for x in [r.email, r.phone, r.location, r.linkedin, r.website] if x]
    contact_bits.extend(
        f"[{p.network}: {p.handle or p.url}]({p.url})" if p.url else f"{p.network}: {p.handle}"
        for p in (r.profiles or []) if p.network or p.handle or p.url
    )
    contact = " | ".join(contact_bits)
    if contact:
        lines.append(contact + "\n")

    blocks: dict[str, list[str]] = {}
    if r.summary.strip():
        blocks["summary"] = [f"## Summary\n{strip_inline_markup(r.summary).strip()}\n"]
    if r.skills:
        blocks["skills"] = ["## Skills\n" + ", ".join(r.skills) + "\n"]
    if r.experience:
        exp = ["## Experience"]
        for job in r.experience:
            head = job.title + (f", {job.company}" if job.company else "")
            if job.dates:
                head += f" ({job.dates})"
            exp.append(f"### {head}")
            exp.extend(f"- {strip_inline_markup(b)}" for b in job.bullets)
        exp.append("")
        blocks["experience"] = exp
    if r.projects:
        blocks["projects"] = ["## Projects", *[f"- **{p.name}**: {strip_inline_markup(p.detail)}" for p in r.projects], ""]
    if r.education:
        blocks["education"] = ["## Education", *[f"- {e.degree}, {e.school} ({e.dates})" for e in r.education], ""]
    if r.publications:
        pub_lines = ["## Publications"]
        for p in r.publications:
            bits = [p.title]
            if p.venue:
                bits.append(p.venue)
            if p.year:
                bits.append(f"({p.year})")
            if p.url:
                bits.append(p.url)
            pub_lines.append(f"- {' — '.join(b for b in bits if b)}")
        pub_lines.append("")
        blocks["publications"] = pub_lines
    for key, title, items in [("certs", "Certifications", r.certifications), ("courses", "Courses", r.courses),
                              ("awards", "Awards", r.awards)]:
        if items:
            blocks[key] = [f"## {title}", *[f"- {c}" for c in items], ""]
    if r.languages:
        blocks["languages"] = ["## Languages\n" + ", ".join(r.languages) + "\n"]
    for key in apply_section_order(list(blocks.keys()), normalize_section_order(body.section_order)):
        lines.extend(blocks[key])
    return {"markdown": "\n".join(lines).strip() + "\n"}

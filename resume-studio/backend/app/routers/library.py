"""Saved-resume library: one account, many resumes, one per job.

Every document belongs to exactly one user (the Bearer token decides who)
and carries its own company, role and job description — so each resume
stays tailored to the job it was written for. Scores recompute on save
whenever a job description is present.
"""
from __future__ import annotations

import json
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

from app import auth
from app import db as store
from app.ats import score_ats
from app.models import Resume

router = APIRouter()


class LibraryDocIn(BaseModel):
    name: str = Field(default="", max_length=120)
    company: str = Field(default="", max_length=120)
    role: str = Field(default="", max_length=120)
    job_description: str = ""
    resume: Resume
    format_id: str = Field(default="", max_length=64)
    theme_id: str = Field(default="", max_length=64)


class LibraryDocPatch(BaseModel):
    name: str | None = Field(default=None, max_length=120)
    company: str | None = Field(default=None, max_length=120)
    role: str | None = Field(default=None, max_length=120)
    job_description: str | None = None
    resume: Resume | None = None
    format_id: str | None = Field(default=None, max_length=64)
    theme_id: str | None = Field(default=None, max_length=64)


class LibraryDocOut(BaseModel):
    id: str
    name: str
    company: str
    role: str
    job_description: str
    score: int | None = None
    verdict: str = ""
    format_id: str = ""
    theme_id: str = ""
    resume: Resume
    # ISO-8601 strings (the frontend type and dateLabel expect strings;
    # epoch numbers were misread as milliseconds and rendered as 1970).
    created_at: str
    updated_at: str


def _iso(ts: Any) -> str:
    from datetime import datetime, timezone

    try:
        value = float(ts or 0)
    except (TypeError, ValueError):
        return ""
    if value <= 0:
        return ""
    return datetime.fromtimestamp(value, tz=timezone.utc).isoformat()


def _to_out(row: dict[str, Any]) -> LibraryDocOut:
    try:
        resume = Resume.model_validate(json.loads(row.get("resume_json") or "{}"))
    except Exception:  # noqa: BLE001 - a corrupt row still opens, never 500s
        resume = Resume()
    return LibraryDocOut(
        id=str(row["id"]), name=str(row.get("name") or ""),
        company=str(row.get("company") or ""), role=str(row.get("role") or ""),
        job_description=str(row.get("job_description") or ""),
        score=row.get("score"), verdict=str(row.get("verdict") or ""),
        format_id=str(row.get("format_id") or ""), theme_id=str(row.get("theme_id") or ""),
        resume=resume, created_at=_iso(row.get("created_at")),
        updated_at=_iso(row.get("updated_at")),
    )


def _score_for(resume: Resume, job_description: str) -> tuple[int | None, str]:
    if not (job_description or "").strip():
        return None, ""
    try:
        scored = score_ats(resume, job_description)
    except Exception:  # noqa: BLE001 - scoring never blocks saving
        return None, ""
    return scored.score, scored.verdict


@router.get("/library", response_model=list[LibraryDocOut])
async def list_docs(user: Annotated[dict, Depends(auth.get_current_user)]):
    rows = store.fetchall(
        "SELECT id, name, company, role, job_description, score, verdict,"
        " resume_json, format_id, theme_id, created_at, updated_at FROM resumes"
        " WHERE user_id = %s ORDER BY updated_at DESC LIMIT 100",
        (str(user["id"]),),
    )
    return [_to_out(r) for r in rows]


@router.post("/library", response_model=LibraryDocOut)
async def create_doc(body: LibraryDocIn, user: Annotated[dict, Depends(auth.get_current_user)]):
    name = body.name.strip()[:120] or body.resume.name.strip()[:120] or "Untitled resume"
    score, verdict = _score_for(body.resume, body.job_description)
    now = store.now()
    doc_id = store.new_id("resume")
    store.execute(
        "INSERT INTO resumes (id, user_id, name, company, role, job_description,"
        " score, verdict, resume_json, format_id, theme_id, created_at, updated_at)"
        " VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
        (doc_id, str(user["id"]), name, body.company.strip()[:120], body.role.strip()[:120],
         body.job_description, score, verdict,
         json.dumps(body.resume.model_dump()), (body.format_id or "")[:64], (body.theme_id or "")[:64], now, now),
    )
    row = store.fetchone(
        "SELECT id, name, company, role, job_description, score, verdict,"
        " resume_json, format_id, theme_id, created_at, updated_at FROM resumes WHERE id = %s",
        (doc_id,),
    )
    assert row is not None
    return _to_out(row)


def _owned(doc_id: str, user_id: str) -> dict[str, Any]:
    row = store.fetchone(
        "SELECT id, name, company, role, job_description, score, verdict,"
        " resume_json, format_id, theme_id, created_at, updated_at FROM resumes WHERE id = %s AND user_id = %s",
        (doc_id, user_id),
    )
    if row is None:
        raise HTTPException(status_code=404, detail="Resume not found in your library.")
    return row


@router.get("/library/{doc_id}", response_model=LibraryDocOut)
async def get_doc(doc_id: str, user: Annotated[dict, Depends(auth.get_current_user)]):
    return _to_out(_owned(doc_id, str(user["id"])))


@router.put("/library/{doc_id}", response_model=LibraryDocOut)
async def update_doc(
    doc_id: str, body: LibraryDocPatch, user: Annotated[dict, Depends(auth.get_current_user)]
):
    current = _owned(doc_id, str(user["id"]))
    existing = _to_out(current)
    resume = body.resume if body.resume is not None else existing.resume
    jd = body.job_description if body.job_description is not None else existing.job_description
    score, verdict = _score_for(resume, jd)
    store.execute(
        "UPDATE resumes SET name = %s, company = %s, role = %s, job_description = %s,"
        " score = %s, verdict = %s, resume_json = %s, format_id = %s, theme_id = %s, updated_at = %s"
        " WHERE id = %s AND user_id = %s",
        (
            body.name.strip()[:120] if body.name is not None else existing.name,
            body.company.strip()[:120] if body.company is not None else existing.company,
            body.role.strip()[:120] if body.role is not None else existing.role,
            jd, score, verdict, json.dumps(resume.model_dump()),
            (body.format_id[:64] if body.format_id is not None else existing.format_id),
            (body.theme_id[:64] if body.theme_id is not None else existing.theme_id),
            store.now(),
            doc_id, str(user["id"]),
        ),
    )
    return _to_out(_owned(doc_id, str(user["id"])))


@router.delete("/library/{doc_id}")
async def delete_doc(doc_id: str, user: Annotated[dict, Depends(auth.get_current_user)]):
    _owned(doc_id, str(user["id"]))
    store.execute("DELETE FROM resumes WHERE id = %s AND user_id = %s", (doc_id, str(user["id"])))
    return {"ok": True}


@router.post("/library/{doc_id}/duplicate", response_model=LibraryDocOut)
async def duplicate_doc(doc_id: str, user: Annotated[dict, Depends(auth.get_current_user)]):
    source = _to_out(_owned(doc_id, str(user["id"])))
    score, verdict = _score_for(source.resume, source.job_description)
    now = store.now()
    new_id = store.new_id("resume")
    store.execute(
        "INSERT INTO resumes (id, user_id, name, company, role, job_description,"
        " score, verdict, resume_json, format_id, theme_id, created_at, updated_at)"
        " VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)",
        (new_id, str(user["id"]), (source.name + " (copy)")[:120], source.company,
         source.role, source.job_description, score, verdict,
         json.dumps(source.resume.model_dump()), source.format_id, source.theme_id, now, now),
    )
    row = store.fetchone(
        "SELECT id, name, company, role, job_description, score, verdict,"
        " resume_json, format_id, theme_id, created_at, updated_at FROM resumes WHERE id = %s",
        (new_id,),
    )
    assert row is not None
    return _to_out(row)

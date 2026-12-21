"""Community hiring stories: filterable reviews of what got people hired.

Anyone can read and filter (company, role, JD keywords, outcome); only
signed-in users can publish (from their own resume, redacted server-side)
or upvote. Authors can delete their own stories.
"""
from __future__ import annotations

from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel, Field

from app import auth, community
from app.models import Resume

router = APIRouter()


def _optional_user(authorization: Annotated[str | None, Header()] = None) -> dict[str, Any]:
    if not authorization or not authorization.lower().startswith("bearer "):
        return {}
    token = authorization[7:].strip()
    return auth.get_user_by_token(token) or {}


class CommunityPostIn(BaseModel):
    company: str = Field(default="", max_length=120)
    role: str = Field(default="", max_length=120)
    job_description: str = ""
    outcome: Literal["hired", "offer", "interview", "screening"] = "interview"
    story: str = Field(default="", max_length=4000)
    changes: list[str] = Field(default_factory=list)
    tips: list[str] = Field(default_factory=list)
    resume: dict[str, Any] | None = None
    format_id: str = Field(default="", max_length=64)
    theme_id: str = Field(default="", max_length=64)
    include_jd: bool = True


class CommunityPostOut(BaseModel):
    id: str
    author_name: str
    company: str
    role: str
    job_description: str
    outcome: str
    outcome_label: str
    story: str
    changes: list[str]
    tips: list[str]
    resume: dict[str, Any]
    format_id: str
    theme_id: str
    votes: int
    created_at: float
    mine: bool = False


@router.post("/community", response_model=CommunityPostOut)
async def publish_story(body: CommunityPostIn, user: Annotated[dict, Depends(auth.get_current_user)]):
    """Share how you got hired: company, role, what you changed, outcome.

    Attach your resume and the redacted, AT-safe snapshot publishes with the
    story — contact details never leave the server in readable form.
    """
    try:
        resume_data = body.resume if isinstance(body.resume, dict) else {}
        result = community.create_post(
            str(user["id"]), str(user.get("name") or "Anonymous"),
            body.company, body.role, body.job_description, body.outcome,
            body.story, list(body.changes or []), list(body.tips or []),
            resume_data, body.format_id, body.theme_id, body.include_jd,
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))
    created = community.get_post(result["id"], str(user["id"]))
    assert created is not None
    return CommunityPostOut(**{**created, "mine": True})


@router.get("/community", response_model=list[CommunityPostOut])
async def list_stories(
    company: str = "",
    role: str = "",
    q: str = "",
    outcome: str = "",
    limit: int = 50,
    offset: int = 0,
    user: dict[str, Any] = Depends(_optional_user),
):
    """Filter the community by company, role, JD keywords (`q`), or outcome.

    `q` matches against the stored job post, the story, and the listed
    changes — e.g. `q=sql` finds stories where SQL mattered.
    """
    owner = str(user.get("id", "")) if user else ""
    posts = community.list_posts(company, role, q, outcome, limit, offset, owner)
    return [CommunityPostOut(**p) for p in posts]


@router.get("/community/{post_id}", response_model=CommunityPostOut)
async def get_story(post_id: str, user: dict[str, Any] = Depends(_optional_user)):
    owner = str(user.get("id", "")) if user else ""
    post = community.get_post(post_id, owner)
    if post is None:
        raise HTTPException(status_code=404, detail="Story not found.")
    return CommunityPostOut(**post)


@router.delete("/community/{post_id}")
async def delete_story(post_id: str, user: Annotated[dict, Depends(auth.get_current_user)]):
    try:
        community.delete_post(post_id, str(user["id"]))
    except ValueError as exc:
        raise HTTPException(status_code=404 if "not found" in str(exc).lower() else 403, detail=str(exc))
    return {"ok": True}


@router.post("/community/{post_id}/upvote")
async def upvote_story(post_id: str, user: Annotated[dict, Depends(auth.get_current_user)]):
    """Upvote a story that helped. One vote per account."""
    try:
        return community.upvote(post_id, str(user["id"]))
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc))

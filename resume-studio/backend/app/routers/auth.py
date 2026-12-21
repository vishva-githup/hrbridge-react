"""Account endpoints: signup, login, me, logout, profile, email/password change."""
from __future__ import annotations

import json
import time
from typing import Annotated

from fastapi import APIRouter, Depends, Header, HTTPException
from pydantic import BaseModel

from app import auth
from app.models import Profile

router = APIRouter()


@router.post("/auth/signup", response_model=auth.AuthResponse)
async def signup(body: auth.SignupRequest):
    try:
        return auth.register(body.name, body.email, body.password)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))


@router.post("/auth/login", response_model=auth.AuthResponse)
async def login(body: auth.LoginRequest):
    try:
        return auth.authenticate(body.email, body.password)
    except ValueError as exc:
        raise HTTPException(status_code=401, detail=str(exc))


@router.get("/auth/me", response_model=auth.PublicUser)
async def me(user: Annotated[dict, Depends(auth.get_current_user)]):
    return auth.PublicUser(
        id=str(user["id"]), name=str(user.get("name") or ""),
        email=str(user["email"]), created_at=float(user.get("created_at") or 0),
        is_admin=bool(user.get("is_admin")),
    )


@router.post("/auth/logout")
async def logout(authorization: Annotated[str | None, Header()] = None):
    token = None
    if authorization and authorization.lower().startswith("bearer "):
        token = authorization[7:].strip()
    if token:
        auth.destroy_session(token)
    return {"ok": True}


class ResetPasswordRequest(BaseModel):
    token: str = ""
    new_password: str = ""


@router.post("/auth/reset-password")
async def reset_password(body: ResetPasswordRequest):
    """Consume an admin-issued reset token. Public by necessity (the user
    has no session), but the single-use, one-hour token is the credential."""
    try:
        return auth.reset_password(body.token, body.new_password)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


def _read_profile(user_id: str) -> Profile:
    from app import db as store

    row = store.fetchone("SELECT profile_json FROM profiles WHERE user_id = %s", (user_id,))
    if not row:
        return Profile()
    try:
        data = json.loads(row["profile_json"] or "{}")
    except (ValueError, TypeError):
        data = {}
    try:
        return Profile.model_validate(data if isinstance(data, dict) else {})
    except Exception:  # noqa: BLE001 - corrupt blobs fall back to empty, never 500
        return Profile()


@router.get("/auth/profile", response_model=Profile)
async def get_profile(user: Annotated[dict, Depends(auth.get_current_user)]):
    return _read_profile(str(user["id"]))


@router.put("/auth/profile", response_model=Profile)
async def save_profile(body: Profile, user: Annotated[dict, Depends(auth.get_current_user)]):
    """Whole-profile upsert: the client always sends the complete profile,
    so there is no partial-merge ambiguity. Lists are capped by the model."""
    from app import db as store

    payload = body.model_dump_json()
    row = store.fetchone("SELECT user_id FROM profiles WHERE user_id = %s", (str(user["id"]),))
    if row:
        store.execute(
            "UPDATE profiles SET profile_json = %s, updated_at = %s WHERE user_id = %s",
            (payload, time.time(), str(user["id"])),
        )
    else:
        store.execute(
            "INSERT INTO profiles (user_id, profile_json, updated_at) VALUES (%s, %s, %s)",
            (str(user["id"]), payload, time.time()))
    return body


class ChangeEmailRequest(BaseModel):
    new_email: str = ""
    password: str = ""


@router.post("/auth/email")
async def change_email(body: ChangeEmailRequest, user: Annotated[dict, Depends(auth.get_current_user)]):
    """Move your own login email. The current password must match, so a
    stolen session alone cannot steal the account."""
    try:
        return auth.change_email(str(user["id"]), body.new_email, body.password)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


class ChangePasswordRequest(BaseModel):
    current_password: str = ""
    new_password: str = ""


@router.post("/auth/password")
async def change_password(body: ChangePasswordRequest, user: Annotated[dict, Depends(auth.get_current_user)]):
    """Rotate your own password. All sessions die, so you sign in again
    everywhere — including this device."""
    try:
        return auth.change_password(str(user["id"]), body.current_password, body.new_password)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


class ChangeNameRequest(BaseModel):
    name: str = ""


@router.post("/auth/name")
async def change_name(body: ChangeNameRequest, user: Annotated[dict, Depends(auth.get_current_user)]):
    """Change your own display name. Display-only — sessions stay valid."""
    try:
        return auth.change_name(str(user["id"]), body.name)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))


class DeleteAccountRequest(BaseModel):
    password: str = ""


@router.delete("/auth/me")
async def delete_account(body: DeleteAccountRequest, user: Annotated[dict, Depends(auth.get_current_user)]):
    """Erase the signed-in account and everything it owns (password-gated).
    Sessions die with the user row, so every device is signed out."""
    try:
        return auth.delete_account(str(user["id"]), body.password)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc))

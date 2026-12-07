"""Server-held AI credentials. Users never see keys.

Resolution order per provider: admin-set database row, then environment
variable, then nothing (rules fallback). The `enabled` flag is the kill
switch — a provider with no key or with enabled=0 behaves as "built-in
rules" for everyone. Keys are only ever returned masked (last 4).
"""
from __future__ import annotations

import os
import time

from app import db as store

ENV_VARS = {
    "openai": "OPENAI_API_KEY",
    "anthropic": "ANTHROPIC_API_KEY",
    "gemini": "GEMINI_API_KEY",
    "openrouter": "OPENROUTER_API_KEY",
    "opencode": "OPENCODE_API_KEY",
}

# Providers the admin portal knows how to configure. "none" (built-in
# rules) and "custom" (user endpoints — retired with BYOK) need no keys.
MANAGED = ("openai", "anthropic", "gemini", "openrouter", "opencode", "ollama")


def mask_key(key: str) -> str:
    key = (key or "").strip()
    if not key:
        return ""
    if len(key) <= 8:
        return "••••"
    return f"••••{key[-4:]}"


def ensure_rows() -> None:
    """Seed one row per managed provider so the portal always lists them."""
    for provider in MANAGED:
        try:
            store.execute(
                "INSERT INTO ai_provider_keys (provider, api_key, model, base_url, enabled, updated_at)"
                " VALUES (%s, '', '', '', 0, %s) ON CONFLICT (provider) DO NOTHING",
                (provider, store.now()),
            )
        except Exception:  # noqa: BLE001 - seeding is best-effort
            pass


def get_row(provider: str) -> dict:
    row = store.fetchone(
        "SELECT provider, api_key, model, base_url, enabled, updated_at"
        " FROM ai_provider_keys WHERE provider = %s",
        ((provider or "").strip().lower(),),
    )
    if row is None:
        return {"provider": provider, "api_key": "", "model": "", "base_url": "",
                "enabled": False, "updated_at": 0.0}
    return {
        "provider": str(row["provider"]),
        "api_key": str(row.get("api_key") or ""),
        "model": str(row.get("model") or ""),
        "base_url": str(row.get("base_url") or ""),
        "enabled": bool(row.get("enabled") or 0),
        "updated_at": float(row.get("updated_at") or 0),
    }


def list_masked() -> list[dict]:
    """Admin portal listing: configuration without secrets."""
    out = []
    for provider in MANAGED:
        row = get_row(provider)
        out.append({
            "provider": provider,
            "enabled": row["enabled"],
            "configured": bool(row["api_key"] or os.getenv(ENV_VARS.get(provider, ""), "")),
            "key_hint": mask_key(row["api_key"]) or ("set via environment" if os.getenv(ENV_VARS.get(provider, ""), "") else ""),
            "model": row["model"],
            "base_url": row["base_url"],
            "updated_at": row["updated_at"],
        })
    return out


def set_row(provider: str, api_key: str | None = None, model: str | None = None,
            base_url: str | None = None, enabled: bool | None = None) -> dict:
    """Upsert admin configuration. api_key=None keeps the stored key;
    api_key="" clears it. Returns the masked row."""
    provider = (provider or "").strip().lower()
    if provider not in MANAGED:
        raise ValueError(f"Unknown provider: {provider}.")
    row = get_row(provider)
    if api_key is not None:
        row["api_key"] = api_key.strip()
    if model is not None:
        row["model"] = model.strip()
    if base_url is not None:
        row["base_url"] = base_url.strip().rstrip("/")
    if enabled is not None:
        row["enabled"] = bool(enabled)
    store.execute(
        "INSERT INTO ai_provider_keys (provider, api_key, model, base_url, enabled, updated_at)"
        " VALUES (%s, %s, %s, %s, %s, %s)"
        " ON CONFLICT (provider) DO UPDATE SET api_key = EXCLUDED.api_key,"
        " model = EXCLUDED.model, base_url = EXCLUDED.base_url,"
        " enabled = EXCLUDED.enabled, updated_at = EXCLUDED.updated_at",
        (provider, row["api_key"], row["model"], row["base_url"],
         1 if row["enabled"] else 0, time.time()),
    )
    masked = list_masked()
    return next(r for r in masked if r["provider"] == provider)


def resolve(provider: str) -> dict:
    """Effective credentials: DB row, then env, then blank. Never raises."""
    provider = (provider or "").strip().lower()
    try:
        row = get_row(provider)
    except Exception:  # noqa: BLE001 - resolution never breaks AI
        row = {"provider": provider, "api_key": "", "model": "", "base_url": "", "enabled": False}
    key = row["api_key"] or os.getenv(ENV_VARS.get(provider, ""), "")
    return {
        "provider": provider,
        "api_key": (key or "").strip(),
        "model": row["model"],
        "base_url": row["base_url"],
        "enabled": bool(row["enabled"]),
    }

"""The learning layer: the product gets smarter the more it is used.

No external model, no API keys, no black box. Every learning signal is a
row in `ai_events` — a user accepted a rewrite, applied a fix, picked a
format — and the "model" in `ai_model` is just bounded counters plus an
exponential moving average per key. Two scopes exist:

* ``global`` — what all users together teach (crowd wisdom: which
  phrasing gets accepted, which format each industry actually picks).
* ``user:<token-hash>`` — what this browser taught (voice and taste are
  personal; they override the crowd but never leak across users).

Reads are cheap (a few indexed SELECTs); writes happen on explicit user
actions only, never silently in the background.
"""
from __future__ import annotations

import time
import uuid

from app import db as store

# How fast new evidence moves a weight. 0.15 means ~15 interactions to
# mostly overturn the starting point: responsive without being twitchy.
ALPHA = 0.15
_WEIGHT_FLOOR = -3.0
_WEIGHT_CEIL = 3.0


def log_event(user_key: str | None, kind: str, key: str = "", value: str = "") -> None:
    store.execute(
        "INSERT INTO ai_events (id, user_id, kind, key, value, created_at)"
        " VALUES (%s, %s, %s, %s, %s, %s)",
        (f"evt_{uuid.uuid4().hex[:12]}", user_key, kind, key[:200], value[:500], time.time()),
    )


def _bump(scope: str, key: str, positive: bool) -> None:
    row = store.fetchone("SELECT weight, positive, negative FROM ai_model WHERE scope = %s AND key = %s", (scope, key))
    if row is None:
        weight, pos, neg = 0.0, 0, 0
    else:
        weight, pos, neg = float(row["weight"]), int(row["positive"]), int(row["negative"])
    if positive:
        pos += 1
        weight = min(_WEIGHT_CEIL, weight + ALPHA * (1.0 - weight / _WEIGHT_CEIL))
    else:
        neg += 1
        weight = max(_WEIGHT_FLOOR, weight + ALPHA * (-1.0 - weight / abs(_WEIGHT_FLOOR)))
    if row is None:
        store.execute(
            "INSERT INTO ai_model (scope, key, weight, positive, negative, updated_at)"
            " VALUES (%s, %s, %s, %s, %s, %s)",
            (scope, key, weight, pos, neg, time.time()),
        )
    else:
        store.execute(
            "UPDATE ai_model SET weight = %s, positive = %s, negative = %s, updated_at = %s"
            " WHERE scope = %s AND key = %s",
            (weight, pos, neg, time.time(), scope, key),
        )


def _is_test_account(user_key: str | None) -> bool:
    """Test/suite accounts must not teach the global model: their traffic is
    synthetic (hundreds of accounts from the test suites), and crowd weights
    learned from it would be fiction dressed as consensus."""
    if not user_key:
        return False
    try:
        row = store.fetchone("SELECT email FROM users WHERE id = %s", (user_key,))
    except Exception:  # noqa: BLE001 - lookup failure must not break feedback
        return False
    if not row:
        return False
    email = str(row.get("email") or "").lower()
    return email.startswith("testuser") or email == "suite-runner@example.com"


def record_feedback(user_key: str | None, kind: str, key: str, positive: bool) -> None:
    """One user action becomes permanent, bounded learning — globally and
    for this user. Unknown kinds are stored but never scored."""
    log_event(user_key, kind, key, "up" if positive else "down")
    if not _is_test_account(user_key):
        _bump("global", f"{kind}:{key}", positive)
    if user_key:
        _bump(f"user:{user_key}", f"{kind}:{key}", positive)


def get_weights(scope: str, prefix: str) -> dict[str, float]:
    rows = store.fetchall(
        "SELECT key, weight FROM ai_model WHERE scope = %s AND key LIKE %s",
        (scope, prefix + "%"),
    )
    return {row["key"][len(prefix):]: float(row["weight"]) for row in rows}


def blended_boost(user_key: str | None, kind: str, key: str) -> float:
    """Crowd wisdom plus personal taste. Personal taste wins ties: it is
    added on top, so a user's own accepts always outweigh the crowd."""
    full = f"{kind}:{key}"
    glob = get_weights("global", full).get("", 0.0)
    if not user_key:
        return glob
    personal = get_weights(f"user:{user_key}", full).get("", 0.0)
    return glob + 2.0 * personal


def insights(user_key: str | None) -> dict:
    """What the system has learned so far — shown to the user, not hidden.
    Transparency is the point: nothing here is a black box."""
    rows = store.fetchall(
        "SELECT key, SUM(positive) AS p, SUM(negative) AS n FROM ai_model"
        " WHERE scope = 'global' GROUP BY key ORDER BY (SUM(positive) - SUM(negative)) DESC LIMIT 20",
    )
    top = [
        {"key": row["key"], "accepted": int(row["p"] or 0), "rejected": int(row["n"] or 0)}
        for row in rows
        if (int(row["p"] or 0) + int(row["n"] or 0)) > 0
    ]
    total = store.fetchone(
        "SELECT COUNT(*) AS c FROM ai_events WHERE user_id IS NULL OR user_id NOT IN"
        " (SELECT id FROM users WHERE left(email, 8) = 'testuser' OR email = 'suite-runner@example.com')"
    )
    mine = (
        store.fetchone("SELECT COUNT(*) AS c FROM ai_events WHERE user_id = %s", (user_key,))
        if user_key
        else {"c": 0}
    )
    return {
        "total_signals": int((total or {}).get("c", 0)),
        "my_signals": int((mine or {}).get("c", 0)),
        "top_learned": top[:8],
    }

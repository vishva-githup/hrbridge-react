"""Test isolation: the suite runs against a scratch database, never dev.

Set TEST_DATABASE_URL to choose it explicitly, otherwise a
`resume_builder_test` database on the local container is used (and
created on demand by ensure_database).
"""
import os

import pytest


def _test_database_url() -> str:
    if os.getenv("TEST_DATABASE_URL"):
        return os.environ["TEST_DATABASE_URL"]
    base = os.getenv("DATABASE_URL", "postgresql://dev:dev@127.0.0.1:5434/resume_builder")
    head, _, _ = base.rpartition("/")
    return f"{head}/resume_builder_test"


@pytest.fixture(scope="session", autouse=True)
def _database():
    from app import db as database

    database.DATABASE_URL = _test_database_url()
    database.ensure_database()
    yield


@pytest.fixture(autouse=True)
def _clean_ai_rows():
    yield
    from app import db as database

    try:
        database.execute("DELETE FROM ai_events WHERE key LIKE 'test-%%' OR user_id LIKE 'test-%%'")
        database.execute("DELETE FROM ai_model WHERE key LIKE 'test-%%' OR scope LIKE 'test-%%'")
        database.execute("DELETE FROM custom_format_votes WHERE owner_key LIKE 'test-%%'")
        database.execute("DELETE FROM custom_formats WHERE owner_key LIKE 'test-%%' OR name LIKE 'test-%%'")
        database.execute("DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'testuser%')")
        database.execute("DELETE FROM resumes WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'testuser%')")
        database.execute("DELETE FROM profiles WHERE user_id IN (SELECT id FROM users WHERE email LIKE 'testuser%')")
        database.execute("DELETE FROM users WHERE email LIKE 'testuser%'")
    except Exception:  # noqa: BLE001, S110 - best-effort test cleanup, never fails the suite
        pass

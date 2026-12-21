
"""PostgreSQL persistence: users, sessions, and saved resumes.

One DATABASE_URL configures everything (local Docker, Railway, Neon).
The schema is plain SQL with no ORM.
"""

from __future__ import annotations

import os
import time
import uuid

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql://dev:dev@127.0.0.1:5434/resume_builder",
)


# ---------------------------------------------------------------------
# Database schema
# ---------------------------------------------------------------------

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    is_admin INTEGER NOT NULL DEFAULT 0,
    created_at DOUBLE PRECISION NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_provider_keys (
    provider TEXT PRIMARY KEY,
    api_key TEXT NOT NULL DEFAULT '',
    model TEXT NOT NULL DEFAULT '',
    base_url TEXT NOT NULL DEFAULT '',
    enabled INTEGER NOT NULL DEFAULT 0,
    updated_at DOUBLE PRECISION NOT NULL
);

CREATE TABLE IF NOT EXISTS job_posts (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL DEFAULT '',
    company TEXT NOT NULL DEFAULT '',
    field TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    must_skills_json TEXT NOT NULL DEFAULT '[]',
    nice_skills_json TEXT NOT NULL DEFAULT '[]',
    title_words_json TEXT NOT NULL DEFAULT '[]',
    min_years INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    created_at DOUBLE PRECISION NOT NULL
);

CREATE TABLE IF NOT EXISTS request_log (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL DEFAULT '',
    method TEXT NOT NULL DEFAULT '',
    path TEXT NOT NULL DEFAULT '',
    status INTEGER NOT NULL DEFAULT 0,
    ms INTEGER NOT NULL DEFAULT 0,
    created_at DOUBLE PRECISION NOT NULL
);

CREATE TABLE IF NOT EXISTS career_graphs (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    graph_json TEXT NOT NULL DEFAULT '{}',
    voice_json TEXT NOT NULL DEFAULT '{}',
    updated_at DOUBLE PRECISION NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at DOUBLE PRECISION NOT NULL,
    expires_at DOUBLE PRECISION NOT NULL
);

CREATE TABLE IF NOT EXISTS resumes (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    name TEXT NOT NULL DEFAULT '',
    company TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT '',
    job_description TEXT NOT NULL DEFAULT '',
    score INTEGER,
    verdict TEXT NOT NULL DEFAULT '',
    resume_json TEXT NOT NULL DEFAULT '{}',
    format_id TEXT NOT NULL DEFAULT '',
    theme_id TEXT NOT NULL DEFAULT '',
    created_at DOUBLE PRECISION NOT NULL,
    updated_at DOUBLE PRECISION NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_events (
    id TEXT PRIMARY KEY,
    user_id TEXT,
    kind TEXT NOT NULL,
    key TEXT NOT NULL DEFAULT '',
    value TEXT NOT NULL DEFAULT '',
    created_at DOUBLE PRECISION NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_model (
    scope TEXT NOT NULL,
    key TEXT NOT NULL,
    weight REAL NOT NULL DEFAULT 0,
    positive INTEGER NOT NULL DEFAULT 0,
    negative INTEGER NOT NULL DEFAULT 0,
    updated_at DOUBLE PRECISION NOT NULL,
    PRIMARY KEY (scope, key)
);

CREATE TABLE IF NOT EXISTS custom_formats (
    id TEXT PRIMARY KEY,
    owner_key TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL DEFAULT '',
    best_for TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    layout TEXT NOT NULL DEFAULT 'classic',
    recipe_json TEXT NOT NULL DEFAULT '{}',
    public INTEGER NOT NULL DEFAULT 0,
    votes INTEGER NOT NULL DEFAULT 0,
    created_at DOUBLE PRECISION NOT NULL,
    career TEXT NOT NULL DEFAULT 'general'
);

CREATE TABLE IF NOT EXISTS custom_format_votes (
    format_id TEXT NOT NULL,
    owner_key TEXT NOT NULL,
    created_at DOUBLE PRECISION NOT NULL,
    PRIMARY KEY (format_id, owner_key)
);

CREATE TABLE IF NOT EXISTS community_posts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    author_name TEXT NOT NULL DEFAULT '',
    company TEXT NOT NULL DEFAULT '',
    role TEXT NOT NULL DEFAULT '',
    job_description TEXT NOT NULL DEFAULT '',
    outcome TEXT NOT NULL DEFAULT 'interview',
    story TEXT NOT NULL DEFAULT '',
    changes_json TEXT NOT NULL DEFAULT '[]',
    tips_json TEXT NOT NULL DEFAULT '[]',
    resume_json TEXT NOT NULL DEFAULT '{}',
    format_id TEXT NOT NULL DEFAULT '',
    theme_id TEXT NOT NULL DEFAULT '',
    votes INTEGER NOT NULL DEFAULT 0,
    created_at DOUBLE PRECISION NOT NULL
);

CREATE TABLE IF NOT EXISTS community_post_votes (
    post_id TEXT NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
    owner_key TEXT NOT NULL,
    created_at DOUBLE PRECISION NOT NULL,
    PRIMARY KEY (post_id, owner_key)
);

CREATE TABLE IF NOT EXISTS profiles (
    user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    profile_json TEXT NOT NULL DEFAULT '{}',
    updated_at DOUBLE PRECISION NOT NULL
);

CREATE TABLE IF NOT EXISTS interview_cache (
    id TEXT PRIMARY KEY,
    cache_key TEXT UNIQUE NOT NULL,
    payload TEXT NOT NULL DEFAULT '{}',
    created_at DOUBLE PRECISION NOT NULL
);

CREATE TABLE IF NOT EXISTS shares (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL DEFAULT '',
    resume_json TEXT NOT NULL DEFAULT '{}',
    format_id TEXT NOT NULL DEFAULT '',
    theme_id TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL DEFAULT '',
    options_json TEXT NOT NULL DEFAULT '{}',
    views INTEGER NOT NULL DEFAULT 0,
    created_at DOUBLE PRECISION NOT NULL
);

CREATE TABLE IF NOT EXISTS password_resets (
    token_hash TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at DOUBLE PRECISION NOT NULL,
    used_at DOUBLE PRECISION,
    created_at DOUBLE PRECISION NOT NULL
);
"""


# ---------------------------------------------------------------------
# Connection
# ---------------------------------------------------------------------

def _connect(database_url: str | None = None):
    import psycopg

    return psycopg.connect(
        database_url or DATABASE_URL,
        autocommit=True,
        connect_timeout=10,
    )


# ---------------------------------------------------------------------
# Schema migrations
# ---------------------------------------------------------------------

def _add_column(cur, table: str, column: str, definition: str) -> None:
    """Add a column to an existing table if it does not exist."""
    cur.execute(
        f'ALTER TABLE "{table}" ADD COLUMN IF NOT EXISTS "{column}" {definition}'
    )


def _create_indexes(cur) -> None:
    """Create indexes only after required columns have been migrated."""

    indexes = [
        """
        CREATE INDEX IF NOT EXISTS ix_request_log_created
        ON request_log(created_at DESC)
        """,
        """
        CREATE INDEX IF NOT EXISTS ix_request_log_user
        ON request_log(user_id, created_at DESC)
        """,
        """
        CREATE INDEX IF NOT EXISTS ix_sessions_user
        ON sessions(user_id)
        """,
        """
        CREATE INDEX IF NOT EXISTS ix_resumes_user
        ON resumes(user_id)
        """,
        """
        CREATE INDEX IF NOT EXISTS ix_ai_events_kind_key
        ON ai_events(kind, key)
        """,
        """
        CREATE INDEX IF NOT EXISTS ix_custom_formats_public
        ON custom_formats(public, votes)
        """,
        """
        CREATE INDEX IF NOT EXISTS ix_community_posts_company
        ON community_posts(company)
        """,
        """
        CREATE INDEX IF NOT EXISTS ix_community_posts_votes
        ON community_posts(votes DESC, created_at DESC)
        """,
        """
        CREATE INDEX IF NOT EXISTS ix_shares_created
        ON shares(created_at DESC)
        """,
        """
        CREATE INDEX IF NOT EXISTS ix_shares_user
        ON shares(user_id, created_at DESC)
        """,
        """
        CREATE INDEX IF NOT EXISTS ix_community_posts_user
        ON community_posts(user_id, created_at DESC)
        """,
    ]

    for statement in indexes:
        cur.execute(statement)


def _migrate_schema(cur) -> None:
    """Migrate existing installations without deleting user data."""

    migrations = {
        "users": [
            ("is_admin", "INTEGER NOT NULL DEFAULT 0"),
        ],
        "request_log": [
            ("user_id", "TEXT NOT NULL DEFAULT ''"),
            ("method", "TEXT NOT NULL DEFAULT ''"),
            ("path", "TEXT NOT NULL DEFAULT ''"),
            ("status", "INTEGER NOT NULL DEFAULT 0"),
            ("ms", "INTEGER NOT NULL DEFAULT 0"),
        ],
        "custom_formats": [
            ("career", "TEXT NOT NULL DEFAULT 'general'"),
        ],
        "resumes": [
            ("format_id", "TEXT NOT NULL DEFAULT ''"),
            ("theme_id", "TEXT NOT NULL DEFAULT ''"),
        ],
        "shares": [
            ("user_id", "TEXT NOT NULL DEFAULT ''"),
            ("options_json", "TEXT NOT NULL DEFAULT '{}'"),
        ],
        "community_posts": [
            ("format_id", "TEXT NOT NULL DEFAULT ''"),
            ("theme_id", "TEXT NOT NULL DEFAULT ''"),
        ],
    }

    for table, columns in migrations.items():
        for column, definition in columns:
            _add_column(cur, table, column, definition)

    # Create indexes only after migrations.
    _create_indexes(cur)


# ---------------------------------------------------------------------
# Database initialization
# ---------------------------------------------------------------------

def ensure_database() -> None:
    """Create database if missing and initialize/migrate its schema."""

    import psycopg

    try:
        db = _connect()

    except psycopg.OperationalError as exc:
        if "does not exist" not in str(exc).lower():
            raise

        base, _, _ = DATABASE_URL.rpartition("/")
        dbname = DATABASE_URL.rsplit("/", 1)[-1].split("?", 1)[0]

        if not dbname or not dbname.replace("_", "").isalnum():
            raise ValueError("Invalid database name in DATABASE_URL")

        admin = psycopg.connect(
            base + "/postgres",
            autocommit=True,
            connect_timeout=10,
        )

        try:
            admin.execute(f'CREATE DATABASE "{dbname}"')
        except psycopg.errors.DuplicateDatabase:
            pass
        finally:
            admin.close()

        db = _connect()

    try:
        with db.cursor() as cur:
            # Create missing tables first.
            cur.execute(SCHEMA)

            # Migrate existing tables.
            _migrate_schema(cur)

            # Remove old telemetry.
            cur.execute(
                """
                DELETE FROM request_log
                WHERE created_at < %s
                """,
                (time.time() - 90 * 86400,),
            )

    finally:
        db.close()


# ---------------------------------------------------------------------
# Connection pool
# ---------------------------------------------------------------------

_POOL = None


def _pool():
    """Shared connection pool for request queries."""

    global _POOL

    if _POOL is None:
        from psycopg_pool import ConnectionPool

        _POOL = ConnectionPool(
            DATABASE_URL,
            min_size=2,
            max_size=20,
            kwargs={"autocommit": True},
            open=True,
        )

    return _POOL


# ---------------------------------------------------------------------
# Database queries
# ---------------------------------------------------------------------

def fetchone(query: str, params: tuple = ()) -> dict | None:
    import psycopg.rows

    with _pool().connection() as db:
        with db.cursor(row_factory=psycopg.rows.dict_row) as cur:
            cur.execute(query, params)
            row = cur.fetchone()

            return dict(row) if row is not None else None


def fetchall(query: str, params: tuple = ()) -> list[dict]:
    import psycopg.rows

    with _pool().connection() as db:
        with db.cursor(row_factory=psycopg.rows.dict_row) as cur:
            cur.execute(query, params)

            return [dict(row) for row in cur.fetchall()]


def execute(query: str, params: tuple = ()) -> None:
    with _pool().connection() as db:
        with db.cursor() as cur:
            cur.execute(query, params)


def execute_tx(statements: list[tuple[str, tuple]]) -> None:
    """Execute multiple writes atomically."""

    import psycopg

    with psycopg.connect(
        DATABASE_URL,
        autocommit=False,
        connect_timeout=10,
    ) as db:
        try:
            with db.cursor() as cur:
                for query, params in statements:
                    cur.execute(query, params)

            db.commit()

        except Exception:
            db.rollback()
            raise


# ---------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------

def now() -> float:
    return time.time()


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:12]}"

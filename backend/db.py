"""SQLite storage: one file in $DATA_DIR, migrations applied on start, a clock tests can move."""
from __future__ import annotations

import os
import secrets
import sqlite3
import time
from contextlib import contextmanager
from pathlib import Path

HERE = Path(__file__).resolve().parent
CLOCK_OFFSET = 0  # tests move time forward by changing this

# Append new entries; never edit an old one. Each runs once, in order.
MIGRATIONS = [
    """
    CREATE TABLE users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        email TEXT NOT NULL UNIQUE,
        name TEXT NOT NULL DEFAULT '',
        pw_salt BLOB NOT NULL,
        pw_hash BLOB NOT NULL,
        units TEXT NOT NULL DEFAULT 'cm',
        fit_pref TEXT NOT NULL DEFAULT 'regular',
        plan TEXT NOT NULL DEFAULT 'free',
        plan_since INTEGER,
        suspended INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL
    );
    CREATE TABLE sessions (
        token_hash TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
    );
    CREATE TABLE password_resets (
        token_hash TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at INTEGER NOT NULL
    );
    CREATE TABLE profiles (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        range TEXT NOT NULL,
        build TEXT NOT NULL,
        height REAL NOT NULL,
        weight REAL,
        chest REAL, waist REAL, hips REAL, inseam REAL, shoulder REAL,
        estimated TEXT NOT NULL DEFAULT '[]',
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
    );
    CREATE TABLE checks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        profile_id INTEGER,
        profile_name TEXT NOT NULL,
        profile_json TEXT NOT NULL,
        brand_id TEXT NOT NULL,
        brand_name TEXT NOT NULL,
        garment TEXT NOT NULL,
        fit TEXT NOT NULL,
        size TEXT NOT NULL,
        confidence TEXT NOT NULL,
        result_json TEXT NOT NULL,
        created_at INTEGER NOT NULL
    );
    CREATE INDEX checks_user ON checks(user_id, id DESC);
    CREATE TABLE custom_charts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        name TEXT NOT NULL,
        garment TEXT NOT NULL,
        sizes_json TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
    );
    CREATE TABLE usage (
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        month TEXT NOT NULL,
        checks INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (user_id, month)
    );
    CREATE TABLE checkout_sessions (
        id TEXT PRIMARY KEY,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        plan TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,
        currency TEXT NOT NULL,
        provider TEXT NOT NULL,
        status TEXT NOT NULL,
        created_at INTEGER NOT NULL
    );
    CREATE TABLE invoices (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        number TEXT NOT NULL,
        description TEXT NOT NULL,
        amount_cents INTEGER NOT NULL,
        currency TEXT NOT NULL,
        status TEXT NOT NULL,
        provider TEXT NOT NULL,
        provider_ref TEXT NOT NULL,
        created_at INTEGER NOT NULL
    );
    CREATE TABLE stats_daily (
        day TEXT PRIMARY KEY,
        signups INTEGER NOT NULL DEFAULT 0,
        checks INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE rate_limits (
        bucket TEXT NOT NULL,
        key TEXT NOT NULL,
        window_start INTEGER NOT NULL,
        count INTEGER NOT NULL,
        PRIMARY KEY (bucket, key)
    );
    """,
]

# Everything a visitor can create. The demo wipe empties these (order respects foreign keys).
USER_TABLES = ["sessions", "password_resets", "profiles", "checks", "custom_charts", "usage",
               "checkout_sessions", "invoices", "stats_daily", "rate_limits", "users"]


def now() -> int:
    return int(time.time()) + CLOCK_OFFSET


def day(ts: int | None = None) -> str:
    return time.strftime("%Y-%m-%d", time.gmtime(now() if ts is None else ts))


def month(ts: int | None = None) -> str:
    return day(ts)[:7]


def data_dir() -> Path:
    path = Path(os.environ.get("DATA_DIR") or HERE / "data")
    path.mkdir(parents=True, exist_ok=True)
    return path


def db_path() -> Path:
    return data_dir() / "app.db"


@contextmanager
def connect():
    """One short-lived connection per request; commits on success, rolls back on error."""
    conn = sqlite3.connect(db_path(), timeout=10, isolation_level=None)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    conn.execute("PRAGMA busy_timeout = 10000")
    conn.execute("BEGIN IMMEDIATE")
    try:
        yield conn
        conn.execute("COMMIT")
    except BaseException:
        conn.execute("ROLLBACK")
        raise
    finally:
        conn.close()


def get_meta(conn, key: str, default: str | None = None) -> str | None:
    row = conn.execute("SELECT value FROM meta WHERE key = ?", (key,)).fetchone()
    return row["value"] if row else default


def set_meta(conn, key: str, value: str) -> None:
    conn.execute("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value",
                 (key, value))


def migrate() -> None:
    """Create or upgrade the schema. Safe to call on every start."""
    raw = sqlite3.connect(db_path(), timeout=10)
    try:
        raw.execute("PRAGMA journal_mode = WAL")
        raw.execute("CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)")
        row = raw.execute("SELECT value FROM meta WHERE key = 'schema_version'").fetchone()
        version = int(row[0]) if row else 0
        for index in range(version, len(MIGRATIONS)):
            raw.executescript("BEGIN;" + MIGRATIONS[index] +
                              f"INSERT OR REPLACE INTO meta (key, value) VALUES ('schema_version', '{index + 1}'); COMMIT;")
        if not raw.execute("SELECT 1 FROM meta WHERE key = 'ip_salt'").fetchone():
            raw.execute("INSERT INTO meta (key, value) VALUES ('ip_salt', ?)", (secrets.token_hex(16),))
        raw.commit()
    finally:
        raw.close()


def wipe_user_data(conn) -> None:
    for table in USER_TABLES:
        conn.execute(f"DELETE FROM {table}")
    conn.execute("DELETE FROM sqlite_sequence")


def bump_stat(conn, column: str) -> None:
    assert column in ("signups", "checks")
    conn.execute(f"INSERT INTO stats_daily (day, {column}) VALUES (?, 1) "
                 f"ON CONFLICT(day) DO UPDATE SET {column} = {column} + 1", (day(),))

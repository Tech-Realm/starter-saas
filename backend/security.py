"""Passwords, session tokens, visitor IPs, rate limits and the demo-mode reset."""
from __future__ import annotations

import hashlib
import hmac
import os
import secrets

import db

SESSION_TTL = 30 * 24 * 3600
RESET_TTL = 3600
DEMO_RESET_EVERY = 24 * 3600

# name: (max hits, window in seconds). Tests shrink these.
LIMITS = {
    "signup": (5, 24 * 3600),     # per IP, demo mode
    "login": (10, 10 * 60),       # per IP, always
    "forgot": (5, 10 * 60),       # per IP, always
    "api": (120, 60),             # per IP, demo mode
}
DEMO_MAX_USERS = 2000


def env_flag(name: str) -> bool:
    return (os.environ.get(name) or "").strip().lower() in ("1", "true", "yes", "on")


def demo_mode() -> bool:
    return env_flag("DEMO_MODE")


# ---- passwords -------------------------------------------------------------

def hash_password(password: str, salt: bytes | None = None) -> tuple[bytes, bytes]:
    salt = salt or secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode("utf-8"), salt=salt, n=2 ** 14, r=8, p=1, dklen=32)
    return salt, digest


def check_password(password: str, salt: bytes, expected: bytes) -> bool:
    return hmac.compare_digest(hash_password(password, salt)[1], expected)


# ---- tokens ----------------------------------------------------------------

def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def new_session(conn, user_id: int) -> str:
    token = secrets.token_urlsafe(32)
    conn.execute("DELETE FROM sessions WHERE expires_at < ?", (db.now(),))
    conn.execute("INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?, ?, ?, ?)",
                 (token_hash(token), user_id, db.now(), db.now() + SESSION_TTL))
    return token


def new_reset_token(conn, user_id: int) -> str:
    token = secrets.token_urlsafe(32)
    conn.execute("DELETE FROM password_resets WHERE user_id = ? OR expires_at < ?", (user_id, db.now()))
    conn.execute("INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, ?, ?)",
                 (token_hash(token), user_id, db.now() + RESET_TTL))
    return token


# ---- visitor IP and rate limits -------------------------------------------

def client_ip(request) -> str:
    """The visitor's address. Proxy headers are believed only when TRUST_PROXY=1."""
    if env_flag("TRUST_PROXY"):
        direct = request.headers.get("cf-connecting-ip")
        if direct:
            return direct.strip()[:64]
        forwarded = request.headers.get("x-forwarded-for")
        if forwarded:
            return forwarded.split(",")[0].strip()[:64]
    return request.client.host if request.client else "unknown"


def ip_key(conn, ip: str) -> str:
    """IPs are stored salted and hashed, never in the clear."""
    salt = db.get_meta(conn, "ip_salt", "")
    return hashlib.sha256((salt + ip).encode("utf-8")).hexdigest()[:24]


def rate_hit(conn, bucket: str, key: str) -> int:
    """Count one hit. Returns 0 when allowed, else the seconds to wait."""
    limit, window = LIMITS[bucket]
    now = db.now()
    row = conn.execute("SELECT window_start, count FROM rate_limits WHERE bucket = ? AND key = ?", (bucket, key)).fetchone()
    if not row or now - row["window_start"] >= window:
        conn.execute("INSERT OR REPLACE INTO rate_limits (bucket, key, window_start, count) VALUES (?, ?, ?, 1)",
                     (bucket, key, now))
        return 0
    if row["count"] >= limit:
        return max(1, row["window_start"] + window - now)
    conn.execute("UPDATE rate_limits SET count = count + 1 WHERE bucket = ? AND key = ?", (bucket, key))
    return 0


# ---- demo mode -------------------------------------------------------------

def demo_tick(conn) -> int:
    """Wipe all visitor data when the 24 h period is over (checked lazily, on start and on
    requests, because the host may put the app to sleep). Returns the next reset time."""
    last = db.get_meta(conn, "demo_wiped_at")
    now = db.now()
    if last is None:
        db.set_meta(conn, "demo_wiped_at", str(now))
        return now + DEMO_RESET_EVERY
    if now - int(last) >= DEMO_RESET_EVERY:
        db.wipe_user_data(conn)
        db.set_meta(conn, "demo_wiped_at", str(now))
        return now + DEMO_RESET_EVERY
    return int(last) + DEMO_RESET_EVERY


def mask_email(email: str) -> str:
    local, _, domain = email.partition("@")
    tld = domain.rsplit(".", 1)[-1] if "." in domain else ""
    return f"{local[:1]}***@{domain[:1]}***.{tld}"

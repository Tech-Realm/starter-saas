"""Tapewise API: accounts, measurement profiles, size checks, charts, billing, admin.

Run from this folder:  python -m uvicorn main:app --port 8310
Everything is computed here; the app calls no outside service.
"""
from __future__ import annotations

import json
import os
import re
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal, Optional

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator
from starlette.exceptions import HTTPException as StarletteHTTPException

import billing
import db
import mailer
import security
import sizing
import tryon

HERE = Path(__file__).resolve().parent
DIST = HERE.parent / "frontend" / "dist"
CHARTS_FILE = HERE / "data" / "charts.json"

MAX_BODY_BYTES = 64 * 1024
MAX_CHECKS_KEPT = 300      # per user; the oldest are dropped
MAX_CUSTOM_CHARTS = 20     # per user
DEMO_BANNER = "Demo: data resets every 24 hours. Do not enter real personal data."
EMAIL_RE = re.compile(r"^[^@\s]{1,64}@[^@\s]{1,180}\.[^@\s.]{2,24}$")


def startup() -> None:
    """Runs on every start (the host restarts the app after it sleeps)."""
    db.migrate()
    if security.demo_mode():
        with db.connect() as conn:
            security.demo_tick(conn)


@asynccontextmanager
async def lifespan(_app):
    startup()
    yield


app = FastAPI(title="Tapewise", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


class ApiError(Exception):
    def __init__(self, status: int, code: str, message: str, headers: dict | None = None):
        super().__init__(message)
        self.status, self.code, self.message, self.headers = status, code, message, headers or {}


def error_response(status: int, code: str, message: str, headers: dict | None = None) -> JSONResponse:
    return JSONResponse({"error": {"code": code, "message": message}}, status_code=status, headers=headers)


@app.exception_handler(ApiError)
async def _api_error(request: Request, exc: ApiError):
    return error_response(exc.status, exc.code, exc.message, exc.headers)


@app.exception_handler(billing.BillingError)
async def _billing_error(request: Request, exc: billing.BillingError):
    return error_response(exc.status, exc.code, exc.message)


@app.exception_handler(sizing.SizingError)
async def _sizing_error(request: Request, exc: sizing.SizingError):
    return error_response(400, "invalid_input", str(exc)[:1].upper() + str(exc)[1:] + ".")


@app.exception_handler(RequestValidationError)
async def _validation_error(request: Request, exc: RequestValidationError):
    first = exc.errors()[0] if exc.errors() else {}
    field = ".".join(str(p) for p in first.get("loc", []) if p != "body")
    message = str(first.get("msg", "Invalid input")).replace("Value error, ", "")
    return error_response(400, "invalid_input", f"{field}: {message}" if field else message)


@app.exception_handler(StarletteHTTPException)
async def _http_error(request: Request, exc: StarletteHTTPException):
    code = {404: "not_found", 405: "method_not_allowed"}.get(exc.status_code, "error")
    return error_response(exc.status_code, code, str(exc.detail))


@app.exception_handler(Exception)
async def _crash(request: Request, exc: Exception):
    return error_response(500, "server_error", "Something went wrong on our side.")


# ---- middleware: CORS, security headers, body cap, demo reset, rate limit ----

def allowed_origin(origin: str | None) -> str | None:
    configured = [o.strip().rstrip("/") for o in (os.environ.get("ALLOWED_ORIGINS") or "").split(",") if o.strip()]
    if not configured:
        return "*"                      # local development only: set ALLOWED_ORIGINS in production
    return origin if origin and origin.rstrip("/") in configured else None


def decorate(response: Response, request: Request) -> Response:
    origin = allowed_origin(request.headers.get("origin"))
    if origin:
        response.headers["Access-Control-Allow-Origin"] = origin
        response.headers["Vary"] = "Origin"
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
    if request.url.path.startswith("/api/"):
        response.headers["Cache-Control"] = "no-store"
    return response


@app.middleware("http")
async def gatekeeper(request: Request, call_next):
    path = request.url.path
    if not path.startswith("/api/"):
        return decorate(await call_next(request), request)
    if request.method == "OPTIONS":
        response = Response(status_code=204, headers={
            "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
            "Access-Control-Allow-Headers": "Authorization, Content-Type",
            "Access-Control-Max-Age": "600"})
        return decorate(response, request)
    length = request.headers.get("content-length")
    if length and length.isdigit() and int(length) > MAX_BODY_BYTES:
        return decorate(error_response(413, "too_large", "That request is too large."), request)
    if security.demo_mode() and path != "/api/health":
        with db.connect() as conn:
            security.demo_tick(conn)
            wait = security.rate_hit(conn, "api", security.ip_key(conn, security.client_ip(request)))
        if wait:
            return decorate(error_response(429, "rate_limited", "Too many requests. Wait a moment and try again.",
                                           {"Retry-After": str(wait)}), request)
    return decorate(await call_next(request), request)


# ---- helpers ----------------------------------------------------------------

def is_admin(conn, user) -> bool:
    if security.demo_mode():
        return False
    configured = (os.environ.get("ADMIN_EMAIL") or "").strip().lower()
    if configured:
        return user["email"] == configured
    first = conn.execute("SELECT MIN(id) AS id FROM users").fetchone()
    return first["id"] == user["id"]


def auth(conn, request: Request) -> dict:
    header = request.headers.get("authorization") or ""
    token = header[7:].strip() if header.lower().startswith("bearer ") else ""
    row = None
    if token:
        row = conn.execute(
            "SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?",
            (security.token_hash(token), db.now())).fetchone()
    if not row:
        raise ApiError(401, "not_signed_in", "Please log in.")
    if row["suspended"]:
        raise ApiError(403, "account_suspended", "This account is suspended.")
    return dict(row)


def used_this_month(conn, user_id: int) -> int:
    row = conn.execute("SELECT checks FROM usage WHERE user_id = ? AND month = ?", (user_id, db.month())).fetchone()
    return row["checks"] if row else 0


def user_json(conn, user: dict) -> dict:
    plan = billing.PLANS[user["plan"]]
    return {
        "id": user["id"], "email": user["email"], "name": user["name"], "units": user["units"],
        "fit_pref": user["fit_pref"], "plan": user["plan"], "plan_since": user["plan_since"],
        "created_at": user["created_at"], "is_admin": is_admin(conn, user),
        "limits": plan,
        "usage": {"month": db.month(), "checks": used_this_month(conn, user["id"]),
                  "checks_limit": plan["checks_per_month"],
                  "profiles": conn.execute("SELECT COUNT(*) AS n FROM profiles WHERE user_id = ?", (user["id"],)).fetchone()["n"],
                  "profiles_limit": plan["profiles"]},
    }


def need_pro(user: dict, what: str) -> None:
    if user["plan"] != "pro":
        raise ApiError(402, "pro_required", f"{what} is part of the Pro plan.")


_charts_cache: dict = {}


def sample_brands() -> list:
    stamp = CHARTS_FILE.stat().st_mtime
    if _charts_cache.get("stamp") != stamp:
        brands = json.loads(CHARTS_FILE.read_text())["brands"]
        for brand in brands:
            for garment, chart in brand["charts"].items():
                chart["sizes"] = sizing.validate_chart(garment, chart["sizes"])
        _charts_cache.update(stamp=stamp, brands=brands)
    return _charts_cache["brands"]


def custom_brand_json(row) -> dict:
    return {"id": f"custom-{row['id']}", "chart_id": row["id"], "name": row["name"], "range": "custom", "custom": True,
            "blurb": "Your private chart.", "charts": {row["garment"]: {"sizes": json.loads(row["sizes_json"])}},
            "updated_at": row["updated_at"]}


def all_brands(conn, user: dict) -> list:
    brands = [dict(b, custom=False) for b in sample_brands()]
    rows = conn.execute("SELECT * FROM custom_charts WHERE user_id = ? ORDER BY id", (user["id"],)).fetchall()
    return brands + [custom_brand_json(r) for r in rows]


def find_brand(conn, user: dict, brand_id: str) -> dict:
    for brand in all_brands(conn, user):
        if brand["id"] == brand_id:
            if brand["custom"]:
                need_pro(user, "Using a custom chart")
            return brand
    raise ApiError(404, "brand_not_found", "That brand chart does not exist.")


def profile_json(row) -> dict:
    out = {key: row[key] for key in ("id", "name", "range", "build", "height", "weight", "chest", "waist", "hips",
                                     "inseam", "shoulder", "created_at", "updated_at")}
    out["estimated"] = json.loads(row["estimated"])
    return out


def check_json(row, full: bool = True) -> dict:
    out = {"id": row["id"], "created_at": row["created_at"], "garment": row["garment"], "fit": row["fit"],
           "size": row["size"], "confidence": row["confidence"],
           "brand": {"id": row["brand_id"], "name": row["brand_name"]},
           "profile": {"id": row["profile_id"], "name": row["profile_name"]}}
    if full:
        out["result"] = json.loads(row["result_json"])
        out["profile"]["snapshot"] = json.loads(row["profile_json"])
    return out


def run_sizing(profile: dict, brand: dict, garment: str, fit: str) -> dict:
    if garment not in sizing.GARMENTS:
        raise ApiError(400, "invalid_input", "Unknown garment type.")
    if garment not in brand["charts"]:
        raise ApiError(400, "no_chart", f"{brand['name']} has no {sizing.GARMENTS[garment]['label'].lower()} chart.")
    body, estimated = sizing.complete_body(profile)
    return sizing.recommend(body, garment, brand["charts"][garment]["sizes"], fit, estimated)


# ---- request bodies -----------------------------------------------------------

Fit = Literal["slim", "regular", "relaxed"]


class Credentials(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(min_length=8, max_length=128)
    name: str = Field(default="", max_length=60)

    @field_validator("email")
    @classmethod
    def _email(cls, value: str) -> str:
        value = value.strip().lower()
        if not EMAIL_RE.match(value):
            raise ValueError("enter a valid email address")
        return value


class LoginBody(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(min_length=1, max_length=128)


class ForgotBody(BaseModel):
    email: str = Field(max_length=254)


class ResetBody(BaseModel):
    token: str = Field(min_length=10, max_length=200)
    password: str = Field(min_length=8, max_length=128)


class SettingsBody(BaseModel):
    name: Optional[str] = Field(default=None, max_length=60)
    units: Optional[Literal["cm", "in"]] = None
    fit_pref: Optional[Fit] = None


class PasswordBody(BaseModel):
    current: str = Field(min_length=1, max_length=128)
    new: str = Field(min_length=8, max_length=128)


class DeleteBody(BaseModel):
    password: str = Field(min_length=1, max_length=128)


class ProfileBody(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    range: Literal["mens", "womens"]
    build: Literal["slim", "average", "athletic", "broad"] = "average"
    height: float = Field(ge=120, le=230)
    weight: Optional[float] = Field(default=None, ge=30, le=250)
    chest: Optional[float] = Field(default=None, ge=50, le=180)
    waist: Optional[float] = Field(default=None, ge=40, le=180)
    hips: Optional[float] = Field(default=None, ge=50, le=190)
    inseam: Optional[float] = Field(default=None, ge=40, le=110)
    shoulder: Optional[float] = Field(default=None, ge=25, le=65)
    estimated: list[Literal["chest", "waist", "hips", "inseam", "shoulder"]] = Field(default_factory=list, max_length=5)

    @field_validator("name")
    @classmethod
    def _name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("give the profile a name")
        return value


class EstimateBody(BaseModel):
    height: float = Field(ge=120, le=230)
    weight: float = Field(ge=30, le=250)
    range: Literal["mens", "womens"]
    build: Literal["slim", "average", "athletic", "broad"] = "average"


class CheckBody(BaseModel):
    profile_id: Optional[int] = None
    from_check: Optional[int] = None
    garment: str = Field(max_length=20)
    brand_id: str = Field(max_length=40)
    fit: Optional[Fit] = None


class CompareBody(BaseModel):
    profile_id: int
    garment: str = Field(max_length=20)
    brand_a: str = Field(max_length=40)
    brand_b: str = Field(max_length=40)
    fit: Optional[Fit] = None


class ChartBody(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    garment: str = Field(max_length=20)
    sizes: list[dict] = Field(min_length=2, max_length=12)


class CheckoutBody(BaseModel):
    plan: str = Field(max_length=20)


class SuspendBody(BaseModel):
    suspended: bool


class TryOnBody(BaseModel):
    garment: str = Field(max_length=20)
    color: str = Field(max_length=7)


# ---- public ---------------------------------------------------------------------

@app.get("/api/health")
def health():
    return {"ok": True}


@app.get("/api/demo")
def demo():
    if not security.demo_mode():
        return {"demo": False}
    with db.connect() as conn:
        return {"demo": True, "next_reset_at": security.demo_tick(conn), "message": DEMO_BANNER}


@app.get("/api/config")
def config():
    return {"demo": security.demo_mode(), "plans": list(billing.PLANS.values()), "currency": billing.CURRENCY,
            "billing_provider": os.environ.get("BILLING_PROVIDER") or "mock", "tryon": tryon.enabled(),
            **sizing.describe()}


# ---- accounts -------------------------------------------------------------------

def limit(conn, request: Request, bucket: str, message: str) -> None:
    wait = security.rate_hit(conn, bucket, security.ip_key(conn, security.client_ip(request)))
    if wait:
        raise ApiError(429, "rate_limited", message, {"Retry-After": str(wait)})


@app.post("/api/auth/signup", status_code=201)
def signup(body: Credentials, request: Request):
    salt, digest = security.hash_password(body.password)
    with db.connect() as conn:
        if conn.execute("SELECT 1 FROM users WHERE email = ?", (body.email,)).fetchone():
            raise ApiError(409, "email_taken", "An account with this email already exists. Log in instead.")
    # Two short transactions: a failed sign-up must still count against the limit.
    with db.connect() as conn:
        if security.demo_mode():
            wait = security.rate_hit(conn, "signup", security.ip_key(conn, security.client_ip(request)))
            if wait:
                return error_response(429, "signup_limit", "This demo allows 5 new accounts a day from one network. "
                                      "Log in to one you already made.", {"Retry-After": str(wait)})
            if conn.execute("SELECT COUNT(*) AS n FROM users").fetchone()["n"] >= security.DEMO_MAX_USERS:
                return error_response(429, "demo_full", "The demo is full for today. It resets every 24 hours.")
        try:
            cursor = conn.execute(
                "INSERT INTO users (email, name, pw_salt, pw_hash, created_at) VALUES (?, ?, ?, ?, ?)",
                (body.email, body.name.strip(), salt, digest, db.now()))
        except db.sqlite3.IntegrityError:
            raise ApiError(409, "email_taken", "An account with this email already exists. Log in instead.")
        db.bump_stat(conn, "signups")
        user = dict(conn.execute("SELECT * FROM users WHERE id = ?", (cursor.lastrowid,)).fetchone())
        return {"token": security.new_session(conn, user["id"]), "user": user_json(conn, user)}


@app.post("/api/auth/login")
def login(body: LoginBody, request: Request):
    with db.connect() as conn:
        wait = security.rate_hit(conn, "login", security.ip_key(conn, security.client_ip(request)))
    if wait:
        raise ApiError(429, "rate_limited", "Too many login attempts. Try again in a few minutes.",
                       {"Retry-After": str(wait)})
    with db.connect() as conn:
        row = conn.execute("SELECT * FROM users WHERE email = ?", (body.email.strip().lower(),)).fetchone()
        if not row or not security.check_password(body.password, row["pw_salt"], row["pw_hash"]):
            raise ApiError(401, "bad_credentials", "Wrong email or password.")
        if row["suspended"]:
            raise ApiError(403, "account_suspended", "This account is suspended.")
        return {"token": security.new_session(conn, row["id"]), "user": user_json(conn, dict(row))}


@app.post("/api/auth/logout")
def logout(request: Request):
    header = request.headers.get("authorization") or ""
    with db.connect() as conn:
        if header.lower().startswith("bearer "):
            conn.execute("DELETE FROM sessions WHERE token_hash = ?", (security.token_hash(header[7:].strip()),))
    return {"ok": True}


@app.post("/api/auth/forgot")
def forgot(body: ForgotBody, request: Request):
    email = body.email.strip().lower()
    out = {"ok": True, "demo": security.demo_mode(), "reset_token": None,
           "message": "If that email has an account, a reset link is on its way."}
    with db.connect() as conn:
        limit(conn, request, "forgot", "Too many reset requests. Try again in a few minutes.")
    with db.connect() as conn:
        row = conn.execute("SELECT id FROM users WHERE email = ?", (email,)).fetchone()
        if row:
            token = security.new_reset_token(conn, row["id"])
            if security.demo_mode():
                out["reset_token"] = token   # shown on screen: the demo sends no email
            else:
                mailer.send(email, "Reset your Tapewise password",
                            f"Open this link within one hour to choose a new password:\n{mailer.reset_link(token)}")
    return out


@app.post("/api/auth/reset")
def reset(body: ResetBody):
    salt, digest = security.hash_password(body.password)
    with db.connect() as conn:
        row = conn.execute("SELECT user_id FROM password_resets WHERE token_hash = ? AND expires_at > ?",
                           (security.token_hash(body.token), db.now())).fetchone()
        if not row:
            raise ApiError(400, "bad_reset_token", "This reset link is invalid or has expired. Ask for a new one.")
        conn.execute("UPDATE users SET pw_salt = ?, pw_hash = ? WHERE id = ?", (salt, digest, row["user_id"]))
        conn.execute("DELETE FROM password_resets WHERE user_id = ?", (row["user_id"],))
        conn.execute("DELETE FROM sessions WHERE user_id = ?", (row["user_id"],))
    return {"ok": True}


@app.get("/api/me")
def me(request: Request):
    with db.connect() as conn:
        return {"user": user_json(conn, auth(conn, request))}


@app.patch("/api/me")
def update_me(body: SettingsBody, request: Request):
    with db.connect() as conn:
        user = auth(conn, request)
        for column in ("name", "units", "fit_pref"):
            value = getattr(body, column)
            if value is not None:
                conn.execute(f"UPDATE users SET {column} = ? WHERE id = ?",
                             (value.strip() if column == "name" else value, user["id"]))
        return {"user": user_json(conn, dict(conn.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone()))}


@app.post("/api/me/password")
def change_password(body: PasswordBody, request: Request):
    with db.connect() as conn:
        user = auth(conn, request)
        if not security.check_password(body.current, user["pw_salt"], user["pw_hash"]):
            raise ApiError(400, "wrong_password", "Your current password is not right.")
        salt, digest = security.hash_password(body.new)
        conn.execute("UPDATE users SET pw_salt = ?, pw_hash = ? WHERE id = ?", (salt, digest, user["id"]))
        conn.execute("DELETE FROM sessions WHERE user_id = ?", (user["id"],))
        return {"ok": True, "token": security.new_session(conn, user["id"])}


@app.post("/api/me/delete")
def delete_me(body: DeleteBody, request: Request):
    with db.connect() as conn:
        user = auth(conn, request)
        if not security.check_password(body.password, user["pw_salt"], user["pw_hash"]):
            raise ApiError(400, "wrong_password", "That password is not right. Nothing was deleted.")
        conn.execute("DELETE FROM users WHERE id = ?", (user["id"],))   # cascades to all their rows
    return {"ok": True}


# ---- dashboard --------------------------------------------------------------------

@app.get("/api/dashboard")
def dashboard(request: Request):
    with db.connect() as conn:
        user = auth(conn, request)
        rows = conn.execute("SELECT * FROM checks WHERE user_id = ? ORDER BY id DESC LIMIT 5", (user["id"],)).fetchall()
        total = conn.execute("SELECT COUNT(*) AS n FROM checks WHERE user_id = ?", (user["id"],)).fetchone()["n"]
        return {"user": user_json(conn, user), "recent": [check_json(r, full=False) for r in rows], "checks_saved": total}


# ---- profiles ----------------------------------------------------------------------

def _profile_row(conn, user: dict, profile_id: int):
    row = conn.execute("SELECT * FROM profiles WHERE id = ? AND user_id = ?", (profile_id, user["id"])).fetchone()
    if not row:
        raise ApiError(404, "profile_not_found", "That profile does not exist.")
    return row


def _profile_values(body: ProfileBody) -> tuple:
    estimated = sorted({name for name in body.estimated if getattr(body, name) is not None})
    return (body.name, body.range, body.build, body.height, body.weight, body.chest, body.waist, body.hips,
            body.inseam, body.shoulder, json.dumps(estimated))


@app.get("/api/profiles")
def list_profiles(request: Request):
    with db.connect() as conn:
        user = auth(conn, request)
        rows = conn.execute("SELECT * FROM profiles WHERE user_id = ? ORDER BY id", (user["id"],)).fetchall()
        return {"profiles": [profile_json(r) for r in rows], "limit": billing.PLANS[user["plan"]]["profiles"]}


@app.post("/api/profiles", status_code=201)
def create_profile(body: ProfileBody, request: Request):
    with db.connect() as conn:
        user = auth(conn, request)
        count = conn.execute("SELECT COUNT(*) AS n FROM profiles WHERE user_id = ?", (user["id"],)).fetchone()["n"]
        allowed = billing.PLANS[user["plan"]]["profiles"]
        if count >= allowed:
            if user["plan"] == "free":
                raise ApiError(402, "profile_limit", "The Free plan keeps 1 profile. Upgrade to Pro for up to 10.")
            raise ApiError(429, "profile_limit", f"You can keep up to {allowed} profiles.")
        cursor = conn.execute(
            "INSERT INTO profiles (name, range, build, height, weight, chest, waist, hips, inseam, shoulder, estimated, "
            "user_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            _profile_values(body) + (user["id"], db.now(), db.now()))
        return {"profile": profile_json(_profile_row(conn, user, cursor.lastrowid))}


@app.get("/api/profiles/{profile_id}")
def get_profile(profile_id: int, request: Request):
    with db.connect() as conn:
        return {"profile": profile_json(_profile_row(conn, auth(conn, request), profile_id))}


@app.put("/api/profiles/{profile_id}")
def update_profile(profile_id: int, body: ProfileBody, request: Request):
    with db.connect() as conn:
        user = auth(conn, request)
        _profile_row(conn, user, profile_id)
        conn.execute(
            "UPDATE profiles SET name = ?, range = ?, build = ?, height = ?, weight = ?, chest = ?, waist = ?, hips = ?, "
            "inseam = ?, shoulder = ?, estimated = ?, updated_at = ? WHERE id = ?",
            _profile_values(body) + (db.now(), profile_id))
        return {"profile": profile_json(_profile_row(conn, user, profile_id))}


@app.delete("/api/profiles/{profile_id}")
def delete_profile(profile_id: int, request: Request):
    with db.connect() as conn:
        user = auth(conn, request)
        _profile_row(conn, user, profile_id)
        conn.execute("DELETE FROM profiles WHERE id = ?", (profile_id,))
    return {"ok": True}


@app.post("/api/estimate")
def estimate(body: EstimateBody, request: Request):
    with db.connect() as conn:
        auth(conn, request)
    return {"estimated": sizing.estimate_measurements(body.height, body.weight, body.range, body.build),
            "note": "Rule-of-thumb estimates from height, weight and build. Measure with a tape for a better answer."}


# ---- charts -------------------------------------------------------------------------

@app.get("/api/charts")
def charts(request: Request):
    with db.connect() as conn:
        user = auth(conn, request)
        return {"brands": all_brands(conn, user), "can_customize": user["plan"] == "pro",
                "custom_limit": MAX_CUSTOM_CHARTS}


def _chart_row(conn, user: dict, chart_id: int):
    row = conn.execute("SELECT * FROM custom_charts WHERE id = ? AND user_id = ?", (chart_id, user["id"])).fetchone()
    if not row:
        raise ApiError(404, "chart_not_found", "That chart does not exist.")
    return row


@app.post("/api/charts/custom", status_code=201)
def create_chart(body: ChartBody, request: Request):
    with db.connect() as conn:
        user = auth(conn, request)
        need_pro(user, "Adding your own chart")
        sizes = sizing.validate_chart(body.garment, body.sizes)
        count = conn.execute("SELECT COUNT(*) AS n FROM custom_charts WHERE user_id = ?", (user["id"],)).fetchone()["n"]
        if count >= MAX_CUSTOM_CHARTS:
            raise ApiError(429, "chart_limit", f"You can keep up to {MAX_CUSTOM_CHARTS} custom charts.")
        cursor = conn.execute(
            "INSERT INTO custom_charts (user_id, name, garment, sizes_json, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
            (user["id"], body.name.strip(), body.garment, json.dumps(sizes), db.now(), db.now()))
        return {"brand": custom_brand_json(_chart_row(conn, user, cursor.lastrowid))}


@app.put("/api/charts/custom/{chart_id}")
def update_chart(chart_id: int, body: ChartBody, request: Request):
    with db.connect() as conn:
        user = auth(conn, request)
        need_pro(user, "Editing your own chart")
        _chart_row(conn, user, chart_id)
        sizes = sizing.validate_chart(body.garment, body.sizes)
        conn.execute("UPDATE custom_charts SET name = ?, garment = ?, sizes_json = ?, updated_at = ? WHERE id = ?",
                     (body.name.strip(), body.garment, json.dumps(sizes), db.now(), chart_id))
        return {"brand": custom_brand_json(_chart_row(conn, user, chart_id))}


@app.delete("/api/charts/custom/{chart_id}")
def delete_chart(chart_id: int, request: Request):
    with db.connect() as conn:
        user = auth(conn, request)
        _chart_row(conn, user, chart_id)
        conn.execute("DELETE FROM custom_charts WHERE id = ?", (chart_id,))
    return {"ok": True}


# ---- size checks ---------------------------------------------------------------------

def _check_row(conn, user: dict, check_id: int):
    row = conn.execute("SELECT * FROM checks WHERE id = ? AND user_id = ?", (check_id, user["id"])).fetchone()
    if not row:
        raise ApiError(404, "check_not_found", "That size check does not exist.")
    return row


@app.post("/api/checks", status_code=201)
def create_check(body: CheckBody, request: Request):
    with db.connect() as conn:
        user = auth(conn, request)
        plan = billing.PLANS[user["plan"]]
        if plan["checks_per_month"] is not None and used_this_month(conn, user["id"]) >= plan["checks_per_month"]:
            raise ApiError(402, "check_limit", f"You have used all {plan['checks_per_month']} size checks on the Free plan "
                           "this month. Upgrade to Pro for unlimited checks.")
        if body.from_check is not None:
            source = _check_row(conn, user, body.from_check)
            profile = json.loads(source["profile_json"])
            profile_id, profile_name = source["profile_id"], source["profile_name"]
        elif body.profile_id is not None:
            profile = profile_json(_profile_row(conn, user, body.profile_id))
            profile_id, profile_name = profile["id"], profile["name"]
        else:
            raise ApiError(400, "invalid_input", "Choose a profile first.")
        brand = find_brand(conn, user, body.brand_id)
        fit = body.fit or user["fit_pref"]
        result = run_sizing(profile, brand, body.garment, fit)
        cursor = conn.execute(
            "INSERT INTO checks (user_id, profile_id, profile_name, profile_json, brand_id, brand_name, garment, fit, size, "
            "confidence, result_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
            (user["id"], profile_id, profile_name, json.dumps(profile), brand["id"], brand["name"], body.garment, fit,
             result["size"], result["confidence"]["level"], json.dumps(result), db.now()))
        conn.execute("INSERT INTO usage (user_id, month, checks) VALUES (?, ?, 1) "
                     "ON CONFLICT(user_id, month) DO UPDATE SET checks = checks + 1", (user["id"], db.month()))
        conn.execute("DELETE FROM checks WHERE user_id = ? AND id NOT IN "
                     "(SELECT id FROM checks WHERE user_id = ? ORDER BY id DESC LIMIT ?)",
                     (user["id"], user["id"], MAX_CHECKS_KEPT))
        db.bump_stat(conn, "checks")
        return {"check": check_json(_check_row(conn, user, cursor.lastrowid)), "user": user_json(conn, user)}


@app.get("/api/checks")
def list_checks(request: Request, limit: int = 50, offset: int = 0):
    limit, offset = max(1, min(limit, 100)), max(0, offset)
    with db.connect() as conn:
        user = auth(conn, request)
        rows = conn.execute("SELECT * FROM checks WHERE user_id = ? ORDER BY id DESC LIMIT ? OFFSET ?",
                            (user["id"], limit, offset)).fetchall()
        total = conn.execute("SELECT COUNT(*) AS n FROM checks WHERE user_id = ?", (user["id"],)).fetchone()["n"]
        return {"checks": [check_json(r, full=False) for r in rows], "total": total}


@app.get("/api/checks/{check_id}")
def get_check(check_id: int, request: Request):
    with db.connect() as conn:
        return {"check": check_json(_check_row(conn, auth(conn, request), check_id))}


@app.delete("/api/checks/{check_id}")
def delete_check(check_id: int, request: Request):
    with db.connect() as conn:
        user = auth(conn, request)
        _check_row(conn, user, check_id)
        conn.execute("DELETE FROM checks WHERE id = ?", (check_id,))
    return {"ok": True}


@app.post("/api/compare")
def compare(body: CompareBody, request: Request):
    with db.connect() as conn:
        user = auth(conn, request)
        need_pro(user, "Comparing two brands")
        if body.brand_a == body.brand_b:
            raise ApiError(400, "invalid_input", "Pick two different brands to compare.")
        profile = profile_json(_profile_row(conn, user, body.profile_id))
        fit = body.fit or user["fit_pref"]
        sides = []
        for brand_id in (body.brand_a, body.brand_b):
            brand = find_brand(conn, user, brand_id)
            sides.append({"brand": {"id": brand["id"], "name": brand["name"]},
                          "result": run_sizing(profile, brand, body.garment, fit)})
        return {"profile": {"id": profile["id"], "name": profile["name"]}, "garment": body.garment, "fit": fit,
                "a": sides[0], "b": sides[1]}


# ---- billing -------------------------------------------------------------------------

@app.get("/api/billing")
def billing_overview(request: Request):
    with db.connect() as conn:
        user = auth(conn, request)
        return {"user": user_json(conn, user), "plans": list(billing.PLANS.values()), "currency": billing.CURRENCY,
                "provider": billing.provider().name, "invoices": billing.invoices(conn, user["id"])}


@app.post("/api/billing/checkout", status_code=201)
def billing_start(body: CheckoutBody, request: Request):
    with db.connect() as conn:
        return {"checkout": billing.start_checkout(conn, auth(conn, request), body.plan)}


@app.get("/api/billing/checkout/{session_id}")
def billing_get(session_id: str, request: Request):
    with db.connect() as conn:
        row = billing.get_checkout(conn, auth(conn, request), session_id)
        return {"checkout": billing._session_json(row)}


@app.post("/api/billing/checkout/{session_id}/confirm")
def billing_confirm(session_id: str, request: Request):
    with db.connect() as conn:
        user = auth(conn, request)
        invoice = billing.confirm_checkout(conn, user, session_id)
        fresh = dict(conn.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone())
        return {"invoice": invoice, "user": user_json(conn, fresh)}


@app.post("/api/billing/cancel")
def billing_cancel(request: Request):
    with db.connect() as conn:
        user = auth(conn, request)
        billing.cancel(conn, user)
        fresh = dict(conn.execute("SELECT * FROM users WHERE id = ?", (user["id"],)).fetchone())
        return {"user": user_json(conn, fresh)}


# ---- admin ---------------------------------------------------------------------------

def _admin(conn, request: Request, write: bool = False) -> dict:
    user = auth(conn, request)
    if security.demo_mode():
        if write:
            raise ApiError(403, "demo_read_only", "The demo admin is read-only.")
        return user
    if not is_admin(conn, user):
        raise ApiError(403, "not_admin", "Only the admin can open this.")
    return user


@app.get("/api/admin/overview")
def admin_overview(request: Request):
    demo_view = security.demo_mode()
    with db.connect() as conn:
        me_ = _admin(conn, request)
        split = {r["plan"]: r["n"] for r in conn.execute("SELECT plan, COUNT(*) AS n FROM users GROUP BY plan")}
        stats = {r["day"]: r for r in conn.execute("SELECT * FROM stats_daily")}
        days = []
        for back in range(13, -1, -1):
            key = db.day(db.now() - back * 86400)
            row = stats.get(key)
            days.append({"day": key, "signups": row["signups"] if row else 0, "checks": row["checks"] if row else 0})
        users = []
        for r in conn.execute(
                "SELECT u.*, (SELECT COALESCE(SUM(checks), 0) FROM usage WHERE user_id = u.id) AS checks_run "
                "FROM users u ORDER BY u.id DESC LIMIT 100"):
            users.append({"id": r["id"], "email": security.mask_email(r["email"]) if demo_view else r["email"],
                          "name": "" if demo_view else r["name"], "plan": r["plan"], "created_at": r["created_at"],
                          "checks": r["checks_run"], "suspended": bool(r["suspended"]), "you": r["id"] == me_["id"]})
        return {
            "mode": "demo" if demo_view else "live", "read_only": demo_view,
            "totals": {"users": sum(split.values()), "free": split.get("free", 0), "pro": split.get("pro", 0),
                       "profiles": conn.execute("SELECT COUNT(*) AS n FROM profiles").fetchone()["n"],
                       "checks": sum(r["checks"] for r in stats.values()),
                       "signups_today": days[-1]["signups"], "checks_today": days[-1]["checks"]},
            "days": days, "users": users,
        }


@app.post("/api/admin/users/{user_id}/suspend")
def admin_suspend(user_id: int, body: SuspendBody, request: Request):
    with db.connect() as conn:
        admin = _admin(conn, request, write=True)
        if user_id == admin["id"]:
            raise ApiError(400, "invalid_input", "You cannot suspend your own account.")
        if not conn.execute("SELECT 1 FROM users WHERE id = ?", (user_id,)).fetchone():
            raise ApiError(404, "user_not_found", "That user does not exist.")
        conn.execute("UPDATE users SET suspended = ? WHERE id = ?", (1 if body.suspended else 0, user_id))
        if body.suspended:
            conn.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))
    return {"ok": True}


@app.delete("/api/admin/users/{user_id}")
def admin_delete(user_id: int, request: Request):
    with db.connect() as conn:
        admin = _admin(conn, request, write=True)
        if user_id == admin["id"]:
            raise ApiError(400, "invalid_input", "Delete your own account from Settings.")
        if not conn.execute("SELECT 1 FROM users WHERE id = ?", (user_id,)).fetchone():
            raise ApiError(404, "user_not_found", "That user does not exist.")
        conn.execute("DELETE FROM users WHERE id = ?", (user_id,))
    return {"ok": True}


# ---- try-on preview (beta, mock; off unless TRYON_PREVIEW=1) --------------------------

@app.post("/api/tryon/preview")
def tryon_preview(body: TryOnBody, request: Request):
    if not tryon.enabled():
        raise ApiError(404, "not_found", "The try-on preview is turned off.")
    with db.connect() as conn:
        auth(conn, request)
    try:
        return tryon.render(body.garment, body.color)
    except ValueError as exc:
        raise ApiError(400, "invalid_input", str(exc).capitalize() + ".")


# ---- everything else -------------------------------------------------------------------

@app.api_route("/api/{rest:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
def api_not_found(rest: str):
    raise ApiError(404, "not_found", "No such API route.")


if DIST.is_dir():   # single-container mode: the API also serves the built frontend
    app.mount("/", StaticFiles(directory=DIST, html=True), name="frontend")

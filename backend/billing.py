"""Plans and billing behind a small provider interface.

The app only ever calls three functions here: start_checkout, confirm_checkout and
cancel. They own the database side (checkout sessions, the plan on the user row,
invoices). Talking to a payment company is the provider's job.

Built in: the `mock` provider. It takes no card data and always "pays".

THE SEAM for a real provider
----------------------------
1. Write a class with the three methods of `BillingProvider` below.
   - create(session)  : open a payment on the provider's side. Return a dict that is
                        sent to the browser, for example {"redirect_url": "..."} for a
                        hosted payment page. The mock returns {} and the app shows its
                        own test checkout page.
   - confirm(session) : return a payment reference ONLY if the provider says the money
                        arrived (look the payment up server side, or verify a signed
                        webhook and call confirm_checkout from that route). Raise
                        BillingError otherwise. Never trust the browser.
   - cancel(user)     : stop future charges on the provider's side.
2. Register it in PROVIDERS and choose it with the BILLING_PROVIDER environment variable.
3. Keep credentials in the environment, never in code.
"""
from __future__ import annotations

import os
import secrets
from typing import Protocol

import db

CURRENCY = "USD"
SESSION_TTL = 60 * 60  # a checkout page is valid for one hour

PLANS = {
    "free": {"id": "free", "name": "Free", "price_cents": 0, "checks_per_month": 10, "profiles": 1,
             "custom_charts": False, "compare": False},
    "pro": {"id": "pro", "name": "Pro", "price_cents": 900, "checks_per_month": None, "profiles": 10,
            "custom_charts": True, "compare": True},
}


class BillingError(Exception):
    def __init__(self, code: str, message: str, status: int = 400):
        super().__init__(message)
        self.code, self.message, self.status = code, message, status


class BillingProvider(Protocol):
    name: str

    def create(self, session: dict) -> dict: ...
    def confirm(self, session: dict) -> str: ...
    def cancel(self, user: dict) -> None: ...


class MockProvider:
    """Test checkout: no network, no card data, every payment succeeds."""
    name = "mock"

    def create(self, session: dict) -> dict:
        return {}

    def confirm(self, session: dict) -> str:
        return "mock_" + secrets.token_hex(6)

    def cancel(self, user: dict) -> None:
        return None


PROVIDERS: dict[str, BillingProvider] = {"mock": MockProvider()}


def provider() -> BillingProvider:
    name = os.environ.get("BILLING_PROVIDER") or "mock"
    if name not in PROVIDERS:
        raise BillingError("billing_unavailable", f"Billing provider '{name}' is not set up.", 503)
    return PROVIDERS[name]


def _session_json(row, extra: dict | None = None) -> dict:
    out = {"id": row["id"], "plan": row["plan"], "plan_name": PLANS[row["plan"]]["name"],
           "amount_cents": row["amount_cents"], "currency": row["currency"], "provider": row["provider"],
           "status": row["status"], "test_mode": row["provider"] == "mock", "created_at": row["created_at"]}
    out.update(extra or {})
    return out


def start_checkout(conn, user: dict, plan: str) -> dict:
    if plan not in PLANS or PLANS[plan]["price_cents"] <= 0:
        raise BillingError("invalid_plan", "That plan cannot be bought.")
    if user["plan"] == plan:
        raise BillingError("already_on_plan", f"You are already on {PLANS[plan]['name']}.", 409)
    active = provider()
    conn.execute("DELETE FROM checkout_sessions WHERE user_id = ? AND status = 'open'", (user["id"],))
    session_id = "cs_" + secrets.token_hex(12)
    conn.execute("INSERT INTO checkout_sessions (id, user_id, plan, amount_cents, currency, provider, status, created_at) "
                 "VALUES (?, ?, ?, ?, ?, ?, 'open', ?)",
                 (session_id, user["id"], plan, PLANS[plan]["price_cents"], CURRENCY, active.name, db.now()))
    row = conn.execute("SELECT * FROM checkout_sessions WHERE id = ?", (session_id,)).fetchone()
    return _session_json(row, active.create(dict(row)))


def get_checkout(conn, user: dict, session_id: str):
    row = conn.execute("SELECT * FROM checkout_sessions WHERE id = ? AND user_id = ?", (session_id, user["id"])).fetchone()
    if not row:
        raise BillingError("checkout_not_found", "This checkout does not exist.", 404)
    return row


def confirm_checkout(conn, user: dict, session_id: str) -> dict:
    row = get_checkout(conn, user, session_id)
    if row["status"] == "paid":
        raise BillingError("checkout_done", "This checkout is already paid.", 409)
    if row["created_at"] + SESSION_TTL < db.now():
        raise BillingError("checkout_expired", "This checkout has expired. Start again from Billing.", 410)
    reference = provider().confirm(dict(row))
    conn.execute("UPDATE checkout_sessions SET status = 'paid' WHERE id = ?", (session_id,))
    conn.execute("UPDATE users SET plan = ?, plan_since = ? WHERE id = ?", (row["plan"], db.now(), user["id"]))
    count = conn.execute("SELECT COUNT(*) AS n FROM invoices").fetchone()["n"]
    number = f"INV-{db.day()[:4]}-{count + 1:05d}"
    cursor = conn.execute(
        "INSERT INTO invoices (user_id, number, description, amount_cents, currency, status, provider, provider_ref, created_at) "
        "VALUES (?, ?, ?, ?, ?, 'paid', ?, ?, ?)",
        (user["id"], number, f"{PLANS[row['plan']]['name']} plan, one month", row["amount_cents"], row["currency"],
         row["provider"], reference, db.now()))
    return invoice_json(conn.execute("SELECT * FROM invoices WHERE id = ?", (cursor.lastrowid,)).fetchone())


def cancel(conn, user: dict) -> None:
    if user["plan"] == "free":
        raise BillingError("no_subscription", "You are on the Free plan already.", 409)
    provider().cancel(user)
    conn.execute("UPDATE users SET plan = 'free', plan_since = NULL WHERE id = ?", (user["id"],))


def invoice_json(row) -> dict:
    return {"id": row["id"], "number": row["number"], "description": row["description"],
            "amount_cents": row["amount_cents"], "currency": row["currency"], "status": row["status"],
            "provider": row["provider"], "test_mode": row["provider"] == "mock", "created_at": row["created_at"]}


def invoices(conn, user_id: int) -> list:
    rows = conn.execute("SELECT * FROM invoices WHERE user_id = ? ORDER BY id DESC LIMIT 50", (user_id,)).fetchall()
    return [invoice_json(r) for r in rows]

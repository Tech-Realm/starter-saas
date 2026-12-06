"""Outbound email, kept to one function so it is easy to replace.

This template sends no email (it has no third-party service). Outside demo mode the
message is written to the server log, which is enough to try the flow locally. In
demo mode nothing is logged: the API hands the link back and the page shows it.

THE SEAM: to send real email, replace the body of `send` (for example with the
standard library's smtplib) and keep its signature.
"""
from __future__ import annotations

import os
import sys


def app_url() -> str:
    return (os.environ.get("APP_URL") or "http://localhost:5310").rstrip("/")


def reset_link(token: str) -> str:
    return f"{app_url()}/#/reset/{token}"


def send(to: str, subject: str, body: str) -> None:
    print(f"[mail] to={to} subject={subject!r}\n{body}", file=sys.stderr, flush=True)

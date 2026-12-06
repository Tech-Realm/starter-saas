"""Demo mode (DEMO_MODE=1): safe to leave public."""
from conftest import sign_up

import db
import main
import security

PROFILE = {"name": "Me", "range": "womens", "build": "average", "height": 165, "weight": 60}


def test_banner_and_reset_time(make_client):
    client = make_client(DEMO_MODE="1")
    info = client.get("/api/demo").json()
    assert info["demo"] is True
    assert info["message"] == "Demo: data resets every 24 hours. Do not enter real personal data."
    assert 0 < info["next_reset_at"] - db.now() <= 24 * 3600
    assert client.get("/api/config").json()["demo"] is True


def test_everything_is_wiped_after_24_hours(make_client):
    client = make_client(DEMO_MODE="1")
    auth = sign_up(client)
    profile = client.post("/api/profiles", headers=auth, json=PROFILE).json()["profile"]
    made = client.post("/api/checks", headers=auth, json={"profile_id": profile["id"], "garment": "dress",
                                                          "brand_id": "fennick"})
    assert made.status_code == 201 and made.json()["check"]["result"]["areas"][0]["estimated"] is True
    first_reset = client.get("/api/demo").json()["next_reset_at"]

    db.CLOCK_OFFSET = 23 * 3600
    assert client.get("/api/me", headers=auth).status_code == 200           # not yet

    db.CLOCK_OFFSET = 24 * 3600 + 5
    assert client.get("/api/me", headers=auth).status_code == 401           # the wipe happened on this request
    with db.connect() as conn:
        for table in db.USER_TABLES:
            if table != "rate_limits":
                assert conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] == 0, table
    assert client.get("/api/demo").json()["next_reset_at"] > first_reset
    assert sign_up(client)                                                  # the same email is free again


def test_wipe_also_runs_on_startup_after_a_sleep(make_client):
    client = make_client(DEMO_MODE="1")
    sign_up(client)
    db.CLOCK_OFFSET = 3 * 24 * 3600
    main.startup()                                                          # what a cold start does
    with db.connect() as conn:
        assert conn.execute("SELECT COUNT(*) FROM users").fetchone()[0] == 0


def test_sign_ups_are_capped_per_ip(make_client):
    client = make_client(DEMO_MODE="1", TRUST_PROXY="1")
    home = {"CF-Connecting-IP": "203.0.113.7"}
    for n in range(5):
        r = client.post("/api/auth/signup", headers=home, json={"email": f"u{n}@example.test", "password": "tape-measure-1"})
        assert r.status_code == 201
    sixth = client.post("/api/auth/signup", headers=home, json={"email": "u6@example.test", "password": "tape-measure-1"})
    assert sixth.status_code == 429 and sixth.json()["error"]["code"] == "signup_limit"
    elsewhere = client.post("/api/auth/signup", headers={"X-Forwarded-For": "198.51.100.9, 10.0.0.1"},
                            json={"email": "u7@example.test", "password": "tape-measure-1"})
    assert elsewhere.status_code == 201
    with db.connect() as conn:                                              # addresses are stored hashed
        keys = [r["key"] for r in conn.execute("SELECT key FROM rate_limits")]
    assert keys and all("203.0.113.7" not in k and "198.51.100.9" not in k for k in keys)


def test_proxy_headers_are_ignored_unless_trusted(make_client):
    client = make_client(DEMO_MODE="1")
    for n in range(5):
        client.post("/api/auth/signup", headers={"CF-Connecting-IP": f"203.0.113.{n}"},
                    json={"email": f"u{n}@example.test", "password": "tape-measure-1"})
    spoofed = client.post("/api/auth/signup", headers={"CF-Connecting-IP": "203.0.113.99"},
                          json={"email": "u9@example.test", "password": "tape-measure-1"})
    assert spoofed.status_code == 429


def test_user_cap(make_client, monkeypatch):
    client = make_client(DEMO_MODE="1")
    monkeypatch.setattr(security, "DEMO_MAX_USERS", 1)
    sign_up(client)
    full = client.post("/api/auth/signup", json={"email": "late@example.test", "password": "tape-measure-1"})
    assert full.status_code == 429 and full.json()["error"]["code"] == "demo_full"


def test_general_rate_limit(make_client):
    client = make_client(DEMO_MODE="1")
    security.LIMITS["api"] = (5, 60)
    for _ in range(5):
        assert client.get("/api/config").status_code == 200
    limited = client.get("/api/config")
    assert limited.status_code == 429 and limited.json()["error"]["code"] == "rate_limited"
    assert limited.headers["retry-after"]
    assert client.get("/api/health").status_code == 200                     # health is never limited
    db.CLOCK_OFFSET = 61
    assert client.get("/api/config").status_code == 200


def test_reset_link_is_returned_not_emailed(make_client, capsys):
    client = make_client(DEMO_MODE="1")
    sign_up(client)
    capsys.readouterr()
    asked = client.post("/api/auth/forgot", json={"email": "ada@example.test"}).json()
    assert asked["demo"] is True and asked["reset_token"]
    assert "[mail]" not in capsys.readouterr().err
    assert client.post("/api/auth/reset", json={"token": asked["reset_token"], "password": "tape-measure-9"}).json() == {"ok": True}
    assert client.post("/api/auth/login", json={"email": "ada@example.test", "password": "tape-measure-9"}).status_code == 200


def test_demo_admin_is_read_only_and_masked(make_client):
    client = make_client(DEMO_MODE="1")
    ada = sign_up(client, "ada.lovelace@example.test", name="Ada Lovelace")
    grace = sign_up(client, "grace@example.test", name="Grace")
    assert client.get("/api/me", headers=ada).json()["user"]["is_admin"] is False
    assert client.get("/api/admin/overview").status_code == 401
    view = client.get("/api/admin/overview", headers=grace).json()
    assert view["mode"] == "demo" and view["read_only"] is True and view["totals"]["users"] == 2
    text = str(view)
    assert "ada.lovelace" not in text and "example.test" not in text and "Lovelace" not in text
    assert {u["email"] for u in view["users"]} == {"a***@e***.test", "g***@e***.test"}
    target = view["users"][0]["id"]
    blocked = client.post(f"/api/admin/users/{target}/suspend", headers=grace, json={"suspended": True})
    assert blocked.status_code == 403 and blocked.json()["error"]["code"] == "demo_read_only"
    assert client.delete(f"/api/admin/users/{target}", headers=grace).status_code == 403
    assert client.get("/api/me", headers=ada).status_code == 200


def test_text_and_row_caps(make_client):
    client = make_client(DEMO_MODE="1")
    auth = sign_up(client)
    long_name = client.post("/api/profiles", headers=auth, json=dict(PROFILE, name="x" * 41))
    assert long_name.status_code == 400 and long_name.json()["error"]["code"] == "invalid_input"
    assert client.patch("/api/me", headers=auth, json={"name": "n" * 61}).status_code == 400
    assert client.post("/api/profiles", headers=auth, json=PROFILE).status_code == 201
    assert client.post("/api/profiles", headers=auth, json=PROFILE).status_code == 402       # 1 profile on Free
    too_big = client.post("/api/estimate", headers=dict(auth, **{"Content-Type": "application/json"}), content=b" " * 70000)
    assert too_big.status_code == 413

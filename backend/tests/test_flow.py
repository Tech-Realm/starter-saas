"""The whole product, end to end, in normal (non-demo) mode."""
from conftest import sign_up

PROFILE = {"name": "Me", "range": "mens", "build": "average", "height": 178, "weight": 75,
           "chest": 96, "waist": 84, "hips": 99, "inseam": 81, "shoulder": 44.5, "estimated": []}
CHART = {"name": "My workshop", "garment": "tee", "sizes": [
    {"label": "One", "chest": [88, 96], "waist": [76, 84], "shoulder": [42, 44.5], "height": [165, 178]},
    {"label": "Two", "chest": [96, 104], "waist": [84, 92], "shoulder": [44.5, 47], "height": [172, 186]}]}


def test_full_journey(client, capsys):
    assert client.get("/api/health").json() == {"ok": True}
    assert client.get("/api/demo").json() == {"demo": False}
    config = client.get("/api/config").json()
    assert [g["id"] for g in config["garments"]] == ["tee", "shirt", "jacket", "jeans", "dress"]
    assert client.get("/api/me").status_code == 401

    # sign up
    bad = client.post("/api/auth/signup", json={"email": "nope", "password": "tape-measure-1"})
    assert bad.status_code == 400 and bad.json()["error"]["code"] == "invalid_input"
    short = client.post("/api/auth/signup", json={"email": "ada@example.test", "password": "short"})
    assert short.status_code == 400
    auth = sign_up(client)
    again = client.post("/api/auth/signup", json={"email": "ADA@example.test", "password": "tape-measure-1"})
    assert again.status_code == 409 and again.json()["error"]["code"] == "email_taken"
    me = client.get("/api/me", headers=auth).json()["user"]
    assert me["plan"] == "free" and me["is_admin"] is True and me["usage"]["checks_limit"] == 10

    # settings
    patched = client.patch("/api/me", headers=auth, json={"units": "in", "fit_pref": "slim", "name": "Ada L"})
    assert patched.json()["user"]["units"] == "in" and patched.json()["user"]["fit_pref"] == "slim"
    assert client.patch("/api/me", headers=auth, json={"units": "furlongs"}).status_code == 400
    client.patch("/api/me", headers=auth, json={"fit_pref": "regular"})

    # profile, with the estimate helper
    guess = client.post("/api/estimate", headers=auth, json={"height": 178, "weight": 75, "range": "mens"}).json()
    assert guess["estimated"]["chest"] == 96.0
    assert client.post("/api/profiles", headers=auth, json=dict(PROFILE, height=20)).status_code == 400
    profile = client.post("/api/profiles", headers=auth, json=PROFILE).json()["profile"]
    assert profile["chest"] == 96 and profile["estimated"] == []
    second = client.post("/api/profiles", headers=auth, json=dict(PROFILE, name="Partner"))
    assert second.status_code == 402 and second.json()["error"]["code"] == "profile_limit"
    edited = client.put(f"/api/profiles/{profile['id']}", headers=auth,
                        json=dict(PROFILE, waist=None, estimated=["waist", "hips"])).json()["profile"]
    assert edited["waist"] is None and edited["estimated"] == ["hips"]
    client.put(f"/api/profiles/{profile['id']}", headers=auth, json=PROFILE)

    # size check
    brands = client.get("/api/charts", headers=auth).json()
    assert len(brands["brands"]) == 5 and brands["can_customize"] is False
    made = client.post("/api/checks", headers=auth,
                       json={"profile_id": profile["id"], "garment": "tee", "brand_id": "loomhaven"})
    assert made.status_code == 201, made.text
    check = made.json()["check"]
    assert check["size"] == "M" and check["fit"] == "regular" and check["result"]["runner_up"] == "L"
    assert check["result"]["confidence"]["level"] in ("high", "medium", "low")
    assert [a["area"] for a in check["result"]["areas"]] == ["chest", "waist", "shoulder", "length"]
    assert made.json()["user"]["usage"]["checks"] == 1
    no_chart = client.post("/api/checks", headers=auth,
                           json={"profile_id": profile["id"], "garment": "dress", "brand_id": "loomhaven"})
    assert no_chart.status_code == 400 and no_chart.json()["error"]["code"] == "no_chart"
    assert client.post("/api/checks", headers=auth, json={"profile_id": 999, "garment": "tee",
                                                          "brand_id": "loomhaven"}).status_code == 404

    # history: list, open, re-run with another brand, delete
    rerun = client.post("/api/checks", headers=auth, json={"from_check": check["id"], "garment": "tee",
                                                           "brand_id": "calderpike", "fit": "relaxed"}).json()["check"]
    assert rerun["brand"]["name"] == "Calder & Pike" and rerun["fit"] == "relaxed"
    listing = client.get("/api/checks", headers=auth).json()
    assert listing["total"] == 2 and [c["id"] for c in listing["checks"]] == [rerun["id"], check["id"]]
    opened = client.get(f"/api/checks/{check['id']}", headers=auth).json()["check"]
    assert opened["result"] == check["result"] and opened["profile"]["snapshot"]["chest"] == 96
    assert client.delete(f"/api/checks/{rerun['id']}", headers=auth).json() == {"ok": True}
    assert client.get(f"/api/checks/{rerun['id']}", headers=auth).status_code == 404
    dash = client.get("/api/dashboard", headers=auth).json()
    assert dash["checks_saved"] == 1 and dash["recent"][0]["id"] == check["id"] and dash["user"]["usage"]["checks"] == 2

    # free plan walls
    assert client.post("/api/charts/custom", headers=auth, json=CHART).json()["error"]["code"] == "pro_required"
    compare = {"profile_id": profile["id"], "garment": "tee", "brand_a": "loomhaven", "brand_b": "calderpike"}
    assert client.post("/api/compare", headers=auth, json=compare).status_code == 402
    for _ in range(8):
        assert client.post("/api/checks", headers=auth, json={"profile_id": profile["id"], "garment": "jeans",
                                                              "brand_id": "kettleblue"}).status_code == 201
    wall = client.post("/api/checks", headers=auth, json={"profile_id": profile["id"], "garment": "tee",
                                                          "brand_id": "loomhaven"})
    assert wall.status_code == 402 and wall.json()["error"]["code"] == "check_limit"

    # upgrade through the mock checkout
    assert client.post("/api/billing/checkout", headers=auth, json={"plan": "free"}).status_code == 400
    session = client.post("/api/billing/checkout", headers=auth, json={"plan": "pro"}).json()["checkout"]
    assert session["amount_cents"] == 900 and session["test_mode"] is True and session["status"] == "open"
    assert client.get(f"/api/billing/checkout/{session['id']}", headers=auth).json()["checkout"]["plan"] == "pro"
    paid = client.post(f"/api/billing/checkout/{session['id']}/confirm", headers=auth).json()
    assert paid["user"]["plan"] == "pro" and paid["invoice"]["status"] == "paid" and paid["invoice"]["number"].startswith("INV-")
    assert client.post(f"/api/billing/checkout/{session['id']}/confirm", headers=auth).status_code == 409
    bill = client.get("/api/billing", headers=auth).json()
    assert bill["provider"] == "mock" and len(bill["invoices"]) == 1 and bill["user"]["usage"]["checks_limit"] is None
    assert client.post("/api/checks", headers=auth, json={"profile_id": profile["id"], "garment": "tee",
                                                          "brand_id": "loomhaven"}).status_code == 201

    # pro: second profile, custom chart, compare
    assert client.post("/api/profiles", headers=auth, json=dict(PROFILE, name="Partner")).status_code == 201
    assert client.post("/api/charts/custom", headers=auth,
                       json=dict(CHART, sizes=CHART["sizes"][:1])).status_code == 400
    custom = client.post("/api/charts/custom", headers=auth, json=CHART).json()["brand"]
    assert custom["id"].startswith("custom-") and custom["custom"] is True
    renamed = client.put(f"/api/charts/custom/{custom['chart_id']}", headers=auth, json=dict(CHART, name="Workshop tees"))
    assert renamed.json()["brand"]["name"] == "Workshop tees"
    mine = client.post("/api/checks", headers=auth, json={"profile_id": profile["id"], "garment": "tee",
                                                          "brand_id": custom["id"]}).json()["check"]
    assert mine["size"] in ("One", "Two") and mine["brand"]["name"] == "Workshop tees"
    compared = client.post("/api/compare", headers=auth, json=dict(compare, brand_b=custom["id"])).json()
    assert compared["a"]["result"]["size"] == "M" and compared["b"]["brand"]["name"] == "Workshop tees"
    assert client.post("/api/compare", headers=auth, json=dict(compare, brand_b="loomhaven")).status_code == 400

    # another account cannot see any of it
    other = sign_up(client, "grace@example.test")
    assert client.get("/api/me", headers=other).json()["user"]["is_admin"] is False
    assert client.get(f"/api/checks/{check['id']}", headers=other).status_code == 404
    assert client.get(f"/api/profiles/{profile['id']}", headers=other).status_code == 404
    assert client.delete(f"/api/charts/custom/{custom['chart_id']}", headers=other).status_code == 404
    assert len(client.get("/api/charts", headers=other).json()["brands"]) == 5
    assert client.get("/api/admin/overview", headers=other).status_code == 403

    # admin (first account) with real actions
    overview = client.get("/api/admin/overview", headers=auth).json()
    assert overview["mode"] == "live" and overview["totals"]["users"] == 2 and overview["totals"]["pro"] == 1
    assert overview["days"][-1]["signups"] == 2 and overview["days"][-1]["checks"] == 12
    grace = next(u for u in overview["users"] if not u["you"])
    assert grace["email"] == "grace@example.test"
    assert client.post(f"/api/admin/users/{grace['id']}/suspend", headers=auth, json={"suspended": True}).json() == {"ok": True}
    assert client.get("/api/me", headers=other).status_code == 401
    blocked = client.post("/api/auth/login", json={"email": "grace@example.test", "password": "tape-measure-1"})
    assert blocked.status_code == 403 and blocked.json()["error"]["code"] == "account_suspended"
    assert client.delete(f"/api/admin/users/{grace['id']}", headers=auth).json() == {"ok": True}
    assert client.post(f"/api/admin/users/{me['id']}/suspend", headers=auth, json={"suspended": True}).status_code == 400

    # cancel: back to Free, data kept, pro features locked again
    assert client.post("/api/billing/cancel", headers=auth).json()["user"]["plan"] == "free"
    assert client.post("/api/billing/cancel", headers=auth).status_code == 409
    assert len(client.get("/api/profiles", headers=auth).json()["profiles"]) == 2
    assert client.post("/api/compare", headers=auth, json=compare).status_code == 402

    # log out, log in
    assert client.post("/api/auth/logout", headers=auth).json() == {"ok": True}
    assert client.get("/api/me", headers=auth).status_code == 401
    wrong = client.post("/api/auth/login", json={"email": "ada@example.test", "password": "wrong-password"})
    assert wrong.status_code == 401 and wrong.json()["error"]["code"] == "bad_credentials"
    auth = {"Authorization": "Bearer " + client.post("/api/auth/login", json={
        "email": "Ada@Example.test", "password": "tape-measure-1"}).json()["token"]}

    # change password
    assert client.post("/api/me/password", headers=auth, json={"current": "nope", "new": "tape-measure-2"}).status_code == 400
    changed = client.post("/api/me/password", headers=auth, json={"current": "tape-measure-1", "new": "tape-measure-2"}).json()
    assert client.get("/api/me", headers=auth).status_code == 401          # old sessions are closed
    auth = {"Authorization": "Bearer " + changed["token"]}

    # password reset: outside demo mode the link goes to the mailer (the server log here), not the response
    capsys.readouterr()
    asked = client.post("/api/auth/forgot", json={"email": "ada@example.test"}).json()
    assert asked["ok"] is True and asked["reset_token"] is None
    log = capsys.readouterr().err
    token = log.split("/#/reset/")[1].split()[0]
    unknown = client.post("/api/auth/forgot", json={"email": "nobody@example.test"}).json()
    assert unknown["message"] == asked["message"]                          # no hint about which emails exist
    assert client.post("/api/auth/reset", json={"token": "x" * 20, "password": "tape-measure-3"}).status_code == 400
    assert client.post("/api/auth/reset", json={"token": token, "password": "tape-measure-3"}).json() == {"ok": True}
    assert client.post("/api/auth/reset", json={"token": token, "password": "tape-measure-4"}).status_code == 400
    assert client.get("/api/me", headers=auth).status_code == 401
    auth = {"Authorization": "Bearer " + client.post("/api/auth/login", json={
        "email": "ada@example.test", "password": "tape-measure-3"}).json()["token"]}

    # delete my account: needs the password, removes everything
    assert client.post("/api/me/delete", headers=auth, json={"password": "wrong"}).status_code == 400
    assert client.post("/api/me/delete", headers=auth, json={"password": "tape-measure-3"}).json() == {"ok": True}
    assert client.get("/api/me", headers=auth).status_code == 401
    assert client.post("/api/auth/login", json={"email": "ada@example.test", "password": "tape-measure-3"}).status_code == 401
    import db
    with db.connect() as conn:
        for table in ("users", "profiles", "checks", "custom_charts", "invoices", "sessions", "usage"):
            assert conn.execute(f"SELECT COUNT(*) FROM {table}").fetchone()[0] == 0, table


def test_errors_are_json_and_headers_are_set(client):
    missing = client.get("/api/nothing-here")
    assert missing.status_code == 404 and missing.json()["error"]["code"] == "not_found"
    assert client.put("/api/health").json()["error"]["code"] in ("method_not_allowed", "not_found")
    health = client.get("/api/health")
    assert health.headers["x-content-type-options"] == "nosniff"
    assert health.headers["x-frame-options"] == "DENY"
    assert health.headers["cache-control"] == "no-store"
    assert health.headers["access-control-allow-origin"] == "*"            # nothing configured = local dev
    big = client.post("/api/auth/login", content=b"x" * 70000, headers={"Content-Type": "application/json"})
    assert big.status_code == 413 and big.json()["error"]["code"] == "too_large"
    garbage = client.post("/api/auth/login", content=b"{not json", headers={"Content-Type": "application/json"})
    assert garbage.status_code == 400 and garbage.json()["error"]["code"] == "invalid_input"


def test_cors_allow_list_and_admin_email(make_client):
    client = make_client(ALLOWED_ORIGINS="https://app.example.test, https://other.example.test",
                         ADMIN_EMAIL="boss@example.test")
    ok = client.get("/api/health", headers={"Origin": "https://app.example.test"})
    assert ok.headers["access-control-allow-origin"] == "https://app.example.test"
    assert "access-control-allow-origin" not in client.get("/api/health", headers={"Origin": "https://evil.example.test"}).headers
    preflight = client.options("/api/me", headers={"Origin": "https://other.example.test",
                                                   "Access-Control-Request-Method": "PATCH"})
    assert preflight.status_code == 204 and "PATCH" in preflight.headers["access-control-allow-methods"]
    first = sign_up(client, "first@example.test")
    boss = sign_up(client, "boss@example.test")
    assert client.get("/api/me", headers=first).json()["user"]["is_admin"] is False
    assert client.get("/api/me", headers=boss).json()["user"]["is_admin"] is True


def test_login_attempts_are_limited(client):
    import security
    security.LIMITS["login"] = (3, 600)
    sign_up(client)
    for _ in range(3):
        assert client.post("/api/auth/login", json={"email": "ada@example.test", "password": "wrong-one"}).status_code == 401
    locked = client.post("/api/auth/login", json={"email": "ada@example.test", "password": "tape-measure-1"})
    assert locked.status_code == 429 and locked.json()["error"]["code"] == "rate_limited"
    assert int(locked.headers["retry-after"]) > 0
    import db
    db.CLOCK_OFFSET = 601
    assert client.post("/api/auth/login", json={"email": "ada@example.test", "password": "tape-measure-1"}).status_code == 200


def test_tryon_preview_is_off_by_default_and_a_mock_when_on(make_client):
    client = make_client()
    auth = sign_up(client)
    assert client.get("/api/config").json()["tryon"] is False
    assert client.post("/api/tryon/preview", headers=auth, json={"garment": "tee", "color": "#335577"}).status_code == 404
    client = make_client(TRYON_PREVIEW="1")
    out = client.post("/api/tryon/preview", headers=auth, json={"garment": "tee", "color": "#335577"}).json()
    assert out["mock"] is True and out["svg"].startswith("<svg") and "MOCK PREVIEW" in out["svg"]
    assert client.post("/api/tryon/preview", headers=auth, json={"garment": "tee", "color": "red"}).status_code == 400

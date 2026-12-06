import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

ENV = ["DEMO_MODE", "ADMIN_EMAIL", "ALLOWED_ORIGINS", "TRUST_PROXY", "BILLING_PROVIDER", "TRYON_PREVIEW", "APP_URL"]


@pytest.fixture
def make_client(tmp_path, monkeypatch):
    """Build a TestClient on a fresh database. Pass env values, e.g. make_client(DEMO_MODE="1")."""
    from fastapi.testclient import TestClient
    import db
    import main
    import security

    opened = []

    def build(**env):
        for name in ENV:
            monkeypatch.delenv(name, raising=False)
        monkeypatch.setenv("DATA_DIR", str(tmp_path))
        for name, value in env.items():
            monkeypatch.setenv(name, value)
        monkeypatch.setattr(db, "CLOCK_OFFSET", 0)
        monkeypatch.setattr(security, "LIMITS", dict(security.LIMITS))
        client = TestClient(main.app)
        client.__enter__()          # runs the startup hook (migrations)
        opened.append(client)
        return client

    yield build
    for client in opened:
        client.__exit__(None, None, None)


@pytest.fixture
def client(make_client):
    return make_client()


def sign_up(client, email="ada@example.test", password="tape-measure-1", name="Ada"):
    response = client.post("/api/auth/signup", json={"email": email, "password": password, "name": name})
    assert response.status_code == 201, response.text
    return {"Authorization": "Bearer " + response.json()["token"]}

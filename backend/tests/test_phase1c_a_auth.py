"""Tests for Phase 1C-a: Refresh token rotation, reuse detection, grace window, cookies & CSRF."""

from datetime import datetime, timedelta, timezone
import re
from typing import Dict, List

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
import pytest

from app.core.database import Base
from app.core.deps import get_db
from app.core.encryption import compute_blind_index, encrypt_field
from app.core.exceptions import ErrorCode
from app.core.security import get_password_hash
from app.main import app
from app.models.models import IdentityVault, RefreshToken, User


def _parse_set_cookies(headers) -> Dict[str, str]:
    raw_list: List[str] = headers.get_list("set-cookie") if hasattr(headers, "get_list") else []
    parsed: Dict[str, str] = {}
    for item in raw_list:
        name = item.split("=", 1)[0].strip()
        parsed[name] = item
    return parsed


def _extract_cookie_value(set_cookie_header: str) -> str:
    first_part = set_cookie_header.split(";", 1)[0]
    val = first_part.split("=", 1)[1].strip()
    if val.startswith('"') and val.endswith('"'):
        val = val[1:-1]
    return val


def _set_mock_clock(monkeypatch, fixed_now: datetime) -> None:
    import app.services.auth_service as auth_service  # noqa: PLC0415

    monkeypatch.setattr(auth_service, "_utcnow", lambda: fixed_now)


@pytest.fixture()
def auth_client():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    db = TestingSessionLocal()
    user = User(
        id="auth-1ca-user-1",
        email_blind_index=compute_blind_index("auth1ca@example.com"),
        hashed_password=get_password_hash("Auth1ca@2026"),
        role="USER",
        is_active=True,
        is_verified=True,
    )
    db.add(user)
    db.add(
        IdentityVault(
            user_id=user.id,
            full_name_encrypted=encrypt_field("Auth 1Ca User"),
            email_encrypted=encrypt_field("auth1ca@example.com"),
        )
    )
    db.commit()

    client = TestClient(app)
    yield client, db, user

    db.close()
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


def _login_web(client: TestClient):
    return client.post(
        "/api/v1/auth/login",
        headers={"X-Client-Platform": "web"},
        json={"email": "auth1ca@example.com", "password": "Auth1ca@2026"},
    )


def _login_mobile(client: TestClient, platform: str = "ios"):
    return client.post(
        "/api/v1/auth/login",
        headers={"X-Client-Platform": platform},
        json={"email": "auth1ca@example.com", "password": "Auth1ca@2026"},
    )


def test_login_sets_refresh_cookie_for_web(auth_client):
    client, _db, _user = auth_client
    res = _login_web(client)
    assert res.status_code == 200
    data = res.json()["data"]
    assert "refresh_token" not in data or data["refresh_token"] is None

    cookies = _parse_set_cookies(res.headers)
    assert "refresh_token" in cookies
    rt_cookie = cookies["refresh_token"]
    assert "httponly" in rt_cookie.lower()
    assert "path=/api/v1/auth" in rt_cookie.lower()
    assert "samesite=lax" in rt_cookie.lower()
    assert "session_hint" in cookies


def test_login_returns_refresh_token_in_body_for_mobile(auth_client):
    client, _db, _user = auth_client
    res = _login_mobile(client, platform="ios")
    assert res.status_code == 200
    data = res.json()["data"]
    assert isinstance(data.get("refresh_token"), str) and len(data["refresh_token"]) >= 20

    cookies = _parse_set_cookies(res.headers)
    assert "refresh_token" not in cookies


def test_csrf_cookie_path_root_not_httponly(auth_client):
    client, _db, _user = auth_client
    res = _login_web(client)
    assert res.status_code == 200
    cookies = _parse_set_cookies(res.headers)
    assert "csrf_token" in cookies
    csrf_cookie = cookies["csrf_token"]
    assert "path=/" in csrf_cookie.lower()
    assert "httponly" not in csrf_cookie.lower()
    assert "samesite=lax" in csrf_cookie.lower()
    assert "max-age=2592000" in csrf_cookie.lower()


def test_refresh_rotates_token(auth_client, monkeypatch):
    client, db, _user = auth_client
    t0 = datetime(2026, 11, 20, 12, 0, 0, tzinfo=timezone.utc)
    _set_mock_clock(monkeypatch, t0)

    login_res = _login_mobile(client, platform="ios")
    rt1 = login_res.json()["data"]["refresh_token"]

    _set_mock_clock(monkeypatch, t0 + timedelta(seconds=2))
    r1 = client.post(
        "/api/v1/auth/refresh",
        headers={"X-Client-Platform": "ios"},
        json={"refresh_token": rt1},
    )
    assert r1.status_code == 200
    rt2 = r1.json()["data"]["refresh_token"]
    assert rt2 != rt1

    rows = db.query(RefreshToken).order_by(RefreshToken.created_at.asc()).all()
    assert len(rows) == 2
    assert rows[0].is_revoked is True
    assert rows[0].replaced_by_id == rows[1].id
    assert rows[1].is_revoked is False


def test_refresh_within_grace_once_returns_same_pair(auth_client, monkeypatch):
    client, db, _user = auth_client
    t0 = datetime(2026, 11, 20, 12, 0, 0, tzinfo=timezone.utc)
    _set_mock_clock(monkeypatch, t0)

    rt1 = _login_mobile(client, platform="ios").json()["data"]["refresh_token"]

    _set_mock_clock(monkeypatch, t0 + timedelta(seconds=1))
    r1 = client.post(
        "/api/v1/auth/refresh",
        headers={"X-Client-Platform": "ios"},
        json={"refresh_token": rt1},
    )
    assert r1.status_code == 200
    d1 = r1.json()["data"]

    # +5 seconds (< 10s grace window): retry with rt1 returns exact same pair, family stays active
    _set_mock_clock(monkeypatch, t0 + timedelta(seconds=6))
    r2 = client.post(
        "/api/v1/auth/refresh",
        headers={"X-Client-Platform": "ios"},
        json={"refresh_token": rt1},
    )
    assert r2.status_code == 200
    d2 = r2.json()["data"]
    assert d2["access_token"] == d1["access_token"]
    assert d2["refresh_token"] == d1["refresh_token"]

    active_tokens = db.query(RefreshToken).filter(RefreshToken.is_revoked == False).all()  # noqa: E712
    assert len(active_tokens) == 1


def test_refresh_within_grace_twice_is_reuse(auth_client, monkeypatch):
    client, db, _user = auth_client
    t0 = datetime(2026, 11, 20, 12, 0, 0, tzinfo=timezone.utc)
    _set_mock_clock(monkeypatch, t0)

    rt1 = _login_mobile(client, platform="ios").json()["data"]["refresh_token"]

    _set_mock_clock(monkeypatch, t0 + timedelta(seconds=1))
    r1 = client.post("/api/v1/auth/refresh", headers={"X-Client-Platform": "ios"}, json={"refresh_token": rt1})
    assert r1.status_code == 200

    # First grace retry (+3s) -> 200
    _set_mock_clock(monkeypatch, t0 + timedelta(seconds=4))
    r2 = client.post("/api/v1/auth/refresh", headers={"X-Client-Platform": "ios"}, json={"refresh_token": rt1})
    assert r2.status_code == 200

    # Second grace retry (+5s) with same old token -> 401 AUTH_TOKEN_REUSED & family revoked
    _set_mock_clock(monkeypatch, t0 + timedelta(seconds=6))
    r3 = client.post("/api/v1/auth/refresh", headers={"X-Client-Platform": "ios"}, json={"refresh_token": rt1})
    assert r3.status_code == 401
    assert r3.json()["error"]["code"] == ErrorCode.AUTH_TOKEN_REUSED

    active_tokens = db.query(RefreshToken).filter(RefreshToken.is_revoked == False).all()  # noqa: E712
    assert len(active_tokens) == 0


def test_reuse_after_grace_revokes_family(auth_client, monkeypatch):
    client, db, _user = auth_client
    t0 = datetime(2026, 11, 20, 12, 0, 0, tzinfo=timezone.utc)
    _set_mock_clock(monkeypatch, t0)

    rt1 = _login_mobile(client, platform="ios").json()["data"]["refresh_token"]

    _set_mock_clock(monkeypatch, t0 + timedelta(seconds=1))
    r1 = client.post("/api/v1/auth/refresh", headers={"X-Client-Platform": "ios"}, json={"refresh_token": rt1})
    assert r1.status_code == 200

    # +11s after rotation (> 10s grace) -> 401 AUTH_TOKEN_REUSED & family revoked
    _set_mock_clock(monkeypatch, t0 + timedelta(seconds=12))
    r2 = client.post("/api/v1/auth/refresh", headers={"X-Client-Platform": "ios"}, json={"refresh_token": rt1})
    assert r2.status_code == 401
    assert r2.json()["error"]["code"] == ErrorCode.AUTH_TOKEN_REUSED

    active_tokens = db.query(RefreshToken).filter(RefreshToken.is_revoked == False).all()  # noqa: E712
    assert len(active_tokens) == 0


def test_refresh_without_csrf_returns_403(auth_client):
    client, db, _user = auth_client
    login_res = _login_web(client)
    assert login_res.status_code == 200
    rt_val = _extract_cookie_value(_parse_set_cookies(login_res.headers)["refresh_token"])

    client.cookies.set("refresh_token", rt_val)
    res = client.post(
        "/api/v1/auth/refresh",
        headers={"X-Client-Platform": "web"},
    )
    assert res.status_code == 403
    assert res.json()["error"]["code"] == ErrorCode.AUTH_FORBIDDEN
    assert db.query(RefreshToken).count() == 1
    assert db.query(RefreshToken).first().is_revoked is False


def test_refresh_with_wrong_csrf_returns_403(auth_client):
    client, db, _user = auth_client
    login_res = _login_web(client)
    assert login_res.status_code == 200
    cookies = _parse_set_cookies(login_res.headers)
    rt_val = _extract_cookie_value(cookies["refresh_token"])
    csrf_val = _extract_cookie_value(cookies["csrf_token"])

    client.cookies.set("refresh_token", rt_val)
    client.cookies.set("csrf_token", csrf_val)
    res = client.post(
        "/api/v1/auth/refresh",
        headers={"X-Client-Platform": "web", "X-CSRF-Token": f"wrong-{csrf_val}"},
    )
    assert res.status_code == 403
    assert res.json()["error"]["code"] == ErrorCode.AUTH_FORBIDDEN
    assert db.query(RefreshToken).count() == 1


def test_logout_revokes_current_token_and_clears_cookies(auth_client):
    client, _db, _user = auth_client
    login_res = _login_web(client)
    assert login_res.status_code == 200
    access_token = login_res.json()["data"]["access_token"]
    cookies = _parse_set_cookies(login_res.headers)
    rt_val = _extract_cookie_value(cookies["refresh_token"])
    csrf_val = _extract_cookie_value(cookies["csrf_token"])

    client.cookies.set("refresh_token", rt_val)
    client.cookies.set("csrf_token", csrf_val)
    logout_res = client.post(
        "/api/v1/auth/logout",
        headers={
            "Authorization": f"Bearer {access_token}",
            "X-Client-Platform": "web",
            "X-CSRF-Token": csrf_val,
        },
    )
    assert logout_res.status_code == 200
    cleared = _parse_set_cookies(logout_res.headers)
    for cname in ("refresh_token", "session_hint", "csrf_token"):
        assert cname in cleared
        assert "max-age=0" in cleared[cname].lower()

    # Refreshing with revoked token must fail with 401
    client.cookies.set("refresh_token", rt_val)
    client.cookies.set("csrf_token", csrf_val)
    refresh_res = client.post(
        "/api/v1/auth/refresh",
        headers={"X-Client-Platform": "web", "X-CSRF-Token": csrf_val},
    )
    assert refresh_res.status_code == 401


def test_mobile_logout_without_body_returns_400(auth_client):
    client, _db, _user = auth_client
    login_res = _login_mobile(client, platform="ios")
    access_token = login_res.json()["data"]["access_token"]

    res = client.post(
        "/api/v1/auth/logout",
        headers={"Authorization": f"Bearer {access_token}", "X-Client-Platform": "ios"},
    )
    assert res.status_code == 400
    assert res.json()["error"]["code"] == ErrorCode.BAD_REQUEST


def test_mobile_logout_revokes_token_from_body(auth_client):
    client, db, _user = auth_client
    login_res = _login_mobile(client, platform="ios")
    data = login_res.json()["data"]
    access_token = data["access_token"]
    rt1 = data["refresh_token"]

    res = client.post(
        "/api/v1/auth/logout",
        headers={"Authorization": f"Bearer {access_token}", "X-Client-Platform": "ios"},
        json={"refresh_token": rt1},
    )
    assert res.status_code == 200
    row = db.query(RefreshToken).first()
    assert row is not None and row.is_revoked is True


def test_refresh_token_stored_hashed(auth_client):
    client, db, _user = auth_client
    login_res = _login_mobile(client, platform="ios")
    rt1 = login_res.json()["data"]["refresh_token"]

    rows = db.query(RefreshToken).all()
    assert len(rows) == 1
    assert rows[0].token_hash != rt1
    assert re.fullmatch(r"[0-9a-f]{64}", rows[0].token_hash) is not None

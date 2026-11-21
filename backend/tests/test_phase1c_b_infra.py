"""Tests for Phase 1C-b: Rate limit, Redis/memory fallback, /app/config, and /devices."""

import logging
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from app.core.database import Base
from app.core.deps import get_db
from app.core.encryption import compute_blind_index
from app.core.security import get_password_hash
from app.main import app as fastapi_app
import app.models  # noqa: F401
from app.models import User


@pytest.fixture()
def infra_client(tmp_path):
    db_file = tmp_path / "infra_1cb.db"
    engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False, "timeout": 30},
    )

    @event.listens_for(engine, "connect")
    def _set_wal(dbapi_conn, _record):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA journal_mode=WAL;")
        cur.execute("PRAGMA busy_timeout=5000;")
        cur.close()

    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    fastapi_app.dependency_overrides[get_db] = override_get_db

    db = TestingSession()
    for email in ("usera@example.com", "userb@example.com"):
        db.add(
            User(
                email_blind_index=compute_blind_index(email),
                hashed_password=get_password_hash("Pass1234!"),
                is_active=True,
                is_verified=True,
            )
        )
    db.commit()
    db.close()

    client = TestClient(fastapi_app)
    try:
        yield client, TestingSession
    finally:
        fastapi_app.dependency_overrides.clear()


def _login_user(client: TestClient, email: str = "usera@example.com", platform: str = "web") -> tuple[str, str]:
    res = client.post(
        "/api/v1/auth/login",
        headers={"X-Client-Platform": platform},
        json={"email": email, "password": "Pass1234!"},
    )
    assert res.status_code == 200
    token = res.json()["data"]["access_token"]
    csrf = client.cookies.get("csrf_token") or ""
    return token, csrf


def test_auth_rate_limit_returns_429_after_10(infra_client):
    client, _ = infra_client
    for _ in range(10):
        r = client.post(
            "/api/v1/auth/login",
            headers={"X-Client-Platform": "ios"},
            json={"email": "usera@example.com", "password": "WrongPassword!"},
        )
        assert r.status_code == 401
    r11 = client.post(
        "/api/v1/auth/login",
        headers={"X-Client-Platform": "ios"},
        json={"email": "usera@example.com", "password": "WrongPassword!"},
    )
    assert r11.status_code == 429
    assert "Retry-After" in r11.headers
    assert r11.json()["error"]["code"] == "RATE_LIMIT_EXCEEDED"


def test_auth_rate_limit_resets_after_window(infra_client, monkeypatch):
    from app.core import rate_limit

    now = [1000.0]
    monkeypatch.setattr(rate_limit, "_now", lambda: now[0])
    client, _ = infra_client
    for _ in range(10):
        client.post(
            "/api/v1/auth/login",
            headers={"X-Client-Platform": "ios"},
            json={"email": "usera@example.com", "password": "WrongPassword!"},
        )
    r11 = client.post(
        "/api/v1/auth/login",
        headers={"X-Client-Platform": "ios"},
        json={"email": "usera@example.com", "password": "WrongPassword!"},
    )
    assert r11.status_code == 429

    now[0] += 61.0
    r_after = client.post(
        "/api/v1/auth/login",
        headers={"X-Client-Platform": "ios"},
        json={"email": "usera@example.com", "password": "WrongPassword!"},
    )
    assert r_after.status_code == 401


def test_auth_rate_limit_ignores_forwarded_for_from_untrusted_socket(infra_client):
    client, _ = infra_client
    for i in range(10):
        r = client.post(
            "/api/v1/auth/login",
            headers={"X-Client-Platform": "ios", "X-Forwarded-For": f"10.0.0.{i + 1}"},
            json={"email": "usera@example.com", "password": "WrongPassword!"},
        )
        assert r.status_code == 401
    r11 = client.post(
        "/api/v1/auth/login",
        headers={"X-Client-Platform": "ios", "X-Forwarded-For": "10.0.0.99"},
        json={"email": "usera@example.com", "password": "WrongPassword!"},
    )
    assert r11.status_code == 429


def test_auth_rate_limit_uses_forwarded_for_from_trusted_proxy(infra_client, monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "TRUSTED_PROXY_IPS", ["testclient"])
    client, _ = infra_client
    for i in range(10):
        r = client.post(
            "/api/v1/auth/login",
            headers={"X-Client-Platform": "ios", "X-Forwarded-For": "203.0.113.10"},
            json={"email": "usera@example.com", "password": "WrongPassword!"},
        )
        assert r.status_code == 401
    # IP khác qua trusted proxy vẫn không bị chặn
    r_other = client.post(
        "/api/v1/auth/login",
        headers={"X-Client-Platform": "ios", "X-Forwarded-For": "203.0.113.11"},
        json={"email": "usera@example.com", "password": "WrongPassword!"},
    )
    assert r_other.status_code == 401


def test_auth_rate_limit_not_keyed_by_account(infra_client, monkeypatch):
    from app.core.config import settings

    monkeypatch.setattr(settings, "TRUSTED_PROXY_IPS", ["testclient"])
    client, _ = infra_client
    for i in range(11):
        client.post(
            "/api/v1/auth/login",
            headers={"X-Client-Platform": "ios", "X-Forwarded-For": f"198.51.100.{i + 1}"},
            json={"email": "usera@example.com", "password": "WrongPassword!"},
        )
    r_ok = client.post(
        "/api/v1/auth/login",
        headers={"X-Client-Platform": "ios", "X-Forwarded-For": "198.51.100.200"},
        json={"email": "usera@example.com", "password": "Pass1234!"},
    )
    assert r_ok.status_code == 200


def test_ai_rate_limit_is_per_user_not_per_ip(infra_client):
    client, _ = infra_client
    tok_a, _ = _login_user(client, "usera@example.com", platform="ios")
    tok_b, _ = _login_user(client, "userb@example.com", platform="ios")

    for _ in range(20):
        r = client.post(
            "/api/v1/ai/analyze-emotion",
            headers={"Authorization": f"Bearer {tok_a}", "X-Client-Platform": "ios"},
            json={"text": "Hôm nay tôi thấy ổn"},
        )
        assert r.status_code == 200

    r21 = client.post(
        "/api/v1/ai/analyze-emotion",
        headers={"Authorization": f"Bearer {tok_a}", "X-Client-Platform": "ios"},
        json={"text": "Quá giới hạn"},
    )
    assert r21.status_code == 429

    rb = client.post(
        "/api/v1/ai/analyze-emotion",
        headers={"Authorization": f"Bearer {tok_b}", "X-Client-Platform": "ios"},
        json={"text": "User B cùng IP vẫn gọi được"},
    )
    assert rb.status_code == 200


def test_app_config_returns_hotlines_and_version(infra_client):
    client, _ = infra_client
    r = client.get("/api/v1/app/config")
    assert r.status_code == 200
    data = r.json()["data"]
    assert "min_supported_version" in data
    assert "crisis_hotlines" in data
    assert "config_version" in data
    assert "secret" not in str(data).lower()


def test_app_config_public_no_auth_required(infra_client):
    client, _ = infra_client
    r = client.get("/api/v1/app/config")
    assert r.status_code == 200


def test_app_config_hotlines_unverified_flag_present(infra_client):
    client, _ = infra_client
    r = client.get("/api/v1/app/config")
    assert r.status_code == 200
    data = r.json()["data"]
    assert data["hotlines_verified"] is False


def test_production_refuses_start_when_hotlines_unverified():
    from app.core.startup_checks import validate_production_startup

    with pytest.raises(RuntimeError):
        validate_production_startup(
            env="production",
            redis_url="redis://localhost:6379/0",
            hotlines_verified=False,
            allow_unverified_hotlines=False,
        )


def test_production_allows_start_with_explicit_override_before_expiry():
    from app.core.startup_checks import validate_production_startup

    validate_production_startup(
        env="production",
        redis_url="redis://localhost:6379/0",
        hotlines_verified=False,
        allow_unverified_hotlines=True,
        allow_unverified_until="2099-12-31",
        audit_hash_key="test-audit-hash-key",
        analytics_db_path="/tmp/test_analytics.db",
        today="2026-11-21",
    )


def test_production_refuses_override_after_expiry():
    from app.core.startup_checks import validate_production_startup

    with pytest.raises(RuntimeError):
        validate_production_startup(
            env="production",
            redis_url="redis://localhost:6379/0",
            hotlines_verified=False,
            allow_unverified_hotlines=True,
            allow_unverified_until="2026-11-20",
            today="2026-11-21",
        )


def test_production_refuses_verified_true_without_source_or_date():
    from app.core.startup_checks import validate_production_startup

    with pytest.raises(RuntimeError):
        validate_production_startup(
            env="production",
            redis_url="redis://localhost:6379/0",
            hotlines_verified=True,
            verified_source="",
            verified_on="2026-11-21",
        )


def test_production_allows_verified_true_with_source_and_date():
    from app.core.startup_checks import validate_production_startup

    validate_production_startup(
        env="production",
        redis_url="redis://localhost:6379/0",
        hotlines_verified=True,
        verified_source="Bộ Y tế",
        verified_on="2026-11-21",
        audit_hash_key="test-audit-hash-key",
        analytics_db_path="/tmp/test_analytics.db",
    )


def test_device_register_requires_auth_and_csrf_for_web(infra_client):
    client, _ = infra_client
    r_unauth = client.post(
        "/api/v1/devices/register",
        json={"platform": "ios", "push_token": "tok-1", "app_version": "1.0.0"},
    )
    assert r_unauth.status_code == 401

    tok, _ = _login_user(client, "usera@example.com", platform="web")
    r_no_csrf = client.post(
        "/api/v1/devices/register",
        headers={"Authorization": f"Bearer {tok}", "X-Client-Platform": "web"},
        json={"platform": "web", "push_token": "tok-1", "app_version": "1.0.0"},
    )
    assert r_no_csrf.status_code == 403


def test_device_register_stores_platform_and_token(infra_client):
    client, _ = infra_client
    tok, _ = _login_user(client, "usera@example.com", platform="ios")
    r = client.post(
        "/api/v1/devices/register",
        headers={"Authorization": f"Bearer {tok}", "X-Client-Platform": "ios"},
        json={"platform": "ios", "push_token": "ExponentPushToken[abc123]", "app_version": "1.0.0"},
    )
    assert r.status_code == 201
    assert "device_id" in r.json()["data"]


def test_device_register_idempotent_by_token(infra_client):
    client, _ = infra_client
    tok, _ = _login_user(client, "usera@example.com", platform="ios")
    payload = {"platform": "ios", "push_token": "ExponentPushToken[same]", "app_version": "1.0.0"}
    r1 = client.post("/api/v1/devices/register", headers={"Authorization": f"Bearer {tok}", "X-Client-Platform": "ios"}, json=payload)
    r2 = client.post("/api/v1/devices/register", headers={"Authorization": f"Bearer {tok}", "X-Client-Platform": "ios"}, json=payload)
    assert r1.status_code == 201
    assert r2.status_code == 201
    assert r1.json()["data"]["device_id"] == r2.json()["data"]["device_id"]


def test_device_delete_only_own_device(infra_client):
    client, _ = infra_client
    tok_a, _ = _login_user(client, "usera@example.com", platform="ios")
    tok_b, _ = _login_user(client, "userb@example.com", platform="ios")

    r_reg = client.post(
        "/api/v1/devices/register",
        headers={"Authorization": f"Bearer {tok_a}", "X-Client-Platform": "ios"},
        json={"platform": "ios", "push_token": "ExponentPushToken[ownerA]", "app_version": "1.0.0"},
    )
    assert r_reg.status_code == 201
    device_id = r_reg.json()["data"]["device_id"]

    r_del_b = client.delete(
        f"/api/v1/devices/{device_id}",
        headers={"Authorization": f"Bearer {tok_b}", "X-Client-Platform": "ios"},
    )
    assert r_del_b.status_code == 404

    r_del_a = client.delete(
        f"/api/v1/devices/{device_id}",
        headers={"Authorization": f"Bearer {tok_a}", "X-Client-Platform": "ios"},
    )
    assert r_del_a.status_code == 204


def test_production_requires_redis():
    from app.core.startup_checks import validate_production_startup

    with pytest.raises(RuntimeError):
        validate_production_startup(
            env="production",
            redis_url="",
            hotlines_verified=True,
            verified_source="Bộ Y tế",
            verified_on="2026-11-21",
        )


def test_development_falls_back_to_memory_with_warning(caplog):
    from app.core.rate_limit import create_rate_limiter

    with caplog.at_level(logging.WARNING):
        limiter = create_rate_limiter(env="development", redis_url="")
    assert limiter is not None
    assert any("memory" in rec.message.lower() or "redis" in rec.message.lower() for rec in caplog.records)

"""Bộ kiểm thử Phase 1B-i — Envelope v1.1, X-Request-ID và Global Exception Handlers."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.core.deps import get_db
from app.core.encryption import compute_blind_index
from app.core.exceptions import AppException, ErrorCode
from app.core.security import create_access_token, get_password_hash
from app.main import app
from app.models import IdentityVault, User, UserProfile
from app.repositories.identity_vault_repository import IdentityVaultRepository


@pytest.fixture()
def env_client():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    db = TestingSessionLocal()

    user = User(
        email_blind_index=compute_blind_index("envelope_test@example.com"),
        hashed_password=get_password_hash("SyntheticStrongPass@2026"),
        role="USER",
        is_active=True,
        is_verified=True,
    )
    db.add(user)
    db.flush()
    db.add(UserProfile(user_id=user.id))
    IdentityVaultRepository.upsert_identity(
        db=db,
        user_id=user.id,
        full_name="Thanh Vien Envelope",
        email="envelope_test@example.com",
    )
    db.commit()
    db.refresh(user)

    def _override_get_db():
        try:
            yield db
        finally:
            pass

    app.dependency_overrides[get_db] = _override_get_db
    client = TestClient(app, raise_server_exceptions=False)
    token = create_access_token(subject=user.id, role=user.role)
    try:
        yield client, token
    finally:
        app.dependency_overrides.clear()
        db.close()
        engine.dispose()


def test_success_envelope_without_meta(env_client):
    client, token = env_client
    res = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 200
    body = res.json()
    assert body["success"] is True
    assert "data" in body
    assert "meta" not in body
    assert body["data"]["email"] == "envelope_test@example.com"


def test_success_envelope_with_meta(env_client):
    client, token = env_client
    res = client.get("/api/v1/journals", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 200
    body = res.json()
    assert body["success"] is True
    assert isinstance(body["data"], list)
    assert "meta" in body
    # Ở bước 1B-i, meta.next_cursor là placeholder None (cursor thật ở 1B-ii)
    assert body["meta"]["next_cursor"] is None


def test_error_401_envelope(env_client):
    client, _token = env_client
    res = client.get("/api/v1/auth/me")
    assert res.status_code == 401
    body = res.json()
    assert body["success"] is False
    assert body["error"]["code"] == ErrorCode.AUTH_UNAUTHORIZED
    assert body["error"]["is_crisis_signal"] is False


def test_error_404_envelope(env_client):
    client, token = env_client
    res = client.patch(
        "/api/v1/journals/non-existent-id-123",
        headers={"Authorization": f"Bearer {token}"},
        json={"title": "Updated"},
    )
    assert res.status_code == 404
    body = res.json()
    assert body["success"] is False
    assert body["error"]["code"] == ErrorCode.RESOURCE_NOT_FOUND
    assert body["error"]["is_crisis_signal"] is False


def test_error_422_envelope_with_details(env_client):
    client, _token = env_client
    res = client.post("/api/v1/auth/login", json={"email": "not-an-email"})
    assert res.status_code == 422
    body = res.json()
    assert body["success"] is False
    err = body["error"]
    assert err["code"] == ErrorCode.VALIDATION_ERROR
    assert err["is_crisis_signal"] is False
    assert isinstance(err["details"], list)
    assert len(err["details"]) >= 1
    assert "field" in err["details"][0]
    assert "reason" in err["details"][0]


def test_error_426_upgrade_required(env_client, monkeypatch):
    from app.core.config import settings

    client, _token = env_client
    monkeypatch.setattr(settings, "MIN_SUPPORTED_VERSION", "2.0.0")
    res = client.get("/api/v1/community/posts", headers={"X-Client-Version": "1.0.0"})
    assert res.status_code == 426
    body = res.json()
    assert body["success"] is False
    assert body["error"]["code"] == ErrorCode.UPGRADE_REQUIRED
    assert body["error"]["is_crisis_signal"] is False


def test_error_429_retry_after(env_client):
    client, _token = env_client

    route_path = "/api/v1/_test/rate-limit"
    if not any(getattr(r, "path", None) == route_path for r in app.routes):
        @app.get(route_path)
        def _raise_429():
            raise AppException(
                status_code=429,
                code=ErrorCode.RATE_LIMIT_EXCEEDED,
                message="Quá nhiều yêu cầu.",
                headers={"Retry-After": "42"},
            )

    res = client.get(route_path)
    assert res.status_code == 429
    assert res.headers.get("Retry-After") == "42"
    body = res.json()
    assert body["success"] is False
    assert body["error"]["code"] == ErrorCode.RATE_LIMIT_EXCEEDED
    assert body["error"]["is_crisis_signal"] is False


def test_error_500_no_stack_trace(env_client):
    client, _token = env_client

    route_path = "/api/v1/_test/crash"
    if not any(getattr(r, "path", None) == route_path for r in app.routes):
        @app.get(route_path)
        def _crash():
            raise RuntimeError("SECRET_INTERNAL_TRACEBACK_MARKER")

    res = client.get(route_path)
    assert res.status_code == 500
    raw = res.text
    assert "SECRET_INTERNAL_TRACEBACK_MARKER" not in raw
    assert "Traceback" not in raw
    body = res.json()
    assert body["success"] is False
    assert body["error"]["code"] == ErrorCode.INTERNAL_ERROR
    assert body["error"]["is_crisis_signal"] is False


def test_request_id_present_in_header_and_error(env_client):
    client, _token = env_client
    res = client.get("/api/v1/auth/me")
    assert res.status_code == 401
    header_rid = res.headers.get("X-Request-ID")
    assert header_rid is not None and len(header_rid) > 0
    assert res.json()["error"]["request_id"] == header_rid


def test_health_unchanged(env_client):
    client, _token = env_client
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "healthy"
    assert "success" not in body
    assert "X-Request-ID" in res.headers

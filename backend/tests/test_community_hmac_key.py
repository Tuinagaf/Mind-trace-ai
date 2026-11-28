"""Tests requiring dedicated COMMUNITY_HMAC_KEY without JWT_SECRET_KEY fallback."""

from pathlib import Path
import uuid

import pytest
from fastapi.testclient import TestClient

from app.core.config import Settings, settings
from app.core.database import SessionLocal
from app.core.startup_checks import validate_startup
from app.main import app
from app.models.community import CommunityPost


def test_settings_has_community_hmac_key():
    """Settings phải có thuộc tính COMMUNITY_HMAC_KEY (str, mặc định rỗng)."""
    s = Settings()
    assert hasattr(s, "COMMUNITY_HMAC_KEY")
    assert isinstance(s.COMMUNITY_HMAC_KEY, str)


def test_community_service_does_not_reference_jwt_secret_key():
    """community_service.py không được tham chiếu JWT_SECRET_KEY."""
    src = Path(__file__).resolve().parents[1] / "app" / "services" / "community_service.py"
    text = src.read_text(encoding="utf-8")
    assert "JWT_SECRET_KEY" not in text


def test_startup_checks_require_community_hmac_key_in_production(monkeypatch):
    """ENV=production và COMMUNITY_HMAC_KEY rỗng -> validate_startup báo lỗi."""
    monkeypatch.setattr(settings, "ENV", "production")
    monkeypatch.setattr(settings, "SECRET_KEY", "x" * 64)
    monkeypatch.setattr(settings, "FIELD_ENCRYPTION_KEY", "x" * 64)
    monkeypatch.setattr(settings, "BLIND_INDEX_KEY", "x" * 64)
    monkeypatch.setattr(settings, "CURSOR_SIGNING_KEY", "x" * 64)
    monkeypatch.setattr(settings, "ANALYTICS_SECRET", "x" * 64)
    monkeypatch.setattr(settings, "AUDIT_HASH_KEY", "x" * 64)
    monkeypatch.setattr(settings, "COMMUNITY_HMAC_KEY", "")
    with pytest.raises(RuntimeError, match="COMMUNITY_HMAC_KEY"):
        validate_startup()


def test_anonymous_post_sets_non_empty_author_hash(monkeypatch):
    """Tạo bài ẩn danh với COMMUNITY_HMAC_KEY đặt sẵn -> author_hash khác rỗng và khác user_id."""
    monkeypatch.setattr(settings, "COMMUNITY_HMAC_KEY", "test_community_hmac_key_value_123456")
    client = TestClient(app, raise_server_exceptions=False)
    email = f"hmac_{uuid.uuid4().hex[:8]}@example.com"
    pw = "Passw0rd123!"
    client.post("/api/v1/auth/register", json={"email": email, "password": pw, "full_name": "HMAC User"})
    token = client.post("/api/v1/auth/login", json={"email": email, "password": pw}).json()["data"]["access_token"]
    headers = {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}
    me_id = client.get("/api/v1/auth/me", headers=headers).json()["data"]["id"]

    res = client.post(
        "/api/v1/community/posts",
        headers=headers,
        json={"title": "Test HMAC", "topic_code": "talk", "content": "Nội dung kiểm tra HMAC.", "tags": [], "is_anonymous": True},
    )
    assert res.status_code == 201, res.text
    post_id = res.json()["data"]["id"]

    db = SessionLocal()
    try:
        post = db.query(CommunityPost).filter(CommunityPost.id == post_id).first()
        assert post is not None
        assert post.author_hash
        assert post.author_hash != me_id
    finally:
        db.close()


def test_author_hash_isolated_from_blind_index_key(monkeypatch):
    """author_hash không đổi khi BLIND_INDEX_KEY thay đổi, và đổi khi COMMUNITY_HMAC_KEY đổi."""
    from app.services.community_service import _compute_author_hash

    monkeypatch.setattr(settings, "COMMUNITY_HMAC_KEY", "fixed_comm_key_1")
    monkeypatch.setattr(settings, "BLIND_INDEX_KEY", "blind_a")
    h1 = _compute_author_hash("user-123")

    monkeypatch.setattr(settings, "BLIND_INDEX_KEY", "blind_b")
    h2 = _compute_author_hash("user-123")
    assert h1 == h2

    monkeypatch.setattr(settings, "COMMUNITY_HMAC_KEY", "fixed_comm_key_2")
    h3 = _compute_author_hash("user-123")
    assert h3 != h1


def test_empty_community_hmac_key_rejects_anonymous_post(monkeypatch):
    """Khi COMMUNITY_HMAC_KEY rỗng, tạo bài ẩn danh trả lỗi envelope và không tạo bài."""
    monkeypatch.setattr(settings, "COMMUNITY_HMAC_KEY", "")
    client = TestClient(app, raise_server_exceptions=False)
    email = f"empty_hmac_{uuid.uuid4().hex[:8]}@example.com"
    pw = "Passw0rd123!"
    client.post("/api/v1/auth/register", json={"email": email, "password": pw, "full_name": "Empty HMAC"})
    token = client.post("/api/v1/auth/login", json={"email": email, "password": pw}).json()["data"]["access_token"]
    headers = {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}

    res = client.post(
        "/api/v1/community/posts",
        headers=headers,
        json={"title": "Should Fail", "topic_code": "talk", "content": "Nội dung.", "tags": [], "is_anonymous": True},
    )
    assert res.status_code >= 400
    assert res.json()["success"] is False


def test_community_service_no_blind_index_or_default_secret():
    """community_service.py không chứa 'community-anon' và không tham chiếu BLIND_INDEX_KEY."""
    src = Path(__file__).resolve().parents[1] / "app" / "services" / "community_service.py"
    text = src.read_text(encoding="utf-8")
    assert "community-anon" not in text
    assert "BLIND_INDEX_KEY" not in text

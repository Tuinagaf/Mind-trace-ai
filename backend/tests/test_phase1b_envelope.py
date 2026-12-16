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
    client.cookies.set("csrf_token", "test-csrf", domain="testserver.local")
    client.headers.update({"X-CSRF-Token": "test-csrf"})
    token = create_access_token(subject=user.id, role=user.role)
    try:
        yield client, token, db, user
    finally:
        app.dependency_overrides.clear()
        db.close()
        engine.dispose()


def test_success_envelope_without_meta(env_client):
    client, token, _db, _user = env_client
    res = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 200
    body = res.json()
    assert body["success"] is True
    assert "data" in body
    assert "meta" not in body
    assert body["data"]["email"] == "envelope_test@example.com"


def test_success_envelope_with_meta(env_client):
    client, token, _db, _user = env_client
    res = client.get("/api/v1/journals", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 200
    body = res.json()
    assert body["success"] is True
    assert isinstance(body["data"], list)
    assert "meta" in body
    # Ở bước 1B-i, meta.next_cursor là placeholder None (cursor thật ở 1B-ii)
    assert body["meta"]["next_cursor"] is None


def test_error_401_envelope(env_client):
    client, _token, _db, _user = env_client
    res = client.get("/api/v1/auth/me")
    assert res.status_code == 401
    body = res.json()
    assert body["success"] is False
    assert body["error"]["code"] == ErrorCode.AUTH_UNAUTHORIZED
    assert body["error"]["is_crisis_signal"] is False


def test_error_404_envelope(env_client):
    client, token, _db, _user = env_client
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
    client, _token, _db, _user = env_client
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


def test_error_426_upgrade_required(env_client):
    """Test thật qua header X-Client-Version=0.9.0 thấp hơn MIN_SUPPORTED_VERSION=1.0.0 (không monkeypatch)."""
    client, _token, _db, _user = env_client
    res = client.get("/api/v1/community/posts", headers={"X-Client-Version": "0.9.0"})
    assert res.status_code == 426
    body = res.json()
    assert body["success"] is False
    assert body["error"]["code"] == ErrorCode.UPGRADE_REQUIRED
    assert body["error"]["is_crisis_signal"] is False


def _create_isolated_error_test_client() -> TestClient:
    """Tạo FastAPI app riêng trong fixture để cô lập hoàn toàn các route /api/v1/_test/* khỏi app chính."""
    from fastapi import FastAPI
    from fastapi.middleware.cors import CORSMiddleware
    from app.api.middleware.envelope import EnvelopeAndRequestIDMiddleware
    from app.core.config import settings
    from app.core.exceptions import register_exception_handlers

    test_app = FastAPI()
    register_exception_handlers(test_app)
    test_app.add_middleware(EnvelopeAndRequestIDMiddleware)
    test_app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.BACKEND_CORS_ORIGINS,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @test_app.get("/api/v1/_test/rate-limit")
    def _raise_429():
        raise AppException(
            status_code=429,
            code=ErrorCode.RATE_LIMIT_EXCEEDED,
            message="Quá nhiều yêu cầu.",
            headers={"Retry-After": "42"},
        )

    @test_app.get("/api/v1/_test/crash")
    def _crash():
        raise RuntimeError("SECRET_INTERNAL_TRACEBACK_MARKER")

    return TestClient(test_app, raise_server_exceptions=False)


def test_error_429_handler_format():
    """Chỉ test định dạng lỗi 429 + header Retry-After trên app fixture cô lập; chưa có cơ chế đếm Redis (đến 1C mới có)."""
    isolated_client = _create_isolated_error_test_client()
    res = isolated_client.get("/api/v1/_test/rate-limit")
    assert res.status_code == 429
    assert res.headers.get("Retry-After") == "42"
    body = res.json()
    assert body["success"] is False
    assert body["error"]["code"] == ErrorCode.RATE_LIMIT_EXCEEDED
    assert body["error"]["is_crisis_signal"] is False


def test_error_500_no_stack_trace():
    isolated_client = _create_isolated_error_test_client()
    res = isolated_client.get("/api/v1/_test/crash")
    assert res.status_code == 500
    raw = res.text
    assert "SECRET_INTERNAL_TRACEBACK_MARKER" not in raw
    assert "Traceback" not in raw
    body = res.json()
    assert body["success"] is False
    assert body["error"]["code"] == ErrorCode.INTERNAL_ERROR
    assert body["error"]["is_crisis_signal"] is False


def test_no_test_routes_in_production_app(monkeypatch):
    """Đảm bảo khi ENV=production, app chính không chứa đường dẫn nào bắt đầu bằng /api/v1/_test."""
    import importlib
    import app.core.config as config_mod
    import app.main as main_mod

    monkeypatch.setenv("ENV", "production")
    monkeypatch.setattr(config_mod.settings, "ENV", "production")
    monkeypatch.setattr(config_mod.settings, "REDIS_URL", "redis://localhost:6379/0")
    monkeypatch.setattr(config_mod.settings, "HOTLINES_VERIFIED", True)
    monkeypatch.setattr(config_mod.settings, "HOTLINES_VERIFIED_SOURCE", "Ministry of Health")
    monkeypatch.setattr(config_mod.settings, "HOTLINES_VERIFIED_ON", "2026-11-21")
    monkeypatch.setattr(config_mod.settings, "AUDIT_HASH_KEY", "test-audit-hash-key")
    monkeypatch.setattr(config_mod.settings, "COMMUNITY_HMAC_KEY", "test-community-hmac-key")
    monkeypatch.setattr(config_mod.settings, "AI_PROVIDER", "mock")
    monkeypatch.setattr(config_mod.settings, "GEMINI_ENABLED", False)
    monkeypatch.setattr(config_mod.settings, "ANALYTICS_DB_PATH", "/tmp/test_analytics.db")
    reloaded_main = importlib.reload(main_mod)
    try:
        paths = [getattr(r, "path", "") for r in reloaded_main.app.routes]
        assert not any(p.startswith("/api/v1/_test") for p in paths)
        assert reloaded_main.app.openapi_url is None
    finally:
        monkeypatch.delenv("ENV", raising=False)
        monkeypatch.setattr(config_mod.settings, "ENV", "development")
        importlib.reload(main_mod)


def test_request_id_present_in_header_and_error(env_client):
    client, _token, _db, _user = env_client
    res = client.get("/api/v1/auth/me")
    assert res.status_code == 401
    header_rid = res.headers.get("X-Request-ID")
    assert header_rid is not None and len(header_rid) > 0
    assert res.json()["error"]["request_id"] == header_rid


def test_health_unchanged(env_client):
    client, _token, _db, _user = env_client
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "healthy"
    assert "success" not in body
    assert "X-Request-ID" in res.headers


def test_all_api_v1_routes_envelope_format_coverage(env_client):
    """Kiểm tra định dạng envelope trên toàn bộ route /api/v1/*, không kiểm tra tính đúng đắn của dữ liệu."""
    import json
    from fastapi.routing import APIRoute
    from app.models import (
        CommunityPost,
        DeviceToken,
        JournalEntry,
        Professional,
        Questionnaire,
        QuestionnaireQuestion,
    )
    from app.core.encryption import encrypt_field

    client, token, db, user = env_client
    headers = {"Authorization": f"Bearer {token}"}

    # Chuẩn bị dữ liệu mẫu cho các route có path param
    q = Questionnaire(
        id="phq9-test-id",
        code="PHQ-9",
        title="PHQ-9 Test",
        description="Test",
        disclaimer="Disclaimer",
        estimated_minutes=3,
        is_active=True,
    )
    db.add(q)
    db.flush()
    for idx in range(1, 10):
        db.add(QuestionnaireQuestion(id=f"phq9_{idx}", questionnaire_id=q.id, order=idx, text=f"Q{idx}"))

    pro = Professional(
        id="pro-test-id",
        user_id=user.id,
        title="ThS Tâm lý",
        bio="Bio",
        hourly_rate="500k",
        specializations_json=json.dumps(["Lo âu"]),
        is_verified=True,
    )
    db.add(pro)

    jrn = JournalEntry(
        id="jrn-test-id",
        user_id=user.id,
        title="Test",
        content=encrypt_field("Noi dung test"),
        mood_score=4,
        mood_tag="Binh yen",
        tags_json=json.dumps(["test"]),
        is_private=True,
    )
    db.add(jrn)

    post = CommunityPost(
        id="post-test-id",
        author_id=user.id,
        title="Post test",
        content="Content test",
        tags_json=json.dumps(["chia-se"]),
        is_anonymous=True,
    )
    db.add(post)
    db.add(DeviceToken(id="dev-test-id", user_id=user.id, platform="ios", push_token="tok-env-seed", app_version="1.0.0"))
    from app.services.screening_scale_service import publish_scale_thresholds
    publish_scale_thresholds(
        db,
        scale_code="PHQ-9",
        thresholds=[{"min_score": 0, "max_score": 27, "level_label": "minimal", "recommendation": "OK"}],
        source="Test",
        approved_by="test",
    )
    from app.models.system import Notification
    from app.models.models import Appointment
    from app.models.companion import ChatSession, Conversation, UserMemory
    db.add(
        Notification(
            id="notif-test-id",
            user_id=user.id,
            title="Cập nhật hệ thống",
            message="Bạn có một cập nhật mới trong ứng dụng.",
            notification_type="info",
        )
    )
    db.add(
        UserMemory(
            id="mem-test-id",
            user_id=user.id,
            content=encrypt_field("Ghi nhớ kiểm thử envelope"),
        )
    )
    db.add(
        ChatSession(
            id="sess-test-id",
            user_id=user.id,
            title="Phiên mẫu",
            mode="screening",
            status="open",
        )
    )
    db.add(
        Conversation(
            id="sess-test-id",
            user_id=user.id,
            title="Phiên mẫu",
        )
    )
    db.add(
        Appointment(
            id="apt-test-id",
            user_id=user.id,
            professional_id="pro-test-id",
            scheduled_time="2026-11-25 09:00",
            format="online",
            status="pending",
        )
    )
    db.commit()

    # Thu thập toàn bộ route /api/v1/* từ app.openapi()["paths"]
    openapi_paths = app.openapi()["paths"]
    discovered = []
    for path, path_item in openapi_paths.items():
        if not path.startswith("/api/v1") or path.startswith("/api/v1/_test/"):
            continue
        for method in path_item.keys():
            m_upper = method.upper()
            if m_upper in {"GET", "POST", "PATCH", "PUT", "DELETE"}:
                discovered.append((m_upper, path))

    paginated_paths = {
        "/api/v1/journals",
        "/api/v1/community/posts",
        "/api/v1/professionals/user/appointments",
    }

    # Bản đồ request hợp lệ cho từng (method, path)
    request_specs = {
        ("POST", "/api/v1/auth/register"): (False, {"email": "new_cov@example.com", "password": "StrongPass@2026", "full_name": "Cov"}),
        ("POST", "/api/v1/auth/login"): (False, {"email": "envelope_test@example.com", "password": "SyntheticStrongPass@2026"}),
        ("POST", "/api/v1/auth/refresh"): (False, None),
        ("POST", "/api/v1/auth/logout"): (True, None),
        ("GET", "/api/v1/auth/me"): (True, None),
        ("GET", "/api/v1/auth/sessions"): (True, None),
        ("DELETE", "/api/v1/auth/sessions/{family_id}"): (True, None),
        ("POST", "/api/v1/auth/sessions/revoke-others"): (True, None),
        ("GET", "/api/v1/me/consents"): (True, None),
        ("PUT", "/api/v1/me/consents"): (True, {"analytics": {"accepted": True}}),
        ("PATCH", "/api/v1/me/profile"): (True, {"full_name": "Env Profile", "gender": "prefer_not_say"}),
        ("POST", "/api/v1/me/profile/avatar"): (True, None),
        ("GET", "/api/v1/me/profile/avatar/{filename}"): (False, None),
        ("POST", "/api/v1/auth/change-password"): (
            True,
            {
                "current_password": "SyntheticStrongPass@2026",
                "new_password": "SyntheticNewPass@2027",
                "confirm_password": "SyntheticNewPass@2027",
            },
        ),
        ("GET", "/api/v1/questionnaires"): (False, None),
        ("GET", "/api/v1/questionnaires/{q_id}"): (False, None),
        ("POST", "/api/v1/questionnaires/{q_id}/submit"): (True, {"answers": {f"phq9_{i}": 0 for i in range(1, 10)}}),
        ("GET", "/api/v1/questionnaires/user/results"): (True, None),
        ("POST", "/api/v1/ai/analyze-emotion"): (True, {"text": "Hôm nay tôi thấy bình yên"}),
        ("POST", "/api/v1/ai/chat"): (True, {"message": "Chào bạn", "conversation_id": None}),
        ("GET", "/api/v1/journals"): (True, None),
        ("POST", "/api/v1/journals"): (True, {"title": "T", "content": "C", "is_private": True}),
        ("PATCH", "/api/v1/journals/{journal_id}"): (True, {"title": "T2"}),
        ("DELETE", "/api/v1/journals/{journal_id}"): (True, None),
        ("GET", "/api/v1/dashboard/overview"): (True, None),
        ("GET", "/api/v1/dashboard/stress-summary"): (True, None),
        ("GET", "/api/v1/dashboard/checkin/today"): (True, None),
        ("POST", "/api/v1/dashboard/checkin"): (True, {"mood_score": 4, "mood_label": "Bình yên", "energy_level": 4}),
        ("GET", "/api/v1/community/posts"): (False, None),
        ("GET", "/api/v1/community/posts/{post_id}"): (False, None),
        ("POST", "/api/v1/community/posts"): (True, {"title": "P", "topic_code": "talk", "content": "C", "is_anonymous": True}),
        ("POST", "/api/v1/community/posts/{post_id}/image"): (True, None),
        ("GET", "/api/v1/community/posts/{post_id}/image"): (False, None),
        ("POST", "/api/v1/community/posts/{post_id}/reactions"): (True, {"kind": "empathy"}),
        ("GET", "/api/v1/community/posts/{post_id}/reactions"): (False, None),
        ("POST", "/api/v1/community/posts/{post_id}/save"): (True, None),
        ("DELETE", "/api/v1/community/posts/{post_id}/save"): (True, None),
        ("GET", "/api/v1/community/saved"): (True, None),
        ("GET", "/api/v1/community/me/posts"): (True, None),
        ("GET", "/api/v1/community/me/comments"): (True, None),
        ("POST", "/api/v1/community/posts/{post_id}/hide"): (True, None),
        ("DELETE", "/api/v1/community/posts/{post_id}/hide"): (True, None),
        ("PATCH", "/api/v1/community/posts/{post_id}/hide"): (True, {"is_hidden": False}),
        ("GET", "/api/v1/community/posts/{post_id}/comments"): (False, None),
        ("POST", "/api/v1/community/posts/{post_id}/comments"): (True, {"content": "Cmt", "is_anonymous": True}),
        ("POST", "/api/v1/community/posts/{post_id}/report"): (True, {"reason": "spam"}),
        ("DELETE", "/api/v1/community/posts/{post_id}"): (True, None),
        ("GET", "/api/v1/professionals"): (False, None),
        ("GET", "/api/v1/professionals/user/appointments"): (True, None),
        ("POST", "/api/v1/tarot/reading"): (True, {"reading_type": "daily", "question": "Hôm nay thế nào?"}),
        ("GET", "/api/v1/tarot/deck"): (False, None),
        ("GET", "/api/v1/tarot/daily/status"): (False, None),
        ("POST", "/api/v1/tarot/daily/draw"): (False, None),
        ("GET", "/api/v1/tarot/history"): (True, None),
        ("GET", "/api/v1/social/users/search"): (True, None),
        ("GET", "/api/v1/social/users/suggestions"): (True, None),
        ("POST", "/api/v1/social/friends/request"): (True, {"receiver_id": "nonexistent-user"}),
        ("GET", "/api/v1/social/friends/requests"): (True, None),
        ("PATCH", "/api/v1/social/friends/requests/{request_id}"): (True, {"action": "accept"}),
        ("GET", "/api/v1/social/friends"): (True, None),
        ("DELETE", "/api/v1/social/friends/{friend_user_id}"): (True, None),
        ("GET", "/api/v1/social/messages/{friend_user_id}"): (True, None),
        ("POST", "/api/v1/social/messages/{friend_user_id}"): (True, {"content": "Xin chào"}),
        ("GET", "/api/v1/vip/status"): (True, None),
        ("POST", "/api/v1/vip/orders"): (True, {"plan_code": "monthly"}),
        ("POST", "/api/v1/vip/simulate-payment"): (True, {"order_id": "nonexistent-order"}),
        ("GET", "/api/v1/vip/orders"): (True, None),
        ("POST", "/api/v1/numerology/calculate"): (False, {"full_name": "Nguyen Van A", "birth_date": "1995-05-20"}),
        ("GET", "/api/v1/app/config"): (False, None),
        ("POST", "/api/v1/devices/register"): (True, {"platform": "ios", "push_token": "tok-env-cov", "app_version": "1.0.0"}),
        ("DELETE", "/api/v1/devices/{device_id}"): (True, None),
        ("DELETE", "/api/v1/auth/account"): (True, {"confirm": "XÓA TÀI KHOẢN"}),
        ("GET", "/api/v1/me/export"): (True, None),
        ("GET", "/api/v1/professionals/me/clients/{user_id}"): (True, None),
        ("POST", "/api/v1/professionals/me/appointments/{appointment_id}/notes"): (
            True,
            {"summary_shareable": "Tom tat"},
        ),
        ("GET", "/api/v1/professionals/me/appointments/{appointment_id}/notes"): (True, None),
        ("GET", "/api/v1/professionals/me/stats"): (True, None),
        ("GET", "/api/v1/professionals/me/profile"): (True, None),
        ("PUT", "/api/v1/professionals/me/profile"): (True, {"title": "ThS Tâm lý"}),
        ("GET", "/api/v1/professionals/me/days-off"): (True, None),
        ("PUT", "/api/v1/professionals/me/days-off"): (True, {"days_off": ["2099-01-02"]}),
        ("GET", "/api/v1/professionals/me/wallet"): (True, None),
        ("GET", "/api/v1/appointments/billing/status"): (True, None),
        ("GET", "/api/v1/appointments/sessions-overview"): (True, None),
        ("PATCH", "/api/v1/appointments/{appointment_id}/location"): (
            True,
            {"location_text": "123 Nguyen Hue, Q1"},
        ),
        ("GET", "/api/v1/appointments/sessions-overview"): (True, None),
        ("PATCH", "/api/v1/appointments/{appointment_id}/location"): (True, {"location_text": "Phòng 201"}),
        ("POST", "/api/v1/appointments/{appointment_id}/pay"): (True, {"payment_method": "DEMO_WALLET"}),
        ("GET", "/api/v1/appointments/{appointment_id}/escrow"): (True, None),
        ("POST", "/api/v1/appointments/{appointment_id}/check-in"): (True, {}),
        ("POST", "/api/v1/appointments/{appointment_id}/disputes"): (
            True,
            {"dispute_type": "CHECKIN_NO_SHOW", "reason": "Kiểm thử mở khiếu nại tranh chấp"},
        ),
        ("POST", "/api/v1/appointments/overtime/{invoice_id}/pay"): (True, {"payment_method": "DEMO_WALLET"}),
        ("GET", "/api/v1/admin/billing/overview"): (True, None),
        ("GET", "/api/v1/admin/billing/transactions"): (True, None),
        ("GET", "/api/v1/admin/billing/wallets"): (True, None),
        ("POST", "/api/v1/admin/billing/wallets/{professional_id}/payout"): (
            True,
            {"amount_vnd": 100000, "reason": "Chi trả kiểm thử envelope coverage"},
        ),
        ("GET", "/api/v1/admin/disputes"): (True, None),
        ("POST", "/api/v1/admin/disputes/{dispute_id}/resolve"): (
            True,
            {"resolution_action": "REJECT_DISPUTE", "reason": "Kiểm thử phán quyết tranh chấp"},
        ),
        ("GET", "/api/v1/admin/overtime-invoices"): (True, None),
        ("POST", "/api/v1/admin/overtime-invoices/{invoice_id}/override"): (
            True,
            {"action": "WAIVE", "reason": "Kiểm thử miễn công nợ quá giờ"},
        ),
        ("GET", "/api/v1/admin/billing/policies"): (True, None),
        ("PUT", "/api/v1/admin/billing/policies"): (
            True,
            {"free_cancel_hours_before": 4, "reason": "Kiểm thử cập nhật chính sách động"},
        ),
        ("POST", "/api/v1/admin/billing/settle-due"): (True, {}),
        ("GET", "/api/v1/professionals/me/clients/{user_id}/notes"): (True, None),
        ("POST", "/api/v1/professionals/me/clients/{user_id}/notes"): (True, {"content": "Ghi chú mẫu"}),
        ("DELETE", "/api/v1/professionals/me/clients/notes/{note_id}"): (True, None),
        ("GET", "/api/v1/professionals/me/appointments"): (True, None),
        ("PATCH", "/api/v1/professionals/me/appointments/{appointment_id}"): (True, {"status": "confirmed"}),
        ("GET", "/api/v1/professionals/me/clients"): (True, None),
        ("POST", "/api/v1/me/expert-consents/{professional_id}"): (True, {"scope": "summary_only"}),
        ("DELETE", "/api/v1/me/expert-consents/{professional_id}"): (True, None),
        ("GET", "/api/v1/notifications"): (True, None),
        ("GET", "/api/v1/notifications/upcoming-reminders"): (True, None),
        ("PATCH", "/api/v1/notifications/{notification_id}/read"): (True, None),
        ("POST", "/api/v1/notifications/read-all"): (True, None),
        ("DELETE", "/api/v1/notifications/{notification_id}"): (True, None),
        ("GET", "/api/v1/ai/user/results"): (True, None),
        ("POST", "/api/v1/professionals/appointments/{appointment_id}/cancel"): (True, None),
        ("POST", "/api/v1/professionals/register"): (
            True,
            {
                "title": "ThS Tâm lý",
                "bio": "Bio test",
                "hourly_rate": "500k",
                "specializations": ["Lo âu"],
                "license_number": "LIC-ENV-1",
                "issuing_authority": "Sở Y Tế",
                "specialization_text": "Tâm lý lâm sàng",
                "education": "Thạc sĩ Tâm lý",
                "experience_years": 5,
                "introduction": "Giới thiệu chuyên môn kiểm thử.",
            },
        ),
        ("POST", "/api/v1/professionals/me/evidence"): (True, None),
        ("POST", "/api/v1/professionals/me/cancel"): (True, None),
        ("GET", "/api/v1/professionals/me/application"): (True, None),
        ("GET", "/api/v1/admin/experts"): (True, None),
        ("GET", "/api/v1/admin/experts/{expert_id}/evidence"): (True, None),
        ("GET", "/api/v1/admin/me/roles"): (True, None),
        ("GET", "/api/v1/admin/audit-logs"): (True, None),
        ("GET", "/api/v1/admin/users"): (True, None),
        ("POST", "/api/v1/admin/users/{user_id}/roles"): (True, {"role": "moderator"}),
        ("DELETE", "/api/v1/admin/users/{user_id}/roles/{role}"): (True, None),
        ("PATCH", "/api/v1/admin/users/{user_id}/status"): (True, {"is_active": True}),
        ("POST", "/api/v1/admin/notifications/broadcast"): (True, {"title": "Thông báo", "message": "Nội dung thử nghiệm", "target_role": "ALL"}),
        ("GET", "/api/v1/admin/appointments"): (True, None),
        ("GET", "/api/v1/admin/screening/summary"): (True, None),
        ("GET", "/api/v1/admin/vip/orders"): (True, None),
        ("GET", "/api/v1/admin/ai/conversations"): (True, None),
        ("POST", "/api/v1/admin/ai/conversations/{conversation_id}/emergency-access"): (True, {"reason": "Kiểm tra an toàn khẩn cấp hệ thống"}),
        ("GET", "/api/v1/admin/conversations"): (True, None),
        ("POST", "/api/v1/admin/conversations/{conversation_id}/emergency-access"): (True, {"reason": "Kiểm tra an toàn khẩn cấp hệ thống"}),
        ("POST", "/api/v1/admin/experts/{expert_id}/review"): (True, {"decision": "approved", "reason": ""}),
        ("GET", "/api/v1/knowledge"): (False, None),
        ("GET", "/api/v1/knowledge/{article_ref}"): (False, None),
        ("GET", "/api/v1/search"): (True, None),
        ("POST", "/api/v1/admin/knowledge/{slug}/publish"): (True, None),
        ("GET", "/api/v1/admin/reports"): (True, None),
        ("POST", "/api/v1/admin/reports/{report_id}/resolve"): (True, {"action": "dismiss"}),
        ("GET", "/api/v1/admin/stats"): (True, None),
        ("GET", "/api/v1/admin/stats/quality"): (True, None),
        ("GET", "/api/v1/admin/stats/traffic"): (True, None),
        ("GET", "/api/v1/admin/stats/retention"): (True, None),
        ("GET", "/api/v1/admin/appeals"): (True, None),
        ("GET", "/api/v1/admin/experts/suspended"): (True, None),
        ("GET", "/api/v1/admin/experts/{expert_id}/suspension"): (True, None),
        ("POST", "/api/v1/admin/experts/{expert_id}/suspend"): (True, {"reason": "Vi phạm kiểm thử"}),
        ("POST", "/api/v1/admin/experts/{expert_id}/appeal-decision"): (True, {"decision": "upheld"}),
        ("POST", "/api/v1/professionals/me/appeal"): (True, {"text": "Nội dung kháng nghị kiểm thử"}),
        ("POST", "/api/v1/chat/sessions"): (True, {"mode": "counsel"}),
        ("GET", "/api/v1/chat/sessions"): (True, None),
        ("GET", "/api/v1/chat/sessions/{session_id}"): (True, None),
        ("PATCH", "/api/v1/chat/sessions/{session_id}"): (True, {"title": "Tiêu đề mới"}),
        ("POST", "/api/v1/chat/sessions/{session_id}/messages"): (True, {"content": "Xin chào"}),
        ("POST", "/api/v1/chat/sessions/{session_id}/close"): (True, None),
        ("DELETE", "/api/v1/chat/sessions/{session_id}"): (True, None),
        ("GET", "/api/v1/chat/mood"): (True, None),
        ("GET", "/api/v1/chat/memory"): (True, None),
        ("POST", "/api/v1/chat/memory"): (True, {"content": "Mục ghi nhớ kiểm thử"}),
        ("PATCH", "/api/v1/chat/memory/{memory_id}"): (True, {"content": "Mục ghi nhớ đã sửa"}),
        ("DELETE", "/api/v1/chat/memory/{memory_id}"): (True, None),
        ("DELETE", "/api/v1/chat/memory"): (True, None),
        ("POST", "/api/v1/chat/screening/sessions"): (True, None),
        ("POST", "/api/v1/chat/screening/sessions/{session_id}/answer"): (
            True,
            {"item_code": "sleep", "option_code": "never"},
        ),
        ("GET", "/api/v1/chat/screening/sessions/{session_id}/result"): (True, None),
        ("GET", "/api/v1/chat/deep-questions/history"): (True, None),
        ("POST", "/api/v1/chat/deep-questions/start"): (True, {"statement": "Hôm nay hơi mệt mỏi."}),
        ("POST", "/api/v1/chat/deep-questions/{session_id}/answer"): (True, {"option_code": "never"}),
        ("GET", "/api/v1/chat/deep-questions/{session_id}/result"): (True, None),
        ("POST", "/api/v1/professionals/me/slots"): (True, {"starts_at": ["2099-01-01T09:00:00Z"]}),
        ("POST", "/api/v1/professionals/me/slots/recurring"): (True, {"weekdays": [0, 2], "start_hour": 9, "end_hour": 11, "weeks": 1, "status": "open"}),
        ("GET", "/api/v1/professionals/me/slots"): (True, None),
        ("PATCH", "/api/v1/professionals/me/slots/{slot_id}"): (True, {"status": "blocked"}),
        ("DELETE", "/api/v1/professionals/me/slots/{slot_id}"): (True, None),
        ("POST", "/api/v1/professionals/me/appointments/{appointment_id}/accept"): (True, {"location_text": "P1"}),
        ("POST", "/api/v1/professionals/me/appointments/{appointment_id}/decline"): (True, {"reason": "Ban"}),
        ("POST", "/api/v1/professionals/me/appointments/{appointment_id}/complete"): (True, None),
        ("POST", "/api/v1/professionals/me/appointments/{appointment_id}/cancel"): (True, None),
        ("GET", "/api/v1/experts"): (False, None),
        ("GET", "/api/v1/experts/{professional_id}"): (False, None),
        ("GET", "/api/v1/experts/{professional_id}/reviews"): (False, None),
        ("POST", "/api/v1/appointments"): (True, {"slot_ids": ["slot-test-id"], "format": "online"}),
        ("GET", "/api/v1/appointments"): (True, None),
        ("POST", "/api/v1/appointments/{appointment_id}/cancel"): (True, None),
        ("POST", "/api/v1/appointments/{appointment_id}/confirm-share"): (True, {"agreed": True}),
        ("POST", "/api/v1/appointments/{appointment_id}/review"): (True, {"rating": 5, "comment": "Rất hữu ích"}),
        ("POST", "/api/v1/appointments/{appointment_id}/messages"): (True, {"content": "Xin chao"}),
        ("GET", "/api/v1/appointments/{appointment_id}/messages"): (True, None),
        ("GET", "/api/v1/appointments/{appointment_id}/summary"): (True, None),
        ("PUT", "/api/v1/me/consents/{key}"): (True, {"granted": True}),
        ("POST", "/api/v1/ai/deep-questions"): (True, {"context": "Xin chào kiểm thử"}),
        ("GET", "/api/v1/ai/proactive-greeting"): (True, None),
        ("POST", "/api/v1/ai/proactive-checkin/trigger"): (True, None),
        ("GET", "/api/v1/wellness/plan"): (True, None),
        ("GET", "/api/v1/wellness/readiness"): (True, None),
        ("GET", "/api/v1/wellness/library"): (True, None),
        ("POST", "/api/v1/wellness/baseline"): (True, {"focus_areas": ["calm_mind"], "daily_time_minutes": 10, "preferred_pace": "gentle"}),
        ("POST", "/api/v1/wellness/daily/checkin"): (True, {"mood_score": 3, "mood_label": "Bình thường", "energy_level": 3, "available_minutes": 10, "wants_adjustment": False}),
        ("POST", "/api/v1/wellness/adjustments/{adjustment_id}/resolve"): (True, {"action": "keep_current"}),
        ("POST", "/api/v1/wellness/daily/activities/{activity_id}/feedback"): (True, {"outcome": "completed"}),
        ("POST", "/api/v1/wellness/daily/activities/add"): (True, {"activity_id": "breath_446"}),
        ("POST", "/api/v1/wellness/roadmap/sync-from-chat"): (
            True,
            {"focus_areas": ["calm_mind"], "daily_time_minutes": 15, "source_note": "Kiểm thử đồng bộ lộ trình"},
        ),
        ("POST", "/api/v1/wellness/roadmap/customize"): (
            True,
            {"prompt": "Đổi buổi tối sang bài tập dễ ngủ nhẹ nhàng"},
        ),
        ("POST", "/api/v1/wellness/roadmap/weekly-evaluate"): (
            True,
            {"force_check": False},
        ),
        ("POST", "/api/v1/wellness/schedule-from-analysis"): (
            True,
            {"focus_areas": ["calm_mind"], "activity_ids": ["breath_446"], "preferred_pace": "gentle", "daily_time_minutes": 15},
        ),
        ("GET", "/api/v1/admin/wellness-exercises"): (True, None),
        ("POST", "/api/v1/admin/wellness-exercises"): (
            True,
            {"title": "Bài tập kiểm thử", "short_description": "Mô tả kiểm thử ngắn gọn"},
        ),
        ("PATCH", "/api/v1/admin/wellness-exercises/{exercise_id}"): (True, {"title": "Bài tập cập nhật"}),
        ("DELETE", "/api/v1/admin/wellness-exercises/{exercise_id}"): (True, None),
        ("GET", "/api/v1/admin/experts/profile-changes"): (True, None),
        ("POST", "/api/v1/admin/experts/profile-changes/{request_id}/review"): (
            True,
            {"decision": "approved", "note": "Hợp lệ"},
        ),
        ("POST", "/api/v1/wellness/daily/low-energy"): (True, None),
        ("POST", "/api/v1/wellness/pause"): (True, None),
        ("POST", "/api/v1/wellness/resume"): (True, None),
        ("GET", "/api/v1/wellness/reviews/weekly"): (True, None),
        ("POST", "/api/v1/wellness/reviews/weekly/propose"): (True, {}),
        ("GET", "/api/v1/wellness/reviews/monthly"): (True, None),
        ("POST", "/api/v1/wellness/reviews/monthly/propose"): (True, {}),
        ("GET", "/api/v1/wellness/versions"): (True, None),
        ("GET", "/api/v1/questionnaires/registry/scales"): (False, None),
        ("POST", "/api/v1/questionnaires/quick/submit"): (
            True,
            {"answers": {"PHQ2_1": 1, "PHQ2_2": 0, "GAD2_1": 1, "GAD2_2": 0}, "safety_item_value": 0},
        ),
        ("POST", "/api/v1/questionnaires/dass-stress/submit"): (
            True,
            {
                "answers": {
                    "DASS_01": 1,
                    "DASS_06": 0,
                    "DASS_08": 1,
                    "DASS_11": 0,
                    "DASS_12": 1,
                    "DASS_14": 0,
                    "DASS_18": 0,
                }
            },
        ),
        ("GET", "/api/v1/consultation-chat/rooms"): (True, None),
        ("GET", "/api/v1/consultation-chat/rooms/{room_id}/messages"): (True, None),
        ("POST", "/api/v1/consultation-chat/rooms/{room_id}/messages"): (True, {"content": "Xin chào chuyên gia"}),
        ("POST", "/api/v1/consultation-chat/rooms/{room_id}/messages/media"): (True, None),
        ("POST", "/api/v1/appointments/{appointment_id}/messages/media"): (True, None),
        ("GET", "/api/v1/appointments/{appointment_id}/messages/{message_id}/media"): (True, None),
        ("POST", "/api/v1/social/messages/{friend_user_id}/media"): (True, None),
        ("GET", "/api/v1/social/messages/media/{message_id}"): (True, None),
        ("GET", "/api/v1/social/shareable-items"): (True, None),
        ("GET", "/api/v1/social/privacy/profile"): (True, None),
        (
            "PUT",
            "/api/v1/social/privacy/profile",
        ): (
            True,
            {
                "profile_visibility": "public",
                "show_bio": True,
                "show_birth_date": False,
                "show_gender": True,
                "show_posts": True,
                "show_role": True,
            },
        ),
        ("GET", "/api/v1/social/privacy/friends"): (True, None),
        (
            "PUT",
            "/api/v1/social/privacy/friends/{friend_user_id}",
        ): (
            True,
            {
                "can_view_profile": True,
                "show_bio": True,
                "show_birth_date": False,
                "show_gender": True,
                "show_posts": True,
            },
        ),
        ("GET", "/api/v1/social/users/{target_user_id}/profile"): (True, None),
        ("POST", "/api/v1/social/users/{target_user_id}/report"): (True, None),
        ("GET", "/api/v1/admin/community/knowledge-posts"): (True, None),
        ("POST", "/api/v1/admin/community/knowledge-posts/{post_id}/review"): (True, {"decision": "approve"}),
        ("GET", "/api/v1/admin/ai-safety/config"): (True, None),
        ("PATCH", "/api/v1/admin/ai-safety/config"): (True, {"enabled": False}),
        ("GET", "/api/v1/admin/ai-safety/alerts"): (True, None),
        ("POST", "/api/v1/admin/ai-safety/scan-recent"): (True, None),
        ("POST", "/api/v1/admin/ai-safety/alerts/{post_id}/action"): (True, {"action": "dismiss"}),
        ("GET", "/api/v1/admin/user-reports"): (True, None),
        ("GET", "/api/v1/admin/user-reports/{report_id}/evidence"): (True, None),
        ("GET", "/api/v1/admin/user-reports/{report_id}/chat-messages"): (True, None),
        ("POST", "/api/v1/admin/user-reports/{report_id}/resolve"): (True, {"action": "dismiss"}),
        ("GET", "/api/v1/realtime/chat/stream"): (True, None),
        ("POST", "/api/v1/vip/orders/{order_id}/cancel"): (True, None),
        ("POST", "/api/v1/admin/vip/orders/{order_id}/review"): (True, {"decision": "cancelled"}),
        ("GET", "/api/v1/admin/knowledge"): (True, None),
        (
            "POST",
            "/api/v1/admin/knowledge",
        ): (
            True,
            {
                "slug": "envelope-test-article",
                "title": "Bài viết kiểm tra envelope",
                "body": "Nội dung bài viết kiểm tra định dạng phản hồi chuẩn.",
            },
        ),
        (
            "POST",
            "/api/v1/questionnaires/dass21/submit",
        ): (
            True,
            {"answers": {f"DASS_{i:02d}": 1 for i in range(1, 22)}},
        ),
        ("POST", "/api/v1/consultation-chat/rooms/{room_id}/finish-session"): (True, {}),
        ("GET", "/api/v1/appointments/{appointment_id}/session"): (True, None),
        ("POST", "/api/v1/appointments/{appointment_id}/session/start"): (True, {}),
        ("POST", "/api/v1/appointments/{appointment_id}/session/heartbeat"): (True, {}),
        ("POST", "/api/v1/appointments/{appointment_id}/session/end"): (True, {}),
        ("POST", "/api/v1/appointments/{appointment_id}/overtime/decide"): (True, {"action": "WAIVE"}),
        ("GET", "/api/v1/admin/sessions/live"): (True, None),
        ("POST", "/api/v1/admin/sessions/{appointment_id}/force-end"): (
            True,
            {"reason": "Buoc ket thuc phien treo de kiem thu envelope"},
        ),
        ("POST", "/api/v1/admin/threads/{thread_id}/status"): (
            True,
            {"action": "PAUSE", "reason": "Tam dung phong chat de kiem thu envelope"},
        ),
        ("GET", "/api/v1/me/bank-account"): (True, None),
        ("PUT", "/api/v1/me/bank-account"): (
            True,
            {"bank_name": "Vietcombank", "bank_bin": "970436", "bank_account_number": "0123456789", "bank_account_holder": "NGUYEN VAN A"},
        ),
        ("POST", "/api/v1/me/bank-qr"): (True, None),
        ("GET", "/api/v1/professionals/me/bank-account"): (True, None),
        ("PUT", "/api/v1/professionals/me/bank-account"): (
            True,
            {"bank_name": "MB Bank", "bank_bin": "970422", "bank_account_number": "0987654321", "bank_account_holder": "THS NGUYEN B"},
        ),
        ("POST", "/api/v1/professionals/me/bank-qr"): (True, None),
        ("POST", "/api/v1/professionals/me/degree-evidence"): (True, None),
        ("GET", "/api/v1/admin/experts/{expert_id}/credentials"): (True, None),
        ("POST", "/api/v1/admin/billing/escrow-qr"): (True, None),
        ("POST", "/api/v1/payments/sepay/webhook"): (
            False,
            {"id": "sepay-env-1", "transferType": "in", "transferAmount": 100000, "content": "NO_CODE_MATCH"},
        ),
        ("GET", "/api/v1/payments/sepay/status"): (True, None),
    }

    assert set(discovered) == set(request_specs.keys()), f"Missing routes in test: {set(discovered) - set(request_specs.keys())}"

    # Chạy DELETE /journals/{journal_id}, expert-consents, chat/sessions close+delete và DELETE /auth/account cuối cùng
    tail_routes = (
        ("DELETE", "/api/v1/chat/memory/{memory_id}"),
        ("DELETE", "/api/v1/chat/memory"),
        ("POST", "/api/v1/chat/sessions/{session_id}/close"),
        ("DELETE", "/api/v1/chat/sessions/{session_id}"),
        ("POST", "/api/v1/chat/screening/sessions"),
        ("POST", "/api/v1/chat/deep-questions/start"),
        ("DELETE", "/api/v1/notifications/{notification_id}"),
        ("DELETE", "/api/v1/journals/{journal_id}"),
        ("GET", "/api/v1/community/posts/{post_id}/image"),
        ("DELETE", "/api/v1/community/posts/{post_id}"),
        ("POST", "/api/v1/me/expert-consents/{professional_id}"),
        ("DELETE", "/api/v1/me/expert-consents/{professional_id}"),
        ("POST", "/api/v1/auth/change-password"),
        ("DELETE", "/api/v1/auth/account"),
    )
    ordered = [item for item in discovered if item not in tail_routes]
    ordered.extend(tail_routes)

    for method, raw_path in ordered:
        need_auth, payload = request_specs[(method, raw_path)]
        url = (
            raw_path.replace("{q_id}", "phq9-test-id")
            .replace("{journal_id}", "jrn-test-id")
            .replace("{post_id}", "post-test-id")
            .replace("{device_id}", "dev-test-id")
            .replace("{professional_id}", "pro-test-id")
            .replace("{expert_id}", "pro-test-id")
            .replace("{slug}", "demo-placeholder-01")
            .replace("{key}", "ai_deep_questions")
            .replace("{report_id}", "rep-test-id")
            .replace("{user_id}", user.id)
            .replace("{appointment_id}", "apt-test-id")
            .replace("{notification_id}", "notif-test-id")
            .replace("{session_id}", "sess-test-id")
            .replace("{memory_id}", "mem-test-id")
            .replace("{slot_id}", "slot-test-id")
            .replace("{filename}", "nonexistent-avatar.png")
            .replace("{role}", "moderator")
            .replace("{request_id}", "req-test-id")
            .replace("{friend_user_id}", "friend-test-id")
            .replace("{note_id}", "note-test-id")
            .replace("{conversation_id}", "conv-test-id")
            .replace("{order_id}", "order-test-id")
            .replace("{message_id}", "msg-test-id")
            .replace("{target_user_id}", user.id)
            .replace("{exercise_id}", "breath_446")
            .replace("{invoice_id}", "inv-test-id")
            .replace("{dispute_id}", "disp-test-id")
            .replace("{thread_id}", "thread-test-id")
        )
        if raw_path == "/api/v1/chat/mood":
            url = f"{url}?from=2026-11-01&to=2026-11-28"
        elif raw_path == "/api/v1/realtime/chat/stream":
            url = f"{url}?once=true"
        elif method == "DELETE" and raw_path == "/api/v1/chat/memory":
            url = f"{url}?confirm=true"
        req_headers = dict(headers) if need_auth else {}
        if client.cookies.get("csrf_token"):
            req_headers["X-CSRF-Token"] = client.cookies.get("csrf_token")
        if method == "POST" and raw_path == "/api/v1/dashboard/checkin":
            req_headers["Idempotency-Key"] = "envelope-checkin-key-1"
        elif method == "POST" and raw_path == "/api/v1/ai/chat":
            req_headers["Idempotency-Key"] = "envelope-chat-key-1"
        elif method == "POST" and raw_path in ("/api/v1/auth/refresh", "/api/v1/auth/logout"):
            login_r = client.post(
                "/api/v1/auth/login",
                headers={"X-Client-Platform": "ios"},
                json={"email": "envelope_test@example.com", "password": "SyntheticStrongPass@2026"},
            )
            rt = login_r.json()["data"]["refresh_token"]
            req_headers["X-Client-Platform"] = "ios"
            payload = {"refresh_token": rt}
        elif method == "POST" and raw_path == "/api/v1/auth/change-password":
            from app.core.rate_limit import get_rate_limiter

            rl = get_rate_limiter()
            if hasattr(rl, "_buckets"):
                rl._buckets.clear()
            req_headers["X-Client-Platform"] = "ios"
        if method == "POST" and raw_path in (
            "/api/v1/community/posts/{post_id}/image",
            "/api/v1/me/profile/avatar",
            "/api/v1/me/bank-qr",
            "/api/v1/professionals/me/bank-qr",
            "/api/v1/professionals/me/degree-evidence",
            "/api/v1/admin/billing/escrow-qr",
            "/api/v1/social/messages/{friend_user_id}/media",
            "/api/v1/appointments/{appointment_id}/messages/media",
            "/api/v1/consultation-chat/rooms/{room_id}/messages/media",
        ):
            res = client.request(
                method,
                url,
                headers=req_headers,
                files={"file": ("ok.png", b"\x89PNG\r\n\x1a\n" + b"\x00" * 32, "image/png")},
            )
        elif method == "POST" and raw_path == "/api/v1/social/users/{target_user_id}/report":
            res = client.request(
                method,
                url,
                headers=req_headers,
                data={"reason": "Quấy rối", "details": "Test", "grant_chat_access": "true"},
            )
        elif method == "POST" and raw_path == "/api/v1/professionals/me/evidence":
            res = client.request(
                method,
                url,
                headers=req_headers,
                files={"file": ("doc.pdf", b"%PDF-1.4\n%%EOF\n", "application/pdf")},
            )
        else:
            res = client.request(method, url, headers=req_headers, json=payload)
        if raw_path in {
            "/api/v1/professionals/me/clients/{user_id}",
            "/api/v1/professionals/me/appointments/{appointment_id}/notes",
            "/api/v1/professionals/me/stats",
            "/api/v1/professionals/me/profile",
            "/api/v1/professionals/me/days-off",
            "/api/v1/professionals/me/wallet",
            "/api/v1/professionals/me/bank-account",
            "/api/v1/professionals/me/bank-qr",
            "/api/v1/admin/billing/overview",
            "/api/v1/admin/billing/transactions",
            "/api/v1/admin/billing/wallets",
            "/api/v1/admin/billing/wallets/{professional_id}/payout",
            "/api/v1/admin/billing/escrow-qr",
            "/api/v1/payments/sepay/status",
            "/api/v1/admin/disputes",
            "/api/v1/admin/disputes/{dispute_id}/resolve",
            "/api/v1/admin/overtime-invoices",
            "/api/v1/admin/overtime-invoices/{invoice_id}/override",
            "/api/v1/admin/billing/policies",
            "/api/v1/admin/billing/settle-due",
            "/api/v1/admin/sessions/live",
            "/api/v1/admin/sessions/{appointment_id}/force-end",
            "/api/v1/admin/threads/{thread_id}/status",
            "/api/v1/professionals/me/clients/{user_id}/notes",
            "/api/v1/professionals/me/clients/notes/{note_id}",
            "/api/v1/professionals/me/appointments",
            "/api/v1/professionals/me/appointments/{appointment_id}",
            "/api/v1/professionals/me/clients",
            "/api/v1/professionals/me/slots",
            "/api/v1/professionals/me/slots/recurring",
            "/api/v1/professionals/me/slots/{slot_id}",
            "/api/v1/professionals/me/appointments/{appointment_id}/accept",
            "/api/v1/professionals/me/appointments/{appointment_id}/decline",
            "/api/v1/professionals/me/appointments/{appointment_id}/complete",
            "/api/v1/professionals/me/appointments/{appointment_id}/cancel",
            "/api/v1/admin/audit-logs",
            "/api/v1/admin/users",
            "/api/v1/admin/users/{user_id}/roles",
            "/api/v1/admin/users/{user_id}/roles/{role}",
            "/api/v1/admin/users/{user_id}/status",
            "/api/v1/admin/notifications/broadcast",
            "/api/v1/admin/appointments",
            "/api/v1/admin/screening/summary",
            "/api/v1/admin/vip/orders",
            "/api/v1/admin/vip/orders/{order_id}/review",
            "/api/v1/admin/ai/conversations",
            "/api/v1/admin/ai/conversations/{conversation_id}/emergency-access",
            "/api/v1/admin/conversations",
            "/api/v1/admin/conversations/{conversation_id}/emergency-access",
            "/api/v1/social/messages/{friend_user_id}",
            "/api/v1/social/messages/{friend_user_id}/media",
            "/api/v1/social/privacy/friends/{friend_user_id}",
            "/api/v1/admin/community/knowledge-posts",
            "/api/v1/admin/community/knowledge-posts/{post_id}/review",
            "/api/v1/admin/ai-safety/config",
            "/api/v1/admin/ai-safety/alerts",
            "/api/v1/admin/ai-safety/scan-recent",
            "/api/v1/admin/ai-safety/alerts/{post_id}/action",
            "/api/v1/admin/user-reports",
            "/api/v1/admin/user-reports/{report_id}/evidence",
            "/api/v1/admin/user-reports/{report_id}/chat-messages",
            "/api/v1/admin/user-reports/{report_id}/resolve",
            "/api/v1/admin/experts",
            "/api/v1/admin/experts/{expert_id}/credentials",
            "/api/v1/admin/experts/{expert_id}/review",
            "/api/v1/admin/experts/{expert_id}/evidence",
            "/api/v1/admin/experts/profile-changes",
            "/api/v1/admin/experts/profile-changes/{request_id}/review",
            "/api/v1/admin/knowledge",
            "/api/v1/admin/knowledge/{slug}/publish",
            "/api/v1/admin/wellness-exercises",
            "/api/v1/admin/wellness-exercises/{exercise_id}",
            "/api/v1/admin/reports",
            "/api/v1/admin/reports/{report_id}/resolve",
            "/api/v1/admin/stats",
            "/api/v1/admin/stats/quality",
            "/api/v1/admin/stats/traffic",
            "/api/v1/admin/stats/retention",
            "/api/v1/admin/appeals",
            "/api/v1/admin/experts/suspended",
            "/api/v1/admin/experts/{expert_id}/suspension",
            "/api/v1/admin/experts/{expert_id}/suspend",
            "/api/v1/admin/experts/{expert_id}/appeal-decision",
            "/api/v1/appointments/{appointment_id}/review",
        }:
            assert res.status_code == 403, f"{method} {url} expected 403, got {res.status_code}: {res.text}"
            body = res.json()
            assert body["success"] is False, f"{method} {url} missing success=false"
            assert "error" in body, f"{method} {url} missing error"
        elif raw_path in {
            "/api/v1/notifications/{notification_id}/read",
            "/api/v1/notifications/{notification_id}",
            "/api/v1/professionals/register",
            "/api/v1/professionals/me/evidence",
            "/api/v1/professionals/me/cancel",
            "/api/v1/professionals/me/application",
            "/api/v1/professionals/me/appeal",
            "/api/v1/chat/screening/sessions/{session_id}/answer",
            "/api/v1/chat/screening/sessions/{session_id}/result",
            "/api/v1/chat/deep-questions/start",
            "/api/v1/chat/deep-questions/{session_id}/answer",
            "/api/v1/chat/deep-questions/{session_id}/result",
            "/api/v1/appointments",
            "/api/v1/appointments/{appointment_id}/cancel",
            "/api/v1/appointments/{appointment_id}/confirm-share",
            "/api/v1/appointments/{appointment_id}/messages",
            "/api/v1/appointments/{appointment_id}/messages/media",
            "/api/v1/appointments/{appointment_id}/messages/{message_id}/media",
            "/api/v1/appointments/{appointment_id}/summary",
            "/api/v1/appointments/{appointment_id}/location",
            "/api/v1/appointments/{appointment_id}/pay",
            "/api/v1/appointments/{appointment_id}/escrow",
            "/api/v1/appointments/{appointment_id}/check-in",
            "/api/v1/appointments/{appointment_id}/disputes",
            "/api/v1/appointments/overtime/{invoice_id}/pay",
            "/api/v1/appointments/{appointment_id}/session",
            "/api/v1/appointments/{appointment_id}/session/start",
            "/api/v1/appointments/{appointment_id}/session/heartbeat",
            "/api/v1/appointments/{appointment_id}/session/end",
            "/api/v1/appointments/{appointment_id}/overtime/decide",
            "/api/v1/appointments/{appointment_id}/location",
            "/api/v1/consultation-chat/rooms/{room_id}/messages",
            "/api/v1/consultation-chat/rooms/{room_id}/messages/media",
            "/api/v1/consultation-chat/rooms/{room_id}/finish-session",
            "/api/v1/social/messages/media/{message_id}",
            "/api/v1/social/users/{target_user_id}/report",
            "/api/v1/wellness/adjustments/{adjustment_id}/resolve",
            "/api/v1/auth/sessions/{family_id}",
            "/api/v1/community/posts/{post_id}/hide",
            "/api/v1/me/profile/avatar/{filename}",
            "/api/v1/social/friends/request",
            "/api/v1/social/friends/requests/{request_id}",
            "/api/v1/social/friends/{friend_user_id}",
            "/api/v1/vip/simulate-payment",
            "/api/v1/vip/orders/{order_id}/cancel",
            "/api/v1/knowledge/{article_ref}",
        }:
            assert res.status_code in (200, 201, 404, 409, 422), f"{method} {url} expected 200/201/404/409/422, got {res.status_code}: {res.text}"
            body = res.json()
            assert "success" in body, f"{method} {url} missing success"
        else:
            assert 200 <= res.status_code < 300, f"{method} {url} failed with {res.status_code}: {res.text}"
            if res.status_code == 204 or (
                method == "GET"
                and raw_path in ("/api/v1/community/posts/{post_id}/image", "/api/v1/realtime/chat/stream")
            ):
                if raw_path == "/api/v1/realtime/chat/stream":
                    assert "text/event-stream" in res.headers.get("content-type", "")
                    err_res = client.request(method, url, json=payload)
                    assert err_res.status_code == 401
                continue
            body = res.json()
            assert body["success"] is True, f"{method} {url} missing success=true"
            assert "data" in body, f"{method} {url} missing data"
            if raw_path in paginated_paths and method == "GET":
                assert "meta" in body and "next_cursor" in body["meta"], f"{method} {url} missing meta.next_cursor"

        # Kiểm tra error envelope khi route yêu cầu auth mà thiếu token -> 401
        if need_auth:
            err_res = client.request(method, url, json=payload)
            assert err_res.status_code == 401
            err_body = err_res.json()
            assert err_body["success"] is False
            assert err_body["error"]["code"] == ErrorCode.AUTH_UNAUTHORIZED
            assert err_body["error"]["request_id"] == err_res.headers.get("X-Request-ID")
            assert err_body["error"]["is_crisis_signal"] is False


def test_cors_headers_on_error_responses(env_client):
    client, token, _db, _user = env_client
    origin = "http://localhost:3000"

    # 401 Unauthorized
    r401 = client.get("/api/v1/auth/me", headers={"Origin": origin})
    assert r401.status_code == 401
    assert r401.headers.get("access-control-allow-origin") == origin

    # 422 Validation Error
    r422 = client.post("/api/v1/auth/login", headers={"Origin": origin}, json={"email": "bad"})
    assert r422.status_code == 422
    assert r422.headers.get("access-control-allow-origin") == origin

    # 404 Not Found
    r404 = client.patch(
        "/api/v1/journals/non-existent-cors-check",
        headers={"Origin": origin, "Authorization": f"Bearer {token}"},
        json={"title": "Test"},
    )
    assert r404.status_code == 404
    assert r404.headers.get("access-control-allow-origin") == origin


def test_logout_without_token_returns_401(env_client):
    client, _token, _db, _user = env_client
    res = client.post("/api/v1/auth/logout")
    assert res.status_code == 401
    body = res.json()
    assert body["success"] is False
    assert body["error"]["code"] == ErrorCode.AUTH_UNAUTHORIZED
    assert body["error"]["is_crisis_signal"] is False


def test_cors_preflight_options_protected_route(env_client):
    client, _token, _db, _user = env_client
    req_headers = "authorization,x-client-version,x-client-platform,x-timezone,accept-language"
    res = client.options(
        "/api/v1/journals",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": req_headers,
        },
    )
    assert res.status_code in (200, 204)
    assert res.headers.get("access-control-allow-origin") == "http://localhost:3000"
    allowed_headers = (res.headers.get("access-control-allow-headers") or "").lower()
    for h in ["authorization", "x-client-version", "x-client-platform", "x-timezone", "accept-language"]:
        assert h in allowed_headers, f"Header {h} not allowed in CORS preflight: {allowed_headers}"


def test_cors_default_allows_localhost_3000_and_blocks_other_origins(env_client, monkeypatch):
    from app.core.config import Settings

    monkeypatch.delenv("BACKEND_CORS_ORIGINS", raising=False)
    default_settings = Settings(_env_file=None)
    assert default_settings.BACKEND_CORS_ORIGINS == ["http://localhost:3000"]

    monkeypatch.setenv("BACKEND_CORS_ORIGINS", "http://localhost:3000, https://app.mindtrace.ai")
    env_settings = Settings(_env_file=None)
    assert env_settings.BACKEND_CORS_ORIGINS == ["http://localhost:3000", "https://app.mindtrace.ai"]

    client, _token, _db, _user = env_client
    allowed_res = client.get("/api/v1/auth/me", headers={"Origin": "http://localhost:3000"})
    assert allowed_res.headers.get("access-control-allow-origin") == "http://localhost:3000"

    disallowed_res = client.get("/api/v1/auth/me", headers={"Origin": "http://localhost:3019"})
    assert disallowed_res.headers.get("access-control-allow-origin") is None

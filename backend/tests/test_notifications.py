"""Tests for in-app notifications without sensitive content."""

import re
import uuid

from fastapi.testclient import TestClient

from app.core.database import SessionLocal
from app.main import app
from app.models.system import Notification

client = TestClient(app, raise_server_exceptions=False)


def _register_and_login(email_prefix: str, password: str = "Passw0rd123!", full_name: str = "User Test") -> dict:
    local = email_prefix.split("@")[0]
    email = f"{local}_{uuid.uuid4().hex[:8]}@example.com"
    res = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "full_name": full_name},
    )
    assert res.status_code in (200, 201), res.text
    login = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
    )
    assert login.status_code == 200, login.text
    token = login.json()["data"]["access_token"]
    return {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def test_list_notifications_only_returns_own():
    """GET /api/v1/notifications chỉ trả về thông báo của chính user."""
    h1 = _register_and_login("notif_u1@example.com")
    h2 = _register_and_login("notif_u2@example.com")

    me1 = client.get("/api/v1/auth/me", headers=h1).json()["data"]["id"]
    me2 = client.get("/api/v1/auth/me", headers=h2).json()["data"]["id"]

    db = SessionLocal()
    try:
        db.add(
            Notification(
                user_id=me1,
                title="Cập nhật hệ thống",
                message="Bạn có một cập nhật mới trong ứng dụng.",
                notification_type="info",
            )
        )
        db.add(
            Notification(
                user_id=me2,
                title="Cập nhật hệ thống",
                message="Thông báo riêng của người dùng khác.",
                notification_type="info",
            )
        )
        db.commit()
    finally:
        db.close()

    res = client.get("/api/v1/notifications", headers=h1)
    assert res.status_code == 200
    body = res.json()
    assert body["success"] is True
    items = body["data"]["items"]
    assert len(items) == 1
    assert items[0]["title"] == "Cập nhật hệ thống"
    assert items[0]["is_read"] is False


def test_mark_notification_read_and_404_for_other_user():
    """PATCH /api/v1/notifications/{id}/read đánh dấu đã đọc; id người khác -> 404 envelope."""
    h1 = _register_and_login("notif_read_u1@example.com")
    h2 = _register_and_login("notif_read_u2@example.com")

    me2 = client.get("/api/v1/auth/me", headers=h2).json()["data"]["id"]
    db = SessionLocal()
    try:
        n2 = Notification(
            user_id=me2,
            title="Cập nhật quyền truy cập",
            message="Quyền truy cập bản tóm tắt đã kết thúc.",
            notification_type="info",
        )
        db.add(n2)
        db.commit()
        db.refresh(n2)
        n2_id = n2.id
    finally:
        db.close()

    # User 1 tries to mark User 2's notification as read -> 404 envelope
    res_other = client.patch(f"/api/v1/notifications/{n2_id}/read", headers=h1)
    assert res_other.status_code == 404
    err_body = res_other.json()
    assert err_body["success"] is False

    # User 2 marks own notification as read -> 200
    res_own = client.patch(f"/api/v1/notifications/{n2_id}/read", headers=h2)
    assert res_own.status_code == 200
    own_body = res_own.json()
    assert own_body["success"] is True
    assert own_body["data"]["is_read"] is True


def test_notifications_use_fixed_templates_without_sensitive_data():
    """Mọi thông báo không chứa email, SĐT, từ khóa nội dung nhạy cảm."""
    from app.services.notification_service import create_notification_from_template

    h1 = _register_and_login("notif_tpl@example.com", full_name="Nguyen Van Sensitive")
    me1 = client.get("/api/v1/auth/me", headers=h1).json()["data"]["id"]

    db = SessionLocal()
    try:
        notif = create_notification_from_template(db, user_id=me1, template_key="consent_revoked")
        db.commit()
        combined = f"{notif.title} {notif.message}"
    finally:
        db.close()

    assert not re.search(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", combined)
    assert not re.search(r"(\+84|0)\d{8,10}", combined)
    for forbidden in ("Nguyen Van Sensitive", "PHQ-9", "GAD-7", "nhật ký", "điểm", "mức độ", "lý do", "scope"):
        assert forbidden.lower() not in combined.lower()

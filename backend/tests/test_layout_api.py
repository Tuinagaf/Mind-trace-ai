"""Tests for layout and dashboard overview API contract."""

import uuid

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app, raise_server_exceptions=False)


def _register_and_login(prefix: str) -> tuple[dict, str]:
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    pw = "Passw0rd123!"
    r = client.post("/api/v1/auth/register", json={"email": email, "password": pw, "full_name": "Layout User"})
    assert r.status_code in (200, 201), r.text
    login = client.post("/api/v1/auth/login", json={"email": email, "password": pw})
    assert login.status_code == 200, login.text
    token = login.json()["data"]["access_token"]
    return {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}, email


def test_dashboard_overview_requires_auth():
    """Chưa đăng nhập -> 401 envelope."""
    res = client.get("/api/v1/dashboard/overview")
    assert res.status_code == 401
    assert res.json()["success"] is False


def test_dashboard_overview_new_user_defaults_and_no_pii():
    """User mới không có dữ liệu -> giá trị mặc định, không lộ user_id hay email."""
    headers, email = _register_and_login("layout_ov")
    res = client.get("/api/v1/dashboard/overview", headers=headers)
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["success"] is True
    data = body["data"]
    assert "user_id" not in data
    assert email not in str(data)
    assert isinstance(data.get("mood_trends"), list)
    assert data.get("checkins_count", 0) == 0


def test_notifications_layout_requires_auth_and_defaults_empty():
    """GET /api/v1/notifications: 401 khi chưa auth; user mới trả mảng rỗng và unread_count=0."""
    unauth = client.get("/api/v1/notifications")
    assert unauth.status_code == 401
    assert unauth.json()["success"] is False

    headers, _ = _register_and_login("layout_notif")
    res = client.get("/api/v1/notifications", headers=headers)
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["items"] == []
    assert data["unread_count"] == 0

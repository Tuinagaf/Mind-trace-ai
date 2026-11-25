"""Tests for role-based access control and expert_consents (Phase 6)."""

import pytest
from fastapi.testclient import TestClient

from app.core.database import SessionLocal
from app.main import app
from app.models.professional import Professional
from app.models.system import Notification
from app.models.user import User


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture
def db_session():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _register_and_login(client, email: str, password: str = "StrongPass123!"):
    r = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "full_name": "Test User"},
    )
    assert r.status_code in (200, 201, 409), r.text
    login = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
        headers={"X-Client-Type": "mobile"},
    )
    assert login.status_code == 200, login.text
    body = login.json()
    tok = body.get("access_token") or body["data"]["access_token"]
    csrf = client.cookies.get("csrf_token") or "test-csrf"
    me = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {tok}"})
    uid = me.json().get("id") or me.json()["data"]["id"]
    return tok, csrf, uid


def test_regular_user_cannot_access_professional_endpoint(client):
    tok, _, _ = _register_and_login(client, "p6_user@example.com")
    resp = client.get(
        "/api/v1/professionals/me/clients/any-user-id/summary",
        headers={"Authorization": f"Bearer {tok}"},
    )
    assert resp.status_code == 403
    body = resp.json()
    assert body["success"] is False
    assert body["error"]["code"] == "AUTH_FORBIDDEN"
    assert "user" not in body["error"]["message"].lower()


def test_professional_requires_active_expert_consent_and_revocation_notifies(client, db_session):
    p_tok, _, p_uid = _register_and_login(client, "p6_pro@example.com")
    u_tok, u_csrf, u_id = _register_and_login(client, "p6_client@example.com")

    pro_user = db_session.query(User).filter(User.id == p_uid).first()
    pro_user.role = "professional"
    pro = db_session.query(Professional).filter(Professional.user_id == p_uid).first()
    if not pro:
        pro = Professional(
            user_id=p_uid,
            title="Chuyên gia",
            bio="Bio",
            hourly_rate="500k",
            specializations_json='["Lo âu"]',
            is_verified=True,
        )
        db_session.add(pro)
    db_session.commit()
    pro_id = pro.id

    # Đảm bảo trạng thái sạch trước khi kiểm thử
    client.delete(
        f"/api/v1/me/expert-consents/{pro_id}",
        headers={"Authorization": f"Bearer {u_tok}", "X-CSRF-Token": u_csrf},
    )

    # Chưa có consent -> 403
    r_no = client.get(
        f"/api/v1/professionals/me/clients/{u_id}/summary",
        headers={"Authorization": f"Bearer {p_tok}"},
    )
    assert r_no.status_code == 403
    assert r_no.json()["error"]["code"] == "AUTH_FORBIDDEN"

    # User cấp consent
    r_grant = client.post(
        f"/api/v1/me/expert-consents/{pro_id}",
        headers={"Authorization": f"Bearer {u_tok}", "X-CSRF-Token": u_csrf},
    )
    assert r_grant.status_code == 200

    # Professional đọc được -> 200
    r_ok = client.get(
        f"/api/v1/professionals/me/clients/{u_id}/summary",
        headers={"Authorization": f"Bearer {p_tok}"},
    )
    assert r_ok.status_code == 200

    # User thu hồi consent -> professional bị 403 ngay & có notification không chứa lý do
    r_rev = client.delete(
        f"/api/v1/me/expert-consents/{pro_id}",
        headers={"Authorization": f"Bearer {u_tok}", "X-CSRF-Token": u_csrf},
    )
    assert r_rev.status_code == 200

    r_after = client.get(
        f"/api/v1/professionals/me/clients/{u_id}/summary",
        headers={"Authorization": f"Bearer {p_tok}"},
    )
    assert r_after.status_code == 403

    notif = (
        db_session.query(Notification)
        .filter(Notification.user_id == p_uid)
        .order_by(Notification.created_at.desc())
        .first()
    )
    assert notif is not None
    assert "quyền truy cập bản tóm tắt đã kết thúc" in notif.message.lower()

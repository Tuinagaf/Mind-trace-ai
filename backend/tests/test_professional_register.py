"""Tests for self-service professional registration (pending until approved)."""

import json
import uuid

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.core.security import create_access_token
from app.main import app
from app.models.professional import Professional
from app.repositories.user_repository import UserRepository
from app.services.role_service import grant_role

Base.metadata.create_all(bind=engine)
client = TestClient(app)


def _make_user(prefix: str):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    db = SessionLocal()
    try:
        user = UserRepository.create_user(
            db=db,
            email=email,
            hashed_password="hashed_pw_placeholder",
            full_name=f"Name {prefix}",
            is_verified=True,
        )
        db.commit()
        uid = user.id
    finally:
        db.close()
    token = create_access_token(uid)
    return uid, email, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def _valid_payload():
    return {
        "title": "ThS. Tâm lý lâm sàng",
        "bio": "Kinh nghiệm tham vấn cá nhân và quản lý căng thẳng.",
        "hourly_rate": "500.000 VND",
        "specializations": ["Lo âu", "Căng thẳng"],
        "license_number": "LIC-PRIVATE-888999",
        "issuing_authority": "Sở Y Tế TP.HCM",
        "specialization_text": "Tâm lý lâm sàng",
        "education": "Thạc sĩ Tâm lý học",
        "experience_years": 5,
        "workplace": "Phòng khám Tâm lý",
        "introduction": "Giới thiệu chuyên môn tham vấn cá nhân.",
    }


def test_register_professional_requires_auth_401():
    res = client.post("/api/v1/professionals/register", json=_valid_payload())
    assert res.status_code == 401
    assert res.json()["success"] is False


def test_register_professional_validation_422():
    _, _, headers = _make_user("pro_val")

    # Missing field
    bad1 = _valid_payload()
    del bad1["license_number"]
    assert client.post("/api/v1/professionals/register", headers=headers, json=bad1).status_code == 422

    # Empty specializations
    bad2 = _valid_payload()
    bad2["specializations"] = []
    assert client.post("/api/v1/professionals/register", headers=headers, json=bad2).status_code == 422

    # Bio > 2000 chars
    bad3 = _valid_payload()
    bad3["bio"] = "a" * 2001
    assert client.post("/api/v1/professionals/register", headers=headers, json=bad3).status_code == 422


def test_register_professional_flow_pending_409_approve_and_no_license_leak():
    uid, email, headers = _make_user("pro_reg")
    rev_id, _, rev_headers = _make_user("pro_rev")
    db = SessionLocal()
    try:
        grant_role(db, None, rev_id, "expert_reviewer")
    finally:
        db.close()

    # Valid registration -> 201, status pending, no license_number/email in response
    res = client.post("/api/v1/professionals/register", headers=headers, json=_valid_payload())
    assert res.status_code in (200, 201)
    body = res.json()
    assert body["success"] is True
    data = body["data"]
    assert set(data.keys()) == {"professional_id", "status"}
    assert data["status"] == "pending"
    pro_id = data["professional_id"]
    raw_reg = json.dumps(body)
    assert "LIC-PRIVATE-888999" not in raw_reg
    assert "Sở Y Tế" not in raw_reg
    assert email not in raw_reg

    # DB check: is_verified = False, is_demonstration_data = False
    db = SessionLocal()
    try:
        pro = db.query(Professional).filter(Professional.id == pro_id).first()
        assert pro is not None
        assert pro.is_verified is False
        assert pro.is_demonstration_data is False
    finally:
        db.close()

    # Duplicate registration -> 409
    res_dup = client.post("/api/v1/professionals/register", headers=headers, json=_valid_payload())
    assert res_dup.status_code == 409
    assert res_dup.json()["success"] is False

    # Public GET /api/v1/professionals must NOT leak license_number
    res_pub = client.get("/api/v1/professionals")
    assert res_pub.status_code == 200
    assert "LIC-PRIVATE-888999" not in json.dumps(res_pub.json())

    # Pending professional calling /me/clients -> 403 AUTH_FORBIDDEN
    res_before = client.get("/api/v1/professionals/me/clients", headers=headers)
    assert res_before.status_code == 403
    assert res_before.json()["error"]["code"] == "AUTH_FORBIDDEN"

    # Admin expert_reviewer approves -> 200
    res_app = client.post(
        f"/api/v1/admin/experts/{pro_id}/review",
        headers=rev_headers,
        json={"decision": "approved", "reason": ""},
    )
    assert res_app.status_code == 200

    # Approved professional calling /me/clients -> 200
    res_after = client.get("/api/v1/professionals/me/clients", headers=headers)
    assert res_after.status_code == 200

"""Tests for A4: POST /api/v1/admin/experts/{expert_id}/review and verified professional guard."""

import json
import uuid

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.main import app
from app.models.admin_role import AdminAuditLog
from app.models.professional import Professional, ProfessionalVerification
from app.models.user import User, UserRoleEnum
from app.repositories.user_repository import UserRepository
from app.services.role_service import grant_role, validate_audit_detail

Base.metadata.create_all(bind=engine)
client = TestClient(app)


def _register_and_login(prefix: str, password: str = "StrongPass123!", role: str = "user"):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "full_name": f"Full Name {prefix}"},
    )
    db = SessionLocal()
    try:
        user = UserRepository.find_by_email(db, email)
        assert user is not None
        if role != "user":
            user.role = role
            db.commit()
        user_id = user.id
    finally:
        db.close()

    res = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
        headers={"X-Client-Platform": "ios"},
    )
    assert res.status_code == 200
    payload = res.json()
    token = payload.get("access_token") or payload.get("data", {}).get("access_token")
    client.cookies.clear()
    return user_id, email, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def _create_pending_expert(prefix: str):
    pro_user_id, pro_email, pro_headers = _register_and_login(prefix, role=UserRoleEnum.PROFESSIONAL.value)
    db = SessionLocal()
    try:
        pro = Professional(
            id=str(uuid.uuid4()),
            user_id=pro_user_id,
            title="Chuyên gia tâm lý",
            bio="Kinh nghiệm tham vấn",
            hourly_rate="500k",
            specializations_json='["Lo âu"]',
            is_verified=False,
        )
        db.add(pro)
        db.flush()
        ver = ProfessionalVerification(
            id=str(uuid.uuid4()),
            professional_id=pro.id,
            license_number="LIC-SECRET-999",
            issuing_authority="Bộ Y Tế",
            verification_status="pending",
        )
        db.add(ver)
        db.commit()
        return pro.id, pro_user_id, pro_email, pro_headers
    finally:
        db.close()


def test_audit_detail_whitelist_allows_decision():
    valid = validate_audit_detail({"source": "service", "role": "expert_reviewer", "decision": "approved"})
    assert valid["decision"] == "approved"


def test_review_rbac_403_for_plain_and_moderator_200_for_reviewer_and_ops():
    expert1_id, _, _, _ = _create_pending_expert("exp_rbac1")
    expert2_id, _, _, _ = _create_pending_expert("exp_rbac2")

    _, _, plain_headers = _register_and_login("rev_plain")
    res_plain = client.post(
        f"/api/v1/admin/experts/{expert1_id}/review",
        headers=plain_headers,
        json={"decision": "approved", "reason": ""},
    )
    assert res_plain.status_code == 403
    assert res_plain.json()["error"]["code"] == "AUTH_FORBIDDEN"

    mod_id, _, mod_headers = _register_and_login("rev_mod")
    rev_id, _, rev_headers = _register_and_login("rev_exp")
    ops_id, _, ops_headers = _register_and_login("rev_ops")
    db = SessionLocal()
    try:
        grant_role(db, None, mod_id, "moderator")
        grant_role(db, None, rev_id, "expert_reviewer")
        grant_role(db, None, ops_id, "ops_admin")
    finally:
        db.close()

    res_mod = client.post(
        f"/api/v1/admin/experts/{expert1_id}/review",
        headers=mod_headers,
        json={"decision": "approved", "reason": ""},
    )
    assert res_mod.status_code == 403

    res_rev = client.post(
        f"/api/v1/admin/experts/{expert1_id}/review",
        headers=rev_headers,
        json={"decision": "approved", "reason": ""},
    )
    assert res_rev.status_code == 200

    res_ops = client.post(
        f"/api/v1/admin/experts/{expert2_id}/review",
        headers=ops_headers,
        json={"decision": "approved", "reason": ""},
    )
    assert res_ops.status_code == 200


def test_review_404_422_and_409_and_no_pii_or_reason_in_audit():
    ops_id, _, ops_headers = _register_and_login("rev_ops_val")
    db = SessionLocal()
    try:
        grant_role(db, None, ops_id, "ops_admin")
    finally:
        db.close()

    # 404 nonexistent
    res_404 = client.post(
        f"/api/v1/admin/experts/{uuid.uuid4()}/review",
        headers=ops_headers,
        json={"decision": "approved", "reason": ""},
    )
    assert res_404.status_code == 404

    expert_id, pro_user_id, pro_email, _ = _create_pending_expert("exp_val")

    # 422 rejected without reason
    res_422_empty = client.post(
        f"/api/v1/admin/experts/{expert_id}/review",
        headers=ops_headers,
        json={"decision": "rejected", "reason": "   "},
    )
    assert res_422_empty.status_code == 422

    # 422 reason > 1000 chars
    res_422_long = client.post(
        f"/api/v1/admin/experts/{expert_id}/review",
        headers=ops_headers,
        json={"decision": "rejected", "reason": "x" * 1001},
    )
    assert res_422_long.status_code == 422

    # Valid reject
    secret_reason = "Thiếu chứng chỉ hành nghề hợp lệ"
    res_ok = client.post(
        f"/api/v1/admin/experts/{expert_id}/review",
        headers=ops_headers,
        json={"decision": "rejected", "reason": secret_reason},
    )
    assert res_ok.status_code == 200
    body = res_ok.json()
    assert body["success"] is True
    data = body["data"]
    assert set(data.keys()) == {"expert_id", "status", "reviewed_at"}
    assert data["expert_id"] == expert_id
    assert data["status"] == "rejected"
    raw = json.dumps(body)
    assert pro_email not in raw
    assert "Full Name" not in raw
    assert "LIC-SECRET-999" not in raw

    # Second review -> 409
    res_409 = client.post(
        f"/api/v1/admin/experts/{expert_id}/review",
        headers=ops_headers,
        json={"decision": "approved", "reason": ""},
    )
    assert res_409.status_code == 409
    assert res_409.json()["success"] is False

    # Audit log check: exactly 1 row, detail only {source, role, decision}, no reason
    db = SessionLocal()
    try:
        logs = (
            db.query(AdminAuditLog)
            .filter(
                AdminAuditLog.target_user_id == pro_user_id,
                AdminAuditLog.action == "expert_review",
            )
            .all()
        )
        assert len(logs) == 1
        assert set(logs[0].detail.keys()) == {"source", "role", "decision"}
        assert logs[0].detail["decision"] == "rejected"
        assert secret_reason not in json.dumps(logs[0].detail)
    finally:
        db.close()


def test_pending_expert_blocked_403_and_approved_expert_allowed():
    expert_id, _, _, pro_headers = _create_pending_expert("exp_gate")
    rev_id, _, rev_headers = _register_and_login("rev_gate")
    db = SessionLocal()
    try:
        grant_role(db, None, rev_id, "expert_reviewer")
    finally:
        db.close()

    # Pending expert blocked on /me/clients and /me/appointments
    res_clients_before = client.get("/api/v1/professionals/me/clients", headers=pro_headers)
    assert res_clients_before.status_code == 403
    assert res_clients_before.json()["error"]["code"] == "AUTH_FORBIDDEN"

    res_apts_before = client.get("/api/v1/professionals/me/appointments", headers=pro_headers)
    assert res_apts_before.status_code == 403

    # Approve expert
    res_app = client.post(
        f"/api/v1/admin/experts/{expert_id}/review",
        headers=rev_headers,
        json={"decision": "approved", "reason": ""},
    )
    assert res_app.status_code == 200

    # Approved expert allowed
    res_clients_after = client.get("/api/v1/professionals/me/clients", headers=pro_headers)
    assert res_clients_after.status_code == 200
    res_apts_after = client.get("/api/v1/professionals/me/appointments", headers=pro_headers)
    assert res_apts_after.status_code == 200

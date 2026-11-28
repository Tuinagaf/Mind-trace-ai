"""Tests for expert suspension, 7-day appeal, and dual-control appeal decision."""

import json
import uuid
from datetime import timedelta

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.core.security import create_access_token
from app.main import app
from app.models.admin_role import AdminAuditLog
from app.models.base import utc_now
from app.models.professional import Appointment, Professional, ProfessionalVerification
from app.models.system import Notification
from app.models.user import User
from app.repositories.user_repository import UserRepository
from app.services.role_service import grant_role

Base.metadata.create_all(bind=engine)
client = TestClient(app)


def _make_user(prefix: str, role: str = "user"):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    db = SessionLocal()
    try:
        user = UserRepository.create_user(
            db=db,
            email=email,
            hashed_password="hashed_pw_placeholder",
            full_name=f"Name {prefix}",
            role=role,
            is_verified=True,
        )
        db.commit()
        uid = user.id
    finally:
        db.close()
    token = create_access_token(uid)
    return uid, email, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def _make_approved_expert(prefix: str):
    uid, email, headers = _make_user(prefix, role="professional")
    client_uid, _, _ = _make_user(f"{prefix}_cli", role="user")
    db = SessionLocal()
    try:
        pro = Professional(
            id=str(uuid.uuid4()),
            user_id=uid,
            title="ThS. Tâm lý lâm sàng",
            bio="Kinh nghiệm tham vấn.",
            hourly_rate="500k",
            specializations_json='["Lo âu"]',
            is_verified=True,
            is_demonstration_data=False,
        )
        db.add(pro)
        db.flush()
        ver = ProfessionalVerification(
            id=str(uuid.uuid4()),
            professional_id=pro.id,
            license_number="LIC-SUSP-123",
            issuing_authority="Bộ Y Tế",
            verification_status="approved",
        )
        db.add(ver)
        apt = Appointment(
            id=str(uuid.uuid4()),
            user_id=client_uid,
            professional_id=pro.id,
            scheduled_time="2026-12-01 10:00",
            format="online",
            status="confirmed",
        )
        db.add(apt)
        db.commit()
        return pro.id, uid, apt.id, headers
    finally:
        db.close()


def test_suspend_rbac_403_404_409_blocks_clients_keeps_data_notifies_and_audits():
    ops1_id, _, ops1_headers = _make_user("susp_ops1")
    rev_id, _, rev_headers = _make_user("susp_rev")
    _, _, plain_headers = _make_user("susp_plain")
    db = SessionLocal()
    try:
        grant_role(db, None, ops1_id, "ops_admin")
        grant_role(db, None, rev_id, "expert_reviewer")
    finally:
        db.close()

    pro_id, pro_uid, apt_id, pro_headers = _make_approved_expert("exp_susp_1")
    secret_reason = "SECRET_VIOLATION_REASON_XYZ_991"

    # Non-ops_admin -> 403
    assert (
        client.post(
            f"/api/v1/admin/experts/{pro_id}/suspend",
            headers=plain_headers,
            json={"reason": secret_reason},
        ).status_code
        == 403
    )
    assert (
        client.post(
            f"/api/v1/admin/experts/{pro_id}/suspend",
            headers=rev_headers,
            json={"reason": secret_reason},
        ).status_code
        == 403
    )

    # Non-existent -> 404
    assert (
        client.post(
            f"/api/v1/admin/experts/{uuid.uuid4()}/suspend",
            headers=ops1_headers,
            json={"reason": secret_reason},
        ).status_code
        == 404
    )

    # Before suspend -> /me/clients 200
    assert client.get("/api/v1/professionals/me/clients", headers=pro_headers).status_code == 200

    # ops_admin suspends -> 200
    res = client.post(
        f"/api/v1/admin/experts/{pro_id}/suspend",
        headers=ops1_headers,
        json={"reason": secret_reason},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["success"] is True
    assert body["data"]["status"] == "suspended"
    assert body["data"]["appeal_status"] == "open"
    assert secret_reason not in json.dumps(body)

    # Duplicate suspend -> 409
    res_dup = client.post(
        f"/api/v1/admin/experts/{pro_id}/suspend",
        headers=ops1_headers,
        json={"reason": "Lý do thứ hai"},
    )
    assert res_dup.status_code == 409

    # Immediately blocked on /me/clients -> 403 AUTH_FORBIDDEN
    res_cli = client.get("/api/v1/professionals/me/clients", headers=pro_headers)
    assert res_cli.status_code == 403
    assert res_cli.json()["error"]["code"] == "AUTH_FORBIDDEN"

    # DB checks: role demoted, appointment preserved, notification fixed template without reason, audit 1 row without reason
    db = SessionLocal()
    try:
        u = db.query(User).filter(User.id == pro_uid).first()
        pro = db.query(Professional).filter(Professional.id == pro_id).first()
        apt = db.query(Appointment).filter(Appointment.id == apt_id).first()
        assert u is not None and u.role == "user"
        assert pro is not None and pro.is_verified is False
        assert apt is not None  # Data NOT deleted

        notifs = db.query(Notification).filter(Notification.user_id == pro_uid).all()
        assert len(notifs) >= 1
        assert any(
            "Hồ sơ chuyên gia của bạn đang tạm ngưng. Bạn có thể gửi kháng nghị trong thời hạn quy định."
            in n.message
            for n in notifs
        )
        assert all(secret_reason not in n.message for n in notifs)

        audits = (
            db.query(AdminAuditLog)
            .filter(
                AdminAuditLog.target_user_id == pro_uid,
                AdminAuditLog.action == "expert_suspend",
            )
            .all()
        )
        assert len(audits) == 1
        assert secret_reason not in json.dumps(audits[0].detail)
        assert set(audits[0].detail.keys()) == {"source", "role"}
    finally:
        db.close()


def test_appeal_within_deadline_and_after_deadline_409_and_suspended_list():
    ops1_id, _, ops1_headers = _make_user("app_ops1")
    _, _, plain_headers = _make_user("app_plain")
    db = SessionLocal()
    try:
        grant_role(db, None, ops1_id, "ops_admin")
    finally:
        db.close()

    pro_id, _, _, pro_headers = _make_approved_expert("exp_app_1")

    # Not suspended yet -> appeal 409
    assert (
        client.post(
            "/api/v1/professionals/me/appeal",
            headers=pro_headers,
            json={"text": "Kháng nghị sớm"},
        ).status_code
        == 409
    )

    # Suspend
    assert (
        client.post(
            f"/api/v1/admin/experts/{pro_id}/suspend",
            headers=ops1_headers,
            json={"reason": "Vi phạm quy định nội bộ"},
        ).status_code
        == 200
    )

    # Appeal within 7-day deadline -> 200, appeal_status stays open
    res_app = client.post(
        "/api/v1/professionals/me/appeal",
        headers=pro_headers,
        json={"text": "Tôi xin cung cấp bổ sung chứng từ giải trình."},
    )
    assert res_app.status_code == 200
    assert res_app.json()["data"]["appeal_status"] == "open"

    # Suspended list: non-ops -> 403, ops_admin -> 200 containing expert & appeal_deadline
    assert client.get("/api/v1/admin/experts/suspended", headers=plain_headers).status_code == 403
    res_list = client.get("/api/v1/admin/experts/suspended", headers=ops1_headers)
    assert res_list.status_code == 200
    items = res_list.json()["data"]
    found = [it for it in items if it["expert_id"] == pro_id]
    assert len(found) == 1
    assert found[0]["appeal_deadline"] is not None

    # Expire deadline -> appeal returns 409 and expert remains suspended (no auto-unsuspend)
    db = SessionLocal()
    try:
        ver = (
            db.query(ProfessionalVerification)
            .filter(ProfessionalVerification.professional_id == pro_id)
            .first()
        )
        ver.appeal_deadline = utc_now() - timedelta(hours=1)
        db.commit()
    finally:
        db.close()

    assert (
        client.post(
            "/api/v1/professionals/me/appeal",
            headers=pro_headers,
            json={"text": "Kháng nghị trễ hạn"},
        ).status_code
        == 409
    )


def test_appeal_decision_dual_control_403_upheld_and_overturned_and_no_reason_in_any_audit():
    ops1_id, _, ops1_headers = _make_user("dec_ops1")
    ops2_id, _, ops2_headers = _make_user("dec_ops2")
    db = SessionLocal()
    try:
        grant_role(db, None, ops1_id, "ops_admin")
        grant_role(db, None, ops2_id, "ops_admin")
    finally:
        db.close()

    # Case A: upheld
    pro1_id, pro1_uid, _, pro1_headers = _make_approved_expert("exp_upheld")
    reason1 = "CONFIDENTIAL_REASON_UPHELD_777"
    assert (
        client.post(
            f"/api/v1/admin/experts/{pro1_id}/suspend",
            headers=ops1_headers,
            json={"reason": reason1},
        ).status_code
        == 200
    )

    # Same ops_admin who suspended tries to decide -> 403
    res_same = client.post(
        f"/api/v1/admin/experts/{pro1_id}/appeal-decision",
        headers=ops1_headers,
        json={"decision": "upheld"},
    )
    assert res_same.status_code == 403
    assert res_same.json()["error"]["code"] == "AUTH_FORBIDDEN"

    # Different ops_admin upholds -> 200, remains suspended
    res_up = client.post(
        f"/api/v1/admin/experts/{pro1_id}/appeal-decision",
        headers=ops2_headers,
        json={"decision": "upheld"},
    )
    assert res_up.status_code == 200
    assert res_up.json()["data"]["status"] == "suspended"
    assert res_up.json()["data"]["appeal_status"] == "upheld"
    assert client.get("/api/v1/professionals/me/clients", headers=pro1_headers).status_code == 403

    # Case B: overturned
    pro2_id, pro2_uid, _, pro2_headers = _make_approved_expert("exp_overturned")
    reason2 = "CONFIDENTIAL_REASON_OVERTURNED_888"
    assert (
        client.post(
            f"/api/v1/admin/experts/{pro2_id}/suspend",
            headers=ops1_headers,
            json={"reason": reason2},
        ).status_code
        == 200
    )
    res_ov = client.post(
        f"/api/v1/admin/experts/{pro2_id}/appeal-decision",
        headers=ops2_headers,
        json={"decision": "overturned"},
    )
    assert res_ov.status_code == 200
    assert res_ov.json()["data"]["status"] == "approved"
    assert res_ov.json()["data"]["appeal_status"] == "overturned"

    db = SessionLocal()
    try:
        u2 = db.query(User).filter(User.id == pro2_uid).first()
        pro2 = db.query(Professional).filter(Professional.id == pro2_id).first()
        assert u2 is not None and u2.role == "professional"
        assert pro2 is not None and pro2.is_verified is True

        # Scan ALL audit logs: neither reason1 nor reason2 appears in any audit detail
        all_audits = db.query(AdminAuditLog).all()
        for row in all_audits:
            raw_detail = json.dumps(row.detail or {})
            assert reason1 not in raw_detail
            assert reason2 not in raw_detail
    finally:
        db.close()

    assert client.get("/api/v1/professionals/me/clients", headers=pro2_headers).status_code == 200

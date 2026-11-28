"""Tests for restricting suspension_reason visibility to the suspending ops_admin."""

import json
import uuid

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.core.security import create_access_token
from app.main import app
from app.models.admin_role import AdminAuditLog
from app.models.professional import Professional, ProfessionalVerification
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
    return uid, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def _make_approved_expert(prefix: str):
    uid, _ = _make_user(prefix, role="professional")
    db = SessionLocal()
    try:
        pro = Professional(
            id=str(uuid.uuid4()),
            user_id=uid,
            title="Chuyên gia tâm lý",
            bio="Bio",
            hourly_rate="500k",
            specializations_json='["Lo âu"]',
            is_verified=True,
            is_demonstration_data=False,
        )
        db.add(pro)
        db.flush()
        db.add(
            ProfessionalVerification(
                id=str(uuid.uuid4()),
                professional_id=pro.id,
                license_number="LIC-VIS-101",
                issuing_authority="Bộ Y Tế",
                verification_status="approved",
            )
        )
        db.commit()
        return pro.id, uid
    finally:
        db.close()


def test_suspended_list_hides_reason_and_detail_endpoint_restricts_to_suspending_admin():
    ops1_id, ops1_headers = _make_user("vis_ops1")
    ops2_id, ops2_headers = _make_user("vis_ops2")
    mod_id, mod_headers = _make_user("vis_mod")
    _, plain_headers = _make_user("vis_plain")
    db = SessionLocal()
    try:
        grant_role(db, None, ops1_id, "ops_admin")
        grant_role(db, None, ops2_id, "ops_admin")
        grant_role(db, None, mod_id, "moderator")
    finally:
        db.close()

    pro_id, _ = _make_approved_expert("vis_exp")
    secret_reason = "INTERNAL_SUSPENSION_REASON_ONLY_SIGNER_555"

    res_susp = client.post(
        f"/api/v1/admin/experts/{pro_id}/suspend",
        headers=ops1_headers,
        json={"reason": secret_reason},
    )
    assert res_susp.status_code == 200

    # 1) GET /api/v1/admin/experts/suspended must NOT include suspension_reason key or value
    res_list = client.get("/api/v1/admin/experts/suspended", headers=ops1_headers)
    assert res_list.status_code == 200
    items = res_list.json()["data"]
    found = [it for it in items if it["expert_id"] == pro_id]
    assert len(found) == 1
    assert "suspension_reason" not in found[0]
    assert secret_reason not in json.dumps(res_list.json())

    # 2) Unauthenticated -> 401
    assert client.get(f"/api/v1/admin/experts/{pro_id}/suspension").status_code == 401

    # 3) Plain user and moderator -> 403
    assert client.get(f"/api/v1/admin/experts/{pro_id}/suspension", headers=plain_headers).status_code == 403
    assert client.get(f"/api/v1/admin/experts/{pro_id}/suspension", headers=mod_headers).status_code == 403

    # 4) Different ops_admin -> 403 AUTH_FORBIDDEN
    res_other = client.get(f"/api/v1/admin/experts/{pro_id}/suspension", headers=ops2_headers)
    assert res_other.status_code == 403
    assert res_other.json()["error"]["code"] == "AUTH_FORBIDDEN"
    assert secret_reason not in res_other.text

    # 5) Suspending ops_admin -> 200 with suspension_reason, read-only (no new audit log)
    db = SessionLocal()
    try:
        audit_before = db.query(AdminAuditLog).count()
    finally:
        db.close()

    res_owner = client.get(f"/api/v1/admin/experts/{pro_id}/suspension", headers=ops1_headers)
    assert res_owner.status_code == 200
    data = res_owner.json()["data"]
    assert data["expert_id"] == pro_id
    assert data["suspension_reason"] == secret_reason

    db = SessionLocal()
    try:
        assert db.query(AdminAuditLog).count() == audit_before
    finally:
        db.close()

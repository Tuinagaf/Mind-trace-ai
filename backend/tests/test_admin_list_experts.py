"""Tests for GET /api/v1/admin/experts?status=...&limit=...&offset=..."""

import json
import uuid
from datetime import datetime, timedelta, timezone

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


def _create_user_headers(prefix: str, role: str = "user"):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    full_name = f"SensitiveName_{prefix}_{uuid.uuid4().hex[:6]}"
    db = SessionLocal()
    try:
        user = UserRepository.create_user(
            db=db,
            email=email,
            hashed_password="hashed_pw_placeholder",
            full_name=full_name,
            role=role,
            is_verified=True,
        )
        db.commit()
        user_id = user.id
    finally:
        db.close()

    token = create_access_token(user_id)
    return user_id, email, full_name, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def _grant_admin_role(user_id: str, role: str):
    db = SessionLocal()
    try:
        grant_role(db, None, user_id, role)
        db.commit()
    finally:
        db.close()


def _create_expert_application(
    prefix: str,
    *,
    verification_status: str = "pending",
    submitted_at: datetime | None = None,
    evidence_path: str | None = None,
):
    pro_user_id, pro_email, pro_full_name, _ = _create_user_headers(prefix, role="professional")
    license_number = f"LIC-SECRET-{uuid.uuid4().hex[:8]}"
    issuing_authority = f"IssuingAuth-{uuid.uuid4().hex[:8]}"
    db = SessionLocal()
    try:
        pro = Professional(
            id=str(uuid.uuid4()),
            user_id=pro_user_id,
            title=f"ThS. {prefix}",
            bio="Kinh nghiệm tham vấn tâm lý",
            hourly_rate="500000",
            specializations_json='["CBT"]',
            specialization_text=f"Chuyên môn {prefix}",
            education=f"Thạc sĩ {prefix}",
            experience_years=5,
            workplace=f"Phòng khám {prefix}",
            introduction="Xin chào",
            is_verified=(verification_status == "approved"),
        )
        db.add(pro)
        db.flush()
        ver = ProfessionalVerification(
            id=str(uuid.uuid4()),
            professional_id=pro.id,
            license_number=license_number,
            issuing_authority=issuing_authority,
            verification_status=verification_status,
            submitted_at=submitted_at,
            evidence_path=evidence_path,
            evidence_mime="application/pdf" if evidence_path else None,
        )
        db.add(ver)
        db.commit()
        return {
            "expert_id": pro.id,
            "email": pro_email,
            "full_name": pro_full_name,
            "license_number": license_number,
            "issuing_authority": issuing_authority,
            "evidence_path": evidence_path,
        }
    finally:
        db.close()


def test_admin_list_experts_auth_and_rbac():
    # 401 unauthenticated
    r_unauth = client.get("/api/v1/admin/experts")
    assert r_unauth.status_code == 401

    # 403 plain user
    _, _, _, plain_h = _create_user_headers("lexp_plain")
    r_plain = client.get("/api/v1/admin/experts", headers=plain_h)
    assert r_plain.status_code == 403
    assert r_plain.json()["error"]["code"] == "AUTH_FORBIDDEN"

    # 403 moderator
    mod_id, _, _, mod_h = _create_user_headers("lexp_mod")
    _grant_admin_role(mod_id, "moderator")
    r_mod = client.get("/api/v1/admin/experts", headers=mod_h)
    assert r_mod.status_code == 403
    assert r_mod.json()["error"]["code"] == "AUTH_FORBIDDEN"

    # 200 expert_reviewer
    rev_id, _, _, rev_h = _create_user_headers("lexp_rev")
    _grant_admin_role(rev_id, "expert_reviewer")
    r_rev = client.get("/api/v1/admin/experts", headers=rev_h)
    assert r_rev.status_code == 200
    assert r_rev.json()["success"] is True
    assert isinstance(r_rev.json()["data"], list)

    # 200 ops_admin
    ops_id, _, _, ops_h = _create_user_headers("lexp_ops")
    _grant_admin_role(ops_id, "ops_admin")
    r_ops = client.get("/api/v1/admin/experts", headers=ops_h)
    assert r_ops.status_code == 200
    assert r_ops.json()["success"] is True


def test_admin_list_experts_filter_order_no_pii_and_no_audit():
    rev_id, _, _, rev_h = _create_user_headers("lexp_filter_rev")
    _grant_admin_role(rev_id, "expert_reviewer")

    base_dt = datetime.now(timezone.utc) - timedelta(days=5)
    p_older = _create_expert_application(
        "older_pend",
        verification_status="pending",
        submitted_at=base_dt,
        evidence_path="secret_uuid_file_1.pdf",
    )
    p_newer = _create_expert_application(
        "newer_pend",
        verification_status="pending",
        submitted_at=base_dt + timedelta(hours=2),
        evidence_path=None,
    )
    p_approved = _create_expert_application(
        "appr_one",
        verification_status="approved",
        submitted_at=base_dt + timedelta(hours=1),
    )
    p_rejected = _create_expert_application(
        "rej_one",
        verification_status="rejected",
        submitted_at=base_dt + timedelta(hours=3),
    )
    p_cancelled = _create_expert_application(
        "canc_one",
        verification_status="cancelled",
        submitted_at=base_dt + timedelta(hours=4),
    )

    db = SessionLocal()
    try:
        audit_before = db.query(AdminAuditLog).count()
    finally:
        db.close()

    # Default status=pending
    r_default = client.get("/api/v1/admin/experts?limit=100", headers=rev_h)
    assert r_default.status_code == 200
    items = r_default.json()["data"]
    ids = [it["expert_id"] for it in items]

    assert p_older["expert_id"] in ids
    assert p_newer["expert_id"] in ids
    assert p_approved["expert_id"] not in ids
    assert p_rejected["expert_id"] not in ids
    assert p_cancelled["expert_id"] not in ids

    # Ascending order by submitted_at for pending
    assert ids.index(p_older["expert_id"]) < ids.index(p_newer["expert_id"])

    # Verify fields and has_evidence
    older_item = next(it for it in items if it["expert_id"] == p_older["expert_id"])
    newer_item = next(it for it in items if it["expert_id"] == p_newer["expert_id"])
    assert older_item["verification_status"] == "pending"
    assert older_item["has_evidence"] is True
    assert newer_item["has_evidence"] is False
    assert older_item["specialization_text"] == "Chuyên môn older_pend"
    assert older_item["education"] == "Thạc sĩ older_pend"
    assert older_item["experience_years"] == 5
    assert older_item["workplace"] == "Phòng khám older_pend"
    assert older_item["submitted_at"] is not None
    assert older_item["created_at"] is not None

    # No sensitive keys or values anywhere in full JSON response
    raw_json = json.dumps(r_default.json(), ensure_ascii=False)
    for forbidden_key in ("email", "full_name", "evidence_path", "license_number", "issuing_authority"):
        assert f'"{forbidden_key}"' not in raw_json
    for created in (p_older, p_newer):
        assert created["email"] not in raw_json
        assert created["full_name"] not in raw_json
        assert created["license_number"] not in raw_json
        assert created["issuing_authority"] not in raw_json
        if created["evidence_path"]:
            assert created["evidence_path"] not in raw_json

    # Filter other statuses
    for st, target in (
        ("approved", p_approved["expert_id"]),
        ("rejected", p_rejected["expert_id"]),
        ("cancelled", p_cancelled["expert_id"]),
    ):
        r_st = client.get(f"/api/v1/admin/experts?status={st}&limit=100", headers=rev_h)
        assert r_st.status_code == 200
        st_ids = [it["expert_id"] for it in r_st.json()["data"]]
        assert target in st_ids
        assert all(it["verification_status"] == st for it in r_st.json()["data"])

    # Read-only: must NOT write admin_audit_logs
    db = SessionLocal()
    try:
        audit_after = db.query(AdminAuditLog).count()
    finally:
        db.close()
    assert audit_after == audit_before


def test_admin_list_experts_validation_pagination_and_empty():
    ops_id, _, _, ops_h = _create_user_headers("lexp_val_ops")
    _grant_admin_role(ops_id, "ops_admin")

    # Invalid status -> 422
    r_bad_status = client.get("/api/v1/admin/experts?status=abc", headers=ops_h)
    assert r_bad_status.status_code == 422

    # limit=101 -> 422
    r_bad_limit = client.get("/api/v1/admin/experts?limit=101", headers=ops_h)
    assert r_bad_limit.status_code == 422

    # Pagination offset/limit
    base_dt = datetime.now(timezone.utc) - timedelta(days=2)
    for i in range(3):
        _create_expert_application(
            f"page_pend_{i}",
            verification_status="pending",
            submitted_at=base_dt + timedelta(minutes=i),
        )

    r_p1 = client.get("/api/v1/admin/experts?status=pending&limit=2&offset=0", headers=ops_h)
    r_p2 = client.get("/api/v1/admin/experts?status=pending&limit=2&offset=2", headers=ops_h)
    assert r_p1.status_code == 200
    assert r_p2.status_code == 200
    p1_ids = [it["expert_id"] for it in r_p1.json()["data"]]
    p2_ids = [it["expert_id"] for it in r_p2.json()["data"]]
    assert len(p1_ids) == 2
    assert len(p2_ids) >= 1
    assert set(p1_ids).isdisjoint(set(p2_ids))

    # High offset -> empty list
    r_empty = client.get("/api/v1/admin/experts?status=pending&limit=10&offset=99999", headers=ops_h)
    assert r_empty.status_code == 200
    assert r_empty.json()["data"] == []

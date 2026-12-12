"""Tests for limit/offset pagination across 5 list endpoints:
1. GET /api/v1/experts
2. GET /api/v1/appointments
3. GET /api/v1/professionals/me/appointments
4. GET /api/v1/professionals/me/clients
5. GET /api/v1/admin/appeals
"""

import json
import uuid
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.core.security import create_access_token
from app.main import app
from app.models.privacy import ExpertConsent
from app.models.professional import (
    Appointment,
    Professional,
    ProfessionalVerification,
)
from app.repositories.user_repository import UserRepository
from app.services.role_service import grant_role

Base.metadata.create_all(bind=engine)
client = TestClient(app)


def _create_user(prefix: str, role: str = "user"):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    full_name = f"SecretName_{prefix}_{uuid.uuid4().hex[:6]}"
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
        uid = user.id
    finally:
        db.close()

    token = create_access_token(uid)
    return uid, email, full_name, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def _grant_admin(user_id: str, role: str):
    db = SessionLocal()
    try:
        grant_role(db, None, user_id, role)
        db.commit()
    finally:
        db.close()


def _assert_422_envelope(resp):
    assert resp.status_code == 422
    body = resp.json()
    assert body.get("success") is False
    assert "error" in body


def _assert_no_sensitive_fields(resp, forbidden_values=()):
    raw = json.dumps(resp.json(), ensure_ascii=False)
    for key in ("email", "full_name", "evidence_path", "license_number", "issuing_authority"):
        assert f'"{key}"' not in raw
    for val in forbidden_values:
        if val:
            assert val not in raw


def test_pagination_experts_directory():
    # Create 2 verified experts (create users before opening second session)
    created_users = [_create_user(f"pag_exp_{i}", role="professional") for i in range(2)]
    emails = [u[1] for u in created_users]
    names = [u[2] for u in created_users]
    db = SessionLocal()
    try:
        for i, (uid, _em, _fn, _) in enumerate(created_users):
            pro = Professional(
                id=str(uuid.uuid4()),
                user_id=uid,
                title=f"ThS. Pag {i}",
                bio="Kinh nghiệm",
                hourly_rate=f"{500 + i * 100}000",
                specializations_json='["CBT"]',
                is_verified=True,
            )
            db.add(pro)
        db.commit()
    finally:
        db.close()

    r_default = client.get("/api/v1/experts")
    assert r_default.status_code == 200
    assert len(r_default.json()["data"]) <= 50
    # P2: GET /experts đồng bộ display_name + avatar_url như /experts/{id}, nhưng tuyệt đối không lộ email/PII nhạy cảm
    _assert_no_sensitive_fields(r_default, emails)

    r1 = client.get("/api/v1/experts?limit=1&offset=0")
    r2 = client.get("/api/v1/experts?limit=1&offset=1")
    assert r1.status_code == 200 and r2.status_code == 200
    d1, d2 = r1.json()["data"], r2.json()["data"]
    assert len(d1) == 1 and len(d2) == 1
    assert d1[0]["id"] != d2[0]["id"]

    _assert_422_envelope(client.get("/api/v1/experts?limit=0"))
    _assert_422_envelope(client.get("/api/v1/experts?limit=101"))
    _assert_422_envelope(client.get("/api/v1/experts?offset=-1"))


def test_pagination_user_and_professional_appointments_and_clients():
    # 401 unauthenticated checks
    assert client.get("/api/v1/appointments").status_code == 401
    assert client.get("/api/v1/professionals/me/appointments").status_code == 401
    assert client.get("/api/v1/professionals/me/clients").status_code == 401

    pro_uid, pro_em, pro_fn, pro_h = _create_user("pag_pro", role="professional")
    u1_id, u1_em, u1_fn, u1_h = _create_user("pag_u1", role="user")
    u2_id, u2_em, u2_fn, _ = _create_user("pag_u2", role="user")

    now = datetime.now(timezone.utc)
    db = SessionLocal()
    try:
        pro = Professional(
            id=str(uuid.uuid4()),
            user_id=pro_uid,
            title="TS. Pag Pro",
            bio="Bio",
            hourly_rate="600000",
            specializations_json='["CBT"]',
            is_verified=True,
        )
        db.add(pro)
        db.flush()

        # 2 appointments for u1 with this pro
        for idx in range(2):
            db.add(
                Appointment(
                    id=str(uuid.uuid4()),
                    user_id=u1_id,
                    professional_id=pro.id,
                    scheduled_at=now + timedelta(days=idx + 1),
                    scheduled_time=(now + timedelta(days=idx + 1)).isoformat(),
                    format="online",
                    status="requested",
                    created_at=now + timedelta(seconds=idx),
                )
            )

        # 2 consented clients for this pro
        for idx, cid in enumerate((u1_id, u2_id)):
            db.add(
                ExpertConsent(
                    id=str(uuid.uuid4()),
                    user_id=cid,
                    professional_id=pro.id,
                    scope="mood_summary",
                    granted_at=now + timedelta(seconds=idx),
                )
            )
        db.commit()
    finally:
        db.close()

    # 2. GET /api/v1/appointments
    ra_def = client.get("/api/v1/appointments", headers=u1_h)
    assert ra_def.status_code == 200
    assert len(ra_def.json()["data"]) <= 50
    _assert_no_sensitive_fields(ra_def, [pro_em, pro_fn, u1_em, u1_fn, u2_id])

    ra1 = client.get("/api/v1/appointments?limit=1&offset=0", headers=u1_h)
    ra2 = client.get("/api/v1/appointments?limit=1&offset=1", headers=u1_h)
    assert ra1.status_code == 200 and ra2.status_code == 200
    assert len(ra1.json()["data"]) == 1 and len(ra2.json()["data"]) == 1
    assert ra1.json()["data"][0]["id"] != ra2.json()["data"][0]["id"]

    _assert_422_envelope(client.get("/api/v1/appointments?limit=0", headers=u1_h))
    _assert_422_envelope(client.get("/api/v1/appointments?limit=101", headers=u1_h))
    _assert_422_envelope(client.get("/api/v1/appointments?offset=-1", headers=u1_h))

    # 3. GET /api/v1/professionals/me/appointments
    rp_def = client.get("/api/v1/professionals/me/appointments", headers=pro_h)
    assert rp_def.status_code == 200
    assert len(rp_def.json()["data"]) <= 50
    _assert_no_sensitive_fields(rp_def, [pro_em, pro_fn, u1_em, u1_fn])

    rp1 = client.get("/api/v1/professionals/me/appointments?limit=1&offset=0", headers=pro_h)
    rp2 = client.get("/api/v1/professionals/me/appointments?limit=1&offset=1", headers=pro_h)
    assert rp1.status_code == 200 and rp2.status_code == 200
    assert len(rp1.json()["data"]) == 1 and len(rp2.json()["data"]) == 1
    assert rp1.json()["data"][0]["id"] != rp2.json()["data"][0]["id"]

    _assert_422_envelope(client.get("/api/v1/professionals/me/appointments?limit=0", headers=pro_h))
    _assert_422_envelope(client.get("/api/v1/professionals/me/appointments?limit=101", headers=pro_h))
    _assert_422_envelope(client.get("/api/v1/professionals/me/appointments?offset=-1", headers=pro_h))

    # 4. GET /api/v1/professionals/me/clients
    rc_def = client.get("/api/v1/professionals/me/clients", headers=pro_h)
    assert rc_def.status_code == 200
    assert len(rc_def.json()["data"]) <= 50
    # Consented clients intentionally expose display_name to their expert, but NEVER email or private tokens
    _assert_no_sensitive_fields(rc_def, [pro_em, pro_fn, u1_em, u2_em])

    rc1 = client.get("/api/v1/professionals/me/clients?limit=1&offset=0", headers=pro_h)
    rc2 = client.get("/api/v1/professionals/me/clients?limit=1&offset=1", headers=pro_h)
    assert rc1.status_code == 200 and rc2.status_code == 200
    assert len(rc1.json()["data"]) == 1 and len(rc2.json()["data"]) == 1
    assert rc1.json()["data"][0]["user_id"] != rc2.json()["data"][0]["user_id"]

    _assert_422_envelope(client.get("/api/v1/professionals/me/clients?limit=0", headers=pro_h))
    _assert_422_envelope(client.get("/api/v1/professionals/me/clients?limit=101", headers=pro_h))
    _assert_422_envelope(client.get("/api/v1/professionals/me/clients?offset=-1", headers=pro_h))


def test_pagination_admin_appeals():
    # 401 unauthenticated
    assert client.get("/api/v1/admin/appeals").status_code == 401

    # 403 non-ops_admin
    _, _, _, plain_h = _create_user("pag_app_plain")
    r_plain = client.get("/api/v1/admin/appeals", headers=plain_h)
    assert r_plain.status_code == 403
    assert r_plain.json()["error"]["code"] == "AUTH_FORBIDDEN"

    mod_id, _, _, mod_h = _create_user("pag_app_mod")
    _grant_admin(mod_id, "moderator")
    r_mod = client.get("/api/v1/admin/appeals", headers=mod_h)
    assert r_mod.status_code == 403
    assert r_mod.json()["error"]["code"] == "AUTH_FORBIDDEN"

    ops_id, _, _, ops_h = _create_user("pag_app_ops")
    _grant_admin(ops_id, "ops_admin")

    now = datetime.now(timezone.utc)
    appeal_users = [_create_user(f"pag_appeal_pro_{i}", role="professional") for i in range(2)]
    emails = [u[1] for u in appeal_users]
    names = [u[2] for u in appeal_users]
    db = SessionLocal()
    try:
        for i, (uid, _em, _fn, _) in enumerate(appeal_users):
            pro = Professional(
                id=str(uuid.uuid4()),
                user_id=uid,
                title=f"ThS Appeal {i}",
                bio="Bio",
                hourly_rate="500000",
                specializations_json='["CBT"]',
                is_verified=False,
            )
            db.add(pro)
            db.flush()
            db.add(
                ProfessionalVerification(
                    id=str(uuid.uuid4()),
                    professional_id=pro.id,
                    license_number=f"LIC-APP-{i}",
                    issuing_authority="Bộ Y tế",
                    verification_status="suspended",
                    appeal_status="open",
                    appeal_text=f"Kháng nghị {i}",
                    appeal_deadline=now + timedelta(days=5),
                    created_at=now + timedelta(seconds=i),
                )
            )
        db.commit()
    finally:
        db.close()

    r_def = client.get("/api/v1/admin/appeals?status=open", headers=ops_h)
    assert r_def.status_code == 200
    assert len(r_def.json()["data"]) <= 50
    _assert_no_sensitive_fields(r_def, emails + names)

    r1 = client.get("/api/v1/admin/appeals?status=open&limit=1&offset=0", headers=ops_h)
    r2 = client.get("/api/v1/admin/appeals?status=open&limit=1&offset=1", headers=ops_h)
    assert r1.status_code == 200 and r2.status_code == 200
    d1, d2 = r1.json()["data"], r2.json()["data"]
    assert len(d1) == 1 and len(d2) == 1
    assert d1[0]["expert_id"] != d2[0]["expert_id"]

    _assert_422_envelope(client.get("/api/v1/admin/appeals?limit=0", headers=ops_h))
    _assert_422_envelope(client.get("/api/v1/admin/appeals?limit=101", headers=ops_h))
    _assert_422_envelope(client.get("/api/v1/admin/appeals?offset=-1", headers=ops_h))

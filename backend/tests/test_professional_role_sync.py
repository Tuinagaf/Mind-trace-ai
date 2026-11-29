"""Tests for professional role sync with is_verified, pending /me/profile access, and verified-guard scan."""

import ast
import json
import uuid
from pathlib import Path

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.core.security import create_access_token
from app.main import app
from app.models.professional import Professional, ProfessionalVerification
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


def _make_pending_pro_with_role(prefix: str):
    uid, email, headers = _make_user(prefix, role="professional")
    db = SessionLocal()
    try:
        pro = Professional(
            id=str(uuid.uuid4()),
            user_id=uid,
            title="Chuyên gia tâm lý lâm sàng",
            bio="Kinh nghiệm tham vấn cá nhân.",
            hourly_rate="500.000 VND",
            specializations_json='["Lo âu"]',
            is_verified=False,
            is_demonstration_data=False,
        )
        db.add(pro)
        db.flush()
        ver = ProfessionalVerification(
            id=str(uuid.uuid4()),
            professional_id=pro.id,
            license_number="LIC-HIDDEN-777888",
            issuing_authority="Bộ Y Tế Việt Nam",
            verification_status="pending",
        )
        db.add(ver)
        db.commit()
        pro_id = pro.id
    finally:
        db.close()
    return pro_id, uid, email, headers


def test_pending_professional_can_view_me_profile_without_license_leak_but_blocked_on_me_clients():
    _, _, _, headers = _make_pending_pro_with_role("pro_pend_prof")

    res_profile = client.get("/api/v1/professionals/me/profile", headers=headers)
    assert res_profile.status_code == 200
    body = res_profile.json()
    assert body["success"] is True
    assert body["data"]["is_verified"] is False
    raw = json.dumps(body)
    assert "license_number" not in raw
    assert "issuing_authority" not in raw
    assert "LIC-HIDDEN-777888" not in raw
    assert "Bộ Y Tế" not in raw

    res_clients = client.get("/api/v1/professionals/me/clients", headers=headers)
    assert res_clients.status_code == 403
    assert res_clients.json()["error"]["code"] == "AUTH_FORBIDDEN"


def test_approve_grants_professional_role_and_reject_or_unverify_demotes_to_user():
    from app.services.professional_service import sync_professional_verification_status

    # 1) Self-registered user (role="user") -> approve -> role="professional", /me/clients 200
    uid, _, headers = _make_user("pro_sync_flow", role="user")
    rev_id, _, rev_headers = _make_user("pro_sync_rev", role="user")
    db = SessionLocal()
    try:
        grant_role(db, None, rev_id, "expert_reviewer")
    finally:
        db.close()

    res_reg = client.post(
        "/api/v1/professionals/register",
        headers=headers,
        json={
            "title": "ThS. Tâm lý",
            "bio": "Kinh nghiệm tham vấn.",
            "hourly_rate": "450.000 VND",
            "specializations": ["Lo âu"],
            "license_number": "LIC-SYNC-001",
            "issuing_authority": "Sở Y Tế",
            "specialization_text": "Tâm lý lâm sàng",
            "education": "Thạc sĩ Tâm lý học",
            "experience_years": 4,
            "introduction": "Giới thiệu chuyên môn đồng hành tâm lý.",
        },
    )
    assert res_reg.status_code == 201
    pro_id = res_reg.json()["data"]["professional_id"]

    # Pending -> /me/clients 403
    assert client.get("/api/v1/professionals/me/clients", headers=headers).status_code == 403

    # Approve -> users.role = "professional", /me/clients 200
    res_app = client.post(
        f"/api/v1/admin/experts/{pro_id}/review",
        headers=rev_headers,
        json={"decision": "approved", "reason": ""},
    )
    assert res_app.status_code == 200

    db = SessionLocal()
    try:
        u = db.query(User).filter(User.id == uid).first()
        assert u is not None and u.role == "professional"
    finally:
        db.close()
    assert client.get("/api/v1/professionals/me/clients", headers=headers).status_code == 200

    # 2) Previously approved profile set to is_verified=False via shared service -> role returns to "user", /me/clients 403
    db = SessionLocal()
    try:
        pro = db.query(Professional).filter(Professional.id == pro_id).first()
        assert pro is not None
        sync_professional_verification_status(db, pro, is_verified=False)
        db.commit()
        u = db.query(User).filter(User.id == uid).first()
        assert u is not None and u.role == "user"
        assert pro.is_verified is False
    finally:
        db.close()

    assert client.get("/api/v1/professionals/me/clients", headers=headers).status_code == 403

    # 3) Pending profile with role="professional" rejected via review_expert_verification -> role demoted to "user", /me/clients 403
    pro2_id, uid2, _, headers2 = _make_pending_pro_with_role("pro_sync_rej")
    res_rej = client.post(
        f"/api/v1/admin/experts/{pro2_id}/review",
        headers=rev_headers,
        json={"decision": "rejected", "reason": "Hồ sơ chứng chỉ không hợp lệ"},
    )
    assert res_rej.status_code == 200

    db = SessionLocal()
    try:
        u2 = db.query(User).filter(User.id == uid2).first()
        pro2 = db.query(Professional).filter(Professional.id == pro2_id).first()
        assert u2 is not None and u2.role == "user"
        assert pro2 is not None and pro2.is_verified is False
    finally:
        db.close()

    assert client.get("/api/v1/professionals/me/clients", headers=headers2).status_code == 403


def test_source_scan_every_professional_role_route_except_me_profile_requires_verified():
    professionals_path = Path(__file__).resolve().parents[1] / "app" / "api" / "v1" / "professionals.py"
    source = professionals_path.read_text(encoding="utf-8")
    tree = ast.parse(source)

    guarded_routes = []
    saw_me_profile = False

    for node in tree.body:
        if not isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            continue
        route_path = None
        for dec in node.decorator_list:
            if (
                isinstance(dec, ast.Call)
                and isinstance(dec.func, ast.Attribute)
                and isinstance(dec.func.value, ast.Name)
                and dec.func.value.id == "router"
                and dec.args
                and isinstance(dec.args[0], ast.Constant)
                and isinstance(dec.args[0].value, str)
            ):
                route_path = dec.args[0].value
                break
        if route_path is None:
            continue

        # Check if signature depends on require_role("professional")
        uses_pro_role = False
        for default in node.args.defaults:
            for sub in ast.walk(default):
                if (
                    isinstance(sub, ast.Call)
                    and isinstance(sub.func, ast.Name)
                    and sub.func.id == "require_role"
                    and any(
                        isinstance(a, ast.Constant) and a.value == "professional"
                        for a in sub.args
                    )
                ):
                    uses_pro_role = True
                    break
            if uses_pro_role:
                break

        if not uses_pro_role:
            continue

        has_verified_guard = any(
            isinstance(sub, ast.Call)
            and isinstance(sub.func, ast.Name)
            and sub.func.id == "_require_verified_professional"
            for sub in ast.walk(node)
        )

        if route_path == "/me/profile":
            saw_me_profile = True
            assert not has_verified_guard, "/me/profile must NOT call _require_verified_professional"
        else:
            assert has_verified_guard, f"Route {route_path} ({node.name}) must call _require_verified_professional"
            guarded_routes.append(route_path)

    assert saw_me_profile, "Expected to find /me/profile route in professionals.py"
    assert {"/me/appointments", "/me/appointments/{appointment_id}", "/me/clients"}.issubset(
        set(guarded_routes)
    )

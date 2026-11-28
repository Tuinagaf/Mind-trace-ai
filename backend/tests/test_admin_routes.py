"""Tests for A3: require_role(*roles) and read-only admin routes (/me/roles, /audit-logs)."""

import json
import uuid

from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.core.deps import require_role
from app.core.exceptions import register_exception_handlers
from app.main import app
from app.repositories.user_repository import UserRepository
from app.services.role_service import grant_role

Base.metadata.create_all(bind=engine)
client = TestClient(app)


def _register_and_login(prefix: str, password: str = "StrongPass123!"):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "full_name": "Admin Route Test"},
    )
    res = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
        headers={"X-Client-Platform": "ios"},
    )
    assert res.status_code == 200
    payload = res.json()
    token = payload.get("access_token") or payload.get("data", {}).get("access_token")
    client.cookies.clear()
    db = SessionLocal()
    try:
        user = UserRepository.find_by_email(db, email)
        assert user is not None
        user_id = user.id
    finally:
        db.close()
    return user_id, email, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def test_admin_routes_require_auth_401_envelope():
    for path in ("/api/v1/admin/me/roles", "/api/v1/admin/audit-logs"):
        res = client.get(path)
        assert res.status_code == 401
        body = res.json()
        assert body["success"] is False
        assert "error" in body


def test_audit_logs_forbidden_for_no_role_and_moderator_no_leak():
    user_id, _email, headers = _register_and_login("adm_norole")
    res = client.get("/api/v1/admin/audit-logs", headers=headers)
    assert res.status_code == 403
    body = res.json()
    assert body["success"] is False
    assert body["error"]["code"] == "AUTH_FORBIDDEN"
    raw = json.dumps(body)
    assert "ops_admin" not in raw
    assert user_id not in raw

    mod_id, _mod_email, mod_headers = _register_and_login("adm_mod")
    db = SessionLocal()
    try:
        grant_role(db, None, mod_id, "moderator")
    finally:
        db.close()

    res_mod = client.get("/api/v1/admin/audit-logs", headers=mod_headers)
    assert res_mod.status_code == 403
    assert res_mod.json()["error"]["code"] == "AUTH_FORBIDDEN"


def test_audit_logs_allowed_for_ops_admin_with_pagination_and_no_pii():
    ops_id, ops_email, ops_headers = _register_and_login("adm_ops")
    other_id, other_email, _ = _register_and_login("adm_other")

    db = SessionLocal()
    try:
        grant_role(db, None, ops_id, "ops_admin")
        grant_role(db, ops_id, other_id, "moderator")
    finally:
        db.close()

    res = client.get("/api/v1/admin/audit-logs", headers=ops_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["success"] is True
    assert isinstance(body["data"], list)
    assert len(body["data"]) >= 2

    raw = json.dumps(body)
    assert ops_email not in raw
    assert other_email not in raw
    for item in body["data"]:
        for forbidden_key in ("email", "full_name", "actor_email"):
            assert forbidden_key not in item
        for required_key in ("id", "action", "target_user_id", "role", "created_at", "detail"):
            assert required_key in item

    res_lim1 = client.get("/api/v1/admin/audit-logs?limit=1", headers=ops_headers)
    assert res_lim1.status_code == 200
    assert len(res_lim1.json()["data"]) <= 1

    res_lim_over = client.get("/api/v1/admin/audit-logs?limit=101", headers=ops_headers)
    assert res_lim_over.status_code == 422


def test_me_roles_returns_only_own_active_roles():
    u1_id, u1_email, u1_headers = _register_and_login("adm_me1")
    u2_id, _u2_email, _u2_headers = _register_and_login("adm_me2")

    db = SessionLocal()
    try:
        grant_role(db, None, u1_id, "content_editor")
        grant_role(db, None, u2_id, "ops_admin")
    finally:
        db.close()

    res = client.get("/api/v1/admin/me/roles", headers=u1_headers)
    assert res.status_code == 200
    body = res.json()
    assert body["success"] is True
    roles = [r["role"] for r in body["data"]]
    assert roles == ["content_editor"]
    assert all("granted_at" in r for r in body["data"])
    raw = json.dumps(body)
    assert u1_email not in raw
    assert u2_id not in raw


def test_require_role_multi_roles_allows_content_editor():
    sub_app = FastAPI()
    register_exception_handlers(sub_app)

    @sub_app.get("/multi-check")
    def multi_check(current_user=Depends(require_role("moderator", "content_editor"))):
        return {"ok": True}

    sub_client = TestClient(sub_app)

    ed_id, _, ed_headers = _register_and_login("adm_ed")
    _, _, plain_headers = _register_and_login("adm_plain")
    db = SessionLocal()
    try:
        grant_role(db, None, ed_id, "content_editor")
    finally:
        db.close()

    assert sub_client.get("/multi-check", headers=ed_headers).status_code == 200
    assert sub_client.get("/multi-check", headers=plain_headers).status_code == 403

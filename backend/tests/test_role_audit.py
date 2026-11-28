"""Tests for A1: admin roles (user_roles) and admin_audit_logs foundation."""

import json
import uuid

import pytest

from app.core.database import Base, SessionLocal, engine
from app.core.exceptions import AppException
from app.core.roles import ROLES
from app.models.admin_role import AdminAuditLog, UserRole
from app.repositories.user_repository import UserRepository
from app.services.role_service import grant_role, has_role, list_roles, revoke_role

Base.metadata.create_all(bind=engine)


def _create_user(db, prefix: str, full_name: str = "Nguyen Van Audit"):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    user = UserRepository.create_user(
        db=db,
        email=email,
        hashed_password="hashed_pw_placeholder",
        full_name=full_name,
        is_verified=True,
    )
    return user, email, full_name


def test_grant_has_role_and_revoke_lifecycle():
    db = SessionLocal()
    try:
        actor, _, _ = _create_user(db, "actor")
        target, _, _ = _create_user(db, "target")

        assert has_role(db, target.id, "moderator") is False
        grant_role(db, actor.id, target.id, "moderator")
        assert has_role(db, target.id, "moderator") is True
        assert list_roles(db, target.id) == ["moderator"]

        revoke_role(db, actor.id, target.id, "moderator")
        assert has_role(db, target.id, "moderator") is False
        assert list_roles(db, target.id) == []

        # Re-granting after revoke restores active role cleanly
        grant_role(db, actor.id, target.id, "moderator")
        assert has_role(db, target.id, "moderator") is True
    finally:
        db.close()


def test_invalid_role_rejected():
    db = SessionLocal()
    try:
        actor, _, _ = _create_user(db, "actor_inv")
        target, _, _ = _create_user(db, "target_inv")

        assert "superadmin" not in ROLES
        with pytest.raises(AppException) as exc:
            grant_role(db, actor.id, target.id, "superadmin")
        assert exc.value.status_code in (400, 422)
    finally:
        db.close()


def test_audit_log_created_without_pii():
    db = SessionLocal()
    try:
        actor, actor_email, actor_name = _create_user(db, "actor_pii", "Tran Thi Actor")
        target, target_email, target_name = _create_user(db, "target_pii", "Le Van Target")

        grant_role(db, actor.id, target.id, "content_editor")
        grant_logs = (
            db.query(AdminAuditLog)
            .filter(
                AdminAuditLog.target_user_id == target.id,
                AdminAuditLog.action == "grant_role",
            )
            .all()
        )
        assert len(grant_logs) == 1
        serialized = json.dumps(grant_logs[0].detail or {})
        for pii in (actor_email, actor_name, target_email, target_name):
            assert pii not in serialized

        revoke_role(db, actor.id, target.id, "content_editor")
        revoke_logs = (
            db.query(AdminAuditLog)
            .filter(
                AdminAuditLog.target_user_id == target.id,
                AdminAuditLog.action == "revoke_role",
            )
            .all()
        )
        assert len(revoke_logs) == 1
        serialized_rev = json.dumps(revoke_logs[0].detail or {})
        for pii in (actor_email, actor_name, target_email, target_name):
            assert pii not in serialized_rev
    finally:
        db.close()


def test_grant_nonexistent_user_rejected():
    db = SessionLocal()
    try:
        actor, _, _ = _create_user(db, "actor_404")
        with pytest.raises(AppException) as exc:
            grant_role(db, actor.id, str(uuid.uuid4()), "expert_reviewer")
        assert exc.value.status_code == 404
    finally:
        db.close()


def test_self_grant_rejected():
    db = SessionLocal()
    try:
        actor, _, _ = _create_user(db, "actor_self")
        with pytest.raises(AppException) as exc:
            grant_role(db, actor.id, actor.id, "ops_admin")
        assert exc.value.status_code == 403
        assert exc.value.code
    finally:
        db.close()


def test_list_roles_returns_only_active_roles():
    db = SessionLocal()
    try:
        actor, _, _ = _create_user(db, "actor_list")
        target, _, _ = _create_user(db, "target_list")

        grant_role(db, actor.id, target.id, "moderator")
        grant_role(db, actor.id, target.id, "expert_reviewer")
        revoke_role(db, actor.id, target.id, "moderator")

        roles = list_roles(db, target.id)
        assert roles == ["expert_reviewer"]
    finally:
        db.close()

"""Tests for A2: grant_admin CLI with token guard and role_service detail whitelist."""

import uuid

import pytest

from app.core.database import Base, SessionLocal, engine
from app.models.admin_role import AdminAuditLog
from app.repositories.user_repository import UserRepository
from app.services.role_service import validate_audit_detail
from scripts.grant_admin import main as cli_main

Base.metadata.create_all(bind=engine)


def _create_user(db, prefix: str):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    user = UserRepository.create_user(
        db=db,
        email=email,
        hashed_password="hashed_pw_placeholder",
        full_name="CLI Test User",
        is_verified=True,
    )
    db.commit()
    return user, email


def test_cli_missing_or_wrong_token_exits_2_no_db_write(monkeypatch):
    db = SessionLocal()
    try:
        user, email = _create_user(db, "cli_badtok")
        user_id = user.id
    finally:
        db.close()

    monkeypatch.delenv("ADMIN_CLI_TOKEN", raising=False)
    code_missing = cli_main(["--token", "secret123", "grant", email, "ops_admin"])
    assert code_missing == 2

    monkeypatch.setenv("ADMIN_CLI_TOKEN", "expected_secret")
    code_wrong = cli_main(["--token", "wrong_secret", "grant", email, "ops_admin"])
    assert code_wrong == 2

    db = SessionLocal()
    try:
        logs = db.query(AdminAuditLog).filter(AdminAuditLog.target_user_id == user_id).all()
        assert logs == []
    finally:
        db.close()


def test_cli_invalid_role_exits_2_no_db_write(monkeypatch):
    db = SessionLocal()
    try:
        user, email = _create_user(db, "cli_badrole")
        user_id = user.id
    finally:
        db.close()

    monkeypatch.setenv("ADMIN_CLI_TOKEN", "valid_tok")
    code = cli_main(["--token", "valid_tok", "grant", email, "not_a_role"])
    assert code == 2

    db = SessionLocal()
    try:
        logs = db.query(AdminAuditLog).filter(AdminAuditLog.target_user_id == user_id).all()
        assert logs == []
    finally:
        db.close()


def test_cli_nonexistent_email_exits_3(monkeypatch):
    monkeypatch.setenv("ADMIN_CLI_TOKEN", "valid_tok")
    code = cli_main(["--token", "valid_tok", "grant", "nobody_here@example.com", "ops_admin"])
    assert code == 3


def test_cli_grant_list_revoke_and_audit_log(monkeypatch, capsys):
    db = SessionLocal()
    try:
        user, email = _create_user(db, "cli_flow")
        user_id = user.id
    finally:
        db.close()

    monkeypatch.setenv("ADMIN_CLI_TOKEN", "valid_tok")

    assert cli_main(["--token", "valid_tok", "grant", email, "ops_admin"]) == 0
    out_grant = capsys.readouterr().out
    assert "valid_tok" not in out_grant

    assert cli_main(["--token", "valid_tok", "list", email]) == 0
    out_list1 = capsys.readouterr().out
    assert "ops_admin" in out_list1
    assert email not in out_list1

    assert cli_main(["--token", "valid_tok", "revoke", email, "ops_admin"]) == 0
    capsys.readouterr()

    assert cli_main(["--token", "valid_tok", "list", email]) == 0
    out_list2 = capsys.readouterr().out
    assert "ops_admin" not in out_list2

    db = SessionLocal()
    try:
        logs = (
            db.query(AdminAuditLog)
            .filter(AdminAuditLog.target_user_id == user_id)
            .order_by(AdminAuditLog.created_at.asc())
            .all()
        )
        assert len(logs) == 2
        assert [l.action for l in logs] == ["grant_role", "revoke_role"]
        assert all(l.actor_user_id is None for l in logs)
    finally:
        db.close()


def test_role_service_detail_whitelist_rejects_unknown_keys():
    with pytest.raises(ValueError):
        validate_audit_detail({"source": "cli", "role": "ops_admin", "email": "leak@example.com"})
    valid = validate_audit_detail({"source": "cli", "role": "ops_admin"})
    assert valid == {"source": "cli", "role": "ops_admin"}

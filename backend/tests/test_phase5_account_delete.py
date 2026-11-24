"""Tests for DELETE /api/v1/auth/account and GET /api/v1/me/export (Tier 2 Batch 5)."""

import pytest
from fastapi.testclient import TestClient

from app.core.database import SessionLocal
from app.main import app
from app.models.system import AIGatewayAudit
from app.models.user import IdentityVault, User
from app.models.wellness import JournalEntry


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture
def db_session():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _register_and_login(client, email: str, password: str = "StrongPass123!"):
    r = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "full_name": "Test User"},
    )
    assert r.status_code in (200, 201, 409), r.text
    login = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
        headers={"X-Client-Type": "mobile"},
    )
    assert login.status_code == 200, login.text
    body = login.json()
    return body.get("access_token") or body["data"]["access_token"]


def _me_id(client, token: str) -> str:
    r = client.get("/api/v1/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 200, r.text
    body = r.json()
    return body.get("id") or body["data"]["id"]


def _csrf_headers(client, token: str) -> dict:
    csrf = client.cookies.get("csrf_token") or "test-csrf"
    return {"Authorization": f"Bearer {token}", "X-CSRF-Token": csrf}


def test_delete_account_removes_identity_and_content(client, db_session):
    token = _register_and_login(client, "del1@example.com")
    uid = _me_id(client, token)

    db_session.add(JournalEntry(user_id=uid, title="t", content="enc_secret_journal", mood_score=3))
    db_session.commit()

    resp = client.request(
        "DELETE",
        "/api/v1/auth/account",
        json={"confirm": "XÓA TÀI KHOẢN"},
        headers=_csrf_headers(client, token),
    )
    assert resp.status_code == 204
    db_session.expire_all()
    assert db_session.query(User).filter(User.id == uid).first() is None
    assert db_session.query(IdentityVault).filter(IdentityVault.user_id == uid).first() is None
    assert db_session.query(JournalEntry).filter(JournalEntry.user_id == uid).first() is None


def test_delete_account_keeps_audit_without_content(client, db_session):
    token = _register_and_login(client, "del2@example.com")
    uid = _me_id(client, token)
    db_session.add(
        AIGatewayAudit(
            request_id=f"req_{uid}",
            user_id_hash=f"hash_{uid}",
            task_type="companion",
            provider="gemini",
            status="ok",
        )
    )
    db_session.commit()

    resp = client.request(
        "DELETE",
        "/api/v1/auth/account",
        json={"confirm": "XÓA TÀI KHOẢN"},
        headers=_csrf_headers(client, token),
    )
    assert resp.status_code == 204
    audit = db_session.query(AIGatewayAudit).filter(AIGatewayAudit.user_id_hash == f"hash_{uid}").first()
    assert audit is not None


def test_delete_account_requires_auth_and_csrf_for_web(client):
    r1 = client.request("DELETE", "/api/v1/auth/account", json={"confirm": "XÓA TÀI KHOẢN"})
    assert r1.status_code == 401

    token = _register_and_login(client, "del3@example.com")
    r2 = client.request(
        "DELETE",
        "/api/v1/auth/account",
        json={"confirm": "XÓA TÀI KHOẢN"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert r2.status_code == 403


def test_delete_account_returns_204_and_other_user_unaffected(client, db_session):
    t1 = _register_and_login(client, "del4a@example.com")
    t2 = _register_and_login(client, "del4b@example.com")
    uid2 = _me_id(client, t2)

    resp = client.request(
        "DELETE",
        "/api/v1/auth/account",
        json={"confirm": "XÓA TÀI KHOẢN"},
        headers=_csrf_headers(client, t1),
    )
    assert resp.status_code == 204
    other = db_session.query(User).filter(User.id == uid2).first()
    assert other is not None


def test_delete_account_rejects_wrong_confirmation(client, db_session):
    token = _register_and_login(client, "del5@example.com")
    uid = _me_id(client, token)
    resp = client.request(
        "DELETE",
        "/api/v1/auth/account",
        json={"confirm": "WRONG"},
        headers=_csrf_headers(client, token),
    )
    assert resp.status_code == 422
    assert db_session.query(User).filter(User.id == uid).first() is not None


def test_delete_account_rollback_on_mid_transaction_error(client, db_session, monkeypatch):
    from sqlalchemy.orm import Session

    token = _register_and_login(client, "del_rollback@example.com")
    uid = _me_id(client, token)
    db_session.add(JournalEntry(user_id=uid, title="t", content="keep_me", mood_score=3))
    db_session.commit()

    def _boom(self):
        raise RuntimeError("simulated commit failure")

    monkeypatch.setattr(Session, "commit", _boom)
    with pytest.raises(RuntimeError, match="simulated commit failure"):
        client.request(
            "DELETE",
            "/api/v1/auth/account",
            json={"confirm": "XÓA TÀI KHOẢN"},
            headers=_csrf_headers(client, token),
        )
    monkeypatch.undo()
    db_session.expire_all()
    assert db_session.query(User).filter(User.id == uid).first() is not None
    assert db_session.query(IdentityVault).filter(IdentityVault.user_id == uid).first() is not None
    assert db_session.query(JournalEntry).filter(JournalEntry.user_id == uid).first() is not None

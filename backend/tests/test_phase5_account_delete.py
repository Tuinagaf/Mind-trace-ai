"""Tests for DELETE /api/v1/auth/account and GET /api/v1/me/export (Tier 2 Batch 5)."""

from app.models.ai_audit import AiGatewayAudit
from app.models.companion import CompanionMessage, CompanionSession
from app.models.identity import IdentityVault
from app.models.journal import JournalEntry
from app.models.user import User


def _register_and_login(client, email: str, password: str = "StrongPass123!"):
    r = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "full_name": "Test User"},
    )
    assert r.status_code in (200, 201), r.text
    login = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
        headers={"X-Client-Type": "mobile"},
    )
    assert login.status_code == 200, login.text
    return login.json()["access_token"]


def test_delete_account_removes_identity_and_content(client, db_session):
    token = _register_and_login(client, "del1@example.com")
    user = db_session.query(User).filter(User.email == "del1@example.com").first()
    assert user is not None

    db_session.add(JournalEntry(user_id=user.id, content_enc="enc_secret_journal"))
    sess = CompanionSession(user_id=user.id, title="test")
    db_session.add(sess)
    db_session.flush()
    db_session.add(CompanionMessage(session_id=sess.id, role="user", content="hi"))
    db_session.commit()

    resp = client.request(
        "DELETE",
        "/api/v1/auth/account",
        json={"confirm": "XÓA TÀI KHOẢN"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 204
    db_session.expire_all()
    assert db_session.query(User).filter(User.id == user.id).first() is None
    assert db_session.query(IdentityVault).filter(IdentityVault.user_id == user.id).first() is None
    assert db_session.query(JournalEntry).filter(JournalEntry.user_id == user.id).first() is None


def test_delete_account_keeps_audit_without_content(client, db_session):
    token = _register_and_login(client, "del2@example.com")
    user = db_session.query(User).filter(User.email == "del2@example.com").first()
    db_session.add(
        AiGatewayAudit(
            user_id_hash=f"hash_{user.id}",
            feature="companion",
            provider="gemini",
            model="gemini-2.0-flash",
            status="ok",
        )
    )
    db_session.commit()

    resp = client.request(
        "DELETE",
        "/api/v1/auth/account",
        json={"confirm": "XÓA TÀI KHOẢN"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 204
    audit = db_session.query(AiGatewayAudit).filter(AiGatewayAudit.user_id_hash == f"hash_{user.id}").first()
    assert audit is not None


def test_delete_account_requires_auth_and_csrf_for_web(client):
    r1 = client.request("DELETE", "/api/v1/auth/account", json={"confirm": "XÓA TÀI KHOẢN"})
    assert r1.status_code == 401

    _register_and_login(client, "del3@example.com")
    client.post("/api/v1/auth/login", json={"email": "del3@example.com", "password": "StrongPass123!"})
    r2 = client.request("DELETE", "/api/v1/auth/account", json={"confirm": "XÓA TÀI KHOẢN"})
    assert r2.status_code == 403


def test_delete_account_returns_204_and_other_user_unaffected(client, db_session):
    t1 = _register_and_login(client, "del4a@example.com")
    _register_and_login(client, "del4b@example.com")

    resp = client.request(
        "DELETE",
        "/api/v1/auth/account",
        json={"confirm": "XÓA TÀI KHOẢN"},
        headers={"Authorization": f"Bearer {t1}"},
    )
    assert resp.status_code == 204
    other = db_session.query(User).filter(User.email == "del4b@example.com").first()
    assert other is not None


def test_delete_account_rejects_wrong_confirmation(client, db_session):
    token = _register_and_login(client, "del5@example.com")
    resp = client.request(
        "DELETE",
        "/api/v1/auth/account",
        json={"confirm": "WRONG"},
        headers={"Authorization": f"Bearer {token}"},
    )
    assert resp.status_code == 422
    assert db_session.query(User).filter(User.email == "del5@example.com").first() is not None

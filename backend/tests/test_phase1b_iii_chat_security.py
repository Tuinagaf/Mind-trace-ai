import logging
import uuid
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.core.deps import get_db
from app.core.encryption import compute_blind_index, decrypt_field, encrypt_field
from app.core.exceptions import ErrorCode
from app.core.security import create_access_token, get_password_hash
from app.main import app
from app.models.models import Conversation, IdentityVault, Message, User


@pytest.fixture()
def chat_client():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    db = TestingSessionLocal()

    def _make_user(uid: str, email: str):
        u = User(
            id=uid,
            email_blind_index=compute_blind_index(email),
            hashed_password=get_password_hash("ChatPass@2026"),
            role="USER",
            is_active=True,
            is_verified=True,
        )
        db.add(u)
        db.flush()
        db.add(
            IdentityVault(
                user_id=u.id,
                full_name_encrypted=encrypt_field(uid),
                email_encrypted=encrypt_field(email),
            )
        )
        return u

    _make_user("chat-user-a", "chata@example.com")
    _make_user("chat-user-b", "chatb@example.com")
    db.commit()

    client = TestClient(app, raise_server_exceptions=False)
    client.cookies.set("csrf_token", "test-csrf")
    client.headers.update({"X-CSRF-Token": "test-csrf"})
    tok_a = create_access_token("chat-user-a")
    tok_b = create_access_token("chat-user-b")
    yield client, db, tok_a, tok_b

    db.close()
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


def test_two_users_do_not_share_conversation(chat_client):
    client, db, tok_a, tok_b = chat_client

    r_a = client.post(
        "/api/v1/ai/chat",
        headers={"Authorization": f"Bearer {tok_a}", "Idempotency-Key": "chat-sec-a-1"},
        json={"message": "Tin nhắn riêng của A"},
    )
    r_b = client.post(
        "/api/v1/ai/chat",
        headers={"Authorization": f"Bearer {tok_b}", "Idempotency-Key": "chat-sec-b-1"},
        json={"message": "Tin nhắn riêng của B"},
    )
    assert r_a.status_code == 200
    assert r_b.status_code == 200

    cid_a = r_a.json()["data"]["conversation_id"]
    cid_b = r_b.json()["data"]["conversation_id"]
    assert cid_a != "conv_active"
    assert cid_b != "conv_active"
    assert cid_a != cid_b
    uuid.UUID(cid_a)
    uuid.UUID(cid_b)

    msgs_a = [decrypt_field(m.content) for m in db.query(Message).filter(Message.conversation_id == cid_a).all()]
    msgs_b = [decrypt_field(m.content) for m in db.query(Message).filter(Message.conversation_id == cid_b).all()]
    assert "Tin nhắn riêng của A" in msgs_a
    assert "Tin nhắn riêng của B" not in msgs_a
    assert "Tin nhắn riêng của B" in msgs_b
    assert "Tin nhắn riêng của A" not in msgs_b


def test_foreign_conversation_id_returns_404(chat_client):
    client, db, tok_a, tok_b = chat_client

    r_a = client.post(
        "/api/v1/ai/chat",
        headers={"Authorization": f"Bearer {tok_a}", "Idempotency-Key": "chat-sec-foreign-a"},
        json={"message": "Hội thoại của A"},
    )
    cid_a = r_a.json()["data"]["conversation_id"]
    count_before = db.query(Message).count()

    r_b = client.post(
        "/api/v1/ai/chat",
        headers={"Authorization": f"Bearer {tok_b}", "Idempotency-Key": "chat-sec-foreign-b"},
        json={"message": "B cố xen vào", "conversation_id": cid_a},
    )
    assert r_b.status_code == 404
    assert r_b.json()["error"]["code"] == ErrorCode.RESOURCE_NOT_FOUND
    assert db.query(Message).count() == count_before


def test_chat_requires_auth(chat_client):
    client, db, _tok_a, _tok_b = chat_client
    conv_before = db.query(Conversation).count()
    msg_before = db.query(Message).count()
    res = client.post("/api/v1/ai/chat", json={"message": "Không có token"})
    assert res.status_code == 401
    assert res.json()["error"]["code"] == ErrorCode.AUTH_UNAUTHORIZED
    assert db.query(Conversation).count() == conv_before
    assert db.query(Message).count() == msg_before


def test_db_error_not_silent(chat_client, monkeypatch, caplog):
    from sqlalchemy.orm import Session
    client, _db, tok_a, _tok_b = chat_client
    secret_content = "NOI_DUNG_BI_MAT_KHONG_DUOC_LOG"

    def broken_commit(*args, **kwargs):
        raise RuntimeError("Simulated DB failure")

    monkeypatch.setattr(Session, "commit", broken_commit)

    with caplog.at_level(logging.ERROR):
        res = client.post(
            "/api/v1/ai/chat",
            headers={
                "Authorization": f"Bearer {tok_a}",
                "X-Request-ID": "req-chat-500-test",
                "Idempotency-Key": "chat-sec-500-key",
            },
            json={"message": secret_content},
        )

    assert res.status_code == 500
    body = res.json()
    assert body["success"] is False
    assert body["error"]["code"] == ErrorCode.INTERNAL_ERROR
    assert body["error"]["request_id"] in caplog.text
    assert secret_content not in caplog.text

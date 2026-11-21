"""Tests for at-rest field encryption of messages.content (Phase 1B-vi)."""

import logging
import uuid

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
import pytest

from app.core.database import Base
from app.core.deps import get_db
from app.core.encryption import compute_blind_index, decrypt_field, encrypt_field
from app.core.security import create_access_token, get_password_hash
from app.main import app
from app.models.models import IdentityVault, Message, User

CANARY = "CANARY-MSG-7731"


@pytest.fixture()
def msg_enc_client():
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
    user = User(
        id="msg-enc-user-1",
        email_blind_index=compute_blind_index("msgenc1@example.com"),
        hashed_password=get_password_hash("MsgEnc@2026"),
        role="USER",
        is_active=True,
        is_verified=True,
    )
    db.add(user)
    db.add(
        IdentityVault(
            user_id=user.id,
            full_name_encrypted=encrypt_field("Msg Enc User"),
            email_encrypted=encrypt_field("msgenc1@example.com"),
        )
    )
    db.commit()

    token = create_access_token(user.id)
    client = TestClient(app)
    client.cookies.set("csrf_token", "test-csrf")
    client.headers.update({"X-CSRF-Token": "test-csrf"})
    yield client, token, db, user

    db.close()
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


def test_message_content_encrypted_at_rest(msg_enc_client):
    client, token, db, _user = msg_enc_client
    res = client.post(
        "/api/v1/ai/chat",
        headers={"Authorization": f"Bearer {token}", "Idempotency-Key": str(uuid.uuid4())},
        json={"message": f"Tin nhắn kiểm thử {CANARY}"},
    )
    assert res.status_code == 200
    conv_id = res.json()["data"]["conversation_id"]

    rows = db.execute(
        text("SELECT sender_type, content FROM messages WHERE conversation_id = :cid"),
        {"cid": conv_id},
    ).fetchall()
    assert len(rows) == 2
    for _sender, raw_content in rows:
        assert raw_content.startswith("enc:v1:")
        assert CANARY not in raw_content


def test_message_roundtrip_replay(msg_enc_client):
    client, token, _db, _user = msg_enc_client
    headers = {"Authorization": f"Bearer {token}", "Idempotency-Key": str(uuid.uuid4())}
    payload = {"message": f"Nội dung gốc {CANARY}"}

    res1 = client.post("/api/v1/ai/chat", headers=headers, json=payload)
    assert res1.status_code == 200
    res2 = client.post("/api/v1/ai/chat", headers=headers, json=payload)
    assert res2.status_code == 200

    reply1 = res1.json()["data"]["reply"]
    reply2 = res2.json()["data"]["reply"]
    assert reply1 == reply2
    assert not reply2.startswith("enc:v1:")


def test_message_roundtrip_history(msg_enc_client):
    client, token, db, _user = msg_enc_client
    original_msg = f"Lịch sử trò chuyện {CANARY}"
    res = client.post(
        "/api/v1/ai/chat",
        headers={"Authorization": f"Bearer {token}", "Idempotency-Key": str(uuid.uuid4())},
        json={"message": original_msg},
    )
    assert res.status_code == 200
    conv_id = res.json()["data"]["conversation_id"]
    expected_reply = res.json()["data"]["reply"]

    msgs = (
        db.query(Message)
        .filter(Message.conversation_id == conv_id)
        .order_by(Message.created_at.asc(), Message.id.asc())
        .all()
    )
    assert len(msgs) == 2
    assert decrypt_field(msgs[0].content) == original_msg
    assert decrypt_field(msgs[1].content) == expected_reply


def test_logs_do_not_contain_message_content(msg_enc_client, caplog):
    client, token, _db, _user = msg_enc_client
    with caplog.at_level(logging.DEBUG):
        res = client.post(
            "/api/v1/ai/chat",
            headers={"Authorization": f"Bearer {token}", "Idempotency-Key": str(uuid.uuid4())},
            json={"message": f"Kiểm tra log {CANARY}"},
        )
    assert res.status_code == 200
    assert CANARY not in caplog.text

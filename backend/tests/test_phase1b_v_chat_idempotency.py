"""Tests cho Idempotency-Key trên POST /api/v1/ai/chat (Phase 1B-v)."""

from concurrent.futures import ThreadPoolExecutor
import json
import threading
import uuid

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
import pytest

from app.core.database import Base
from app.core.deps import get_db
from app.core.encryption import compute_blind_index, encrypt_field
from app.core.exceptions import ErrorCode
from app.core.security import create_access_token, get_password_hash
from app.main import app
from app.models.models import Conversation, IdempotencyKey, IdentityVault, Message, User


@pytest.fixture()
def chat_idemp_client():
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
        id="chat-idemp-user-1",
        email_blind_index=compute_blind_index("chatidemp1@example.com"),
        hashed_password=get_password_hash("ChatIdemp@2026"),
        role="USER",
        is_active=True,
        is_verified=True,
    )
    db.add(user)
    db.add(
        IdentityVault(
            user_id=user.id,
            full_name_encrypted=encrypt_field("Chat Idemp User"),
            email_encrypted=encrypt_field("chatidemp1@example.com"),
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


def test_chat_missing_idempotency_key_returns_400(chat_idemp_client):
    client, token, db, _user = chat_idemp_client
    conv_before = db.query(Conversation).count()
    msg_before = db.query(Message).count()

    res = client.post(
        "/api/v1/ai/chat",
        headers={"Authorization": f"Bearer {token}"},
        json={"message": "Hôm nay mình hơi mệt"},
    )
    assert res.status_code == 400
    assert res.json()["error"]["code"] == ErrorCode.BAD_REQUEST
    assert db.query(Conversation).count() == conv_before
    assert db.query(Message).count() == msg_before


def test_chat_same_key_same_body_returns_cached_and_single_pair(chat_idemp_client):
    client, token, db, _user = chat_idemp_client
    key = str(uuid.uuid4())
    payload = {"message": "Hôm nay mình thấy lo âu"}
    headers = {"Authorization": f"Bearer {token}", "Idempotency-Key": key}

    res1 = client.post("/api/v1/ai/chat", headers=headers, json=payload)
    assert res1.status_code == 200
    res2 = client.post("/api/v1/ai/chat", headers=headers, json=payload)
    assert res2.status_code == 200
    assert res2.json()["data"] == res1.json()["data"]
    assert db.query(Conversation).count() == 1
    assert db.query(Message).count() == 2


def test_chat_same_key_different_body_returns_409(chat_idemp_client):
    client, token, db, _user = chat_idemp_client
    key = str(uuid.uuid4())
    headers = {"Authorization": f"Bearer {token}", "Idempotency-Key": key}

    res1 = client.post(
        "/api/v1/ai/chat",
        headers=headers,
        json={"message": "Tin nhắn thứ nhất"},
    )
    assert res1.status_code == 200

    res2 = client.post(
        "/api/v1/ai/chat",
        headers=headers,
        json={"message": "Tin nhắn thứ hai khác nội dung"},
    )
    assert res2.status_code == 409
    assert res2.json()["error"]["code"] == ErrorCode.IDEMPOTENCY_CONFLICT
    assert db.query(Message).count() == 2


def test_chat_retry_after_lost_response_does_not_create_duplicate_pair(chat_idemp_client):
    client, token, db, _user = chat_idemp_client
    key = str(uuid.uuid4())
    payload = {"message": "Mình bị mất kết nối sau khi server đã lưu"}
    headers = {"Authorization": f"Bearer {token}", "Idempotency-Key": key}

    # Lần 1: server commit thành công (giả lập client không nhận được response nên retry y hệt)
    first_res = client.post("/api/v1/ai/chat", headers=headers, json=payload)
    assert first_res.status_code == 200
    assert db.query(Message).count() == 2

    # Lần 2: client retry với cùng key và cùng body (conversation_id vẫn là null)
    retry_res = client.post("/api/v1/ai/chat", headers=headers, json=payload)
    assert retry_res.status_code == 200
    assert retry_res.json()["data"]["conversation_id"] == first_res.json()["data"]["conversation_id"]
    assert retry_res.json()["data"]["reply"] == first_res.json()["data"]["reply"]
    assert db.query(Conversation).count() == 1
    assert db.query(Message).count() == 2

    idemp_row = db.query(IdempotencyKey).filter(IdempotencyKey.key == key).first()
    assert idemp_row is not None
    assert idemp_row.route == "ai.chat"
    assert payload["message"] not in idemp_row.response_json
    assert first_res.json()["data"]["reply"] not in idemp_row.response_json
    stored_meta = json.loads(idemp_row.response_json)
    assert set(stored_meta.keys()) == {"conversation_id", "message_id", "status_code"}


def test_concurrent_chat_same_idempotency_key_creates_single_pair_no_500(tmp_path, monkeypatch):
    import app.api.v1.ai as ai_module

    db_file = tmp_path / "concurrent_chat_idemp.db"
    engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False, "timeout": 30},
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
    try:
        setup_db = TestingSessionLocal()
        user = User(
            id="chat-concurrent-user",
            email_blind_index=compute_blind_index("chatconcurrent@example.com"),
            hashed_password=get_password_hash("Concurrent@2026"),
            role="USER",
            is_active=True,
            is_verified=True,
        )
        setup_db.add(user)
        setup_db.add(
            IdentityVault(
                user_id=user.id,
                full_name_encrypted=encrypt_field("Chat Concurrent User"),
                email_encrypted=encrypt_field("chatconcurrent@example.com"),
            )
        )
        setup_db.commit()
        setup_db.close()

        token = create_access_token("chat-concurrent-user")
        key = str(uuid.uuid4())
        payload = {"message": "Gửi đồng thời hai request cùng key"}
        headers = {"Authorization": f"Bearer {token}", "Idempotency-Key": key}

        orig_get_key = ai_module.get_active_idempotency_key
        barrier = threading.Barrier(2, timeout=5)
        lock = threading.Lock()
        initial_calls = 0

        def synced_get_key(db, user_id, route, k, now_naive=None):
            nonlocal initial_calls
            res = orig_get_key(db, user_id, route, k, now_naive=now_naive)
            with lock:
                initial_calls += 1
                should_wait = initial_calls <= 2
            if should_wait:
                barrier.wait()
            return res

        monkeypatch.setattr(ai_module, "get_active_idempotency_key", synced_get_key)

        def send_request():
            with TestClient(app) as c:
                c.cookies.set("csrf_token", "test-csrf")
                c.headers.update({"X-CSRF-Token": "test-csrf"})
                return c.post("/api/v1/ai/chat", headers=headers, json=payload)

        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(send_request)
            f2 = pool.submit(send_request)
            r1 = f1.result(timeout=10)
            r2 = f2.result(timeout=10)

        assert r1.status_code == 200
        assert r2.status_code == 200
        assert r1.json()["data"] == r2.json()["data"]

        verify_db = TestingSessionLocal()
        try:
            assert verify_db.query(Conversation).count() == 1
            msgs = verify_db.query(Message).all()
            assert len(msgs) == 2
            assert sorted(m.sender_type for m in msgs) == ["companion", "user"]
            assert verify_db.query(IdempotencyKey).count() == 1
        finally:
            verify_db.close()
    finally:
        app.dependency_overrides.clear()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()

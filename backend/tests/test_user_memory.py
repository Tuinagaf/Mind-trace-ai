"""Tests for /api/v1/chat/memory (user-controlled encrypted memory, limit 100, session SET NULL)."""

import uuid

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.core.security import create_access_token
from app.main import app
from app.repositories.user_repository import UserRepository

Base.metadata.create_all(bind=engine)
client = TestClient(app)


def _make_user(prefix: str):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    db = SessionLocal()
    try:
        user = UserRepository.create_user(
            db=db,
            email=email,
            hashed_password="hashed_pw_placeholder",
            full_name=f"Name {prefix}",
            is_verified=True,
        )
        db.commit()
        uid = user.id
    finally:
        db.close()
    token = create_access_token(uid)
    return uid, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def test_user_memory_401_isolation_404_crud_and_db_encryption():
    from app.models.companion import UserMemory

    # Unauthenticated -> 401
    assert client.get("/api/v1/chat/memory").status_code == 401
    assert client.post("/api/v1/chat/memory", json={"content": "Ghi nhớ"}).status_code == 401

    uid1, h1 = _make_user("um_u1")
    _, h2 = _make_user("um_u2")

    # Validation 422: blank and > 500 chars
    assert client.post("/api/v1/chat/memory", headers=h1, json={"content": "   "}).status_code == 422
    assert client.post("/api/v1/chat/memory", headers=h1, json={"content": "a" * 501}).status_code == 422

    # Create -> 201
    secret_text = "Mình thường khó ngủ khi làm việc muộn sau 23h. SECRET_MEM_PLAIN_42"
    r_create = client.post("/api/v1/chat/memory", headers=h1, json={"content": secret_text})
    assert r_create.status_code == 201
    item = r_create.json()["data"]
    mem_id = item["id"]
    assert item["content"] == secret_text

    # DB must NOT store plaintext
    db = SessionLocal()
    try:
        raw_row = db.query(UserMemory).filter(UserMemory.id == mem_id).first()
        assert raw_row is not None
        assert raw_row.content != secret_text
        assert "SECRET_MEM_PLAIN_42" not in raw_row.content
    finally:
        db.close()

    # List -> decrypted for owner, empty for other user
    r_list1 = client.get("/api/v1/chat/memory", headers=h1)
    assert r_list1.status_code == 200
    assert r_list1.json()["data"]["total"] == 1
    assert r_list1.json()["data"]["items"][0]["content"] == secret_text

    r_list2 = client.get("/api/v1/chat/memory", headers=h2)
    assert r_list2.status_code == 200
    assert r_list2.json()["data"]["items"] == []

    # Other user cannot PATCH or DELETE -> 404
    assert client.patch(f"/api/v1/chat/memory/{mem_id}", headers=h2, json={"content": "Hack"}).status_code == 404
    assert client.delete(f"/api/v1/chat/memory/{mem_id}", headers=h2).status_code == 404

    # Owner PATCH -> 200
    updated_text = "Mình ưu tiên đi ngủ trước 22h30 mỗi ngày."
    r_patch = client.patch(f"/api/v1/chat/memory/{mem_id}", headers=h1, json={"content": updated_text})
    assert r_patch.status_code == 200
    assert r_patch.json()["data"]["content"] == updated_text

    # Owner DELETE /{id} -> 204
    r_del = client.delete(f"/api/v1/chat/memory/{mem_id}", headers=h1)
    assert r_del.status_code == 204
    assert client.get("/api/v1/chat/memory", headers=h1).json()["data"]["total"] == 0


def test_user_memory_limit_100_and_delete_all_confirm():
    _, h1 = _make_user("um_lim")
    _, h2 = _make_user("um_lim_other")

    # Seed 1 item for user 2 so we verify user 1's DELETE ALL doesn't touch user 2
    assert client.post("/api/v1/chat/memory", headers=h2, json={"content": "Mục của user 2"}).status_code == 201

    for i in range(100):
        res = client.post("/api/v1/chat/memory", headers=h1, json={"content": f"Mục ghi nhớ số {i + 1}"})
        assert res.status_code == 201

    # 101st item -> 409
    r_101 = client.post("/api/v1/chat/memory", headers=h1, json={"content": "Mục vượt giới hạn 101"})
    assert r_101.status_code == 409
    assert r_101.json()["success"] is False

    # DELETE / without confirm or confirm=false -> 422
    assert client.delete("/api/v1/chat/memory", headers=h1).status_code == 422
    assert client.delete("/api/v1/chat/memory?confirm=false", headers=h1).status_code == 422

    # DELETE /?confirm=true -> 204, user 1 list empty, user 2 intact
    r_all = client.delete("/api/v1/chat/memory?confirm=true", headers=h1)
    assert r_all.status_code == 204
    assert client.get("/api/v1/chat/memory", headers=h1).json()["data"]["items"] == []
    assert client.get("/api/v1/chat/memory", headers=h2).json()["data"]["total"] == 1


def test_deleting_session_keeps_memory_with_null_source_and_prompt_helper():
    from app.services.user_memory_service import get_memory_for_prompt

    uid1, h1 = _make_user("um_sess1")
    uid2, h2 = _make_user("um_sess2")

    # Create a session and a memory linked to it
    r_sess = client.post("/api/v1/chat/sessions", headers=h1, json={"mode": "counsel"})
    assert r_sess.status_code == 201
    sid = r_sess.json()["data"]["id"]

    r_mem = client.post(
        "/api/v1/chat/memory",
        headers=h1,
        json={"content": "Ghi nhớ gắn với phiên", "source_session_id": sid},
    )
    assert r_mem.status_code == 201
    mem_id = r_mem.json()["data"]["id"]
    assert r_mem.json()["data"]["source_session_id"] == sid

    # Another memory for user 2
    assert client.post("/api/v1/chat/memory", headers=h2, json={"content": "Ghi nhớ riêng của user 2"}).status_code == 201

    # Delete session -> memory stays, source_session_id becomes None
    assert client.delete(f"/api/v1/chat/sessions/{sid}", headers=h1).status_code == 204
    items = client.get("/api/v1/chat/memory", headers=h1).json()["data"]["items"]
    assert len(items) == 1
    assert items[0]["id"] == mem_id
    assert items[0]["source_session_id"] is None
    assert items[0]["content"] == "Ghi nhớ gắn với phiên"

    # get_memory_for_prompt returns only the requested user's decrypted strings
    db = SessionLocal()
    try:
        m1 = get_memory_for_prompt(db, uid1, limit=10)
        m2 = get_memory_for_prompt(db, uid2, limit=10)
        assert m1 == ["Ghi nhớ gắn với phiên"]
        assert m2 == ["Ghi nhớ riêng của user 2"]
    finally:
        db.close()

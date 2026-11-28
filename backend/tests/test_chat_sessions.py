"""Tests for /api/v1/chat/sessions (open/closed lifecycle, no auto-delete, topics, hook)."""

import uuid

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.core.security import create_access_token
from app.main import app
from app.models.companion import Message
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


def test_topic_codes_catalog():
    from app.core.topics import TOPIC_CODES

    expected = {
        "sleep",
        "work",
        "study",
        "family",
        "romance",
        "finance",
        "physical_health",
        "loneliness",
    }
    assert expected.issubset(TOPIC_CODES)


def test_chat_sessions_auth_401_and_other_user_404():
    assert client.post("/api/v1/chat/sessions", json={"mode": "counsel"}).status_code == 401
    assert client.get("/api/v1/chat/sessions").status_code == 401

    _, h1 = _make_user("cs_owner")
    _, h2 = _make_user("cs_other")

    res_create = client.post("/api/v1/chat/sessions", headers=h1, json={"mode": "counsel"})
    assert res_create.status_code == 201
    sid = res_create.json()["data"]["id"]

    # Other user cannot read, rename, message, close, or delete -> 404
    assert client.get(f"/api/v1/chat/sessions/{sid}", headers=h2).status_code == 404
    assert client.patch(f"/api/v1/chat/sessions/{sid}", headers=h2, json={"title": "Hack"}).status_code == 404
    assert client.post(f"/api/v1/chat/sessions/{sid}/close", headers=h2).status_code == 404
    assert client.post(f"/api/v1/chat/sessions/{sid}/messages", headers=h2, json={"content": "Hi"}).status_code == 404
    assert client.delete(f"/api/v1/chat/sessions/{sid}", headers=h2).status_code == 404


def test_one_open_per_mode_auto_title_rename_422_and_closed_409():
    _, headers = _make_user("cs_flow")

    # Create first counsel session
    r1 = client.post("/api/v1/chat/sessions", headers=headers, json={"mode": "counsel"})
    assert r1.status_code == 201
    s1 = r1.json()["data"]
    assert s1["status"] == "open"
    assert s1["mode"] == "counsel"

    # First message auto-generates title (cleaned whitespace, max 60 chars)
    long_msg = "   Hôm   nay   tôi cảm thấy hơi căng thẳng vì công việc quá nhiều và khó ngủ vào ban đêm   "
    rm = client.post(
        f"/api/v1/chat/sessions/{s1['id']}/messages",
        headers=headers,
        json={"content": long_msg},
    )
    assert rm.status_code in (200, 201)
    auto_title = rm.json()["data"]["title"]
    assert 1 <= len(auto_title) <= 60
    assert "  " not in auto_title
    assert auto_title.startswith("Hôm nay tôi cảm thấy")

    # Rename title valid -> 200; > 60 chars -> 422; blank -> 422
    rp = client.patch(
        f"/api/v1/chat/sessions/{s1['id']}",
        headers=headers,
        json={"title": "Giấc ngủ và áp lực công việc"},
    )
    assert rp.status_code == 200
    assert rp.json()["data"]["title"] == "Giấc ngủ và áp lực công việc"

    assert (
        client.patch(
            f"/api/v1/chat/sessions/{s1['id']}",
            headers=headers,
            json={"title": "x" * 61},
        ).status_code
        == 422
    )
    assert (
        client.patch(
            f"/api/v1/chat/sessions/{s1['id']}",
            headers=headers,
            json={"title": "   "},
        ).status_code
        == 422
    )

    # Create second counsel session -> s1 becomes closed, s2 is open
    r2 = client.post("/api/v1/chat/sessions", headers=headers, json={"mode": "counsel"})
    assert r2.status_code == 201
    s2 = r2.json()["data"]
    assert s2["status"] == "open"

    # Verify s1 is now closed and still readable with decrypted messages (never auto-deleted)
    g1 = client.get(f"/api/v1/chat/sessions/{s1['id']}", headers=headers)
    assert g1.status_code == 200
    d1 = g1.json()["data"]
    assert d1["status"] == "closed"
    assert d1["closed_at"] is not None
    assert len(d1["messages"]) >= 2
    assert any("Hôm" in m["content"] for m in d1["messages"])

    # Sending message to closed session -> 409
    r_closed_msg = client.post(
        f"/api/v1/chat/sessions/{s1['id']}/messages",
        headers=headers,
        json={"content": "Gửi tiếp vào phiên đã đóng"},
    )
    assert r_closed_msg.status_code == 409

    # Creating a screening session does NOT close counsel s2
    r_scr = client.post("/api/v1/chat/sessions", headers=headers, json={"mode": "screening"})
    assert r_scr.status_code == 201
    g2 = client.get(f"/api/v1/chat/sessions/{s2['id']}", headers=headers)
    assert g2.json()["data"]["status"] == "open"


def test_close_hook_called_once_409_on_second_close_pagination_and_delete(monkeypatch):
    from app.services import chat_session_service

    called = []
    monkeypatch.setattr(chat_session_service, "enqueue_session_analysis", lambda sid: called.append(sid))

    _, headers = _make_user("cs_hook")
    r1 = client.post("/api/v1/chat/sessions", headers=headers, json={"mode": "counsel"})
    assert r1.status_code == 201
    sid1 = r1.json()["data"]["id"]

    # Send a message so messages exist
    assert (
        client.post(
            f"/api/v1/chat/sessions/{sid1}/messages",
            headers=headers,
            json={"content": "Tin nhắn thử nghiệm"},
        ).status_code
        in (200, 201)
    )

    # First close -> 200, hook called once
    rc1 = client.post(f"/api/v1/chat/sessions/{sid1}/close", headers=headers)
    assert rc1.status_code == 200
    assert rc1.json()["data"]["status"] == "closed"
    assert called == [sid1]

    # Second close -> 409, hook NOT called again
    rc2 = client.post(f"/api/v1/chat/sessions/{sid1}/close", headers=headers)
    assert rc2.status_code == 409
    assert called == [sid1]

    # Create 2 more sessions; old session sid1 is NEVER auto-deleted
    sid2 = client.post("/api/v1/chat/sessions", headers=headers, json={"mode": "counsel"}).json()["data"]["id"]
    sid3 = client.post("/api/v1/chat/sessions", headers=headers, json={"mode": "counsel"}).json()["data"]["id"]
    assert client.get(f"/api/v1/chat/sessions/{sid1}", headers=headers).status_code == 200

    # Pagination: total=3, limit=2 -> 2 items, offset=2 -> 1 item
    p1 = client.get("/api/v1/chat/sessions?limit=2&offset=0", headers=headers)
    assert p1.status_code == 200
    assert p1.json()["data"]["total"] == 3
    assert len(p1.json()["data"]["items"]) == 2
    p2 = client.get("/api/v1/chat/sessions?limit=2&offset=2", headers=headers)
    assert p2.status_code == 200
    assert len(p2.json()["data"]["items"]) == 1
    all_ids = [i["id"] for i in p1.json()["data"]["items"]] + [i["id"] for i in p2.json()["data"]["items"]]
    assert set(all_ids) == {sid1, sid2, sid3}

    # Delete sid1 -> 204 (or 200), sid1 and its messages removed from DB
    rd = client.delete(f"/api/v1/chat/sessions/{sid1}", headers=headers)
    assert rd.status_code in (200, 204)
    assert client.get(f"/api/v1/chat/sessions/{sid1}", headers=headers).status_code == 404

    db = SessionLocal()
    try:
        rem = db.query(Message).filter(Message.session_id == sid1).count()
        assert rem == 0
    finally:
        db.close()

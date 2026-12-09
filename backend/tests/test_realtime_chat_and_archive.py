"""Tests for realtime SSE chat hub and completed consultation archive visibility."""

from __future__ import annotations

import asyncio
import json
import uuid

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.core.security import create_access_token
from app.main import app
from app.models.professional import Appointment, Professional
from app.repositories.user_repository import UserRepository
from app.services.realtime_chat import RealtimeChatHub


def _make_user(prefix: str):
    Base.metadata.create_all(bind=engine)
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


def test_realtime_chat_hub_delivers_to_both_participants():
    async def _run():
        hub = RealtimeChatHub()
        sub_a = hub.subscribe("user-a")
        sub_b = hub.subscribe("user-b")
        try:
            delivered = hub.publish_to_users(
                ["user-a", "user-b"],
                "social_message",
                {"id": "m1", "sender_id": "user-a", "receiver_id": "user-b", "content": "Xin chào"},
            )
            assert delivered == 2

            frame_a = await asyncio.wait_for(sub_a[1].get(), timeout=1.0)
            frame_b = await asyncio.wait_for(sub_b[1].get(), timeout=1.0)
            assert "event: social_message\n" in frame_a
            assert "event: social_message\n" in frame_b
            data_line = [ln for ln in frame_b.splitlines() if ln.startswith("data: ")][0]
            parsed = json.loads(data_line[6:])
            assert parsed["id"] == "m1"
            assert parsed["content"] == "Xin chào"
        finally:
            hub.unsubscribe("user-a", sub_a)
            hub.unsubscribe("user-b", sub_b)

    asyncio.run(_run())


def test_realtime_stream_endpoint_requires_auth_and_emits_connected():
    client = TestClient(app)
    _, auth_headers = _make_user("rt_stream")

    unauth = client.get("/api/v1/realtime/chat/stream?once=true")
    assert unauth.status_code == 401

    res = client.get("/api/v1/realtime/chat/stream?once=true", headers=auth_headers)
    assert res.status_code == 200
    assert "text/event-stream" in res.headers.get("content-type", "")
    assert "event: connected" in res.text


def test_completed_consultation_room_exposes_decrypted_archive_and_blocks_new_messages():
    client = TestClient(app)
    client_uid, h_client = _make_user("rt_arc_client")
    pro_uid, h_pro = _make_user("rt_arc_pro")

    db = SessionLocal()
    try:
        pro = Professional(
            id=str(uuid.uuid4()),
            user_id=pro_uid,
            title="ThS. Tâm lý lâm sàng Archive",
            bio="Kinh nghiệm tham vấn",
            hourly_rate="500k",
            specializations_json='["Lo âu"]',
            is_verified=True,
        )
        db.add(pro)
        db.flush()

        apt = Appointment(
            id=str(uuid.uuid4()),
            user_id=client_uid,
            professional_id=pro.id,
            scheduled_time="2026-12-01 09:00",
            format="online",
            status="accepted",
        )
        db.add(apt)
        db.commit()
        apt_id = apt.id
    finally:
        db.close()

    # Send two messages while active
    r1 = client.post(
        f"/api/v1/consultation-chat/rooms/{apt_id}/messages",
        headers=h_client,
        json={"content": "Chào chuyên gia, em muốn trao đổi về giấc ngủ."},
    )
    assert r1.status_code == 201
    r2 = client.post(
        f"/api/v1/consultation-chat/rooms/{apt_id}/messages",
        headers=h_pro,
        json={"content": "Chào em, mình đã chuẩn bị bài tập thở 4-4-6 nhé."},
    )
    assert r2.status_code == 201

    # Transition appointment to completed
    db = SessionLocal()
    try:
        apt = db.query(Appointment).filter(Appointment.id == apt_id).first()
        apt.status = "completed"
        db.commit()
    finally:
        db.close()

    # Both client and professional can STILL read past messages (200)
    c_hist = client.get(f"/api/v1/consultation-chat/rooms/{apt_id}/messages", headers=h_client)
    assert c_hist.status_code == 200
    c_items = c_hist.json()["data"]
    assert len(c_items) == 2
    assert c_items[0]["content"] == "Chào chuyên gia, em muốn trao đổi về giấc ngủ."
    assert c_items[1]["content"] == "Chào em, mình đã chuẩn bị bài tập thở 4-4-6 nhé."

    p_hist = client.get(f"/api/v1/consultation-chat/rooms/{apt_id}/messages", headers=h_pro)
    assert p_hist.status_code == 200
    assert len(p_hist.json()["data"]) == 2

    # Sending new messages remains blocked (409 read-only)
    blocked = client.post(
        f"/api/v1/consultation-chat/rooms/{apt_id}/messages",
        headers=h_client,
        json={"content": "Tin nhắn mới sau khi hoàn tất"},
    )
    assert blocked.status_code == 409

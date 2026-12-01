"""TDD tests for 1-on-1 Consultation Chat API (/api/v1/consultation-chat/*).

Verifies:
- Auth (401) & strict participant isolation (404 for strangers)
- Encrypted at rest in expert_appointment_messages (no plaintext in DB)
- Both client and verified professional see room & exchange decrypted messages
- Zero raw PII (no email/phone exposed in rooms or messages)
- Stable pagination (limit/offset) on rooms and messages
"""

import uuid

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.core.security import create_access_token
from app.main import app
from app.models.professional import Appointment, ExpertAppointmentMessage, Professional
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
    return uid, email, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def test_consultation_chat_requires_auth():
    assert client.get("/api/v1/consultation-chat/rooms").status_code == 401
    assert client.get("/api/v1/consultation-chat/rooms/r1/messages").status_code == 401
    assert client.post("/api/v1/consultation-chat/rooms/r1/messages", json={"content": "hi"}).status_code == 401


def test_consultation_chat_rooms_encryption_isolation_and_pagination():
    client_uid, client_email, h_client = _make_user("cc_client")
    pro_uid, pro_email, h_pro = _make_user("cc_pro")
    _, _, h_stranger = _make_user("cc_stranger")

    db = SessionLocal()
    try:
        pro = Professional(
            id=str(uuid.uuid4()),
            user_id=pro_uid,
            title="ThS. Tâm lý lâm sàng",
            bio="Kinh nghiệm tham vấn cá nhân",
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
            scheduled_time="2099-05-01 09:00",
            format="online",
            status="accepted",
        )
        db.add(apt)
        db.commit()
        apt_id = apt.id
    finally:
        db.close()

    # 1. Client sends encrypted message -> 201
    secret_msg = "Xin chào chuyên gia, dạo này mình khó ngủ. SECRET_CHAT_99"
    r_send1 = client.post(
        f"/api/v1/consultation-chat/rooms/{apt_id}/messages",
        headers=h_client,
        json={"content": secret_msg},
    )
    assert r_send1.status_code == 201
    m1 = r_send1.json()["data"]
    assert m1["content"] == secret_msg
    assert m1["sender_role"] == "user"

    # Verify DB stores ciphertext, NOT plaintext
    db = SessionLocal()
    try:
        stored = db.query(ExpertAppointmentMessage).filter(ExpertAppointmentMessage.id == m1["id"]).first()
        assert stored is not None
        assert secret_msg not in stored.content
    finally:
        db.close()

    # 2. Professional replies -> 201
    reply_msg = "Chào bạn, mình sẽ cùng bạn xem lại lịch ngủ trong buổi hẹn nhé."
    r_send2 = client.post(
        f"/api/v1/consultation-chat/rooms/{apt_id}/messages",
        headers=h_pro,
        json={"content": reply_msg},
    )
    assert r_send2.status_code == 201
    assert r_send2.json()["data"]["sender_role"] == "professional"

    # 3. Both client and professional see the room in /rooms with zero raw PII
    r_rooms_client = client.get("/api/v1/consultation-chat/rooms?limit=10&offset=0", headers=h_client)
    assert r_rooms_client.status_code == 200
    c_rooms = r_rooms_client.json()["data"]
    assert len(c_rooms) == 1
    assert c_rooms[0]["room_id"] == apt_id
    assert c_rooms[0]["peer_role"] == "professional"
    assert c_rooms[0]["peer_display_name"] == "ThS. Tâm lý lâm sàng"
    assert c_rooms[0]["can_send"] is True
    assert c_rooms[0]["last_message"] == reply_msg
    assert c_rooms[0]["message_count"] == 2
    assert pro_email not in str(c_rooms)
    assert client_email not in str(c_rooms)

    r_rooms_pro = client.get("/api/v1/consultation-chat/rooms", headers=h_pro)
    assert r_rooms_pro.status_code == 200
    p_rooms = r_rooms_pro.json()["data"]
    assert len(p_rooms) == 1
    assert p_rooms[0]["peer_role"] == "user"
    assert p_rooms[0]["peer_display_name"] == "Người dùng"

    # 4. Paginated messages (limit=1, offset=0 then offset=1)
    r_p1 = client.get(f"/api/v1/consultation-chat/rooms/{apt_id}/messages?limit=1&offset=0", headers=h_client)
    r_p2 = client.get(f"/api/v1/consultation-chat/rooms/{apt_id}/messages?limit=1&offset=1", headers=h_client)
    assert r_p1.status_code == 200 and len(r_p1.json()["data"]) == 1
    assert r_p2.status_code == 200 and len(r_p2.json()["data"]) == 1
    assert r_p1.json()["data"][0]["content"] == secret_msg
    assert r_p2.json()["data"][0]["content"] == reply_msg

    # 5. Stranger isolation -> empty rooms & 404 on messages
    r_stranger_rooms = client.get("/api/v1/consultation-chat/rooms", headers=h_stranger)
    assert r_stranger_rooms.status_code == 200
    assert r_stranger_rooms.json()["data"] == []
    assert client.get(f"/api/v1/consultation-chat/rooms/{apt_id}/messages", headers=h_stranger).status_code == 404
    assert (
        client.post(
            f"/api/v1/consultation-chat/rooms/{apt_id}/messages",
            headers=h_stranger,
            json={"content": "hack"},
        ).status_code
        == 404
    )

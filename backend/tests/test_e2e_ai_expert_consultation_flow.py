"""End-to-End TDD test for Đợt 1 (Mục a + g):
User Screening & AI Insight -> Book Expert -> Confirm Share -> Expert reads shared summary
-> 1-on-1 Consultation Chat -> Expert saves shareable summary & completes appointment
-> Chat becomes read-only (409) & User reads shareable summary (never private_notes).
"""

from datetime import datetime, timedelta, timezone
import uuid

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.main import app
from app.models.companion import ChatSession, SessionInsight
from app.models.professional import Professional
from app.models.user import User
from app.repositories.user_repository import UserRepository

Base.metadata.create_all(bind=engine)
client = TestClient(app)


def _register_and_login(prefix: str, full_name: str):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    password = "StrongPass123!"
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "full_name": full_name},
    )
    assert reg.status_code == 201
    res = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
        headers={"X-Client-Platform": "ios"},
    )
    assert res.status_code == 200
    payload = res.json()
    token = payload.get("access_token") or payload.get("data", {}).get("access_token")
    client.cookies.clear()
    db = SessionLocal()
    try:
        user = UserRepository.find_by_email(db, email)
        assert user is not None
        user_id = user.id
    finally:
        db.close()
    return user_id, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def _setup_verified_expert(user_id: str) -> str:
    db = SessionLocal()
    try:
        user = db.query(User).filter(User.id == user_id).first()
        assert user is not None
        user.role = "professional"
        pro = Professional(
            user_id=user_id,
            title="ThS. Tâm lý lâm sàng",
            bio="Chuyên sâu CBT & quản trị căng thẳng.",
            hourly_rate="500.000 VNĐ",
            specializations_json='["Căng thẳng", "Lo âu"]',
            experience_years=6,
            is_verified=True,
        )
        db.add(pro)
        db.commit()
        db.refresh(pro)
        return pro.id
    finally:
        db.close()


def _seed_ai_insight(user_id: str):
    db = SessionLocal()
    try:
        sess = ChatSession(
            user_id=user_id,
            title="Tâm sự áp lực công việc",
            mode="vent",
            status="closed",
        )
        db.add(sess)
        db.flush()
        insight = SessionInsight(
            session_id=sess.id,
            user_id=user_id,
            score=2.1,
            label=2,
            topics=["Căng thẳng", "Giấc ngủ"],
            summary="Người dùng chia sẻ tình trạng khó ngủ và áp lực công việc kéo dài 2 tuần.",
        )
        db.add(insight)
        db.commit()
    finally:
        db.close()


def test_e2e_ai_screening_to_expert_consultation_and_summary():
    # 1. User & Verified Expert setup
    user_id, user_headers = _register_and_login("e2e_user", "Nguyễn Minh An")
    pro_user_id, pro_headers = _register_and_login("e2e_pro", "ThS. Lê Thanh Hà")
    _setup_verified_expert(pro_user_id)

    # 2. User completes DASS-21 (21 items) & has an AI SessionInsight
    dass_answers = {f"DASS_{i:02d}": 2 for i in range(1, 22)}
    dass_res = client.post(
        "/api/v1/questionnaires/dass21/submit",
        json={"answers": dass_answers},
        headers=user_headers,
    )
    assert dass_res.status_code == 200
    _seed_ai_insight(user_id)

    # 3. Expert publishes an open slot
    future_start = (
        datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0)
        + timedelta(days=2)
    ).isoformat()
    slot_res = client.post(
        "/api/v1/professionals/me/slots",
        json={"starts_at": [future_start]},
        headers=pro_headers,
    )
    assert slot_res.status_code == 201
    slot_id = slot_res.json()["data"][0]["id"]

    # 4. User books appointment with reason from screening
    book_res = client.post(
        "/api/v1/appointments",
        json={
            "slot_ids": [slot_id],
            "format": "online",
            "reason_topic": "Kết quả DASS-21 mức cao, cần tham vấn quản trị căng thẳng",
        },
        headers=user_headers,
    )
    assert book_res.status_code == 201
    apt_id = book_res.json()["data"]["id"]

    # 5. Before confirm-share, expert MUST NOT access client clinical summary (404)
    blocked_res = client.get(
        f"/api/v1/professionals/me/clients/{user_id}",
        headers=pro_headers,
    )
    assert blocked_res.status_code == 404

    # 6. Expert accepts appointment & User agrees to share summary
    accept_res = client.post(
        f"/api/v1/professionals/me/appointments/{apt_id}/accept",
        json={"location_text": "https://meet.example.com/mindtrace-e2e"},
        headers=pro_headers,
    )
    assert accept_res.status_code == 200

    share_res = client.post(
        f"/api/v1/appointments/{apt_id}/confirm-share",
        json={"agreed": True},
        headers=user_headers,
    )
    assert share_res.status_code == 200

    # 7. Expert reads shared clinical summary (DASS-21 + AI insight)
    client_detail_res = client.get(
        f"/api/v1/professionals/me/clients/{user_id}",
        headers=pro_headers,
    )
    assert client_detail_res.status_code == 200
    detail = client_detail_res.json()["data"]
    assert len(detail["shared_screenings"]) >= 1
    assert detail["shared_screenings"][0]["questionnaire_code"] == "DASS-21"
    assert len(detail["shared_ai_insights"]) >= 1
    assert "Căng thẳng" in detail["shared_ai_insights"][0]["topics"]

    # 8. User & Expert exchange 1-on-1 messages while accepted
    msg_user = client.post(
        f"/api/v1/consultation-chat/rooms/{apt_id}/messages",
        json={"content": "Chào chuyên gia, em đã chia sẻ kết quả DASS-21 ạ."},
        headers=user_headers,
    )
    assert msg_user.status_code == 201

    msg_pro = client.post(
        f"/api/v1/consultation-chat/rooms/{apt_id}/messages",
        json={"content": "Chào em, mình đã xem tóm tắt và chuẩn bị nội dung buổi gặp."},
        headers=pro_headers,
    )
    assert msg_pro.status_code == 201

    # 9. Expert saves shareable summary + encrypted private notes & completes appointment
    note_res = client.post(
        f"/api/v1/professionals/me/appointments/{apt_id}/notes",
        json={
            "summary_shareable": "Buổi tham vấn tập trung nhận diện nguồn căng thẳng và bài tập thở 4-7-8 mỗi tối.",
            "private_notes": "Ghi chú chuyên môn nội bộ không bao giờ lộ cho người dùng.",
            "follow_up_plan": "Thực hành nhật ký giấc ngủ 7 ngày và hẹn tái khám tuần sau.",
        },
        headers=pro_headers,
    )
    assert note_res.status_code == 200

    pay_res = client.post(
        f"/api/v1/appointments/{apt_id}/pay",
        headers=user_headers,
        json={"payment_method": "DEMO_WALLET"},
    )
    assert pay_res.status_code == 200
    db = SessionLocal()
    try:
        from app.models.professional import Appointment as AptModel

        apt_row = db.query(AptModel).filter(AptModel.id == apt_id).first()
        apt_row.payment_status = "RELEASED_TO_EXPERT"
        apt_row.session_started_at = datetime.now(timezone.utc)
        db.commit()
    finally:
        db.close()

    complete_res = client.post(
        f"/api/v1/professionals/me/appointments/{apt_id}/complete",
        headers=pro_headers,
    )
    assert complete_res.status_code == 200

    # 10. After completed: chat room is read-only (can_send=False, POST returns 409)
    rooms_res = client.get("/api/v1/consultation-chat/rooms", headers=user_headers)
    assert rooms_res.status_code == 200
    room = next(r for r in rooms_res.json()["data"] if r["room_id"] == apt_id)
    assert room["can_send"] is False
    assert "4-7-8" in (room.get("summary_shareable") or "")
    assert "private_notes" not in room

    blocked_msg = client.post(
        f"/api/v1/consultation-chat/rooms/{apt_id}/messages",
        json={"content": "Nhắn sau khi hoàn tất"},
        headers=user_headers,
    )
    assert blocked_msg.status_code == 409

    # 11. User reads consultation summary from GET /appointments and GET /appointments/{id}/summary (never private_notes)
    apts_res = client.get("/api/v1/appointments", headers=user_headers)
    assert apts_res.status_code == 200
    apt_item = next(a for a in apts_res.json()["data"] if a["id"] == apt_id)
    assert "4-7-8" in (apt_item.get("summary_shareable") or "")
    assert "nhật ký giấc ngủ" in (apt_item.get("follow_up_plan") or "")
    assert "private_notes" not in apt_item

    summary_res = client.get(f"/api/v1/appointments/{apt_id}/summary", headers=user_headers)
    assert summary_res.status_code == 200
    summary_data = summary_res.json()["data"]
    assert summary_data["appointment_id"] == apt_id
    assert "4-7-8" in summary_data["summary_shareable"]
    assert "nhật ký giấc ngủ" in summary_data["follow_up_plan"]
    assert "private_notes" not in summary_data

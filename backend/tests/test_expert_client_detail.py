"""TDD tests for Expert Client Detail (consent gate), Appointment Notes (encrypted), and Expert Stats."""

import json
import uuid
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.core.security import create_access_token
from app.main import app
from app.models.professional import Appointment, Professional, ProfessionalVerification
from app.models.system import Notification
from app.repositories.user_repository import UserRepository

Base.metadata.create_all(bind=engine)
client = TestClient(app)


def _make_user(prefix: str, role: str = "user"):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    db = SessionLocal()
    try:
        user = UserRepository.create_user(
            db=db,
            email=email,
            hashed_password="hashed_pw_placeholder",
            full_name=f"Khach Hang {prefix}",
            is_verified=True,
        )
        user.role = role
        db.commit()
        uid = user.id
    finally:
        db.close()
    token = create_access_token(uid)
    return uid, email, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def _make_professional(prefix: str, *, is_verified: bool):
    uid, email, headers = _make_user(prefix, role="professional" if is_verified else "user")
    db = SessionLocal()
    try:
        pro = Professional(
            user_id=uid,
            title="ThS Tâm lý lâm sàng",
            bio="Kinh nghiệm tham vấn.",
            hourly_rate="500000",
            specializations_json=json.dumps(["lo-au"], ensure_ascii=False),
            is_verified=is_verified,
            is_demonstration_data=False,
        )
        db.add(pro)
        db.flush()
        db.add(
            ProfessionalVerification(
                professional_id=pro.id,
                license_number=f"LIC-CD-{uuid.uuid4().hex[:6]}",
                issuing_authority="Sở Y Tế",
                verification_status="approved" if is_verified else "pending",
            )
        )
        db.commit()
        pro_id = pro.id
    finally:
        db.close()
    return uid, pro_id, headers


def _create_slot_and_book(
    pro_h: dict, user_h: dict, days_ahead: int, hour: int, session_type: str = "CALL_PAID"
) -> str:
    dt = (datetime.now(timezone.utc) + timedelta(days=days_ahead)).replace(
        hour=hour, minute=0, second=0, microsecond=0
    )
    r_slot = client.post(
        "/api/v1/professionals/me/slots",
        headers=pro_h,
        json={"starts_at": [dt.isoformat()], "session_type": session_type},
    )
    assert r_slot.status_code == 201, r_slot.text
    slot_id = r_slot.json()["data"][0]["id"]
    r_book = client.post(
        "/api/v1/appointments",
        headers=user_h,
        json={"slot_ids": [slot_id], "format": "online"},
    )
    assert r_book.status_code == 201, r_book.text
    return r_book.json()["data"]["id"]


def test_pending_professional_gets_403_and_unrelated_user_gets_404():
    """Chuyên gia pending gọi các route -> 403; chuyên gia verified gọi user không có lịch -> 404."""
    _p_uid, _p_id, pending_h = _make_professional("cd_pending", is_verified=False)
    _v_uid, _v_id, verified_h = _make_professional("cd_verified", is_verified=True)
    u_id, _u_email, _u_h = _make_user("cd_stranger")

    assert client.get(f"/api/v1/professionals/me/clients/{u_id}", headers=pending_h).status_code == 403
    assert client.get("/api/v1/professionals/me/stats", headers=pending_h).status_code == 403
    assert client.get("/api/v1/professionals/me/appointments/apt-none/notes", headers=pending_h).status_code == 403
    assert (
        client.post(
            "/api/v1/professionals/me/appointments/apt-none/notes",
            headers=pending_h,
            json={"summary_shareable": "x"},
        ).status_code
        == 403
    )

    # Verified nhưng không có lịch với u_id -> 404 (không lộ tồn tại)
    assert client.get(f"/api/v1/professionals/me/clients/{u_id}", headers=verified_h).status_code == 404


def test_client_detail_consent_gate_and_encrypted_notes_isolation():
    """Có lịch nhưng chưa confirm-share -> 404; sau agreed=true -> 200 sạch PII/nhật ký/mood/memory;
    ghi chú mã hóa trong DB, chuyên gia khác -> 404, không lộ sang user/thông báo."""
    _p1_uid, _p1_id, pro1_h = _make_professional("cd_pro1", is_verified=True)
    _p2_uid, _p2_id, pro2_h = _make_professional("cd_pro2", is_verified=True)
    u_id, u_email, u_h = _make_user("cd_client1")

    apt_id = _create_slot_and_book(pro1_h, u_h, days_ahead=2, hour=9)
    # Accept lịch
    r_acc = client.post(f"/api/v1/professionals/me/appointments/{apt_id}/accept", headers=pro1_h, json={})
    assert r_acc.status_code == 200, r_acc.text

    # Chưa confirm-share -> 404
    assert client.get(f"/api/v1/professionals/me/clients/{u_id}", headers=pro1_h).status_code == 404

    # Chuyên gia viết ghi chú (cả summary_shareable và private_notes)
    secret_private = "Ghi chú riêng cực kỳ nhạy cảm PRIVATE_NOTE_XYZ888"
    shareable_txt = "Tóm tắt buổi 1: tập hít thở 4-7-8 mỗi tối."
    r_note = client.post(
        f"/api/v1/professionals/me/appointments/{apt_id}/notes",
        headers=pro1_h,
        json={
            "summary_shareable": shareable_txt,
            "private_notes": secret_private,
            "follow_up_plan": "Tái khám sau 1 tuần.",
        },
    )
    assert r_note.status_code == 200, r_note.text
    note_data = r_note.json()["data"]
    assert note_data["summary_shareable"] == shareable_txt
    assert note_data["private_notes"] == secret_private
    assert note_data["follow_up_plan"] == "Tái khám sau 1 tuần."

    # Chuyên gia khác xem/sửa ghi chú lịch này -> 404
    assert client.get(f"/api/v1/professionals/me/appointments/{apt_id}/notes", headers=pro2_h).status_code == 404
    assert (
        client.post(
            f"/api/v1/professionals/me/appointments/{apt_id}/notes",
            headers=pro2_h,
            json={"private_notes": "hack"},
        ).status_code
        == 404
    )

    # Kiểm DB: private_notes được mã hóa, không phải plaintext
    from app.models.professional import ExpertAppointmentNote

    db = SessionLocal()
    try:
        row = db.query(ExpertAppointmentNote).filter(ExpertAppointmentNote.appointment_id == apt_id).first()
        assert row is not None
        assert row.private_notes is not None
        assert secret_private not in row.private_notes
        assert row.private_notes.startswith("enc:v1:")
        # Không đưa notes vào thông báo của user
        notifs = db.query(Notification).filter(Notification.user_id == u_id).all()
        assert all(secret_private not in n.message and shareable_txt not in n.message for n in notifs)
    finally:
        db.close()

    # GET notes bởi chính chuyên gia trả về đã giải mã
    r_get_note = client.get(f"/api/v1/professionals/me/appointments/{apt_id}/notes", headers=pro1_h)
    assert r_get_note.status_code == 200
    assert r_get_note.json()["data"]["private_notes"] == secret_private

    # Notes không xuất hiện trong response của user
    r_user_apts = client.get("/api/v1/appointments", headers=u_h)
    assert r_user_apts.status_code == 200
    assert secret_private not in json.dumps(r_user_apts.json())

    # User đồng ý confirm-share -> chuyên gia xem được chi tiết khách (200)
    r_share = client.post(
        f"/api/v1/appointments/{apt_id}/confirm-share",
        headers=u_h,
        json={"agreed": True},
    )
    assert r_share.status_code == 200

    r_detail = client.get(f"/api/v1/professionals/me/clients/{u_id}", headers=pro1_h)
    assert r_detail.status_code == 200, r_detail.text
    detail = r_detail.json()["data"]
    assert detail["display_name"] == "Khach Hang cd_client1"
    assert detail["completed_sessions"] == 0
    assert len(detail["appointments"]) == 1
    assert any(a.get("summary_shareable") == shareable_txt for a in detail["appointments"])

    # Không có email, private_notes, nhật ký, kết quả sàng lọc, bộ nhớ, điểm cảm xúc
    raw_detail = json.dumps(detail)
    assert u_email not in raw_detail
    assert secret_private not in raw_detail
    for forbidden_key in (
        "email",
        "user_id",
        "journals",
        "journal_entries",
        "mood",
        "daily_mood",
        "memory",
        "user_memory",
        "screening",
        "phq9",
        "gad7",
        "private_notes",
    ):
        assert forbidden_key not in detail


def test_expert_stats_and_no_journal_mood_memory_in_expert_routes():
    """Stats tính đúng số khách, tỷ lệ completed/(completed+cancelled), không lộ danh tính khách;
    quét các route chuyên gia không có trường nhật ký/mood/memory."""
    _p_uid, _p_id, pro_h = _make_professional("cd_stats_pro", is_verified=True)
    u1_id, u1_email, u1_h = _make_user("cd_stats_u1")
    u2_id, u2_email, u2_h = _make_user("cd_stats_u2")

    # Khách 1: 1 buổi completed (CHAT_FREE không cần thanh toán Escrow trước khi hoàn tất)
    a1 = _create_slot_and_book(pro_h, u1_h, days_ahead=3, hour=10, session_type="CHAT_FREE")
    assert client.post(f"/api/v1/professionals/me/appointments/{a1}/complete", headers=pro_h).status_code == 200

    # Khách 2: 1 buổi cancelled
    a2 = _create_slot_and_book(pro_h, u2_h, days_ahead=3, hour=11)
    assert client.post(f"/api/v1/professionals/me/appointments/{a2}/cancel", headers=pro_h).status_code == 200

    r_stats = client.get("/api/v1/professionals/me/stats", headers=pro_h)
    assert r_stats.status_code == 200, r_stats.text
    st = r_stats.json()["data"]
    assert st["total_clients"] == 2
    assert st["new_clients_30d"] == 2
    assert st["appointments_by_status"]["completed"] == 1
    assert st["appointments_by_status"]["cancelled"] == 1
    assert st["completion_rate"] == 0.5

    raw_stats = json.dumps(st)
    assert u1_email not in raw_stats
    assert u2_email not in raw_stats
    assert u1_id not in raw_stats
    assert u2_id not in raw_stats
    assert "Khach Hang" not in raw_stats

    # Quét các route chuyên gia: không trả trường nhật ký/mood/memory
    for url in ("/api/v1/professionals/me/stats", "/api/v1/professionals/me/appointments", "/api/v1/professionals/me/profile"):
        resp = client.get(url, headers=pro_h)
        assert resp.status_code == 200
        body_str = json.dumps(resp.json())
        for banned in ("journal_entries", "daily_mood", "user_memory", "session_insights"):
            assert banned not in body_str


def test_p2_experts_directory_and_client_detail_sync_avatar_and_remove_legacy_routes():
    """P2: GET /experts trả display_name + avatar_url, client detail trả avatar_url,
    và 2 route cũ (/me/clients/{id}/summary và POST /professionals/appointments) đã bị dọn bỏ."""
    from app.models.user import UserProfile

    pro_uid, pro_id, pro_h = _make_professional("p2_sync_pro", is_verified=True)
    client_uid, _client_email, client_h = _make_user("p2_sync_client")

    db = SessionLocal()
    try:
        for uid, url in (
            (pro_uid, "https://cdn.example.com/avatars/pro-p2.png"),
            (client_uid, "https://cdn.example.com/avatars/client-p2.png"),
        ):
            prof = db.query(UserProfile).filter(UserProfile.user_id == uid).first()
            if prof is None:
                prof = UserProfile(user_id=uid, avatar_url=url)
                db.add(prof)
            else:
                prof.avatar_url = url
        db.commit()
    finally:
        db.close()

    # 1. GET /api/v1/experts đồng bộ display_name + avatar_url
    r_exp = client.get("/api/v1/experts", headers=client_h)
    assert r_exp.status_code == 200, r_exp.text
    matched = [item for item in r_exp.json()["data"] if item["id"] == pro_id]
    assert len(matched) == 1
    assert matched[0]["display_name"] == "Khach Hang p2_sync_pro"
    assert matched[0]["avatar_url"] == "https://cdn.example.com/avatars/pro-p2.png"

    # 2. Đặt lịch qua slot chuẩn + confirm-share -> GET /me/clients/{user_id} trả avatar_url
    apt_id = _create_slot_and_book(pro_h, client_h, days_ahead=4, hour=14)
    assert client.post(f"/api/v1/professionals/me/appointments/{apt_id}/accept", headers=pro_h, json={}).status_code == 200
    assert (
        client.post(
            f"/api/v1/appointments/{apt_id}/confirm-share",
            headers=client_h,
            json={"agreed": True},
        ).status_code
        == 200
    )
    r_detail = client.get(f"/api/v1/professionals/me/clients/{client_uid}", headers=pro_h)
    assert r_detail.status_code == 200, r_detail.text
    detail = r_detail.json()["data"]
    assert detail["display_name"] == "Khach Hang p2_sync_client"
    assert detail["avatar_url"] == "https://cdn.example.com/avatars/client-p2.png"

    # 3. Các route cũ đã bị dọn bỏ (404/405)
    r_stub = client.get(f"/api/v1/professionals/me/clients/{client_uid}/summary", headers=pro_h)
    assert r_stub.status_code in (404, 405)

    r_legacy_book = client.post(
        "/api/v1/professionals/appointments",
        headers=client_h,
        json={"professional_id": pro_id, "scheduled_time": "2026-12-20 10:00", "format": "online"},
    )
    assert r_legacy_book.status_code in (404, 405)

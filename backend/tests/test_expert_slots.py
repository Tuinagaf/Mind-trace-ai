"""TDD tests for Expert 30-min Slots, Booking, Accept/Decline, Offline Visit, and In-Appointment Messages."""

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
            full_name=f"Ten That {prefix}",
            is_verified=True,
        )
        user.role = role
        db.commit()
        uid = user.id
    finally:
        db.close()
    token = create_access_token(uid)
    return uid, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def _make_professional(
    prefix: str,
    *,
    is_verified: bool,
    hourly_rate: str = "600000",
    specializations: list[str] | None = None,
    title: str = "ThS Tâm lý lâm sàng",
):
    uid, headers = _make_user(prefix, role="professional" if is_verified else "user")
    db = SessionLocal()
    try:
        pro = Professional(
            user_id=uid,
            title=title,
            bio="Kinh nghiệm đồng hành tâm lý 5 năm.",
            hourly_rate=hourly_rate,
            specializations_json=json.dumps(specializations or ["lo-au", "giac-ngu"], ensure_ascii=False),
            is_verified=is_verified,
            is_demonstration_data=False,
        )
        db.add(pro)
        db.flush()
        ver = ProfessionalVerification(
            professional_id=pro.id,
            license_number=f"LIC-SECRET-{uuid.uuid4().hex[:6]}",
            issuing_authority="Sở Y Tế TP.HCM",
            verification_status="approved" if is_verified else "pending",
        )
        db.add(ver)
        db.commit()
        pro_id = pro.id
    finally:
        db.close()
    return uid, pro_id, headers


def _future_slot_iso(days_ahead: int = 2, hour: int = 9, minute: int = 0) -> str:
    dt = (datetime.now(timezone.utc) + timedelta(days=days_ahead)).replace(
        hour=hour, minute=minute, second=0, microsecond=0
    )
    return dt.isoformat()


def test_slot_creation_permissions_and_validation():
    """Chuyên gia pending tạo slot: 403; verified: 201; lệch 30 phút: 422; quá khứ: 422; trùng: 409; xóa open ok."""
    _p_uid, _p_id, pending_h = _make_professional("pro_pending", is_verified=False)
    _v_uid, _v_id, verified_h = _make_professional("pro_verified", is_verified=True)

    s1 = _future_slot_iso(days_ahead=2, hour=10, minute=0)
    # Pending -> 403
    r_pend = client.post("/api/v1/professionals/me/slots", headers=pending_h, json={"starts_at": [s1]})
    assert r_pend.status_code == 403, r_pend.text

    # Lệch 30 phút (minute=15) -> 422
    bad_min = _future_slot_iso(days_ahead=2, hour=10, minute=15)
    r_bad = client.post("/api/v1/professionals/me/slots", headers=verified_h, json={"starts_at": [bad_min]})
    assert r_bad.status_code == 422, r_bad.text

    # Quá khứ -> 422
    past = (datetime.now(timezone.utc) - timedelta(hours=2)).replace(minute=0, second=0, microsecond=0).isoformat()
    r_past = client.post("/api/v1/professionals/me/slots", headers=verified_h, json={"starts_at": [past]})
    assert r_past.status_code == 422, r_past.text

    # Verified tạo hợp lệ -> 201
    r_ok = client.post("/api/v1/professionals/me/slots", headers=verified_h, json={"starts_at": [s1]})
    assert r_ok.status_code == 201, r_ok.text
    created = r_ok.json()["data"]
    assert len(created) == 1
    slot_id = created[0]["id"]
    assert created[0]["status"] == "open"
    assert created[0]["duration_minutes"] == 30

    # Trùng -> 409
    r_dup = client.post("/api/v1/professionals/me/slots", headers=verified_h, json={"starts_at": [s1]})
    assert r_dup.status_code == 409, r_dup.text

    # GET me/slots trả slot đã tạo
    r_list = client.get("/api/v1/professionals/me/slots", headers=verified_h)
    assert r_list.status_code == 200
    assert any(item["id"] == slot_id for item in r_list.json()["data"])

    # DELETE open slot -> 200/204
    r_del = client.delete(f"/api/v1/professionals/me/slots/{slot_id}", headers=verified_h)
    assert r_del.status_code in (200, 204), r_del.text


def test_booking_consecutive_slots_pricing_limits_and_directory_privacy():
    """Đặt 2 slot liên tiếp: 201, giá đúng; slot booked: 409; 9 slot: 422; danh sách chuyên gia sạch PII/tài trợ."""
    pro_uid, pro_id, pro_h = _make_professional(
        "pro_book", is_verified=True, hourly_rate="600000", specializations=["lo-au", "tram-cam"]
    )
    _pro2_uid, _pro2_id, pro2_h = _make_professional(
        "pro_cheap", is_verified=True, hourly_rate="400000", specializations=["cong-viec"]
    )
    _u1_id, u1_h = _make_user("user_book1")
    _u2_id, u2_h = _make_user("user_book2")

    # Tạo 9 slot liên tiếp cho pro_book
    base = (datetime.now(timezone.utc) + timedelta(days=3)).replace(hour=8, minute=0, second=0, microsecond=0)
    starts = [(base + timedelta(minutes=30 * i)).isoformat() for i in range(9)]
    r_slots = client.post("/api/v1/professionals/me/slots", headers=pro_h, json={"starts_at": starts})
    assert r_slots.status_code == 201, r_slots.text
    slot_ids = [s["id"] for s in r_slots.json()["data"]]

    # Tạo 1 slot cho pro2 để xuất hiện trong directory
    r_s2 = client.post(
        "/api/v1/professionals/me/slots",
        headers=pro2_h,
        json={"starts_at": [(base + timedelta(hours=1)).isoformat()]},
    )
    assert r_s2.status_code == 201

    # Danh sách chuyên gia GET /api/v1/experts không lộ user_id/email/chứng chỉ và không có trường tài trợ
    r_dir = client.get("/api/v1/experts?topic=lo-au&sort=fit")
    assert r_dir.status_code == 200, r_dir.text
    experts = r_dir.json()["data"]
    assert len(experts) >= 1
    for item in experts:
        for forbidden in (
            "user_id",
            "email",
            "license_number",
            "issuing_authority",
            "featured",
            "sponsored",
            "is_sponsored",
            "promoted",
        ):
            assert forbidden not in item
    # pro_book khớp topic 'lo-au' đứng trước pro_cheap khi sort=fit
    ids_dir = [e["id"] for e in experts if e["id"] in (pro_id, _pro2_id)]
    assert ids_dir == [pro_id, _pro2_id]

    # Đặt 9 slot -> 422 (tối đa 8 slot = 4 giờ)
    r_9 = client.post(
        "/api/v1/appointments",
        headers=u1_h,
        json={"slot_ids": slot_ids, "format": "online", "reason_topic": "lo-au"},
    )
    assert r_9.status_code == 422, r_9.text

    # Đặt 2 slot liên tiếp -> 201, giá = 2 * 600000 / 2 = 600000
    r_book = client.post(
        "/api/v1/appointments",
        headers=u1_h,
        json={"slot_ids": slot_ids[:2], "format": "online", "reason_topic": "lo-au"},
    )
    assert r_book.status_code == 201, r_book.text
    apt = r_book.json()["data"]
    assert apt["status"] == "requested"
    assert str(apt["price_total"]) == "600000"

    # Chuyên gia nhận thông báo cố định
    db = SessionLocal()
    try:
        notifs = db.query(Notification).filter(Notification.user_id == pro_uid).all()
        assert any(n.message == "Bạn có lịch hẹn mới đang chờ xác nhận." for n in notifs)
    finally:
        db.close()

    # Slot đã booked không đặt được -> 409
    r_dup_book = client.post(
        "/api/v1/appointments",
        headers=u2_h,
        json={"slot_ids": [slot_ids[0]], "format": "online"},
    )
    assert r_dup_book.status_code == 409, r_dup_book.text

    # Chuyên gia không xóa được slot đã booked -> 409
    r_del_booked = client.delete(f"/api/v1/professionals/me/slots/{slot_ids[0]}", headers=pro_h)
    assert r_del_booked.status_code == 409, r_del_booked.text


def test_accept_offline_decline_state_transitions_and_encrypted_messages():
    """Offline accept cần location_text (422); decline cần reason/proposed_alt_time (422) & trả slot open;
    chuyển trạng thái sai 409; người khác xem/nhắn 404; tin nhắn mã hóa trong DB; thông báo cố định không chứa lý do."""
    _pro_uid, _pro_id, pro_h = _make_professional("pro_flow", is_verified=True, hourly_rate="500000")
    u1_id, u1_h = _make_user("user_flow1")
    _u_other_id, other_h = _make_user("user_other")

    base = (datetime.now(timezone.utc) + timedelta(days=4)).replace(hour=14, minute=0, second=0, microsecond=0)
    s_list = [(base + timedelta(minutes=30 * i)).isoformat() for i in range(2)]
    r_s = client.post("/api/v1/professionals/me/slots", headers=pro_h, json={"starts_at": s_list})
    assert r_s.status_code == 201
    slot_a, slot_b = [s["id"] for s in r_s.json()["data"]]

    # Đặt lịch offline trên slot_a
    r_apt1 = client.post(
        "/api/v1/appointments",
        headers=u1_h,
        json={"slot_ids": [slot_a], "format": "offline"},
    )
    assert r_apt1.status_code == 201
    apt1_id = r_apt1.json()["data"]["id"]

    # Decline thiếu cả reason và proposed_alt_time -> 422
    r_dec_bad = client.post(
        f"/api/v1/professionals/me/appointments/{apt1_id}/decline",
        headers=pro_h,
        json={},
    )
    assert r_dec_bad.status_code == 422, r_dec_bad.text

    # Decline có lý do bí mật -> 200, slot_a trả về open, thông báo cố định không chứa lý do
    secret_reason = "Bận đột xuất khám bệnh riêng XYZ999"
    r_dec_ok = client.post(
        f"/api/v1/professionals/me/appointments/{apt1_id}/decline",
        headers=pro_h,
        json={"reason": secret_reason},
    )
    assert r_dec_ok.status_code == 200, r_dec_ok.text
    assert r_dec_ok.json()["data"]["status"] == "declined"

    db = SessionLocal()
    try:
        user_notifs = db.query(Notification).filter(Notification.user_id == u1_id).all()
        assert len(user_notifs) >= 1
        assert all(secret_reason not in n.message for n in user_notifs)
    finally:
        db.close()

    # slot_a đã trở về open -> đặt lại được thành công
    r_apt2 = client.post(
        "/api/v1/appointments",
        headers=u1_h,
        json={"slot_ids": [slot_a], "format": "offline"},
    )
    assert r_apt2.status_code == 201, r_apt2.text
    apt2_id = r_apt2.json()["data"]["id"]

    # Offline accept không có location_text -> 422
    r_acc_noloc = client.post(
        f"/api/v1/professionals/me/appointments/{apt2_id}/accept",
        headers=pro_h,
        json={},
    )
    assert r_acc_noloc.status_code == 422, r_acc_noloc.text

    # Offline accept có location_text -> 200
    r_acc_ok = client.post(
        f"/api/v1/professionals/me/appointments/{apt2_id}/accept",
        headers=pro_h,
        json={"location_text": "Phòng 302, 123 Nguyễn Huệ, Q1"},
    )
    assert r_acc_ok.status_code == 200, r_acc_ok.text
    assert r_acc_ok.json()["data"]["status"] == "accepted"

    # Người dùng confirm-share
    r_share = client.post(
        f"/api/v1/appointments/{apt2_id}/confirm-share",
        headers=u1_h,
        json={"agreed": True},
    )
    assert r_share.status_code == 200, r_share.text
    assert r_share.json()["data"]["agreed_share"] is True

    # Tin nhắn trong lịch: người khác xem/nhắn -> 404
    assert client.get(f"/api/v1/appointments/{apt2_id}/messages", headers=other_h).status_code == 404
    assert (
        client.post(
            f"/api/v1/appointments/{apt2_id}/messages",
            headers=other_h,
            json={"content": "Nghe lén"},
        ).status_code
        == 404
    )

    # Người dùng và chuyên gia nhắn tin -> mã hóa trong DB (không lưu plaintext)
    plain_msg = "Tin nhắn riêng tư trong lịch hẹn SECRET_MSG_777"
    r_m1 = client.post(
        f"/api/v1/appointments/{apt2_id}/messages",
        headers=u1_h,
        json={"content": plain_msg},
    )
    assert r_m1.status_code == 201, r_m1.text
    r_m2 = client.post(
        f"/api/v1/appointments/{apt2_id}/messages",
        headers=pro_h,
        json={"content": "Chào bạn, hẹn gặp đúng giờ nhé."},
    )
    assert r_m2.status_code == 201, r_m2.text

    r_msgs = client.get(f"/api/v1/appointments/{apt2_id}/messages", headers=u1_h)
    assert r_msgs.status_code == 200
    assert any(m["content"] == plain_msg for m in r_msgs.json()["data"])

    from app.models.professional import ExpertAppointmentMessage

    db = SessionLocal()
    try:
        raw_rows = (
            db.query(ExpertAppointmentMessage)
            .filter(ExpertAppointmentMessage.appointment_id == apt2_id)
            .all()
        )
        assert len(raw_rows) == 2
        assert all(plain_msg not in r.content for r in raw_rows)
        assert all(r.content.startswith("enc:v1:") for r in raw_rows)
    finally:
        db.close()

    # Thanh toán Escrow & xác nhận đã bắt đầu phiên trước khi chuyên gia hoàn tất lịch có phí
    r_pay = client.post(
        f"/api/v1/appointments/{apt2_id}/pay",
        headers=u1_h,
        json={"payment_method": "DEMO_WALLET"},
    )
    assert r_pay.status_code == 200, r_pay.text
    db = SessionLocal()
    try:
        from app.models.professional import Appointment as AptModel

        apt_row = db.query(AptModel).filter(AptModel.id == apt2_id).first()
        apt_row.payment_status = "RELEASED_TO_EXPERT"
        apt_row.session_started_at = datetime.now(timezone.utc)
        db.commit()
    finally:
        db.close()

    # Complete -> 200; sau đó accept lại khi đã completed -> 409
    r_comp = client.post(f"/api/v1/professionals/me/appointments/{apt2_id}/complete", headers=pro_h)
    assert r_comp.status_code == 200
    assert r_comp.json()["data"]["status"] == "completed"

    r_bad_trans = client.post(
        f"/api/v1/professionals/me/appointments/{apt2_id}/accept",
        headers=pro_h,
        json={"location_text": "Phòng 302"},
    )
    assert r_bad_trans.status_code == 409, r_bad_trans.text

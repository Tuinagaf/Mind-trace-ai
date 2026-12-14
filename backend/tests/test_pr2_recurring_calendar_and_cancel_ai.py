"""Tests for PR 2: Google Calendar Recurring Schedule Modes (until_changed / count_weeks / date_range)
and Expert 12h Cancellation Policy + AI Reason Grading + User Notification + Admin Alert.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.core.database import SessionLocal
from app.main import app
from app.models.admin_role import UserRole
from app.models.professional import Appointment, Professional
from app.models.system import Notification
from app.models.user import User

client = TestClient(app)


def _register_and_login(prefix: str) -> tuple[str, dict]:
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    pw = "StrongPass@2026!"
    r = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": pw, "full_name": f"Test {prefix}"},
        headers={"X-Client-Platform": "ios"},
    )
    assert r.status_code in (200, 201), r.text
    r_login = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": pw},
        headers={"X-Client-Platform": "ios"},
    )
    assert r_login.status_code == 200, r_login.text
    data = r_login.json()["data"]
    return data["user"]["id"], {
        "Authorization": f"Bearer {data['access_token']}",
        "X-Client-Platform": "ios",
    }


def _make_verified_pro(prefix: str) -> tuple[str, str, dict]:
    uid, headers = _register_and_login(prefix)
    db = SessionLocal()
    try:
        u = db.query(User).filter(User.id == uid).first()
        u.role = "professional"
        pro = Professional(
            user_id=uid,
            title=f"ThS. {prefix}",
            bio="Chuyên gia tâm lý",
            hourly_rate="400.000 VNĐ",
            specializations_json='["Lo âu"]',
            is_verified=True,
        )
        db.add(pro)
        db.commit()
        pro_id = pro.id
    finally:
        db.close()
    return uid, pro_id, headers


def _grant_ops_admin(uid: str) -> None:
    db = SessionLocal()
    try:
        u = db.query(User).filter(User.id == uid).first()
        u.role = "admin"
        db.add(UserRole(user_id=uid, role="ops_admin"))
        db.commit()
    finally:
        db.close()


def test_google_calendar_recurring_slot_modes():
    _uid, _pro_id, pro_h = _make_verified_pro("pr2_rec")

    # 1. date_range mode
    start_d = date.today() + timedelta(days=2)
    end_d = start_d + timedelta(days=13)
    res_range = client.post(
        "/api/v1/professionals/me/slots/recurring",
        headers=pro_h,
        json={
            "weekdays": [0, 1, 2, 3, 4, 5, 6],
            "start_hour": 9,
            "end_hour": 10,
            "repeat_mode": "date_range",
            "start_date": start_d.isoformat(),
            "end_date": end_d.isoformat(),
            "session_type": "CHAT_FREE",
            "duration_minutes": 30,
        },
    )
    assert res_range.status_code == 201, res_range.text
    created = res_range.json()["data"]
    assert len(created) == 14 * 2  # 14 days * 2 half-hour slots

    # Invalid date_range (end < start) -> 422
    res_bad = client.post(
        "/api/v1/professionals/me/slots/recurring",
        headers=pro_h,
        json={
            "weekdays": [0],
            "start_hour": 9,
            "end_hour": 10,
            "repeat_mode": "date_range",
            "start_date": end_d.isoformat(),
            "end_date": start_d.isoformat(),
        },
    )
    assert res_bad.status_code == 422

    # 2. until_changed mode (rolling 12 weeks)
    res_until = client.post(
        "/api/v1/professionals/me/slots/recurring",
        headers=pro_h,
        json={
            "weekdays": [2],
            "start_hour": 14,
            "end_hour": 15,
            "repeat_mode": "until_changed",
            "session_type": "CALL_PAID",
            "duration_minutes": 60,
        },
    )
    assert res_until.status_code == 201, res_until.text
    assert len(res_until.json()["data"]) >= 11

    # 3. count_weeks mode up to 6 weeks
    res_weeks = client.post(
        "/api/v1/professionals/me/slots/recurring",
        headers=pro_h,
        json={
            "weekdays": [4],
            "start_hour": 16,
            "end_hour": 17,
            "repeat_mode": "count_weeks",
            "weeks": 6,
            "session_type": "OFFLINE_PAID",
            "duration_minutes": 60,
        },
    )
    assert res_weeks.status_code == 201, res_weeks.text
    assert len(res_weeks.json()["data"]) >= 5


def test_expert_cancel_12h_notice_and_ai_reason_grading_and_admin_alert():
    admin_uid, admin_h = _register_and_login("pr2_adm_cancel")
    _grant_ops_admin(admin_uid)
    pro_uid, pro_id, pro_h = _make_verified_pro("pr2_pro_cancel")
    user_uid, user_h = _register_and_login("pr2_usr_cancel")

    # Create 3 appointments:
    # - apt_soon: 4 hours from now (< 12h -> must be blocked!)
    # - apt_valid: 36 hours from now (>= 12h, legitimate medical reason)
    # - apt_bad: 48 hours from now (>= 12h, unreasonable reason -> alerts Ops Admin!)
    db = SessionLocal()
    try:
        now = datetime.now(timezone.utc)
        apt_soon = Appointment(
            user_id=user_uid,
            professional_id=pro_id,
            scheduled_at=now + timedelta(hours=4),
            scheduled_time=(now + timedelta(hours=4)).isoformat(),
            format="online",
            session_type="CHAT_FREE",
            status="accepted",
            price_total="0",
            price_vnd=0,
        )
        apt_valid = Appointment(
            user_id=user_uid,
            professional_id=pro_id,
            scheduled_at=now + timedelta(hours=36),
            scheduled_time=(now + timedelta(hours=36)).isoformat(),
            format="online",
            session_type="CHAT_FREE",
            status="accepted",
            price_total="0",
            price_vnd=0,
        )
        apt_bad = Appointment(
            user_id=user_uid,
            professional_id=pro_id,
            scheduled_at=now + timedelta(hours=48),
            scheduled_time=(now + timedelta(hours=48)).isoformat(),
            format="online",
            session_type="CHAT_FREE",
            status="accepted",
            price_total="0",
            price_vnd=0,
        )
        db.add_all([apt_soon, apt_valid, apt_bad])
        db.commit()
        soon_id, valid_id, bad_id = apt_soon.id, apt_valid.id, apt_bad.id
    finally:
        db.close()

    # 1. < 12h notice -> blocked with 409
    r_soon = client.post(
        f"/api/v1/professionals/me/appointments/{soon_id}/cancel",
        headers=pro_h,
        json={"reason": "Tôi bị ốm đột xuất phải vào bệnh viện khám cấp cứu"},
    )
    assert r_soon.status_code == 409, r_soon.text

    # 2. Reason too short (< 10 chars) -> 422
    r_short = client.post(
        f"/api/v1/professionals/me/appointments/{valid_id}/cancel",
        headers=pro_h,
        json={"reason": "bận"},
    )
    assert r_short.status_code == 422, r_short.text

    # 3. Valid medical reason >= 12h -> 200, flag == "valid", user notified with reason
    legit_reason = "Tôi bị sốt cao cần nghỉ ngơi theo chỉ định bác sĩ, rất xin lỗi và mong bạn thông cảm dời lịch."
    r_valid = client.post(
        f"/api/v1/professionals/me/appointments/{valid_id}/cancel",
        headers=pro_h,
        json={"reason": legit_reason},
    )
    assert r_valid.status_code == 200, r_valid.text
    v_data = r_valid.json()["data"]
    assert v_data["status"] == "cancelled"
    assert v_data["cancellation_reason"] == legit_reason
    assert v_data["cancel_reason_ai_flag"] == "valid"
    assert v_data["cancel_reason_ai_score"] >= 70

    # Verify user received detailed notification with reason
    db = SessionLocal()
    try:
        user_notif = (
            db.query(Notification)
            .filter(Notification.user_id == user_uid, Notification.title == "Chuyên gia đã hủy lịch hẹn")
            .order_by(Notification.created_at.desc())
            .first()
        )
        assert user_notif is not None
        assert legit_reason[:30] in user_notif.message
    finally:
        db.close()

    # 4. Unreasonable reason >= 12h -> flagged unreasonable + alerts Ops Admin + visible in Admin billing overview
    r_bad = client.post(
        f"/api/v1/professionals/me/appointments/{bad_id}/cancel",
        headers=pro_h,
        json={"reason": "Hôm nay tôi thích thì hủy thôi đi chơi với bạn"},
    )
    assert r_bad.status_code == 200, r_bad.text
    b_data = r_bad.json()["data"]
    assert b_data["cancel_reason_ai_flag"] == "unreasonable"
    assert b_data["cancel_reason_ai_score"] < 40

    # Admin received alert notification and risk alert in billing overview
    db = SessionLocal()
    try:
        adm_notif = (
            db.query(Notification)
            .filter(
                Notification.user_id == admin_uid,
                Notification.title == "Cảnh báo chuyên gia hủy lịch bất thường",
            )
            .first()
        )
        assert adm_notif is not None
    finally:
        db.close()

    ov_res = client.get("/api/v1/admin/billing/overview", headers=admin_h)
    assert ov_res.status_code == 200, ov_res.text
    alerts = ov_res.json()["data"]["risk_alerts"]
    assert any(a["type"] == "EXPERT_CANCEL_REASON_RISK" and a["professional_id"] == pro_id for a in alerts)

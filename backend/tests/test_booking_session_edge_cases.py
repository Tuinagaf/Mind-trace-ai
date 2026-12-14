"""Comprehensive regression tests for Booking, 2-Way Check-In, Session Timer,
No-Show Settlement, Window Unification, and Slot Edge Cases.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.core.database import SessionLocal
from app.main import app
from app.models.professional import Appointment, ConsultationThread, Professional
from app.models.user import User

client = TestClient(app)


def _uid(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:8]}"


def _register_and_login(prefix: str) -> tuple[str, dict]:
    email = f"{_uid(prefix)}@example.com"
    pwd = "TestPassword123!"
    r_reg = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": pwd, "full_name": f"User {prefix}"},
    )
    assert r_reg.status_code == 201, r_reg.text
    r_login = client.post("/api/v1/auth/login", json={"email": email, "password": pwd})
    assert r_login.status_code == 200, r_login.text
    token = r_login.json()["data"]["access_token"]
    user_id = r_login.json()["data"]["user"]["id"]
    client.cookies.clear()
    return user_id, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def _make_verified_pro(prefix: str, hourly_rate: str = "600000") -> tuple[str, str, dict]:
    uid, headers = _register_and_login(prefix)
    db = SessionLocal()
    try:
        u = db.query(User).filter(User.id == uid).first()
        assert u is not None
        u.role = "professional"
        pro = Professional(
            user_id=uid,
            title=f"ThS. {prefix}",
            bio="Chuyên gia tâm lý lâm sàng",
            hourly_rate=hourly_rate,
            hourly_rate_vnd=int(hourly_rate),
            specializations_json='["Lo âu"]',
            experience_years=5,
            is_verified=True,
        )
        db.add(pro)
        db.commit()
        db.refresh(pro)
        pro_id = pro.id
    finally:
        db.close()
    return uid, pro_id, headers


def _future_slot_iso(days: int = 2, hour: int = 10, minute: int = 0) -> str:
    dt = (datetime.now(timezone.utc) + timedelta(days=days)).replace(
        hour=hour, minute=minute, second=0, microsecond=0
    )
    return dt.isoformat()


def test_expired_past_due_not_required_and_no_show_snapshots_never_lie_too_early():
    """Reproduces the 09:30 expert bug:
    - Past-due appointment with payment_status=NOT_REQUIRED (or HELD_IN_ESCROW) settles on GET /session
    - Returns is_ended=True, can_start_now=False, start_block_code='NO_SHOW', connection_state='ENDED'
    - POST /session/start returns 409 (never starts past close window!)
    - ConsultationThread is paused automatically on no-show settlement.
    """
    _, _, pro_h = _make_verified_pro("exp_pro", hourly_rate="400000")
    _, user_h = _register_and_login("exp_usr")

    r_slot = client.post(
        "/api/v1/professionals/me/slots",
        headers=pro_h,
        json={"starts_at": [_future_slot_iso(days=2, hour=9, minute=30)], "session_type": "OFFLINE_PAID"},
    )
    assert r_slot.status_code == 201
    slot_id = r_slot.json()["data"][0]["id"]

    r_book = client.post(
        "/api/v1/appointments",
        headers=user_h,
        json={"slot_ids": [slot_id], "format": "offline"},
    )
    assert r_book.status_code == 201
    apt_id = r_book.json()["data"]["id"]

    # Simulate legacy/0đ accepted appointment at 09:30 when current time is +90 minutes later
    past_90m = datetime.now(timezone.utc) - timedelta(minutes=90)
    db = SessionLocal()
    try:
        apt = db.query(Appointment).filter(Appointment.id == apt_id).first()
        assert apt is not None
        apt.status = "accepted"
        apt.payment_status = "NOT_REQUIRED"
        apt.price_vnd = 0
        apt.format = "online"  # Also test legacy format='online' + session_type='OFFLINE_PAID'
        apt.scheduled_at = past_90m
        apt.scheduled_end_at = past_90m + timedelta(minutes=30)
        db.commit()
    finally:
        db.close()

    # GET /session MUST lazily settle to expired_no_show and expose clear NO_SHOW block code
    r_sess = client.get(f"/api/v1/appointments/{apt_id}/session", headers=pro_h)
    assert r_sess.status_code == 200, r_sess.text
    snap = r_sess.json()["data"]
    assert snap["status"] == "expired_no_show"
    assert snap["is_ended"] is True
    assert snap["can_start_now"] is False
    assert snap["start_block_code"] == "NO_SHOW"
    assert snap["connection_state"] == "ENDED"
    assert snap["format"] == "online"
    assert snap["delivery_mode"] == "online"
    assert "quá thời hạn" in (snap["start_blocked_reason"] or "").lower()

    # POST /session/start MUST be rejected with 409
    r_start = client.post(f"/api/v1/appointments/{apt_id}/session/start", headers=pro_h)
    assert r_start.status_code == 409

    # ConsultationThread MUST be paused automatically
    db = SessionLocal()
    try:
        th = (
            db.query(ConsultationThread)
            .filter(ConsultationThread.active_appointment_id == apt_id)
            .first()
        )
        assert th is not None
        assert th.status == "PAUSED_BETWEEN_SESSIONS"
    finally:
        db.close()


def test_user_no_show_is_ended_and_not_clickable():
    """When expert checked in and user no-showed past +15m grace, GET /session must return is_ended=True."""
    _, _, pro_h = _make_verified_pro("uns_pro", hourly_rate="400000")
    _, user_h = _register_and_login("uns_usr")

    r_slot = client.post(
        "/api/v1/professionals/me/slots",
        headers=pro_h,
        json={"starts_at": [_future_slot_iso(days=2, hour=11, minute=0)], "session_type": "CALL_PAID"},
    )
    slot_id = r_slot.json()["data"][0]["id"]
    apt_id = client.post(
        "/api/v1/appointments",
        headers=user_h,
        json={"slot_ids": [slot_id], "format": "online"},
    ).json()["data"]["id"]
    assert (
        client.post(
            f"/api/v1/appointments/{apt_id}/pay",
            headers=user_h,
            json={"payment_method": "BANK_QR_ADMIN"},
        ).status_code
        == 200
    )

    past_30m = datetime.now(timezone.utc) - timedelta(minutes=30)
    db = SessionLocal()
    try:
        apt = db.query(Appointment).filter(Appointment.id == apt_id).first()
        apt.scheduled_at = past_30m
        apt.scheduled_end_at = past_30m + timedelta(minutes=30)
        apt.expert_checked_in_at = past_30m
        apt.expert_joined_session_at = past_30m
        db.commit()
    finally:
        db.close()

    r_sess = client.get(f"/api/v1/appointments/{apt_id}/session", headers=user_h)
    assert r_sess.status_code == 200
    snap = r_sess.json()["data"]
    assert snap["status"] == "user_no_show"
    assert snap["is_ended"] is True
    assert snap["can_start_now"] is False
    assert snap["start_block_code"] == "NO_SHOW"
    assert snap["connection_state"] == "ENDED"


def test_mixed_checkin_and_session_start_starts_timer_and_releases_escrow_and_blocks_cancel():
    """User calls /check-in, Expert calls /session/start -> NO deadlock:
    - Before expert joins, user cannot cancel after check-in
    - Once expert calls /session/start, BOTH joined -> timer starts, status='in_progress', Escrow released!
    - Heartbeat on ended session does not mutate last_heartbeat_at.
    """
    _, _, pro_h = _make_verified_pro("mix_pro", hourly_rate="600000")
    _, user_h = _register_and_login("mix_usr")

    r_slot = client.post(
        "/api/v1/professionals/me/slots",
        headers=pro_h,
        json={"starts_at": [_future_slot_iso(days=2, hour=14, minute=0)], "session_type": "OFFLINE_PAID"},
    )
    slot_id = r_slot.json()["data"][0]["id"]
    apt_id = client.post(
        "/api/v1/appointments",
        headers=user_h,
        json={"slot_ids": [slot_id], "format": "offline"},
    ).json()["data"]["id"]
    assert (
        client.post(
            f"/api/v1/appointments/{apt_id}/pay",
            headers=user_h,
            json={"payment_method": "BANK_QR_ADMIN"},
        ).status_code
        == 200
    )

    # Put appointment inside [-15m, +15m] window
    in_5m = datetime.now(timezone.utc) + timedelta(minutes=5)
    db = SessionLocal()
    try:
        apt = db.query(Appointment).filter(Appointment.id == apt_id).first()
        apt.scheduled_at = in_5m
        apt.scheduled_end_at = in_5m + timedelta(minutes=30)
        db.commit()
    finally:
        db.close()

    # User checks in via /check-in
    r_u = client.post(f"/api/v1/appointments/{apt_id}/check-in", headers=user_h)
    assert r_u.status_code == 200, r_u.text

    # User cannot cancel once checked in
    r_cancel = client.post(f"/api/v1/appointments/{apt_id}/cancel", headers=user_h)
    assert r_cancel.status_code == 409

    # Expert joins via /session/start -> timer MUST start & Escrow MUST release!
    r_p = client.post(f"/api/v1/appointments/{apt_id}/session/start", headers=pro_h)
    assert r_p.status_code == 200, r_p.text
    snap = r_p.json()["data"]
    assert snap["both_joined"] is True
    assert snap["is_started"] is True
    assert snap["status"] == "in_progress"

    r_esc = client.get(f"/api/v1/appointments/{apt_id}/escrow", headers=pro_h)
    assert r_esc.json()["data"]["payment_status"] == "RELEASED_TO_EXPERT"

    # End session -> pauses thread; subsequent heartbeat does not modify last_heartbeat_at
    r_end = client.post(f"/api/v1/appointments/{apt_id}/session/end", headers=pro_h)
    assert r_end.status_code == 200
    ended_hb = r_end.json()["data"]["last_heartbeat_at"]

    r_hb_after = client.post(f"/api/v1/appointments/{apt_id}/session/heartbeat", headers=pro_h)
    assert r_hb_after.status_code == 200
    assert r_hb_after.json()["data"]["last_heartbeat_at"] == ended_hb


def test_chat_free_finish_allowed_after_end_and_early_end_blocked():
    """CHAT_FREE:
    - User cannot call /session/end (403)
    - Expert cannot call /session/end before window opens (409)
    - Past scheduled_end_at, can_finish_chat_now is STILL True so expert can close cleanly.
    """
    _, _, pro_h = _make_verified_pro("cf_pro", hourly_rate="400000")
    _, user_h = _register_and_login("cf_usr")

    r_slot = client.post(
        "/api/v1/professionals/me/slots",
        headers=pro_h,
        json={"starts_at": [_future_slot_iso(days=2, hour=15, minute=0)], "session_type": "CHAT_FREE"},
    )
    slot_id = r_slot.json()["data"][0]["id"]
    apt_id = client.post(
        "/api/v1/appointments",
        headers=user_h,
        json={"slot_ids": [slot_id], "format": "online"},
    ).json()["data"]["id"]

    # User calling /session/end on CHAT_FREE -> 403
    assert client.post(f"/api/v1/appointments/{apt_id}/session/end", headers=user_h).status_code == 403
    # Expert calling /session/end 2 days early -> 409
    assert client.post(f"/api/v1/appointments/{apt_id}/session/end", headers=pro_h).status_code == 409

    # Move scheduled_at to 1 hour ago (past scheduled_end_at)
    past_60m = datetime.now(timezone.utc) - timedelta(minutes=60)
    db = SessionLocal()
    try:
        apt = db.query(Appointment).filter(Appointment.id == apt_id).first()
        apt.scheduled_at = past_60m
        apt.scheduled_end_at = past_60m + timedelta(minutes=30)
        db.commit()
    finally:
        db.close()

    r_sess = client.get(f"/api/v1/appointments/{apt_id}/session", headers=pro_h)
    assert r_sess.status_code == 200
    assert r_sess.json()["data"]["can_finish_chat_now"] is True

    # Expert finishes chat cleanly
    r_fin = client.post(f"/api/v1/consultation-chat/rooms/{apt_id}/finish-session", headers=pro_h)
    assert r_fin.status_code == 200
    assert r_fin.json()["data"]["thread_status"] == "PAUSED_BETWEEN_SESSIONS"


def test_45min_slots_mixed_price_override_and_stale_payment_hold_rebooking():
    """Verify:
    - 45-min slots on minute=45 are accepted & consecutive booking works
    - Mixed price_override_vnd + standard slot sums per-slot accurately
    - Stale expired PENDING_PAYMENT slot is lazily released when another user books it
    """
    _, _, pro_h = _make_verified_pro("s45_pro", hourly_rate="600000")
    _, u1_h = _register_and_login("s45_u1")
    _, u2_h = _register_and_login("s45_u2")

    base = (datetime.now(timezone.utc) + timedelta(days=3)).replace(
        hour=9, minute=0, second=0, microsecond=0
    )
    # Create two consecutive 45-min slots: 09:00 (override 100k) and 09:45 (standard 600k * 45/60 = 450k)
    r_s1 = client.post(
        "/api/v1/professionals/me/slots",
        headers=pro_h,
        json={
            "starts_at": [base.isoformat()],
            "duration_minutes": 45,
            "session_type": "CALL_PAID",
            "price_override_vnd": 100000,
        },
    )
    assert r_s1.status_code == 201, r_s1.text
    s1_id = r_s1.json()["data"][0]["id"]

    r_s2 = client.post(
        "/api/v1/professionals/me/slots",
        headers=pro_h,
        json={
            "starts_at": [(base + timedelta(minutes=45)).isoformat()],
            "duration_minutes": 45,
            "session_type": "CALL_PAID",
        },
    )
    assert r_s2.status_code == 201, r_s2.text
    s2_id = r_s2.json()["data"][0]["id"]

    r_book1 = client.post(
        "/api/v1/appointments",
        headers=u1_h,
        json={"slot_ids": [s1_id, s2_id], "format": "online"},
    )
    assert r_book1.status_code == 201, r_book1.text
    apt1 = r_book1.json()["data"]
    assert apt1["duration_minutes_total"] == 90
    assert apt1["price_vnd"] == 550000  # 100,000 + 450,000

    # Expire u1's PENDING_PAYMENT hold
    db = SessionLocal()
    try:
        a = db.query(Appointment).filter(Appointment.id == apt1["id"]).first()
        a.payment_expires_at = datetime.now(timezone.utc) - timedelta(minutes=5)
        db.commit()
    finally:
        db.close()

    # Expert cannot accept expired PENDING_PAYMENT appointment
    r_acc_exp = client.post(
        f"/api/v1/professionals/me/appointments/{apt1['id']}/accept",
        headers=pro_h,
        json={"location_text": "Online"},
    )
    assert r_acc_exp.status_code == 409

    # Create another expired hold on s1_id to test lazy release right inside book_slots
    r_book_tmp = client.post(
        "/api/v1/appointments",
        headers=u1_h,
        json={"slot_ids": [s1_id], "format": "online"},
    )
    assert r_book_tmp.status_code == 201
    tmp_id = r_book_tmp.json()["data"]["id"]
    db = SessionLocal()
    try:
        a = db.query(Appointment).filter(Appointment.id == tmp_id).first()
        a.payment_expires_at = datetime.now(timezone.utc) - timedelta(minutes=2)
        db.commit()
    finally:
        db.close()

    # User 2 immediately books s1_id WITHOUT waiting for cron -> succeeds via lazy release!
    r_book2 = client.post(
        "/api/v1/appointments",
        headers=u2_h,
        json={"slot_ids": [s1_id], "format": "online"},
    )
    assert r_book2.status_code == 201, r_book2.text

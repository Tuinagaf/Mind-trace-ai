"""Comprehensive end-to-end tests for PR 2:
- Persistent ConsultationThread (Pause & Preserve Context across re-bookings)
- CHAT_FREE countdown, time-up System Message without hard-lock, Expert finish-session, and 8h auto-pause
- 2-way start_session for OFFLINE_PAID / CALL_PAID (timer starts ONLY when both join + releases Escrow)
- Heartbeat checkpointing, end_session, transparent overtime formula (3m grace + 5m block round-up)
- Expert overtime decision: CHARGE (anti-overcharge, idempotent, blocks new bookings with 402 until paid) & WAIVE
- Ops Admin Live Session Monitor, force-end stuck session (AuditLog + reason >= 10), thread pause/reopen, RBAC 403
"""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.core.security import create_access_token
from app.main import app
from app.models.admin_role import AdminAuditLog, UserRole
from app.models.professional import (
    Appointment,
    ConsultationThread,
    ExpertSlot,
    OvertimeInvoice,
    Professional,
)
from app.repositories.user_repository import UserRepository
from app.services.escrow_service import EscrowService
from app.services.session_lifecycle_worker import run_lifecycle_tick
from app.services.session_timer_service import SessionTimerService, calculate_overtime_quote

Base.metadata.create_all(bind=engine)
client = TestClient(app)


def _create_user(prefix: str, *, ops_admin: bool = False):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    db = SessionLocal()
    try:
        u = UserRepository.create_user(
            db=db,
            email=email,
            hashed_password="hashed_pw_placeholder",
            full_name=f"Test {prefix}",
            is_verified=True,
        )
        if ops_admin:
            u.role = "admin"
            db.add(UserRole(user_id=u.id, role="ops_admin"))
        db.commit()
        uid = u.id
    finally:
        db.close()
    token = create_access_token(uid)
    return uid, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def _create_verified_expert(prefix: str, hourly_rate_vnd: int = 600_000):
    uid, headers = _create_user(prefix)
    db = SessionLocal()
    try:
        from app.models.user import User

        u = db.query(User).filter(User.id == uid).first()
        if u is not None:
            u.role = "professional"
        pro = Professional(
            id=str(uuid.uuid4()),
            user_id=uid,
            title=f"ThS. {prefix}",
            bio="Chuyên gia tâm lý lâm sàng",
            hourly_rate=f"{hourly_rate_vnd // 1000}k",
            hourly_rate_vnd=hourly_rate_vnd,
            specializations_json=json.dumps(["Lo âu", "Giấc ngủ"]),
            is_verified=True,
        )
        db.add(pro)
        db.commit()
        pro_id = pro.id
    finally:
        db.close()
    return uid, pro_id, headers


def _future_half_hour(hours_ahead: int = 4) -> datetime:
    base = datetime.now(timezone.utc) + timedelta(hours=hours_ahead)
    return base.replace(minute=0, second=0, microsecond=0)


def test_overtime_quote_formula_grace_and_5min_blocks():
    db = SessionLocal()
    try:
        policy = EscrowService.get_or_create_policy(db)
        # 600,000 VND/hour -> 10,000 VND/min -> 50,000 VND per 5-min block
        q_within_grace = calculate_overtime_quote(180, 600_000, policy)
        assert q_within_grace["billable_minutes"] == 0
        assert q_within_grace["suggested_amount_vnd"] == 0

        # 3m01s -> 1 second past grace -> 1 block = 5 min = 50,000 VND
        q_one_block = calculate_overtime_quote(181, 600_000, policy)
        assert q_one_block["billable_blocks"] == 1
        assert q_one_block["billable_minutes"] == 5
        assert q_one_block["suggested_amount_vnd"] == 50_000

        # 8m00s -> 5m00s past grace -> still 1 block = 5 min
        q_exact_one = calculate_overtime_quote(480, 600_000, policy)
        assert q_exact_one["billable_blocks"] == 1
        assert q_exact_one["billable_minutes"] == 5

        # 8m01s -> 5m01s past grace -> 2 blocks = 10 min = 100,000 VND
        q_two_blocks = calculate_overtime_quote(481, 600_000, policy)
        assert q_two_blocks["billable_blocks"] == 2
        assert q_two_blocks["billable_minutes"] == 10
        assert q_two_blocks["suggested_amount_vnd"] == 100_000
    finally:
        db.close()


def test_persistent_thread_chat_free_pause_and_reopen_preserves_history():
    user_id, h_user = _create_user("pr2_chat_u")
    _pro_uid, pro_id, h_pro = _create_verified_expert("pr2_chat_p")

    t1 = _future_half_hour(3)
    t2 = t1 + timedelta(hours=2)

    r_slots = client.post(
        "/api/v1/professionals/me/slots",
        headers=h_pro,
        json={
            "starts_at": [t1.isoformat(), t2.isoformat()],
            "session_type": "CHAT_FREE",
            "duration_minutes": 30,
        },
    )
    assert r_slots.status_code == 201
    slot1_id, slot2_id = r_slots.json()["data"][0]["id"], r_slots.json()["data"][1]["id"]

    # 1. User books first CHAT_FREE slot -> immediately confirmed/accepted
    r_b1 = client.post(
        "/api/v1/appointments",
        headers=h_user,
        json={"slot_ids": [slot1_id], "format": "online", "reason_topic": "Tâm sự buổi 1"},
    )
    assert r_b1.status_code == 201
    apt1_id = r_b1.json()["data"]["id"]

    # Exchange messages in session 1
    assert (
        client.post(
            f"/api/v1/consultation-chat/rooms/{apt1_id}/messages",
            headers=h_user,
            json={"content": "Tin nhắn buổi 1 từ khách hàng"},
        ).status_code
        == 201
    )

    # 2. Simulate lifecycle tick at exact scheduled_start -> start notification
    db = SessionLocal()
    try:
        c_start = run_lifecycle_tick(db, now=t1 + timedelta(seconds=10))
        assert c_start["START_NOTIFIED"] >= 1
        # Simulate lifecycle tick at planned end (t1 + 31m) -> time-up System Message WITHOUT hard lock
        c_end = run_lifecycle_tick(db, now=t1 + timedelta(minutes=31))
        assert c_end["TIME_UP_NOTIFIED"] >= 1
    finally:
        db.close()

    # Verify System Message exists AND user can still send closing goodbye (no hard lock!)
    r_m1 = client.get(f"/api/v1/consultation-chat/rooms/{apt1_id}/messages", headers=h_user)
    assert r_m1.status_code == 200
    contents1 = [m["content"] for m in r_m1.json()["data"]]
    assert any("Đã hết thời gian đặt lịch" in c for c in contents1)

    assert (
        client.post(
            f"/api/v1/consultation-chat/rooms/{apt1_id}/messages",
            headers=h_user,
            json={"content": "Cảm ơn chuyên gia buổi 1 ạ!"},
        ).status_code
        == 201
    )

    # 3. Non-expert cannot finish session -> 403
    assert (
        client.post(
            f"/api/v1/consultation-chat/rooms/{apt1_id}/finish-session",
            headers=h_user,
        ).status_code
        == 403
    )

    # 4. Expert clicks "Đã nhắn tin xong lịch này" -> PAUSED_BETWEEN_SESSIONS
    r_fin = client.post(
        f"/api/v1/consultation-chat/rooms/{apt1_id}/finish-session",
        headers=h_pro,
    )
    assert r_fin.status_code == 200
    fin_data = r_fin.json()["data"]
    assert fin_data["thread_status"] == "PAUSED_BETWEEN_SESSIONS"
    thread_id = fin_data["thread_id"]

    # User is now blocked from sending while paused -> 409
    assert (
        client.post(
            f"/api/v1/consultation-chat/rooms/{apt1_id}/messages",
            headers=h_user,
            json={"content": "Gửi khi đã tạm dừng"},
        ).status_code
        == 409
    )

    # 5. User re-books SAME expert (slot 2) -> SAME persistent thread automatically reopens ACTIVE!
    r_b2 = client.post(
        "/api/v1/appointments",
        headers=h_user,
        json={"slot_ids": [slot2_id], "format": "online", "reason_topic": "Tâm sự buổi 2"},
    )
    assert r_b2.status_code == 201
    apt2_id = r_b2.json()["data"]["id"]

    # Only ONE room per (user, expert) pair in /rooms!
    r_rooms = client.get("/api/v1/consultation-chat/rooms", headers=h_user)
    assert r_rooms.status_code == 200
    rooms = r_rooms.json()["data"]
    assert len(rooms) == 1
    assert rooms[0]["thread_id"] == thread_id
    assert rooms[0]["thread_status"] == "ACTIVE"
    assert rooms[0]["can_send"] is True

    # Sending in session 2 succeeds AND full session 1 history is preserved!
    assert (
        client.post(
            f"/api/v1/consultation-chat/rooms/{apt2_id}/messages",
            headers=h_user,
            json={"content": "Tin nhắn buổi 2 tiếp nối lịch sử cũ"},
        ).status_code
        == 201
    )
    r_m2 = client.get(f"/api/v1/consultation-chat/rooms/{apt2_id}/messages", headers=h_user)
    assert r_m2.status_code == 200
    contents2 = [m["content"] for m in r_m2.json()["data"]]
    assert "Tin nhắn buổi 1 từ khách hàng" in contents2
    assert "Tin nhắn buổi 2 tiếp nối lịch sử cũ" in contents2

    # 6. Auto-pause after 8h if expert forgets to press Finish!
    db = SessionLocal()
    try:
        c_auto = run_lifecycle_tick(db, now=t2 + timedelta(hours=8, minutes=31))
        assert c_auto["AUTO_PAUSED_THREADS"] >= 1
        th = db.query(ConsultationThread).filter(ConsultationThread.id == thread_id).first()
        assert th is not None
        assert th.status == "PAUSED_BETWEEN_SESSIONS"
        assert th.paused_by_role == "system_auto"
    finally:
        db.close()


def test_two_way_start_escrow_release_overtime_charge_debt_block_and_waive():
    user_id, h_user = _create_user("pr2_paid_u")
    _pro_uid, pro_id, h_pro = _create_verified_expert("pr2_paid_p", hourly_rate_vnd=600_000)

    t1 = _future_half_hour(5)
    t2 = t1 + timedelta(hours=3)
    t3 = t2 + timedelta(hours=3)

    r_slots = client.post(
        "/api/v1/professionals/me/slots",
        headers=h_pro,
        json={
            "starts_at": [t1.isoformat(), t2.isoformat(), t3.isoformat()],
            "session_type": "OFFLINE_PAID",
            "duration_minutes": 30,
        },
    )
    assert r_slots.status_code == 201
    s1, s2, s3 = [s["id"] for s in r_slots.json()["data"]]

    # Book & pay Escrow for s1
    r_b1 = client.post(
        "/api/v1/appointments",
        headers=h_user,
        json={"slot_ids": [s1], "format": "offline", "reason_topic": "Tham vấn trực tiếp"},
    )
    assert r_b1.status_code == 201
    apt1_id = r_b1.json()["data"]["id"]

    # Starting before paying -> 402
    assert (
        client.post(f"/api/v1/appointments/{apt1_id}/session/start", headers=h_user).status_code
        == 402
    )

    assert (
        client.post(
            f"/api/v1/appointments/{apt1_id}/pay",
            headers=h_user,
            json={"payment_method": "VIETQR_DEMO"},
        ).status_code
        == 200
    )

    # 0. Starting 5 hours BEFORE scheduled_at MUST be blocked with 409!
    r_too_early = client.post(f"/api/v1/appointments/{apt1_id}/session/start", headers=h_user)
    assert r_too_early.status_code == 409

    # Move apt1 inside the 15-minute check-in/start window (scheduled_at = now + 5m)
    db = SessionLocal()
    try:
        a1_win = db.query(Appointment).filter(Appointment.id == apt1_id).first()
        assert a1_win is not None
        a1_win.scheduled_at = datetime.now(timezone.utc) + timedelta(minutes=5)
        a1_win.scheduled_end_at = a1_win.scheduled_at + timedelta(minutes=30)
        db.commit()
    finally:
        db.close()

    # 1. Only User starts -> timer MUST NOT start yet!
    r_u_start = client.post(f"/api/v1/appointments/{apt1_id}/session/start", headers=h_user)
    assert r_u_start.status_code == 200
    assert r_u_start.json()["data"]["is_started"] is False
    assert r_u_start.json()["data"]["both_joined"] is False
    assert r_u_start.json()["data"]["connection_state"] == "WAITING_PEER"

    # 2. Expert starts -> BOTH joined -> timer starts AND Escrow releases to expert!
    r_p_start = client.post(f"/api/v1/appointments/{apt1_id}/session/start", headers=h_pro)
    assert r_p_start.status_code == 200
    snap_started = r_p_start.json()["data"]
    assert snap_started["is_started"] is True
    assert snap_started["both_joined"] is True
    assert snap_started["status"] == "in_progress"

    r_esc = client.get(f"/api/v1/appointments/{apt1_id}/escrow", headers=h_user)
    assert r_esc.json()["data"]["payment_status"] == "RELEASED_TO_EXPERT"

    # 3. Advance session start back by 38m30s (8m30s overtime -> >3m grace -> 2 blocks = 10 min = 100,000 VND)
    db = SessionLocal()
    try:
        apt1 = db.query(Appointment).filter(Appointment.id == apt1_id).first()
        assert apt1 is not None
        apt1.session_started_at = datetime.now(timezone.utc) - timedelta(minutes=38, seconds=30)
        db.commit()
    finally:
        db.close()

    # Heartbeat checkpoints overtime_seconds & triggers time-up
    r_hb = client.post(f"/api/v1/appointments/{apt1_id}/session/heartbeat", headers=h_pro)
    assert r_hb.status_code == 200
    hb_data = r_hb.json()["data"]
    assert hb_data["is_time_up"] is True
    assert hb_data["overtime_seconds"] >= 500

    # End session -> freezes overtime & sets PENDING_EXPERT_DECISION
    r_end = client.post(f"/api/v1/appointments/{apt1_id}/session/end", headers=h_pro)
    assert r_end.status_code == 200
    end_data = r_end.json()["data"]
    assert end_data["is_ended"] is True
    assert end_data["overtime_status"] == "PENDING_EXPERT_DECISION"
    suggested = end_data["overtime_quote"]["suggested_amount_vnd"]
    assert suggested == 100_000

    # Anti-overcharge guard (> suggested) -> 422
    r_over = client.post(
        f"/api/v1/appointments/{apt1_id}/overtime/decide",
        headers=h_pro,
        json={"action": "CHARGE", "final_amount_vnd": suggested + 10_000},
    )
    assert r_over.status_code == 422

    # Expert charges 80,000 VND (discounted below 100,000 VND suggested)
    r_chg = client.post(
        f"/api/v1/appointments/{apt1_id}/overtime/decide",
        headers=h_pro,
        json={"action": "CHARGE", "final_amount_vnd": 80_000},
    )
    assert r_chg.status_code == 200
    inv = r_chg.json()["data"]["overtime_invoice"]
    assert inv is not None
    assert inv["status"] == "UNPAID_OVERTIME"
    assert inv["final_amount_vnd"] == 80_000

    # Idempotent replay does NOT duplicate invoice
    r_chg_dup = client.post(
        f"/api/v1/appointments/{apt1_id}/overtime/decide",
        headers=h_pro,
        json={"action": "CHARGE", "final_amount_vnd": 80_000},
    )
    assert r_chg_dup.status_code == 200
    assert r_chg_dup.json()["data"]["idempotent_replay"] is True

    # User is BLOCKED from booking s2 until overtime debt is paid (HTTP 402 OVERDUE_OVERTIME)!
    r_blocked = client.post(
        "/api/v1/appointments",
        headers=h_user,
        json={"slot_ids": [s2], "format": "offline"},
    )
    assert r_blocked.status_code == 402
    assert r_blocked.json()["error"]["code"] == "OVERDUE_OVERTIME"

    # Pay overtime invoice -> immediately unlocks booking!
    assert (
        client.post(
            f"/api/v1/appointments/overtime/{inv['id']}/pay",
            headers=h_user,
            json={"payment_method": "DEMO_WALLET"},
        ).status_code
        == 200
    )

    # Now user can book s2 -> test WAIVE flow!
    r_b2 = client.post(
        "/api/v1/appointments",
        headers=h_user,
        json={"slot_ids": [s2], "format": "offline"},
    )
    assert r_b2.status_code == 201
    apt2_id = r_b2.json()["data"]["id"]
    client.post(f"/api/v1/appointments/{apt2_id}/pay", headers=h_user, json={"payment_method": "DEMO_WALLET"})
    db = SessionLocal()
    try:
        a2_win = db.query(Appointment).filter(Appointment.id == apt2_id).first()
        a2_win.scheduled_at = datetime.now(timezone.utc) + timedelta(minutes=5)
        a2_win.scheduled_end_at = a2_win.scheduled_at + timedelta(minutes=30)
        db.commit()
    finally:
        db.close()
    client.post(f"/api/v1/appointments/{apt2_id}/session/start", headers=h_user)
    client.post(f"/api/v1/appointments/{apt2_id}/session/start", headers=h_pro)
    db = SessionLocal()
    try:
        a2 = db.query(Appointment).filter(Appointment.id == apt2_id).first()
        a2.session_started_at = datetime.now(timezone.utc) - timedelta(minutes=40)
        db.commit()
    finally:
        db.close()
    client.post(f"/api/v1/appointments/{apt2_id}/session/end", headers=h_pro)
    r_waive = client.post(
        f"/api/v1/appointments/{apt2_id}/overtime/decide",
        headers=h_pro,
        json={"action": "WAIVE"},
    )
    assert r_waive.status_code == 200
    assert r_waive.json()["data"]["overtime_status"] == "COMPLETED_NO_OVERTIME"
    assert r_waive.json()["data"]["overtime_invoice"] is None

    # User is NOT blocked and can book s3 freely!
    assert (
        client.post(
            "/api/v1/appointments",
            headers=h_user,
            json={"slot_ids": [s3], "format": "offline"},
        ).status_code
        == 201
    )


def test_ops_admin_live_session_monitor_force_end_and_thread_override():
    user_id, h_user = _create_user("pr2_adm_u")
    _pro_uid, pro_id, h_pro = _create_verified_expert("pr2_adm_p")
    admin_uid, h_admin = _create_user("pr2_adm_ops", ops_admin=True)

    t1 = _future_half_hour(6)
    r_slot = client.post(
        "/api/v1/professionals/me/slots",
        headers=h_pro,
        json={"starts_at": [t1.isoformat()], "session_type": "CALL_PAID", "duration_minutes": 30},
    )
    slot_id = r_slot.json()["data"][0]["id"]
    apt_id = client.post(
        "/api/v1/appointments",
        headers=h_user,
        json={"slot_ids": [slot_id], "format": "online"},
    ).json()["data"]["id"]
    client.post(f"/api/v1/appointments/{apt_id}/pay", headers=h_user, json={"payment_method": "DEMO_WALLET"})
    db = SessionLocal()
    try:
        a_win = db.query(Appointment).filter(Appointment.id == apt_id).first()
        a_win.scheduled_at = datetime.now(timezone.utc) + timedelta(minutes=5)
        a_win.scheduled_end_at = a_win.scheduled_at + timedelta(minutes=30)
        db.commit()
    finally:
        db.close()
    client.post(f"/api/v1/appointments/{apt_id}/session/start", headers=h_user)
    client.post(f"/api/v1/appointments/{apt_id}/session/start", headers=h_pro)

    # Simulate stuck session (2 hours ago -> 90m overtime >= 60m alert threshold)
    db = SessionLocal()
    try:
        apt = db.query(Appointment).filter(Appointment.id == apt_id).first()
        apt.session_started_at = datetime.now(timezone.utc) - timedelta(hours=2)
        db.commit()
    finally:
        db.close()

    # Non-admin gets 403
    assert client.get("/api/v1/admin/sessions/live", headers=h_user).status_code == 403

    # Ops admin sees stuck alert & consultation thread
    r_live = client.get("/api/v1/admin/sessions/live", headers=h_admin)
    assert r_live.status_code == 200
    live = r_live.json()["data"]
    found = [s for s in live["live_sessions"] if s["appointment_id"] == apt_id]
    assert len(found) == 1
    assert found[0]["is_overtime_alert"] is True

    # Reason < 10 chars rejected -> 422
    assert (
        client.post(
            f"/api/v1/admin/sessions/{apt_id}/force-end",
            headers=h_admin,
            json={"reason": "ngan"},
        ).status_code
        == 422
    )

    # Valid force-end closes session & logs AdminAuditLog
    r_fe = client.post(
        f"/api/v1/admin/sessions/{apt_id}/force-end",
        headers=h_admin,
        json={"reason": "Phiên bị treo quá 90 phút do rớt mạng cả hai bên"},
    )
    assert r_fe.status_code == 200
    assert r_fe.json()["data"]["is_ended"] is True
    assert r_fe.json()["data"]["overtime_status"] == "COMPLETED_NO_OVERTIME"

    # Admin pause & reopen consultation thread
    matching_threads = [
        t for t in live["consultation_threads"] if t["user_id"] == user_id and t["professional_id"] == pro_id
    ]
    assert len(matching_threads) == 1
    tid = matching_threads[0]["id"]

    r_pause = client.post(
        f"/api/v1/admin/threads/{tid}/status",
        headers=h_admin,
        json={"action": "PAUSE", "reason": "Tạm dừng phòng chat theo yêu cầu vận hành"},
    )
    assert r_pause.status_code == 200
    assert r_pause.json()["data"]["status"] == "PAUSED_BETWEEN_SESSIONS"

    r_reopen = client.post(
        f"/api/v1/admin/threads/{tid}/status",
        headers=h_admin,
        json={"action": "REOPEN", "reason": "Mở lại phòng chat để chuyên gia hỗ trợ tiếp"},
    )
    assert r_reopen.status_code == 200
    assert r_reopen.json()["data"]["status"] == "ACTIVE"

    # Verify AuditLogs were recorded
    db = SessionLocal()
    try:
        logs = (
            db.query(AdminAuditLog)
            .filter(
                AdminAuditLog.actor_user_id == admin_uid,
                AdminAuditLog.action.in_(["admin_force_end_session", "admin_update_consultation_thread"]),
            )
            .all()
        )
        assert len(logs) >= 3
    finally:
        db.close()


def test_qa_session_protections_and_sessions_overview():
    """Verifies P0/P1 QA fixes:
    - OFFLINE_PAID always coerced to format='offline' and never enters online RECONNECTING state
    - Price inflation on /accept blocked with 422
    - Double-booking overlapping timestamps across experts blocked with 409
    - Premature /session/start blocked with 409; post-start early end allows Admin dispute refund/clawback
    - GET /appointments/sessions-overview returns accurate KPIs & session detail for both User and Expert
    """
    u_id, h_u = _create_user("qa_fix_u")
    _p1_uid, p1_id, h_p1 = _create_verified_expert("qa_fix_p1", hourly_rate_vnd=500_000)
    _p2_uid, p2_id, h_p2 = _create_verified_expert("qa_fix_p2", hourly_rate_vnd=500_000)
    _adm_uid, h_adm = _create_user("qa_fix_adm", ops_admin=True)

    t_slot = _future_half_hour(10)
    s1 = client.post(
        "/api/v1/professionals/me/slots",
        headers=h_p1,
        json={"starts_at": [t_slot.isoformat()], "session_type": "OFFLINE_PAID", "duration_minutes": 30},
    ).json()["data"][0]["id"]
    s2 = client.post(
        "/api/v1/professionals/me/slots",
        headers=h_p2,
        json={"starts_at": [t_slot.isoformat()], "session_type": "CALL_PAID", "duration_minutes": 30},
    ).json()["data"][0]["id"]

    # 1. Booking OFFLINE_PAID with format="online" MUST coerce to format="offline"
    r_book = client.post(
        "/api/v1/appointments",
        headers=h_u,
        json={"slot_ids": [s1], "format": "online", "reason_topic": "Tham vấn trực tiếp"},
    )
    assert r_book.status_code == 201
    apt = r_book.json()["data"]
    assert apt["format"] == "offline"
    assert apt["session_type"] == "OFFLINE_PAID"
    apt_id = apt["id"]

    # 2. Double-booking same timestamp with Expert 2 MUST be blocked (409)
    r_overlap = client.post(
        "/api/v1/appointments",
        headers=h_u,
        json={"slot_ids": [s2], "format": "online"},
    )
    assert r_overlap.status_code == 409

    # 3. Price inflation on /accept MUST be blocked (422)
    r_inflate = client.post(
        f"/api/v1/professionals/me/appointments/{apt_id}/accept",
        headers=h_p1,
        json={"location_text": "Phòng 301", "price_total": "9999000"},
    )
    assert r_inflate.status_code == 422

    # 4. Pay Escrow -> update offline address -> premature start 10h early blocked (409)
    assert client.post(f"/api/v1/appointments/{apt_id}/pay", headers=h_u, json={"payment_method": "VIETQR_DEMO"}).status_code == 200
    assert client.patch(f"/api/v1/appointments/{apt_id}/location", headers=h_p1, json={"location_text": "123 Nguyễn Huệ, Q1"}).status_code == 200
    assert client.post(f"/api/v1/appointments/{apt_id}/session/start", headers=h_u).status_code == 409

    # 5. Shift into start window -> User joins -> User cannot self-cancel after joining (409)
    db = SessionLocal()
    try:
        a_obj = db.query(Appointment).filter(Appointment.id == apt_id).first()
        a_obj.scheduled_at = datetime.now(timezone.utc) + timedelta(minutes=5)
        a_obj.scheduled_end_at = a_obj.scheduled_at + timedelta(minutes=30)
        db.commit()
    finally:
        db.close()

    assert client.post(f"/api/v1/appointments/{apt_id}/session/start", headers=h_u).status_code == 200
    assert client.post(f"/api/v1/appointments/{apt_id}/cancel", headers=h_u).status_code == 409

    # Expert joins -> OFFLINE session starts; even with stale heartbeat > 5m, connection_state stays ACTIVE (not RECONNECTING!)
    r_start = client.post(f"/api/v1/appointments/{apt_id}/session/start", headers=h_p1)
    assert r_start.status_code == 200
    assert r_start.json()["data"]["delivery_mode"] == "offline"
    assert r_start.json()["data"]["timing_mode"] == "in_person_manual"

    db = SessionLocal()
    try:
        a_obj = db.query(Appointment).filter(Appointment.id == apt_id).first()
        a_obj.last_heartbeat_at = datetime.now(timezone.utc) - timedelta(minutes=20)
        db.commit()
    finally:
        db.close()
    r_snap = client.get(f"/api/v1/appointments/{apt_id}/session", headers=h_u)
    assert r_snap.status_code == 200
    assert r_snap.json()["data"]["connection_state"] == "ACTIVE"

    # 6. Expert ends early -> ended_early=True -> User opens dispute -> Ops Admin refunds via clawback (200, no 409 deadlock!)
    r_end = client.post(f"/api/v1/appointments/{apt_id}/session/end", headers=h_p1)
    assert r_end.status_code == 200
    assert r_end.json()["data"]["ended_early"] is True

    r_disp = client.post(
        f"/api/v1/appointments/{apt_id}/disputes",
        headers=h_u,
        json={"dispute_type": "SESSION_QUALITY", "reason": "Chuyên gia tự ý kết thúc phiên chỉ sau vài giây."},
    )
    assert r_disp.status_code == 201
    disp_id = r_disp.json()["data"]["id"]

    r_resolve = client.post(
        f"/api/v1/admin/disputes/{disp_id}/resolve",
        headers=h_adm,
        json={"resolution_action": "FORCE_REFUND_TO_USER", "reason": "Xác nhận chuyên gia kết thúc sớm bất thường, hoàn 100% cho khách."},
    )
    assert r_resolve.status_code == 200
    assert r_resolve.json()["data"]["refund_amount_vnd"] == 250_000

    # 7. Sessions Overview API works cleanly for both User & Expert
    r_ov_u = client.get("/api/v1/appointments/sessions-overview?scope=user", headers=h_u)
    assert r_ov_u.status_code == 200
    ov_u = r_ov_u.json()["data"]
    assert ov_u["kpis"]["total_sessions"] >= 1
    assert ov_u["kpis"]["offline_sessions"] >= 1
    assert ov_u["items"][0]["ended_early"] is True
    assert ov_u["items"][0]["location_text"] == "123 Nguyễn Huệ, Q1"

    r_ov_p = client.get("/api/v1/appointments/sessions-overview?scope=professional", headers=h_p1)
    assert r_ov_p.status_code == 200
    assert r_ov_p.json()["data"]["kpis"]["total_sessions"] >= 1

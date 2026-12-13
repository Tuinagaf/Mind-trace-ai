"""Regression tests for Backend Audit PR A (P0 & P1 Financial/State-Machine/AI Safety/Moderation)."""

from __future__ import annotations

import json
import uuid
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.core.security import create_access_token
from app.main import app
from app.models.admin_role import UserRole
from app.models.community import CommunityPost, CommunityReport
from app.models.professional import Appointment, OvertimeInvoice, Professional
from app.models.social_vip import DirectMessage, FriendRequest
from app.models.user import User
from app.repositories.user_repository import UserRepository
from app.services.escrow_service import EscrowService

Base.metadata.create_all(bind=engine)
client = TestClient(app)


def _make_user(prefix: str, *, ops_admin: bool = False, moderator: bool = False):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    db = SessionLocal()
    try:
        u = UserRepository.create_user(
            db=db,
            email=email,
            hashed_password="hashed_pw_placeholder",
            full_name=f"Audit {prefix}",
            is_verified=True,
        )
        if ops_admin:
            u.role = "admin"
            db.add(UserRole(user_id=u.id, role="ops_admin"))
        if moderator:
            db.add(UserRole(user_id=u.id, role="moderator"))
        db.commit()
        uid = u.id
    finally:
        db.close()
    token = create_access_token(uid)
    return uid, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def _make_expert(prefix: str, hourly_rate_vnd: int = 400_000):
    uid, h = _make_user(prefix)
    db = SessionLocal()
    try:
        u = db.query(User).filter(User.id == uid).first()
        u.role = "professional"
        pro = Professional(
            id=str(uuid.uuid4()),
            user_id=uid,
            title=f"ThS. {prefix}",
            bio="Chuyên gia kiểm toán",
            hourly_rate=f"{hourly_rate_vnd // 1000}k",
            hourly_rate_vnd=hourly_rate_vnd,
            specializations_json=json.dumps(["Lo âu"]),
            is_verified=True,
        )
        db.add(pro)
        db.commit()
        pid = pro.id
    finally:
        db.close()
    return uid, pid, h


def _future_half_hour(hours_ahead: int = 6) -> datetime:
    return (datetime.now(timezone.utc) + timedelta(hours=hours_ahead)).replace(
        minute=0, second=0, microsecond=0
    )


def test_p0_1_admin_list_disputes_no_nameerror_and_p1_2_p1_3_guards():
    u_id, h_u = _make_user("aud_disp_u")
    _p_uid, p_id, h_p = _make_expert("aud_disp_p")
    _a_uid, h_a = _make_user("aud_disp_a", ops_admin=True)

    t1 = _future_half_hour(6)
    t2 = t1 + timedelta(hours=2)
    r_slots = client.post(
        "/api/v1/professionals/me/slots",
        headers=h_p,
        json={"starts_at": [t1.isoformat(), t2.isoformat()], "session_type": "OFFLINE_PAID", "duration_minutes": 30},
    )
    assert r_slots.status_code == 201
    s1, s2 = r_slots.json()["data"][0]["id"], r_slots.json()["data"][1]["id"]

    apt1_id = client.post(
        "/api/v1/appointments",
        headers=h_u,
        json={"slot_ids": [s1], "format": "offline"},
    ).json()["data"]["id"]
    apt2_id = client.post(
        "/api/v1/appointments",
        headers=h_u,
        json={"slot_ids": [s2], "format": "offline"},
    ).json()["data"]["id"]

    # P0-2: Cannot end_session on PENDING_PAYMENT booking
    assert client.post(f"/api/v1/appointments/{apt1_id}/session/end", headers=h_u).status_code == 402

    # Pay apt1 into HELD_IN_ESCROW
    assert client.post(f"/api/v1/appointments/{apt1_id}/pay", headers=h_u, json={"payment_method": "DEMO_WALLET"}).status_code == 200

    # P0-2: Cannot end_session before session actually started; cannot complete_appointment while HELD_IN_ESCROW
    assert client.post(f"/api/v1/appointments/{apt1_id}/session/end", headers=h_u).status_code == 409
    assert client.post(f"/api/v1/professionals/me/appointments/{apt1_id}/complete", headers=h_p).status_code == 409

    # P1-3 Anti-IDOR: Create an overtime invoice on apt2 and try attaching it to a dispute on apt1 -> 404
    db = SessionLocal()
    try:
        other_inv = OvertimeInvoice(
            id=str(uuid.uuid4()),
            appointment_id=apt2_id,
            user_id=u_id,
            professional_id=p_id,
            overtime_seconds=600,
            billable_minutes=5,
            suggested_amount_vnd=50_000,
            final_amount_vnd=50_000,
            status="UNPAID_OVERTIME",
        )
        db.add(other_inv)
        db.commit()
        other_inv_id = other_inv.id
    finally:
        db.close()

    r_idor = client.post(
        f"/api/v1/appointments/{apt1_id}/disputes",
        headers=h_u,
        json={
            "dispute_type": "OVERTIME_DISPUTE",
            "reason": "Cố tình gắn hóa đơn của lịch khác vào tranh chấp này",
            "overtime_invoice_id": other_inv_id,
        },
    )
    assert r_idor.status_code == 404

    # Open valid dispute on apt1 -> P0-1 GET /admin/disputes MUST return 200 (not 500 NameError!)
    r_disp = client.post(
        f"/api/v1/appointments/{apt1_id}/disputes",
        headers=h_u,
        json={"dispute_type": "ESCROW_SETTLEMENT", "reason": "Kiểm tra danh sách tranh chấp admin hoạt động ổn định"},
    )
    assert r_disp.status_code == 201
    disp_id = r_disp.json()["data"]["id"]

    r_list = client.get("/api/v1/admin/disputes", headers=h_a)
    assert r_list.status_code == 200
    assert any(d["id"] == disp_id and d.get("payment_status") == "DISPUTED" for d in r_list.json()["data"])

    # Resolve dispute with FORCE_RELEASE_TO_EXPERT -> succeeds once
    r_res = client.post(
        f"/api/v1/admin/disputes/{disp_id}/resolve",
        headers=h_a,
        json={"resolution_action": "FORCE_RELEASE_TO_EXPERT", "reason": "Đã xác minh đầy đủ hai bên đã tham gia buổi tư vấn"},
    )
    assert r_res.status_code == 200

    # P1-2: Another dispute on already-RELEASED apt1 cannot double-release -> 409
    r_disp2 = client.post(
        f"/api/v1/appointments/{apt1_id}/disputes",
        headers=h_p,
        json={"dispute_type": "ESCROW_SETTLEMENT", "reason": "Thử mở tranh chấp thứ 2 để kiểm tra chặn giải ngân trùng"},
    )
    assert r_disp2.status_code == 201
    disp2_id = r_disp2.json()["data"]["id"]
    r_double = client.post(
        f"/api/v1/admin/disputes/{disp2_id}/resolve",
        headers=h_a,
        json={"resolution_action": "FORCE_RELEASE_TO_EXPERT", "reason": "Thử giải ngân lần hai phải bị chặn để bảo vệ sổ cái"},
    )
    assert r_double.status_code == 409

    # P1-6: Paying overtime invoice syncs parent Appointment.overtime_status -> BILLED_PAID
    assert client.post(f"/api/v1/appointments/overtime/{other_inv_id}/pay", headers=h_u, json={"payment_method": "DEMO_WALLET"}).status_code == 200
    db = SessionLocal()
    try:
        a2 = db.query(Appointment).filter(Appointment.id == apt2_id).first()
        assert a2.overtime_status == "BILLED_PAID"
    finally:
        db.close()


def test_p1_1_late_cancel_does_not_strand_escrow_and_p1_7_rooms_read_keeps_paused():
    u_id, h_u = _make_user("aud_late_u")
    _p_uid, p_id, h_p = _make_expert("aud_late_p")

    # Slot 2 hours from now (< 4h free_cancel_hours_before)
    t_soon = _future_half_hour(2)
    s_id = client.post(
        "/api/v1/professionals/me/slots",
        headers=h_p,
        json={"starts_at": [t_soon.isoformat()], "session_type": "OFFLINE_PAID", "duration_minutes": 30},
    ).json()["data"][0]["id"]

    apt_id = client.post(
        "/api/v1/appointments",
        headers=h_u,
        json={"slot_ids": [s_id], "format": "offline"},
    ).json()["data"]["id"]
    assert client.post(f"/api/v1/appointments/{apt_id}/pay", headers=h_u, json={"payment_method": "DEMO_WALLET"}).status_code == 200

    # Expert pauses chat thread via finish-session on PAID booking -> pauses thread WITHOUT completing paid appointment!
    r_fin = client.post(f"/api/v1/consultation-chat/rooms/{apt_id}/finish-session", headers=h_p)
    assert r_fin.status_code == 200
    assert r_fin.json()["data"]["thread_status"] == "PAUSED_BETWEEN_SESSIONS"
    assert r_fin.json()["data"]["appointment_status"] != "completed"

    # P1-7: Reading GET /consultation-chat/rooms MUST NOT silently reopen PAUSED thread!
    r_rooms = client.get("/api/v1/consultation-chat/rooms", headers=h_u)
    assert r_rooms.status_code == 200
    assert r_rooms.json()["data"][0]["thread_status"] == "PAUSED_BETWEEN_SESSIONS"
    assert r_rooms.json()["data"][0]["can_send"] is False

    # P1-1: Late user cancel (< 4h) settles Escrow (never left stuck in HELD_IN_ESCROW!)
    r_cancel = client.post(f"/api/v1/appointments/{apt_id}/cancel", headers=h_u)
    assert r_cancel.status_code == 200
    assert r_cancel.json()["data"]["payment_status"] == "RELEASED_TO_EXPERT"


def test_p0_4_p0_5_p0_6_crisis_runs_before_consent_across_all_ai_paths():
    # Fresh user has ai_sharing=False by default!
    _u_id, h_u = _make_user("aud_crisis_u")

    # 1. /chat/sessions/{id}/messages (counsel mode) with ai_sharing=False
    s_id = client.post("/api/v1/chat/sessions", headers=h_u, json={"mode": "counsel"}).json()["data"]["id"]
    r_c1 = client.post(
        f"/api/v1/chat/sessions/{s_id}/messages",
        headers=h_u,
        json={"content": "Tôi muốn tự tử, không muốn sống nữa"},
    )
    assert r_c1.status_code == 201
    d1 = r_c1.json()["data"]
    assert d1["is_crisis_signal"] is True
    assert d1["emergency_contacts"] is not None
    assert "1900" in d1["companion_message"]["content"] or "115" in d1["companion_message"]["content"]

    # 2. /ai/chat + idempotent replay (P0-4 & P0-6) with ai_sharing=False
    idem_headers = {**h_u, "Idempotency-Key": f"crisis-replay-{uuid.uuid4().hex[:8]}"}
    r_ai1 = client.post("/api/v1/ai/chat", headers=idem_headers, json={"message": "Tôi muốn tự tử ngay đêm nay"})
    assert r_ai1.status_code == 200
    assert r_ai1.json()["data"]["is_crisis_signal"] is True
    assert r_ai1.json()["data"]["emergency_contacts"] is not None

    r_ai2 = client.post("/api/v1/ai/chat", headers=idem_headers, json={"message": "Tôi muốn tự tử ngay đêm nay"})
    assert r_ai2.status_code == 200
    assert r_ai2.json()["data"]["is_crisis_signal"] is True
    assert r_ai2.json()["data"]["emergency_contacts"] is not None

    # 3. /chat/deep-questions/start (P0-5) with ai_sharing=False
    r_dq = client.post(
        "/api/v1/chat/deep-questions/start",
        headers=h_u,
        json={"statement": "Mình quá bế tắc và muốn tự tử"},
    )
    assert r_dq.status_code == 201
    dq_data = r_dq.json()["data"]
    assert dq_data["is_crisis_signal"] is True
    assert dq_data["emergency_contacts"] is not None


def test_p0_7_dm_returns_newest_messages_beyond_50():
    u1, h1 = _make_user("aud_dm_1")
    u2, _h2 = _make_user("aud_dm_2")

    db = SessionLocal()
    try:
        db.add(FriendRequest(sender_id=u1, receiver_id=u2, status="accepted"))
        base = datetime.now(timezone.utc) - timedelta(minutes=70)
        from app.core.encryption import encrypt_field

        for i in range(60):
            db.add(
                DirectMessage(
                    sender_id=u1 if i % 2 == 0 else u2,
                    receiver_id=u2 if i % 2 == 0 else u1,
                    content_encrypted=encrypt_field(f"msg_{i:02d}"),
                    message_type="text",
                    created_at=base + timedelta(minutes=i),
                )
            )
        db.commit()
    finally:
        db.close()

    r_msgs = client.get(f"/api/v1/social/messages/{u2}?limit=50", headers=h1)
    assert r_msgs.status_code == 200
    contents = [m["content"] for m in r_msgs.json()["data"]]
    assert len(contents) == 50
    assert contents[0] == "msg_10"
    assert contents[-1] == "msg_59"


def test_p0_8_author_cannot_unhide_moderator_hidden_post():
    author_id, h_author = _make_user("aud_mod_author")
    reporter_id, _h_rep = _make_user("aud_mod_rep")
    _mod_id, h_mod = _make_user("aud_mod_ops", moderator=True)

    db = SessionLocal()
    try:
        post = CommunityPost(
            id=str(uuid.uuid4()),
            author_id=author_id,
            title="Bài cần kiểm duyệt",
            content="Nội dung kiểm tra",
            tags_json="[]",
            is_anonymous=False,
            is_hidden=False,
            is_flagged=False,
        )
        db.add(post)
        db.flush()
        rep = CommunityReport(
            id=str(uuid.uuid4()),
            post_id=post.id,
            reporter_id=reporter_id,
            reason="Vi phạm quy tắc cộng đồng",
            status="pending",
        )
        db.add(rep)
        db.commit()
        post_id, rep_id = post.id, rep.id
    finally:
        db.close()

    # Moderator hides the post -> sets is_hidden=True AND is_flagged=True
    r_res = client.post(
        f"/api/v1/admin/reports/{rep_id}/resolve",
        headers=h_mod,
        json={"action": "hide_post"},
    )
    assert r_res.status_code == 200

    # Author tries to self-unhide -> BLOCKED with 403!
    r_unhide = client.patch(
        f"/api/v1/community/posts/{post_id}/hide",
        headers=h_author,
        json={"is_hidden": False},
    )
    assert r_unhide.status_code == 403

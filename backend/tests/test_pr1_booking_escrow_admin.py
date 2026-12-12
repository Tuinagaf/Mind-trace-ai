"""Comprehensive PR 1 tests: 2 Slot Types (CHAT_FREE vs Paid), Escrow Hold/Release,
Idempotent 2-Way Check-In, No-Show/Cancel Edge Cases, Overdue Debt Guard, Disputes & Ops Admin Governance."""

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
    EscrowTransaction,
    OvertimeInvoice,
    Professional,
    ProfessionalVerification,
)
from app.repositories.user_repository import UserRepository
from app.services.escrow_service import EscrowService

Base.metadata.create_all(bind=engine)
client = TestClient(app)


def _make_user(prefix: str, role: str = "user", admin_subrole: str | None = None):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    db = SessionLocal()
    try:
        user = UserRepository.create_user(
            db=db,
            email=email,
            hashed_password="hashed_pw_placeholder",
            full_name=f"User {prefix}",
            is_verified=True,
        )
        user.role = role
        db.flush()
        if admin_subrole:
            db.add(UserRole(user_id=user.id, role=admin_subrole))
        db.commit()
        uid = user.id
    finally:
        db.close()
    token = create_access_token(uid)
    return uid, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def _make_verified_pro(prefix: str, hourly_rate: str = "600000"):
    uid, headers = _make_user(prefix, role="professional")
    db = SessionLocal()
    try:
        pro = Professional(
            user_id=uid,
            title=f"ThS. {prefix}",
            bio="Chuyên gia tham vấn tâm lý.",
            hourly_rate=hourly_rate,
            hourly_rate_vnd=int(hourly_rate),
            specializations_json=json.dumps(["lo-au", "stress"], ensure_ascii=False),
            is_verified=True,
            is_demonstration_data=False,
        )
        db.add(pro)
        db.flush()
        db.add(
            ProfessionalVerification(
                professional_id=pro.id,
                license_number=f"LIC-{uuid.uuid4().hex[:6]}",
                issuing_authority="Sở Y Tế",
                verification_status="approved",
            )
        )
        db.commit()
        pro_id = pro.id
    finally:
        db.close()
    return uid, pro_id, headers


def _future_iso(days: int = 2, hour: int = 9, minute: int = 0) -> str:
    dt = (datetime.now(timezone.utc) + timedelta(days=days)).replace(
        hour=hour, minute=minute, second=0, microsecond=0
    )
    return dt.isoformat()


def test_two_slot_types_chat_free_instant_confirm_and_no_mixing():
    """CHAT_FREE confirms immediately at 0đ; cannot mix CHAT_FREE + OFFLINE_PAID in one booking."""
    _, _, pro_h = _make_verified_pro("pro_types", hourly_rate="600000")
    _, user_h = _make_user("user_types")

    s_free = _future_iso(days=3, hour=9, minute=0)
    s_paid = _future_iso(days=3, hour=9, minute=30)

    r1 = client.post(
        "/api/v1/professionals/me/slots",
        headers=pro_h,
        json={"starts_at": [s_free], "session_type": "CHAT_FREE", "duration_minutes": 30},
    )
    assert r1.status_code == 201, r1.text
    free_slot = r1.json()["data"][0]
    assert free_slot["session_type"] == "CHAT_FREE"
    assert free_slot["price_vnd"] == 0

    r2 = client.post(
        "/api/v1/professionals/me/slots",
        headers=pro_h,
        json={"starts_at": [s_paid], "session_type": "OFFLINE_PAID", "duration_minutes": 30},
    )
    assert r2.status_code == 201, r2.text
    paid_slot = r2.json()["data"][0]
    assert paid_slot["session_type"] == "OFFLINE_PAID"
    assert paid_slot["price_vnd"] == 300000

    # Mixing free & paid in one booking -> 422
    r_mix = client.post(
        "/api/v1/appointments",
        headers=user_h,
        json={"slot_ids": [free_slot["id"], paid_slot["id"]], "format": "online"},
    )
    assert r_mix.status_code == 422, r_mix.text

    # Booking CHAT_FREE -> confirmed immediately, 0đ, NOT_REQUIRED
    r_free_book = client.post(
        "/api/v1/appointments",
        headers=user_h,
        json={"slot_ids": [free_slot["id"]], "format": "online"},
    )
    assert r_free_book.status_code == 201, r_free_book.text
    apt = r_free_book.json()["data"]
    assert apt["session_type"] == "CHAT_FREE"
    assert apt["status"] == "accepted"
    assert apt["payment_status"] == "NOT_REQUIRED"
    assert apt["price_vnd"] == 0


def test_paid_escrow_hold_idempotent_and_two_way_checkin_release():
    """Paid booking -> idempotent pay into HELD_IN_ESCROW -> only releases when BOTH check in."""
    pro_uid, pro_id, pro_h = _make_verified_pro("pro_escrow", hourly_rate="600000")
    user_uid, user_h = _make_user("user_escrow")

    # Create slot 2 days out, then move scheduled_at inside check-in window for testing
    r_slot = client.post(
        "/api/v1/professionals/me/slots",
        headers=pro_h,
        json={"starts_at": [_future_iso(days=2, hour=10, minute=0)], "session_type": "OFFLINE_PAID"},
    )
    assert r_slot.status_code == 201
    slot_id = r_slot.json()["data"][0]["id"]

    r_book = client.post(
        "/api/v1/appointments",
        headers=user_h,
        json={"slot_ids": [slot_id], "format": "offline"},
    )
    assert r_book.status_code == 201
    apt = r_book.json()["data"]
    apt_id = apt["id"]
    assert apt["payment_status"] == "PENDING_PAYMENT"
    assert apt["price_vnd"] == 300000

    # Pay 3 times (idempotency test) -> only 1 ESCROW_HOLD ledger row
    for _ in range(3):
        r_pay = client.post(
            f"/api/v1/appointments/{apt_id}/pay",
            headers={**user_h, "Idempotency-Key": f"pay-key-{apt_id}"},
            json={"payment_method": "VIETQR_DEMO"},
        )
        assert r_pay.status_code == 200, r_pay.text
        assert r_pay.json()["data"]["payment_status"] == "HELD_IN_ESCROW"

    db = SessionLocal()
    try:
        holds = (
            db.query(EscrowTransaction)
            .filter(EscrowTransaction.appointment_id == apt_id, EscrowTransaction.tx_type == "ESCROW_HOLD")
            .all()
        )
        assert len(holds) == 1
        pro = db.query(Professional).filter(Professional.id == pro_id).first()
        assert pro.wallet_held_vnd == 300000
        assert pro.wallet_available_vnd == 0
    finally:
        db.close()

    # Check-in too early (2 days before) -> 409
    r_early = client.post(f"/api/v1/appointments/{apt_id}/check-in", headers=user_h)
    assert r_early.status_code == 409

    # Move scheduled_at to 5 minutes from now (inside [-15m, +15m] window)
    db = SessionLocal()
    try:
        a = db.query(Appointment).filter(Appointment.id == apt_id).first()
        a.scheduled_at = datetime.now(timezone.utc) + timedelta(minutes=5)
        db.commit()
    finally:
        db.close()

    # User checks in first -> STILL HELD_IN_ESCROW!
    r_u_in = client.post(f"/api/v1/appointments/{apt_id}/check-in", headers=user_h)
    assert r_u_in.status_code == 200, r_u_in.text
    d1 = r_u_in.json()["data"]
    assert d1["user_checked_in_at"] is not None
    assert d1["expert_checked_in_at"] is None
    assert d1["payment_status"] == "HELD_IN_ESCROW"

    # Expert checks in twice (idempotent!) -> RELEASED_TO_EXPERT exactly once!
    for _ in range(2):
        r_e_in = client.post(f"/api/v1/appointments/{apt_id}/check-in", headers=pro_h)
        assert r_e_in.status_code == 200, r_e_in.text
        d2 = r_e_in.json()["data"]
        assert d2["both_checked_in"] is True
        assert d2["payment_status"] == "RELEASED_TO_EXPERT"

    r_wallet = client.get("/api/v1/professionals/me/wallet", headers=pro_h)
    assert r_wallet.status_code == 200
    w = r_wallet.json()["data"]
    assert w["wallet_available_vnd"] == 300000
    assert w["wallet_held_vnd"] == 0


def test_no_show_edge_cases_and_free_cancellation_refund():
    """Verify EXPERT_NO_SHOW (100% refund), USER_NO_SHOW (release), EXPIRED_NO_SHOW (refund), and >=4h cancel refund."""
    _, pro_id, pro_h = _make_verified_pro("pro_edge", hourly_rate="400000")
    _, user_h = _make_user("user_edge")

    base = (datetime.now(timezone.utc) + timedelta(days=3)).replace(hour=8, minute=0, second=0, microsecond=0)
    starts = [(base + timedelta(minutes=30 * i)).isoformat() for i in range(4)]
    r_slots = client.post(
        "/api/v1/professionals/me/slots",
        headers=pro_h,
        json={"starts_at": starts, "session_type": "CALL_PAID"},
    )
    assert r_slots.status_code == 201
    slot_ids = [s["id"] for s in r_slots.json()["data"]]

    apt_ids = []
    for sid in slot_ids:
        rb = client.post("/api/v1/appointments", headers=user_h, json={"slot_ids": [sid], "format": "online"})
        assert rb.status_code == 201
        aid = rb.json()["data"]["id"]
        rp = client.post(f"/api/v1/appointments/{aid}/pay", headers=user_h, json={"payment_method": "DEMO_WALLET"})
        assert rp.status_code == 200
        apt_ids.append(aid)

    apt_exp_ns, apt_usr_ns, apt_both_ns, apt_cancel = apt_ids
    past_30m = datetime.now(timezone.utc) - timedelta(minutes=30)

    db = SessionLocal()
    try:
        a1 = db.query(Appointment).filter(Appointment.id == apt_exp_ns).first()
        a1.scheduled_at = past_30m
        a1.user_checked_in_at = past_30m  # User showed up, expert didn't

        a2 = db.query(Appointment).filter(Appointment.id == apt_usr_ns).first()
        a2.scheduled_at = past_30m
        a2.expert_checked_in_at = past_30m  # Expert showed up, user didn't

        a3 = db.query(Appointment).filter(Appointment.id == apt_both_ns).first()
        a3.scheduled_at = past_30m  # Neither showed up
        db.commit()

        EscrowService.settle_all_due_appointments(db)
        db.refresh(a1)
        db.refresh(a2)
        db.refresh(a3)
        assert a1.no_show_outcome == "EXPERT_NO_SHOW"
        assert a1.payment_status == "REFUNDED_TO_USER"
        assert a2.no_show_outcome == "USER_NO_SHOW"
        assert a2.payment_status == "RELEASED_TO_EXPERT"
        assert a3.no_show_outcome == "EXPIRED_NO_SHOW"
        assert a3.payment_status == "REFUNDED_TO_USER"
    finally:
        db.close()

    # Cancel >= 4h before scheduled_at -> auto-refund 100%
    r_cancel = client.post(f"/api/v1/appointments/{apt_cancel}/cancel", headers=user_h)
    assert r_cancel.status_code == 200, r_cancel.text
    cdata = r_cancel.json()["data"]
    assert cdata["payment_status"] == "REFUNDED_TO_USER"
    assert cdata["refund_info"]["refunded"] is True


def test_overdue_overtime_blocks_booking_until_paid_and_admin_dispute_rbac():
    """UNPAID_OVERTIME blocks new booking (402) until paid; Ops Admin resolves dispute with PARTIAL_SPLIT + AuditLog."""
    _, pro_id, pro_h = _make_verified_pro("pro_debt", hourly_rate="600000")
    user_uid, user_h = _make_user("user_debt")
    _, editor_h = _make_user("editor_no_fin", role="admin", admin_subrole="content_editor")
    _, ops_h = _make_user("ops_fin", role="admin", admin_subrole="ops_admin")

    # Content editor MUST be forbidden (403) from billing overview
    assert client.get("/api/v1/admin/billing/overview", headers=editor_h).status_code == 403
    assert client.get("/api/v1/admin/billing/overview", headers=ops_h).status_code == 200

    # Create 2 slots: one for paid+dispute, one to test overdue debt block
    r_s = client.post(
        "/api/v1/professionals/me/slots",
        headers=pro_h,
        json={
            "starts_at": [_future_iso(days=4, hour=11, minute=0), _future_iso(days=4, hour=12, minute=0)],
            "session_type": "OFFLINE_PAID",
        },
    )
    assert r_s.status_code == 201
    s1, s2 = [s["id"] for s in r_s.json()["data"]]

    rb1 = client.post("/api/v1/appointments", headers=user_h, json={"slot_ids": [s1], "format": "offline"})
    assert rb1.status_code == 201
    apt1_id = rb1.json()["data"]["id"]
    assert client.post(f"/api/v1/appointments/{apt1_id}/pay", headers=user_h, json={}).status_code == 200

    # Seed an UNPAID_OVERTIME invoice for this user
    db = SessionLocal()
    try:
        inv = OvertimeInvoice(
            appointment_id=apt1_id,
            user_id=user_uid,
            professional_id=pro_id,
            overtime_seconds=600,
            billable_minutes=10,
            suggested_amount_vnd=100000,
            final_amount_vnd=100000,
            status="UNPAID_OVERTIME",
        )
        db.add(inv)
        db.commit()
        inv_id = inv.id
    finally:
        db.close()

    # Booking s2 MUST be blocked with HTTP 402 OVERDUE_OVERTIME
    r_blocked = client.post("/api/v1/appointments", headers=user_h, json={"slot_ids": [s2], "format": "offline"})
    assert r_blocked.status_code == 402, r_blocked.text
    assert r_blocked.json()["error"]["code"] == "OVERDUE_OVERTIME"

    # Pay overtime invoice -> immediately unblocks booking!
    r_pay_ot = client.post(f"/api/v1/appointments/overtime/{inv_id}/pay", headers=user_h, json={"payment_method": "VIETQR_DEMO"})
    assert r_pay_ot.status_code == 200, r_pay_ot.text
    assert r_pay_ot.json()["data"]["status"] == "PAID"

    r_unblocked = client.post("/api/v1/appointments", headers=user_h, json={"slot_ids": [s2], "format": "offline"})
    assert r_unblocked.status_code == 201, r_unblocked.text

    # Open dispute on apt1 -> freezes HELD_IN_ESCROW to DISPUTED
    r_disp = client.post(
        f"/api/v1/appointments/{apt1_id}/disputes",
        headers=user_h,
        json={"dispute_type": "CHECKIN_NO_SHOW", "reason": "Mạng bị rớt nên không bấm check-in kịp giờ hẹn"},
    )
    assert r_disp.status_code == 201, r_disp.text
    disp_id = r_disp.json()["data"]["id"]

    # Ops Admin resolves with PARTIAL_SPLIT (150k refund / 150k release)
    r_res = client.post(
        f"/api/v1/admin/disputes/{disp_id}/resolve",
        headers=ops_h,
        json={
            "resolution_action": "PARTIAL_SPLIT",
            "refund_amount_vnd": 150000,
            "release_amount_vnd": 150000,
            "reason": "Chia 50/50 do lỗi mạng bất khả kháng từ phía khách hàng",
        },
    )
    assert r_res.status_code == 200, r_res.text
    assert r_res.json()["data"]["status"] == "RESOLVED"

    # Verify AuditLog created
    db = SessionLocal()
    try:
        logs = db.query(AdminAuditLog).filter(AdminAuditLog.action == "booking_dispute_resolved").all()
        assert len(logs) >= 1
    finally:
        db.close()

    # Update dynamic policy as ops_admin
    r_pol = client.put(
        "/api/v1/admin/billing/policies",
        headers=ops_h,
        json={"free_cancel_hours_before": 2, "reason": "Thử nghiệm chính sách hủy miễn phí trước 2 giờ"},
    )
    assert r_pol.status_code == 200, r_pol.text
    assert r_pol.json()["data"]["free_cancel_hours_before"] == 2

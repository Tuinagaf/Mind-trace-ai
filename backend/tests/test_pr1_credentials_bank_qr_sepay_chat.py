"""Tests for PR 1: Expert Credentials Privacy, Bank/QR Settings (User/Expert/Admin),
Admin Bank QR Checkout + SePay Webhook Idempotency, and Legacy Consultation Chat Normalization.
"""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.database import SessionLocal
from app.main import app
from app.models.admin_role import UserRole
from app.models.professional import (
    Appointment,
    ConsultationThread,
    ExpertAppointmentMessage,
    ExpertSlot,
    Professional,
)
from app.models.user import User
from app.services.session_timer_service import SessionTimerService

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


def _grant_role(user_id: str, role: str) -> None:
    db = SessionLocal()
    try:
        u = db.query(User).filter(User.id == user_id).first()
        if u and role == "ops_admin":
            u.role = "admin"
        db.add(UserRole(user_id=user_id, role=role))
        db.commit()
    finally:
        db.close()


def test_credentials_hidden_from_public_but_visible_to_admin():
    admin_uid, admin_h = _register_and_login("pr1_adm_cred")
    _grant_role(admin_uid, "ops_admin")

    pro_uid, pro_h = _register_and_login("pr1_pro_cred")
    # Upload degree evidence image
    ev_res = client.post(
        "/api/v1/professionals/me/degree-evidence",
        headers=pro_h,
        files={"file": ("degree.png", b"\x89PNG\r\n\x1a\n" + b"\x00" * 32, "image/png")},
    )
    assert ev_res.status_code == 201, ev_res.text
    degree_url = ev_res.json()["data"]["degree_evidence_url"]
    assert degree_url.startswith("/api/v1/me/profile/avatar/")

    reg_res = client.post(
        "/api/v1/professionals/register",
        headers=pro_h,
        json={
            "title": "ThS. Tâm lý học Lâm sàng",
            "bio": "Hơn 7 năm tham vấn tâm lý cá nhân và quản trị căng thẳng.",
            "hourly_rate": "400.000 VNĐ",
            "specializations": ["Lo âu", "Căng thẳng"],
            "license_number": "CCHN-SECRET-998877",
            "issuing_authority": "Bộ Y Tế",
            "specialization_text": "Tâm lý lâm sàng",
            "education": "Thạc sĩ Tâm lý học",
            "experience_years": 7,
            "workplace": "Phòng khám An Bình",
            "introduction": "Đồng hành cùng khách hàng vượt qua giai đoạn khó khăn.",
            "degree_name": "Bằng Thạc sĩ Tâm lý học Lâm sàng",
            "degree_institution": "ĐH KHXH&NV TP.HCM",
            "degree_year": 2019,
            "degree_number": "DEG-SECRET-554433",
            "degree_evidence_url": degree_url,
        },
    )
    assert reg_res.status_code == 201, reg_res.text
    pro_id = reg_res.json()["data"]["professional_id"]

    # Admin inspects full credentials endpoint
    cred_res = client.get(f"/api/v1/admin/experts/{pro_id}/credentials", headers=admin_h)
    assert cred_res.status_code == 200, cred_res.text
    cred = cred_res.json()["data"]
    assert cred["degree_name"] == "Bằng Thạc sĩ Tâm lý học Lâm sàng"
    assert cred["degree_institution"] == "ĐH KHXH&NV TP.HCM"
    assert cred["degree_year"] == 2019
    assert cred["degree_number"] == "DEG-SECRET-554433"
    assert cred["degree_evidence_url"] == degree_url
    assert cred["license_number"] == "CCHN-SECRET-998877"

    # Admin approves expert
    rev_res = client.post(
        f"/api/v1/admin/experts/{pro_id}/review",
        headers=admin_h,
        json={"decision": "approved", "reason": "Hồ sơ bằng cấp đầy đủ hợp lệ"},
    )
    assert rev_res.status_code == 200, rev_res.text

    # Public profile MUST NOT leak private degree number, degree evidence url, license number, or bank fields
    pub_res = client.get(f"/api/v1/experts/{pro_id}")
    assert pub_res.status_code == 200, pub_res.text
    pub_raw = pub_res.text
    for secret in ("DEG-SECRET-554433", "CCHN-SECRET-998877", "degree_evidence_url", "degree_number", "bank_account"):
        assert secret not in pub_raw, f"Public profile leaked {secret}"


def test_user_expert_admin_bank_qr_and_sepay_webhook_idempotent():
    admin_uid, admin_h = _register_and_login("pr1_adm_pay")
    _grant_role(admin_uid, "ops_admin")
    pro_uid, pro_h = _register_and_login("pr1_pro_pay")
    user_uid, user_h = _register_and_login("pr1_usr_pay")

    # 1. User configures refund bank account + QR
    u_bank = client.put(
        "/api/v1/me/bank-account",
        headers=user_h,
        json={
            "bank_name": "Vietcombank",
            "bank_bin": "970436",
            "bank_account_number": "1010 2020 3030",
            "bank_account_holder": "NGUYEN THI HOAN",
        },
    )
    assert u_bank.status_code == 200, u_bank.text
    assert u_bank.json()["data"]["bank_account_number"] == "101020203030"

    u_qr = client.post(
        "/api/v1/me/bank-qr",
        headers=user_h,
        files={"file": ("u_qr.png", b"\x89PNG\r\n\x1a\n" + b"\x00" * 32, "image/png")},
    )
    assert u_qr.status_code == 200, u_qr.text
    assert u_qr.json()["data"]["bank_qr_url"].startswith("/api/v1/me/profile/avatar/")

    # 2. Admin configures intermediate Escrow Bank + QR + SePay enabled
    adm_qr = client.post(
        "/api/v1/admin/billing/escrow-qr",
        headers=admin_h,
        files={"file": ("escrow_qr.png", b"\x89PNG\r\n\x1a\n" + b"\x00" * 32, "image/png")},
    )
    assert adm_qr.status_code == 200, adm_qr.text
    escrow_qr_url = adm_qr.json()["data"]["escrow_qr_url"]

    pol_res = client.put(
        "/api/v1/admin/billing/policies",
        headers=admin_h,
        json={
            "escrow_bank_name": "MB Bank",
            "escrow_bank_bin": "970422",
            "escrow_bank_account_number": "888899990000",
            "escrow_bank_account_holder": "MIND TRACE ESCROW ADMIN",
            "sepay_enabled": True,
            "reason": "Cập nhật tài khoản Escrow trung gian & bật SePay",
        },
    )
    assert pol_res.status_code == 200, pol_res.text
    assert pol_res.json()["data"]["escrow_bank_account_number"] == "888899990000"
    assert pol_res.json()["data"]["sepay_enabled"] is True

    # 3. Create verified expert, configure expert payout bank + QR, create paid slot
    reg = client.post(
        "/api/v1/professionals/register",
        headers=pro_h,
        json={
            "title": "TS. Tâm lý SePay",
            "bio": "Chuyên gia tham vấn trực tuyến.",
            "hourly_rate": "500.000 VNĐ",
            "specializations": ["Căng thẳng"],
            "license_number": "CCHN-SEPAY-01",
            "issuing_authority": "Sở Y Tế",
            "specialization_text": "Tâm lý",
            "education": "Tiến sĩ Tâm lý",
            "experience_years": 5,
            "introduction": "Giới thiệu chuyên môn.",
        },
    )
    pro_id = reg.json()["data"]["professional_id"]
    client.post(
        f"/api/v1/admin/experts/{pro_id}/review",
        headers=admin_h,
        json={"decision": "approved", "reason": "Hợp lệ"},
    )
    # Re-login expert to refresh role in token
    db = SessionLocal()
    try:
        p = db.query(Professional).filter(Professional.id == pro_id).first()
        assert p is not None
        p.is_verified = True
        u_pro = db.query(User).filter(User.id == pro_uid).first()
        u_pro.role = "professional"
        db.commit()
    finally:
        db.close()

    pro_bank = client.put(
        "/api/v1/professionals/me/bank-account",
        headers=pro_h,
        json={
            "bank_name": "Techcombank",
            "bank_bin": "970407",
            "bank_account_number": "1903 1111 2222",
            "bank_account_holder": "TS TAM LY SEPAY",
        },
    )
    assert pro_bank.status_code == 200, pro_bank.text
    assert pro_bank.json()["data"]["bank_account_number"] == "190311112222"

    # Admin wallet list includes expert payout bank account
    w_res = client.get("/api/v1/admin/billing/wallets", headers=admin_h)
    assert w_res.status_code == 200, w_res.text
    pro_w = next(w for w in w_res.json()["data"] if w["professional_id"] == pro_id)
    assert pro_w["bank_account"]["bank_account_number"] == "190311112222"

    # Expert creates a paid slot tomorrow
    slot_start = (datetime.now(timezone.utc) + timedelta(days=1)).replace(minute=0, second=0, microsecond=0)
    s_res = client.post(
        "/api/v1/professionals/me/slots",
        headers=pro_h,
        json={"starts_at": [slot_start.isoformat()], "session_type": "CALL_PAID", "duration_minutes": 30},
    )
    assert s_res.status_code == 201, s_res.text
    slot_id = s_res.json()["data"][0]["id"]

    # User books paid slot -> PENDING_PAYMENT with payment_reference_code
    b_res = client.post(
        "/api/v1/appointments",
        headers=user_h,
        json={"slot_ids": [slot_id], "format": "online", "reason_topic": "Cần tư vấn quản trị lo âu"},
    )
    assert b_res.status_code == 201, b_res.text
    apt_data = b_res.json()["data"]
    apt_id = apt_data["id"]
    ref_code = apt_data["payment_reference_code"]
    assert ref_code and ref_code.startswith("MT")
    assert apt_data["payment_status"] == "PENDING_PAYMENT"

    # Checkout detail includes Admin's Escrow QR & Bank details
    esc_res = client.get(f"/api/v1/appointments/{apt_id}/escrow", headers=user_h)
    assert esc_res.status_code == 200, esc_res.text
    esc = esc_res.json()["data"]
    assert esc["escrow_bank"]["account_number"] == "888899990000"
    assert esc["escrow_bank"]["qr_url"] == escrow_qr_url
    assert esc["escrow_bank"]["transfer_content"] == ref_code

    # SePay webhook rejects invalid API key when configured
    old_key = settings.SEPAY_WEBHOOK_API_KEY
    settings.SEPAY_WEBHOOK_API_KEY = "test-sepay-secret-key"
    try:
        bad_wh = client.post(
            "/api/v1/payments/sepay/webhook",
            headers={"Authorization": "Apikey wrong-key"},
            json={"id": "tx-001", "transferType": "in", "transferAmount": apt_data["price_vnd"], "content": f"CK {ref_code}"},
        )
        assert bad_wh.status_code == 401

        # Valid SePay webhook moves booking to HELD_IN_ESCROW
        ok_wh = client.post(
            "/api/v1/payments/sepay/webhook",
            headers={"Authorization": "Apikey test-sepay-secret-key"},
            json={"id": "tx-001", "transferType": "in", "transferAmount": apt_data["price_vnd"], "content": f"CHUYEN KHOAN {ref_code} MINDTRACE"},
        )
        assert ok_wh.status_code == 200, ok_wh.text
        assert ok_wh.json()["data"]["matched"] is True
        assert ok_wh.json()["data"]["action"] == "escrow_held"

        # Replaying same webhook is 100% idempotent
        replay_wh = client.post(
            "/api/v1/payments/sepay/webhook",
            headers={"Authorization": "Apikey test-sepay-secret-key"},
            json={"id": "tx-001", "transferType": "in", "transferAmount": apt_data["price_vnd"], "content": f"CHUYEN KHOAN {ref_code}"},
        )
        assert replay_wh.status_code == 200
        assert replay_wh.json()["data"]["action"] == "already_paid_idempotent"
    finally:
        settings.SEPAY_WEBHOOK_API_KEY = old_key

    # Verify escrow status is now HELD_IN_ESCROW
    esc_after = client.get(f"/api/v1/appointments/{apt_id}/escrow", headers=user_h).json()["data"]
    assert esc_after["payment_status"] == "HELD_IN_ESCROW"
    assert esc_after["status"] == "accepted"


def test_legacy_chat_cleanup_and_latest_tail_messages():
    admin_uid, admin_h = _register_and_login("pr1_adm_chat")
    _grant_role(admin_uid, "ops_admin")
    pro_uid, pro_h = _register_and_login("pr1_pro_chat")
    user_uid, user_h = _register_and_login("pr1_usr_chat")

    # Seed verified expert + stale completed appointment + active legacy thread + >50 messages
    db = SessionLocal()
    try:
        u_pro = db.query(User).filter(User.id == pro_uid).first()
        u_pro.role = "professional"
        pro = Professional(
            user_id=pro_uid,
            title="ThS. Chat Cleanup",
            bio="Test",
            hourly_rate="300k",
            specializations_json='["Căng thẳng"]',
            is_verified=True,
        )
        db.add(pro)
        db.flush()
        apt_old = Appointment(
            user_id=user_uid,
            professional_id=pro.id,
            scheduled_at=datetime.now(timezone.utc) - timedelta(days=2),
            scheduled_time=(datetime.now(timezone.utc) - timedelta(days=2)).isoformat(),
            format="online",
            session_type="CHAT_FREE",
            status="completed",
            price_total="0",
            price_vnd=0,
        )
        db.add(apt_old)
        db.flush()
        stale_thread = ConsultationThread(
            user_id=user_uid,
            professional_id=pro.id,
            active_appointment_id=apt_old.id,
            status="ACTIVE",
        )
        db.add(stale_thread)
        db.commit()

        # Run legacy cleanup -> stale thread with zero active appointments must be paused
        summary = SessionTimerService.cleanup_legacy_threads(db)
        assert summary["paused_stale_threads"] >= 1
        db.refresh(stale_thread)
        assert stale_thread.status == "PAUSED_BETWEEN_SESSIONS"

        # Now create a fresh active appointment + reopen thread + add 60 messages
        apt_new = Appointment(
            user_id=user_uid,
            professional_id=pro.id,
            scheduled_at=datetime.now(timezone.utc) + timedelta(hours=2),
            scheduled_time=(datetime.now(timezone.utc) + timedelta(hours=2)).isoformat(),
            format="online",
            session_type="CHAT_FREE",
            status="accepted",
            price_total="0",
            price_vnd=0,
        )
        db.add(apt_new)
        db.flush()
        stale_thread.active_appointment_id = apt_new.id
        stale_thread.status = "ACTIVE"
        from app.core.encryption import encrypt_field

        base_t = datetime.now(timezone.utc) - timedelta(minutes=70)
        for i in range(60):
            db.add(
                ExpertAppointmentMessage(
                    appointment_id=apt_new.id,
                    thread_id=stale_thread.id,
                    sender_role="user",
                    content=encrypt_field(f"msg-{i:02d}"),
                    created_at=base_t + timedelta(seconds=i),
                )
            )
        db.commit()
        old_id = apt_old.id
        new_id = apt_new.id
    finally:
        db.close()

    # Fetching with tail=true, limit=50 returns latest 50 (msg-10 .. msg-59), NOT oldest 50!
    msgs_res = client.get(f"/api/v1/consultation-chat/rooms/{new_id}/messages?limit=50&offset=0&tail=true", headers=user_h)
    assert msgs_res.status_code == 200, msgs_res.text
    msgs = msgs_res.json()["data"]
    assert len(msgs) == 50
    assert msgs[0]["content"] == "msg-10"
    assert msgs[-1]["content"] == "msg-59"

    # Sending a message using the OLD completed appointment id promotes to active_appointment_id seamlessly!
    send_res = client.post(
        f"/api/v1/consultation-chat/rooms/{old_id}/messages",
        headers=user_h,
        json={"content": "Tin nhắn sau khi nâng cấp logic"},
    )
    assert send_res.status_code == 201, send_res.text
    assert send_res.json()["data"]["content"] == "Tin nhắn sau khi nâng cấp logic"

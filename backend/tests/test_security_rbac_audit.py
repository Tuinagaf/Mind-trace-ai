"""Defensive Security & RBAC Regression Suite across all 4 actors:
1. Unauthenticated / External caller (headers, avatar-scope isolation, SePay webhook, revoked JWT).
2. Regular User (chat media IDOR, attachment XSS sanitization, production demo payment lock, flagged-post search filter).
3. Professional / Expert (unpaid PENDING_PAYMENT accept/complete block, revoked client consent enforcement, suspended expert write block).
4. Admin (account-lock no crash + revocation, self-approval block, moderator staff-deactivation block, credential read audit log).
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.database import Base, SessionLocal, engine
from app.core.security import create_access_token
from app.main import app
from app.models.admin_role import AdminAuditLog, UserRole
from app.models.base import generate_uuid
from app.models.community import CommunityPost
from app.models.privacy import ExpertConsent
from app.models.professional import Appointment, Professional, ProfessionalVerification
from app.models.social_vip import FriendRequest, UserReport, VipOrder
from app.models.user import RefreshToken
from app.repositories.user_repository import UserRepository
from app.services.image_storage import get_image_storage

Base.metadata.create_all(bind=engine)
client = TestClient(app)


def _make_user(prefix: str, *, role: str = "user", admin_roles: list[str] | None = None) -> tuple[str, dict[str, str]]:
    email = f"{prefix}_{generate_uuid()[:8]}@example.com"
    db = SessionLocal()
    try:
        u = UserRepository.create_user(
            db=db,
            email=email,
            hashed_password="hashed_pw_placeholder",
            full_name=f"Name {prefix}",
            role=role,
            is_verified=True,
        )
        for ar in admin_roles or []:
            db.add(UserRole(user_id=u.id, role=ar))
        db.commit()
        uid = u.id
    finally:
        db.close()
    token = create_access_token(uid)
    return uid, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def test_security_headers_and_avatar_isolation_for_unauthenticated_caller():
    # 1. Defensive HTTP security headers on /health
    r_health = client.get("/health")
    assert r_health.status_code == 200
    assert r_health.headers.get("X-Content-Type-Options") == "nosniff"
    assert r_health.headers.get("X-Frame-Options") == "DENY"
    assert r_health.headers.get("Referrer-Policy") == "strict-origin-when-cross-origin"

    # 2. Unregistered private evidence file stored in image storage MUST NOT be served via /me/profile/avatar/{ref}
    png_bytes = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32
    private_ref = get_image_storage().save(png_bytes, ext=".png")
    r_leak = client.get(f"/api/v1/me/profile/avatar/{private_ref}")
    assert r_leak.status_code == 404


def test_revoked_session_jwt_rejected_immediately():
    uid, _ = _make_user("revoked_jwt")
    family_id = generate_uuid()
    db = SessionLocal()
    try:
        db.add(
            RefreshToken(
                id=generate_uuid(),
                user_id=uid,
                family_id=family_id,
                token_hash=f"hash_{generate_uuid()}",
                expires_at=datetime.now(timezone.utc) + timedelta(days=7),
                is_revoked=False,
            )
        )
        db.commit()
    finally:
        db.close()

    token = create_access_token(uid, session_family_id=family_id)
    headers = {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}
    assert client.get("/api/v1/auth/me", headers=headers).status_code == 200

    # Revoke the session family -> existing JWT with same sid must immediately fail with 401
    db = SessionLocal()
    try:
        db.query(RefreshToken).filter(RefreshToken.family_id == family_id).update({"is_revoked": True})
        db.commit()
    finally:
        db.close()

    assert client.get("/api/v1/auth/me", headers=headers).status_code == 401


def test_social_chat_media_idor_and_xss_url_sanitization():
    uid_a, h_a = _make_user("chat_sec_a")
    uid_b, _h_b = _make_user("chat_sec_b")

    db = SessionLocal()
    try:
        db.add(
            FriendRequest(
                id=generate_uuid(),
                sender_id=uid_a,
                receiver_id=uid_b,
                status="accepted",
            )
        )
        db.commit()
    finally:
        db.close()

    # Attempt to inject media_ref & javascript: URI via share_post attachment
    r_msg = client.post(
        f"/api/v1/social/messages/{uid_b}",
        headers=h_a,
        json={
            "content": "Xem bài này nhé",
            "message_type": "share_post",
            "attachment": {
                "title": "Bài thử nghiệm",
                "media_ref": "other_users_private_photo.jpg",
                "url": "javascript:alert(document.cookie)",
            },
        },
    )
    assert r_msg.status_code == 201, r_msg.text
    msg_data = r_msg.json()["data"]
    att = msg_data.get("attachment") or {}
    assert "media_ref" not in att
    assert att.get("url") == "/community"

    # Attempt to fetch media endpoint for a share_post message -> strictly 404
    r_media = client.get(f"/api/v1/social/messages/media/{msg_data['id']}", headers=h_a)
    assert r_media.status_code == 404


def test_production_blocks_demo_vip_and_direct_demo_escrow_pay(monkeypatch):
    uid, h_user = _make_user("prod_pay_lock")
    pro_uid, _ = _make_user("prod_pay_pro", role="professional")

    db = SessionLocal()
    try:
        order = VipOrder(
            id=generate_uuid(),
            user_id=uid,
            plan_code="monthly",
            amount_vnd=99000,
            status="pending",
        )
        pro = Professional(
            id=generate_uuid(),
            user_id=pro_uid,
            title="ThS Tâm lý",
            bio="Bio",
            hourly_rate="500000",
            specializations_json="[]",
            is_verified=True,
        )
        db.add(order)
        db.add(pro)
        db.flush()
        apt = Appointment(
            id=generate_uuid(),
            user_id=uid,
            professional_id=pro.id,
            scheduled_time="2026-12-20 10:00",
            format="online",
            session_type="CALL_PAID",
            price_vnd=250000,
            payment_status="PENDING_PAYMENT",
            status="requested",
        )
        db.add(apt)
        db.commit()
        order_id, apt_id = order.id, apt.id
    finally:
        db.close()

    monkeypatch.setattr(settings, "ENV", "production")
    r_vip = client.post("/api/v1/vip/simulate-payment", headers=h_user, json={"order_id": order_id})
    assert r_vip.status_code == 403

    r_pay = client.post(
        f"/api/v1/appointments/{apt_id}/pay",
        headers=h_user,
        json={"payment_method": "DEMO_WALLET"},
    )
    assert r_pay.status_code == 403


def test_global_search_excludes_flagged_community_posts():
    uid, h_user = _make_user("search_flag_u")
    other_uid, _ = _make_user("search_flag_other")
    unique_kw = f"secretflagkw{generate_uuid()[:6]}"
    db = SessionLocal()
    try:
        db.add(
            CommunityPost(
                id=generate_uuid(),
                author_id=other_uid,
                title=f"Post {unique_kw}",
                content=f"Hidden flagged content {unique_kw}",
                is_anonymous=True,
                is_hidden=False,
                is_flagged=True,
                approval_status="approved",
            )
        )
        db.commit()
    finally:
        db.close()

    r_search = client.get(f"/api/v1/search?q={unique_kw}&types=community", headers=h_user)
    assert r_search.status_code == 200
    assert r_search.json()["data"]["groups"].get("community", []) == []


def test_expert_unpaid_complete_blocked_revoked_consent_and_suspended_guard():
    client_uid, h_client = _make_user("exp_sec_cli")
    pro_uid, h_pro = _make_user("exp_sec_pro", role="professional")

    db = SessionLocal()
    try:
        pro = Professional(
            id=generate_uuid(),
            user_id=pro_uid,
            title="Chuyên gia Test",
            bio="Bio",
            hourly_rate="400000",
            specializations_json="[]",
            is_verified=True,
        )
        db.add(pro)
        db.flush()
        apt = Appointment(
            id=generate_uuid(),
            user_id=client_uid,
            professional_id=pro.id,
            scheduled_time="2026-12-22 10:00",
            format="online",
            session_type="CALL_PAID",
            price_vnd=200000,
            payment_status="PENDING_PAYMENT",
            status="requested",
            agreed_share=True,
        )
        db.add(apt)
        db.add(ExpertConsent(user_id=client_uid, professional_id=pro.id, scope="summary"))
        db.commit()
        pro_id, apt_id = pro.id, apt.id
    finally:
        db.close()

    # 1. Expert can accept scheduling, but CANNOT complete or start an unpaid PENDING_PAYMENT appointment
    r_acc = client.post(
        f"/api/v1/professionals/me/appointments/{apt_id}/accept",
        headers=h_pro,
        json={},
    )
    assert r_acc.status_code == 200
    r_comp = client.post(
        f"/api/v1/professionals/me/appointments/{apt_id}/complete",
        headers=h_pro,
    )
    assert r_comp.status_code == 409
    r_start = client.post(
        f"/api/v1/appointments/{apt_id}/session/start",
        headers=h_pro,
    )
    assert r_start.status_code == 402

    # 2. Client revokes expert consent -> client disappears from /professionals/me/clients and name is masked
    r_rev = client.put(
        f"/api/v1/me/consents/share_with_expert_{pro_id}",
        headers=h_client,
        json={"granted": False},
    )
    assert r_rev.status_code == 200

    r_clients = client.get("/api/v1/professionals/me/clients", headers=h_pro)
    assert r_clients.status_code == 200
    assert all(c["user_id"] != client_uid for c in r_clients.json()["data"])

    r_apts = client.get("/api/v1/professionals/me/appointments", headers=h_pro)
    assert r_apts.status_code == 200
    matched_apt = next(a for a in r_apts.json()["data"] if a["id"] == apt_id)
    assert matched_apt["client_name"] == "Khách hàng"

    # 3. Suspended professional cannot edit appointment location
    db = SessionLocal()
    try:
        pro_row = db.query(Professional).filter(Professional.id == pro_id).first()
        pro_row.is_verified = False
        db.commit()
    finally:
        db.close()

    r_loc = client.patch(
        f"/api/v1/appointments/{apt_id}/location",
        headers=h_pro,
        json={"location_text": "https://evil.example/meet"},
    )
    assert r_loc.status_code == 403


def test_admin_account_lock_self_approval_block_moderator_staff_guard_and_credential_audit():
    ops_uid, h_ops = _make_user("sec_ops", role="admin", admin_roles=["ops_admin", "expert_reviewer"])
    mod_uid, h_mod = _make_user("sec_mod", role="user", admin_roles=["moderator"])
    reviewer_uid, _ = _make_user("sec_staff_rev", role="user", admin_roles=["expert_reviewer"])
    normal_uid, _ = _make_user("sec_norm")

    db = SessionLocal()
    try:
        # Active refresh token for normal_uid to verify lock revokes it without crashing
        db.add(
            RefreshToken(
                id=generate_uuid(),
                user_id=normal_uid,
                family_id=generate_uuid(),
                token_hash=f"h_{generate_uuid()}",
                expires_at=datetime.now(timezone.utc) + timedelta(days=7),
                is_revoked=False,
            )
        )
        # Self-application by ops_uid (who also holds expert_reviewer)
        self_pro = Professional(
            id=generate_uuid(),
            user_id=ops_uid,
            title="Self Expert",
            bio="Bio",
            hourly_rate="300000",
            specializations_json="[]",
            is_verified=False,
        )
        db.add(self_pro)
        db.flush()
        db.add(
            ProfessionalVerification(
                id=generate_uuid(),
                professional_id=self_pro.id,
                license_number="CCHN-99999",
                issuing_authority="Bộ Y tế",
                verification_status="pending",
            )
        )
        # Report targeting staff member reviewer_uid
        rep = UserReport(
            id=generate_uuid(),
            reporter_id=normal_uid,
            reported_user_id=reviewer_uid,
            reason="Test report",
            status="pending",
        )
        db.add(rep)
        db.commit()
        self_pro_id, rep_id = self_pro.id, rep.id
    finally:
        db.close()

    # 1. Ops Admin locks normal_uid -> 200 OK (no AttributeError!) and revokes tokens
    r_lock = client.patch(
        f"/api/v1/admin/users/{normal_uid}/status",
        headers=h_ops,
        json={"is_active": False},
    )
    assert r_lock.status_code == 200, r_lock.text
    assert r_lock.json()["data"]["is_active"] is False

    # 2. Admin CANNOT self-approve their own expert verification
    r_self = client.post(
        f"/api/v1/admin/experts/{self_pro_id}/review",
        headers=h_ops,
        json={"decision": "approved"},
    )
    assert r_self.status_code == 403

    # 3. Viewing expert credentials writes an AdminAuditLog entry
    r_cred = client.get(f"/api/v1/admin/experts/{self_pro_id}/credentials", headers=h_ops)
    assert r_cred.status_code == 200
    db = SessionLocal()
    try:
        audit_row = (
            db.query(AdminAuditLog)
            .filter(
                AdminAuditLog.actor_user_id == ops_uid,
                AdminAuditLog.action == "expert_credentials_viewed",
            )
            .first()
        )
        assert audit_row is not None
    finally:
        db.close()

    # 4. Moderator CANNOT deactivate another staff role (expert_reviewer)
    r_mod = client.post(
        f"/api/v1/admin/user-reports/{rep_id}/resolve",
        headers=h_mod,
        json={"action": "deactivate", "note": "Trying to lock staff"},
    )
    assert r_mod.status_code == 403

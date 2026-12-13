"""Regression tests for Backend Audit PR B (Auth, Devices, Consents, AI Context, Wellness, Admin, Community, Social, VIP, Notifications)."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.core.encryption import encrypt_field
from app.core.security import create_access_token, get_password_hash, hash_refresh_token
from app.main import app
from app.models.admin_role import AdminAuditLog, UserRole
from app.models.community import CommunityPost
from app.models.companion import ChatSession, Conversation, Message, SessionInsight
from app.models.privacy import ConsentSetting
from app.models.professional import Appointment, Professional, ProfessionalVerification
from app.models.social_vip import FriendRequest, UserReport, VipOrder
from app.models.system import Notification
from app.models.user import DeviceToken, RefreshToken, User, UserProfile
from app.models.wellness import EmotionCheckin
from app.repositories.user_repository import UserRepository
from app.services.context_builder import build_context
from app.services.notification_service import resolve_notification_meta
from app.services.session_analysis_service import analyze_session
from app.services.wellness_signals import aggregate_wellness_signals

Base.metadata.create_all(bind=engine)
client = TestClient(app)


def _create_user(prefix: str, password: str = "Passw0rd123!", role: str = "user") -> tuple[str, str, dict]:
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    db = SessionLocal()
    try:
        u = UserRepository.create_user(
            db=db,
            email=email,
            hashed_password=get_password_hash(password),
            full_name=f"User {prefix}",
            is_verified=True,
        )
        u.role = role
        db.commit()
        uid = u.id
    finally:
        db.close()
    token = create_access_token(uid)
    return uid, email, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def _grant_admin_role(user_id: str, role: str) -> None:
    db = SessionLocal()
    try:
        db.add(UserRole(user_id=user_id, role=role))
        db.commit()
    finally:
        db.close()


def test_inactive_user_cannot_login_returns_403():
    uid, email, _ = _create_user("prb_inactive")
    db = SessionLocal()
    try:
        u = db.query(User).filter(User.id == uid).first()
        u.is_active = False
        db.commit()
    finally:
        db.close()

    res = client.post(
        "/api/v1/auth/login",
        headers={"X-Client-Platform": "ios"},
        json={"email": email, "password": "Passw0rd123!"},
    )
    assert res.status_code == 403, res.text
    assert res.json()["success"] is False


def test_revoke_other_sessions_without_sid_is_safe_noop():
    uid, _, headers = _create_user("prb_nosid")
    db = SessionLocal()
    try:
        rt = RefreshToken(
            user_id=uid,
            token_hash=hash_refresh_token(f"raw-{uuid.uuid4().hex}"),
            family_id=f"fam-{uuid.uuid4().hex[:8]}",
            platform="ios",
            expires_at=datetime.now(timezone.utc) + timedelta(days=7),
            is_revoked=False,
        )
        db.add(rt)
        db.commit()
        rt_id = rt.id
    finally:
        db.close()

    res = client.post("/api/v1/auth/sessions/revoke-others", headers=headers)
    assert res.status_code == 200, res.text
    assert res.json()["data"]["revoked_sessions"] == 0

    db = SessionLocal()
    try:
        still_active = db.query(RefreshToken).filter(RefreshToken.id == rt_id).first()
        assert still_active is not None and still_active.is_revoked is False
    finally:
        db.close()


def test_shared_device_push_token_reassignment_no_500():
    uid_a, _, headers_a = _create_user("prb_dev_a")
    uid_b, _, headers_b = _create_user("prb_dev_b")
    shared_token = f"ExponentPushToken[{uuid.uuid4().hex}]"

    r1 = client.post(
        "/api/v1/devices/register",
        headers=headers_a,
        json={"platform": "ios", "push_token": shared_token, "app_version": "1.0.0"},
    )
    assert r1.status_code == 201, r1.text

    r2 = client.post(
        "/api/v1/devices/register",
        headers=headers_b,
        json={"platform": "ios", "push_token": shared_token, "app_version": "1.0.1"},
    )
    assert r2.status_code == 201, r2.text

    db = SessionLocal()
    try:
        dev = db.query(DeviceToken).filter(DeviceToken.push_token == shared_token).first()
        assert dev is not None
        assert dev.user_id == uid_b
        assert dev.app_version == "1.0.1"
    finally:
        db.close()


def test_expert_consent_404_on_unknown_pro_and_revoke_blocks_client_detail():
    u_id, _, u_h = _create_user("prb_consent_u")
    p_uid, _, p_h = _create_user("prb_consent_p", role="professional")

    # Unknown professional -> 404 (not Postgres FK 500)
    r_missing = client.post("/api/v1/me/expert-consents/nonexistent-pro-id", headers=u_h)
    assert r_missing.status_code == 404, r_missing.text

    db = SessionLocal()
    try:
        pro = Professional(
            user_id=p_uid,
            title="ThS. Tâm lý",
            bio="Kinh nghiệm 5 năm",
            hourly_rate="500000",
            specializations_json='["Lo âu"]',
            is_verified=True,
        )
        db.add(pro)
        db.flush()
        pro_id = pro.id
        sched = datetime.now(timezone.utc) + timedelta(days=1)
        apt = Appointment(
            user_id=u_id,
            professional_id=pro_id,
            scheduled_time=sched,
            scheduled_at=sched,
            status="confirmed",
            agreed_share=True,
            created_at=datetime.now(timezone.utc) - timedelta(minutes=10),
        )
        db.add(apt)
        db.commit()
    finally:
        db.close()

    # Grant consent -> synced to ConsentSetting
    assert client.post(f"/api/v1/me/expert-consents/{pro_id}", headers=u_h).status_code == 200
    assert client.get(f"/api/v1/professionals/me/clients/{u_id}", headers=p_h).status_code == 200

    # Revoke consent -> overrides older agreed_share appointment and syncs ConsentSetting
    assert client.delete(f"/api/v1/me/expert-consents/{pro_id}", headers=u_h).status_code == 200
    r_after = client.get(f"/api/v1/professionals/me/clients/{u_id}", headers=p_h)
    assert r_after.status_code == 403, r_after.text

    db = SessionLocal()
    try:
        cs = (
            db.query(ConsentSetting)
            .filter(
                ConsentSetting.user_id == u_id,
                ConsentSetting.key == f"share_with_expert_{pro_id}",
            )
            .first()
        )
        assert cs is not None and cs.granted is False
    finally:
        db.close()


def test_analyze_session_skips_non_counsel_and_empty_sessions_and_context_strips_marker():
    uid, _, _ = _create_user("prb_ai_ctx")
    db = SessionLocal()
    try:
        now = datetime.now(timezone.utc)
        conv = Conversation(user_id=uid, title="PR B Test Conv")
        db.add(conv)
        db.flush()
        s_screen = ChatSession(user_id=uid, mode="screening", status="closed", closed_at=now)
        s_empty = ChatSession(user_id=uid, mode="counsel", status="closed", closed_at=now)
        s_marker = ChatSession(user_id=uid, mode="counsel", status="open")
        db.add_all([s_screen, s_empty, s_marker])
        db.flush()
        db.add(
            Message(
                conversation_id=conv.id,
                session_id=s_screen.id,
                sender_type="user",
                content=encrypt_field("Tôi hơi lo âu"),
            )
        )
        db.add(
            Message(
                conversation_id=conv.id,
                session_id=s_marker.id,
                sender_type="assistant",
                content=encrypt_field('Bạn hãy hít thở sâu nhé.\n\n__WELLNESS_SHARE__:[{"id":"breath_446"}]'),
            )
        )
        db.commit()

        assert analyze_session(db, s_screen.id) is None
        assert analyze_session(db, s_empty.id) is None
        assert db.query(SessionInsight).filter(SessionInsight.session_id.in_([s_screen.id, s_empty.id])).count() == 0

        ctx = build_context(db, user_id=uid, session_id=s_marker.id)
        assert len(ctx["turns"]) == 1
        assert "__WELLNESS_SHARE__" not in ctx["turns"][0]["content"]
        assert "Bạn hãy hít thở sâu nhé." in ctx["turns"][0]["content"]
    finally:
        db.close()


def test_wellness_signals_includes_local_day_none_checkins_today():
    uid, _, _ = _create_user("prb_well_sig")
    db = SessionLocal()
    try:
        db.add(
            EmotionCheckin(
                user_id=uid,
                mood_score=2,
                mood_label="Mệt mỏi",
                energy_level=2,
                tz_source="unknown",
                tz_name=None,
                local_day=None,
            )
        )
        db.commit()
        agg = aggregate_wellness_signals(db, uid)
        assert agg["today_checkin"]["count"] >= 1
        assert agg["today_checkin"]["low_energy_today"] is True
    finally:
        db.close()


def test_ops_admin_moderation_access_user_report_hardening_and_appeal_kpi():
    ops1_id, _, ops1_h = _create_user("prb_ops1", role="admin")
    ops2_id, _, ops2_h = _create_user("prb_ops2", role="admin")
    reporter_id, _, _ = _create_user("prb_rep")
    target_id, _, _ = _create_user("prb_target")
    pro_uid, _, _ = _create_user("prb_appeal_pro", role="professional")
    _grant_admin_role(ops1_id, "ops_admin")
    _grant_admin_role(ops2_id, "ops_admin")

    # Pure ops_admin (no moderator role) can access moderation endpoints
    assert client.get("/api/v1/admin/community/knowledge-posts", headers=ops1_h).status_code == 200
    assert client.get("/api/v1/admin/ai-safety/config", headers=ops1_h).status_code == 200
    assert client.get("/api/v1/admin/user-reports", headers=ops1_h).status_code == 200

    db = SessionLocal()
    try:
        rt = RefreshToken(
            user_id=target_id,
            token_hash=hash_refresh_token(f"t-{uuid.uuid4().hex}"),
            family_id=f"fam-{uuid.uuid4().hex[:8]}",
            platform="ios",
            expires_at=datetime.now(timezone.utc) + timedelta(days=7),
            is_revoked=False,
        )
        rep_normal = UserReport(
            reporter_id=reporter_id,
            reported_user_id=target_id,
            reason="Quấy rối",
            grant_chat_access=True,
            status="pending",
        )
        rep_admin = UserReport(
            reporter_id=reporter_id,
            reported_user_id=ops2_id,
            reason="Thử khóa admin",
            grant_chat_access=True,
            status="pending",
        )
        pro = Professional(
            user_id=pro_uid,
            title="Chuyên gia",
            bio="Bio",
            hourly_rate="500000",
            specializations_json='["Stress"]',
            is_verified=False,
        )
        db.add_all([rt, rep_normal, rep_admin, pro])
        db.flush()
        ver = ProfessionalVerification(
            professional_id=pro.id,
            license_number="LIC-1",
            issuing_authority="BYT",
            verification_status="suspended",
            suspended_by=ops1_id,
            suspended_at=datetime.now(timezone.utc) - timedelta(hours=4),
            appeal_status="open",
            appeal_deadline=datetime.now(timezone.utc) + timedelta(days=5),
        )
        db.add(ver)
        db.commit()
        rep_normal_id, rep_admin_id, rt_id, pro_id = rep_normal.id, rep_admin.id, rt.id, pro.id
    finally:
        db.close()

    # Cannot deactivate an ops_admin -> 403
    r_adm_block = client.post(
        f"/api/v1/admin/user-reports/{rep_admin_id}/resolve",
        headers=ops1_h,
        json={"action": "deactivate", "note": "Thử khóa"},
    )
    assert r_adm_block.status_code == 403, r_adm_block.text

    # Deactivate normal user -> revokes refresh tokens; second resolve -> 409
    r_ok = client.post(
        f"/api/v1/admin/user-reports/{rep_normal_id}/resolve",
        headers=ops1_h,
        json={"action": "deactivate", "note": "Vi phạm nghiêm trọng"},
    )
    assert r_ok.status_code == 200, r_ok.text
    r_dup = client.post(
        f"/api/v1/admin/user-reports/{rep_normal_id}/resolve",
        headers=ops1_h,
        json={"action": "dismiss"},
    )
    assert r_dup.status_code == 409, r_dup.text

    # Decide appeal -> sets reviewed_at & reviewed_by -> quality KPI has avg_appeal_resolution_hours
    r_app = client.post(
        f"/api/v1/admin/experts/{pro_id}/appeal-decision",
        headers=ops2_h,
        json={"decision": "overturned"},
    )
    assert r_app.status_code == 200, r_app.text

    r_kpi = client.get("/api/v1/admin/stats/quality", headers=ops2_h)
    assert r_kpi.status_code == 200, r_kpi.text
    assert r_kpi.json()["data"]["avg_appeal_resolution_hours"] is not None

    db = SessionLocal()
    try:
        rt_after = db.query(RefreshToken).filter(RefreshToken.id == rt_id).first()
        assert rt_after is not None and rt_after.is_revoked is True
        target_after = db.query(User).filter(User.id == target_id).first()
        assert target_after is not None and target_after.is_active is False
        ver_after = db.query(ProfessionalVerification).filter(ProfessionalVerification.professional_id == pro_id).first()
        assert ver_after is not None and ver_after.reviewed_at is not None and ver_after.reviewed_by == ops2_id
    finally:
        db.close()


def test_community_topic_all_likes_sync_pending_visibility_and_report_notify():
    author_id, _, author_h = _create_user("prb_comm_a")
    stranger_id, _, stranger_h = _create_user("prb_comm_s")
    ops_id, _, ops_h = _create_user("prb_comm_ops", role="admin")
    _grant_admin_role(ops_id, "ops_admin")

    # topic=all returns 200
    r_all = client.get("/api/v1/community/posts?topic=all", headers=stranger_h)
    assert r_all.status_code == 200, r_all.text

    # Pending knowledge post hidden from stranger on reactions & save
    r_kn = client.post(
        "/api/v1/community/posts",
        headers=author_h,
        json={
            "title": "Bài kiến thức chờ duyệt",
            "content": "Nội dung chia sẻ kiến thức về giấc ngủ lành mạnh.",
            "topic_code": "knowledge",
            "is_anonymous": False,
            "tags": ["knowledge"],
        },
    )
    assert r_kn.status_code == 201, r_kn.text
    kn_id = r_kn.json()["data"]["id"]
    assert client.get(f"/api/v1/community/posts/{kn_id}/reactions", headers=stranger_h).status_code == 404
    assert client.post(f"/api/v1/community/posts/{kn_id}/save", headers=stranger_h).status_code == 404

    # ops_admin approves once -> 200; second review -> 409
    r_rev1 = client.post(
        f"/api/v1/admin/community/knowledge-posts/{kn_id}/review",
        headers=ops_h,
        json={"decision": "approve"},
    )
    assert r_rev1.status_code == 200, r_rev1.text
    r_rev2 = client.post(
        f"/api/v1/admin/community/knowledge-posts/{kn_id}/review",
        headers=ops_h,
        json={"decision": "reject"},
    )
    assert r_rev2.status_code == 409, r_rev2.text

    # Reaction syncs post.likes_count
    r_react = client.post(
        f"/api/v1/community/posts/{kn_id}/reactions",
        headers=stranger_h,
        json={"kind": "empathy"},
    )
    assert r_react.status_code == 200, r_react.text
    db = SessionLocal()
    try:
        p = db.query(CommunityPost).filter(CommunityPost.id == kn_id).first()
        assert p is not None and p.likes_count == 1
    finally:
        db.close()

    # Reporting post notifies ops_admin
    r_rep = client.post(
        f"/api/v1/community/posts/{kn_id}/report",
        headers=stranger_h,
        json={"reason": "spam", "details": "Kiểm tra thông báo admin"},
    )
    assert r_rep.status_code == 200, r_rep.text
    db = SessionLocal()
    try:
        notif = (
            db.query(Notification)
            .filter(Notification.user_id == ops_id, Notification.title == "Báo cáo cộng đồng mới")
            .first()
        )
        assert notif is not None
    finally:
        db.close()


def test_social_privacy_respected_in_search_and_friend_request_idempotency():
    u1_id, _, u1_h = _create_user("prb_priv_u1")
    u2_id, _, u2_h = _create_user("prb_priv_u2")
    secret_token = f"SecretBioMarker{uuid.uuid4().hex[:6]}"

    db = SessionLocal()
    try:
        prof = db.query(UserProfile).filter(UserProfile.user_id == u1_id).first()
        if not prof:
            prof = UserProfile(user_id=u1_id)
            db.add(prof)
        prof.bio = f"Bio bí mật {secret_token}"
        prof.profile_visibility = "private"
        db.commit()
    finally:
        db.close()

    # Stranger cannot find u1 by private bio
    r_search = client.get(f"/api/v1/social/users/search?q={secret_token}", headers=u2_h)
    assert r_search.status_code == 200
    assert all(item["id"] != u1_id for item in r_search.json()["data"])

    # Friend request -> decline -> second respond returns 409
    r_send = client.post("/api/v1/social/friends/request", headers=u2_h, json={"receiver_id": u1_id})
    assert r_send.status_code == 201
    req_id = r_send.json()["data"]["id"]

    assert client.patch(f"/api/v1/social/friends/requests/{req_id}", headers=u1_h, json={"action": "decline"}).status_code == 200
    assert client.patch(f"/api/v1/social/friends/requests/{req_id}", headers=u1_h, json={"action": "accept"}).status_code == 409

    # Re-opening declined request creates notification again
    r_resend = client.post("/api/v1/social/friends/request", headers=u2_h, json={"receiver_id": u1_id})
    assert r_resend.status_code == 201


def test_vip_status_returns_latest_expiry_and_pr1_pr2_notification_meta():
    uid, _, headers = _create_user("prb_vip")
    now = datetime.now(timezone.utc)
    longer_exp = now + timedelta(days=90)
    shorter_exp = now + timedelta(days=15)

    db = SessionLocal()
    try:
        # Older order has longer expiry; newer order has shorter expiry
        o_old = VipOrder(
            user_id=uid,
            plan_code="quarterly",
            amount_vnd=249000,
            status="paid",
            payment_ref=f"DEMO-{uuid.uuid4().hex[:8]}",
            expires_at=longer_exp,
            created_at=now - timedelta(days=2),
        )
        o_new = VipOrder(
            user_id=uid,
            plan_code="monthly",
            amount_vnd=99000,
            status="paid",
            payment_ref=f"DEMO-{uuid.uuid4().hex[:8]}",
            expires_at=shorter_exp,
            created_at=now - timedelta(days=1),
        )
        db.add_all([o_old, o_new])
        db.commit()
    finally:
        db.close()

    res = client.get("/api/v1/vip/status", headers=headers)
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["is_vip"] is True
    assert data["active_plan"] == "quarterly"

    # All 12 PR 1 + PR 2 notification titles resolve to dedicated non-dashboard routes
    pr1_pr2_titles = [
        "Thanh toán tạm giữ thành công",
        "Đã giải ngân học phí tham vấn",
        "Đã hoàn tiền lịch hẹn",
        "Có khiếu nại lịch hẹn mới",
        "Kết quả xử lý khiếu nại",
        "Đã tất toán phí phát sinh",
        "Cập nhật công nợ quá giờ",
        "Đã đến giờ tham vấn",
        "Đã hết thời gian đặt lịch",
        "Phiên trò chuyện đã tạm dừng",
        "Phát sinh phí quá giờ tham vấn",
        "Phiên tham vấn đã được quản trị viên chốt",
    ]
    for t in pr1_pr2_titles:
        meta = resolve_notification_meta(t, "info")
        assert meta["action_url"] != "/dashboard", f"Missing route meta for: {t}"

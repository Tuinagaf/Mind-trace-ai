"""TDD tests for granular Privacy Consent v2 (consent_settings, consent_history, gates, admin consented_n)."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi.testclient import TestClient

from app.core.database import SessionLocal
from app.core.rate_limit import get_rate_limiter
from app.main import app
from app.models.admin_role import ActivityEvent, AdminAuditLog, UserRole
from app.models.professional import Professional
from app.models.user import User

client = TestClient(app)


def _reset_rl() -> None:
    rl = get_rate_limiter()
    if hasattr(rl, "_buckets"):
        rl._buckets.clear()


def _make_user(prefix: str, *, ops_admin: bool = False) -> tuple[str, dict]:
    _reset_rl()
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    pw = "ConsentV2Pass123!"
    r_reg = client.post(
        "/api/v1/auth/register",
        headers={"X-Client-Platform": "ios"},
        json={"email": email, "password": pw, "full_name": f"User {prefix}"},
    )
    assert r_reg.status_code in (200, 201), r_reg.text
    r_log = client.post(
        "/api/v1/auth/login",
        headers={"X-Client-Platform": "ios"},
        json={"email": email, "password": pw},
    )
    assert r_log.status_code == 200, r_log.text
    token = r_log.json()["data"]["access_token"]
    headers = {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}
    me = client.get("/api/v1/auth/me", headers=headers).json()["data"]
    uid = me["id"]

    if ops_admin:
        db = SessionLocal()
        try:
            u = db.query(User).filter(User.id == uid).first()
            u.role = "admin"
            db.add(UserRole(user_id=uid, role="ops_admin"))
            db.commit()
        finally:
            db.close()

    return uid, headers


def test_consent_v2_defaults_off_toggle_on_off_and_history_without_admin_audit():
    """Mặc định tắt cho mọi mục chia sẻ/AI/analytics; bật rồi tắt được; ghi consent_history, không ghi admin_audit_logs."""
    uid, headers = _make_user("cv2_def")

    r_get = client.get("/api/v1/me/consents", headers=headers)
    assert r_get.status_code == 200, r_get.text
    data = r_get.json()["data"]
    assert "items" in data, f"Missing granular items list in /me/consents: {data}"
    by_key = {item["key"]: item for item in data["items"]}

    for k in ("ai_deep_questions", "anonymous_analytics", "community_profile_public"):
        assert k in by_key, f"Missing consent key {k}"
        assert by_key[k]["granted"] is False

    # Count admin_audit_logs before
    db = SessionLocal()
    try:
        admin_audit_before = db.query(AdminAuditLog).count()
    finally:
        db.close()

    # Toggle ON
    r_on = client.put(
        "/api/v1/me/consents/ai_deep_questions",
        headers=headers,
        json={"granted": True},
    )
    assert r_on.status_code == 200, r_on.text
    on_data = r_on.json()["data"]
    assert on_data["key"] == "ai_deep_questions"
    assert on_data["granted"] is True
    assert on_data["granted_at"] is not None

    # Toggle OFF
    r_off = client.put(
        "/api/v1/me/consents/ai_deep_questions",
        headers=headers,
        json={"granted": False},
    )
    assert r_off.status_code == 200, r_off.text
    off_data = r_off.json()["data"]
    assert off_data["granted"] is False
    assert off_data["revoked_at"] is not None

    # Verify consent_history recorded both transitions and admin_audit_logs untouched
    from app.models.privacy import ConsentHistory

    db = SessionLocal()
    try:
        hist = (
            db.query(ConsentHistory)
            .filter(ConsentHistory.user_id == uid, ConsentHistory.key == "ai_deep_questions")
            .order_by(ConsentHistory.changed_at.asc())
            .all()
        )
        assert [h.granted for h in hist] == [True, False]
        admin_audit_after = db.query(AdminAuditLog).count()
        assert admin_audit_after == admin_audit_before
    finally:
        db.close()


def test_anonymous_analytics_gate_blocks_activity_events_when_off_and_records_when_on():
    """Tắt anonymous_analytics (mặc định) -> không ghi activity_events; bật -> ghi activity_events."""
    uid, headers = _make_user("cv2_act")
    from app.services.activity_service import compute_activity_user_hash

    u_hash = compute_activity_user_hash(uid)
    assert u_hash is not None
    today_utc = datetime.now(timezone.utc).date()

    # Mặc định tắt: gọi /auth/me KHÔNG ghi activity_events
    r1 = client.get("/api/v1/auth/me", headers=headers)
    assert r1.status_code == 200
    db = SessionLocal()
    try:
        cnt_off = (
            db.query(ActivityEvent)
            .filter(ActivityEvent.user_id_hash == u_hash, ActivityEvent.day == today_utc)
            .count()
        )
        assert cnt_off == 0
    finally:
        db.close()

    # Bật anonymous_analytics -> gọi /auth/me ghi 1 bản ghi
    r_grant = client.put(
        "/api/v1/me/consents/anonymous_analytics",
        headers=headers,
        json={"granted": True},
    )
    assert r_grant.status_code == 200, r_grant.text

    r2 = client.get("/api/v1/auth/me", headers=headers)
    assert r2.status_code == 200
    db = SessionLocal()
    try:
        cnt_on = (
            db.query(ActivityEvent)
            .filter(ActivityEvent.user_id_hash == u_hash, ActivityEvent.day == today_utc)
            .count()
        )
        assert cnt_on == 1
    finally:
        db.close()


def test_ai_deep_questions_gate_returns_403_envelope_when_off_and_200_when_on():
    """Tắt ai_deep_questions -> POST /api/v1/ai/deep-questions trả 403 error envelope; bật -> 200."""
    _uid, headers = _make_user("cv2_deep")

    r_denied = client.post(
        "/api/v1/ai/deep-questions",
        headers=headers,
        json={"context": "Dạo này mình hay trăn trở về công việc."},
    )
    assert r_denied.status_code == 403, r_denied.text
    body = r_denied.json()
    assert body["success"] is False
    assert "error" in body and body["error"]["code"] == "AUTH_FORBIDDEN"

    # Bật ai_deep_questions -> 200
    r_on = client.put(
        "/api/v1/me/consents/ai_deep_questions",
        headers=headers,
        json={"granted": True},
    )
    assert r_on.status_code == 200

    r_ok = client.post(
        "/api/v1/ai/deep-questions",
        headers=headers,
        json={"context": "Dạo này mình hay trăn trở về công việc."},
    )
    assert r_ok.status_code == 200, r_ok.text
    ok_body = r_ok.json()
    assert ok_body["success"] is True
    assert isinstance(ok_body["data"]["questions"], list)
    assert len(ok_body["data"]["questions"]) >= 1


def test_admin_stats_include_consented_n():
    """Thống kê admin (/admin/stats/traffic và /admin/stats/retention) trả kèm consented_n."""
    _admin_id, admin_h = _make_user("cv2_adm", ops_admin=True)
    _u_id, u_h = _make_user("cv2_stat_u")

    # User opts into anonymous_analytics and opens app
    assert (
        client.put(
            "/api/v1/me/consents/anonymous_analytics",
            headers=u_h,
            json={"granted": True},
        ).status_code
        == 200
    )
    assert client.get("/api/v1/auth/me", headers=u_h).status_code == 200

    today_iso = datetime.now(timezone.utc).date().isoformat()
    r_tr = client.get(
        f"/api/v1/admin/stats/traffic?from={today_iso}&to={today_iso}&granularity=day",
        headers=admin_h,
    )
    assert r_tr.status_code == 200, r_tr.text
    tr_items = r_tr.json()["data"]
    assert len(tr_items) >= 1
    assert "consented_n" in tr_items[0]
    assert tr_items[0]["consented_n"] >= 1

    r_ret = client.get("/api/v1/admin/stats/retention", headers=admin_h)
    assert r_ret.status_code == 200, r_ret.text
    ret_data = r_ret.json()["data"]
    assert "consented_n" in ret_data
    assert ret_data["consented_n"] >= 1
    assert "consented_n" in ret_data["overall"]


def test_share_with_expert_key_reuses_expert_consents():
    """Key share_with_expert_<professional_id> đồng bộ với bảng expert_consents."""
    pro_uid, _ = _make_user("cv2_pro")
    uid, headers = _make_user("cv2_client")

    db = SessionLocal()
    try:
        pro = Professional(
            user_id=pro_uid,
            title="Chuyên gia tâm lý",
            bio="Kinh nghiệm tham vấn tâm lý.",
            hourly_rate=500000,
            specializations_json="[]",
            is_verified=True,
        )
        db.add(pro)
        db.commit()
        db.refresh(pro)
        pro_id = pro.id
    finally:
        db.close()

    key = f"share_with_expert_{pro_id}"
    r_on = client.put(f"/api/v1/me/consents/{key}", headers=headers, json={"granted": True})
    assert r_on.status_code == 200, r_on.text
    assert r_on.json()["data"]["granted"] is True

    from app.models.privacy import ExpertConsent

    db = SessionLocal()
    try:
        ec = (
            db.query(ExpertConsent)
            .filter(
                ExpertConsent.user_id == uid,
                ExpertConsent.professional_id == pro_id,
                ExpertConsent.revoked_at.is_(None),
            )
            .first()
        )
        assert ec is not None
    finally:
        db.close()

    r_off = client.put(f"/api/v1/me/consents/{key}", headers=headers, json={"granted": False})
    assert r_off.status_code == 200, r_off.text
    assert r_off.json()["data"]["granted"] is False

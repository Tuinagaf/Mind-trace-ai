"""Tests for B1 (Daily Tarot), B2 (Admin Broadcast), B3 (Admin User Status & Ops),
B4 (Expert Profile, Days Off, Encrypted Client Notes), B5 (Social Messenger),
B6 (VIP Demo Orders), and B7 (Audited Emergency Access)."""

from fastapi.testclient import TestClient

from app.core.database import SessionLocal
from app.core.rate_limit import reset_rate_limiter_for_tests
from app.main import app
from app.models.admin_role import AdminAuditLog
from scripts.seed_demo_e2e import (
    DEMO_ADMIN_EMAIL,
    DEMO_EXPERT_EMAIL,
    DEMO_PASSWORD,
    DEMO_USER_EMAIL,
    seed_demo_e2e,
)

client = TestClient(app)


def _login(email: str, password: str) -> dict:
    reset_rate_limiter_for_tests()
    res = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
        headers={"X-Client-Platform": "ios"},
    )
    assert res.status_code == 200, res.text
    return {
        "Authorization": f"Bearer {res.json()['data']['access_token']}",
        "X-Client-Platform": "ios",
    }


def test_b1_to_b7_end_to_end():
    db = SessionLocal()
    try:
        info = seed_demo_e2e(db)
    finally:
        db.close()

    user_h = _login(DEMO_USER_EMAIL, DEMO_PASSWORD)
    expert_h = _login(DEMO_EXPERT_EMAIL, DEMO_PASSWORD)
    admin_h = _login(DEMO_ADMIN_EMAIL, DEMO_PASSWORD)

    # B1: Daily Tarot — 3 free draws/day then 429; VIP unlocks unlimited
    st0 = client.get("/api/v1/tarot/daily/status", headers=user_h)
    assert st0.status_code == 200
    assert st0.json()["data"]["daily_limit"] == 3
    for _ in range(3):
        dr = client.post("/api/v1/tarot/daily/draw", headers=user_h)
        assert dr.status_code == 200, dr.text
    dr4 = client.post("/api/v1/tarot/daily/draw", headers=user_h)
    assert dr4.status_code == 429

    # B6: VIP Demo order + simulate payment -> unlocks unlimited Tarot!
    ord_res = client.post("/api/v1/vip/orders", json={"plan_code": "monthly"}, headers=user_h)
    assert ord_res.status_code == 201, ord_res.text
    order_id = ord_res.json()["data"]["order_id"]

    pay_res = client.post("/api/v1/vip/simulate-payment", json={"order_id": order_id}, headers=user_h)
    assert pay_res.status_code == 200, pay_res.text
    assert pay_res.json()["data"]["is_vip"] is True

    dr5 = client.post("/api/v1/tarot/daily/draw", headers=user_h)
    assert dr5.status_code == 200, dr5.text

    # 78-card RWS Tarot deck endpoint check
    deck_res = client.get("/api/v1/tarot/deck")
    assert deck_res.status_code == 200, deck_res.text
    deck_data = deck_res.json()["data"]
    assert deck_data["count"] == 78
    assert len(deck_data["cards"]) == 78
    assert all(c.get("meaning_reversed") and c.get("reflection_prompt") for c in deck_data["cards"])

    # B2: Admin Broadcast notification
    bc_res = client.post(
        "/api/v1/admin/notifications/broadcast",
        json={"title": "Bảo trì nhẹ", "message": "Hệ thống nâng cấp giao diện 3D mới.", "target_role": "ALL"},
        headers=admin_h,
    )
    assert bc_res.status_code == 201, bc_res.text
    assert bc_res.json()["data"]["sent_count"] >= 3

    # B3: Admin Ops overview & user lock/unlock (blocks self-lock 409)
    self_lock = client.patch(
        f"/api/v1/admin/users/{info['admin_user_id']}/status",
        json={"is_active": False},
        headers=admin_h,
    )
    assert self_lock.status_code == 409
    assert client.get("/api/v1/admin/appointments", headers=admin_h).status_code == 200
    assert client.get("/api/v1/admin/screening/summary", headers=admin_h).status_code == 200
    assert client.get("/api/v1/admin/vip/orders", headers=admin_h).status_code == 200

    # B4: Expert profile update (requires admin approval before live publish), days off, encrypted client notes
    prof_up = client.put(
        "/api/v1/professionals/me/profile",
        json={"title": "ThS. Tâm lý lâm sàng Lê Thanh Hà", "experience_years": 7},
        headers=expert_h,
    )
    assert prof_up.status_code == 200, prof_up.text
    prof_up_data = prof_up.json()["data"]
    assert prof_up_data["approval_status"] == "pending_approval"
    assert prof_up_data["change_request"]["proposed_data"]["experience_years"] == 7
    req_change_id = prof_up_data["change_request"]["id"]

    # Admin approves profile update -> live profile now reflects 7 years
    approve_res = client.post(
        f"/api/v1/admin/experts/profile-changes/{req_change_id}/review",
        json={"decision": "approved", "note": "Đã xác nhận kinh nghiệm"},
        headers=admin_h,
    )
    assert approve_res.status_code == 200, approve_res.text
    me_prof_after = client.get("/api/v1/professionals/me/profile", headers=expert_h)
    assert me_prof_after.status_code == 200
    assert me_prof_after.json()["data"]["experience_years"] == 7

    do_res = client.put(
        "/api/v1/professionals/me/days-off",
        json={"days_off": ["2026-12-25", "2026-12-26"], "reason": "Nghỉ lễ"},
        headers=expert_h,
    )
    assert do_res.status_code == 200
    assert len(do_res.json()["data"]) == 2

    note_res = client.post(
        f"/api/v1/professionals/me/clients/{info['user_id']}/notes",
        json={"content": "Khách hàng tiến bộ rõ về vệ sinh giấc ngủ.", "category": "progress"},
        headers=expert_h,
    )
    assert note_res.status_code == 201, note_res.text
    note_id = note_res.json()["data"]["id"]
    notes_list = client.get(f"/api/v1/professionals/me/clients/{info['user_id']}/notes", headers=expert_h)
    assert any(n["id"] == note_id for n in notes_list.json()["data"])
    assert client.delete(f"/api/v1/professionals/me/clients/notes/{note_id}", headers=expert_h).status_code == 200

    # B5: Social Messenger — friend request, accept, encrypted DM
    fr_res = client.post(
        "/api/v1/social/friends/request",
        json={"receiver_id": info["expert_user_id"]},
        headers=user_h,
    )
    assert fr_res.status_code == 201, fr_res.text
    req_id = fr_res.json()["data"]["id"]

    acc_res = client.patch(
        f"/api/v1/social/friends/requests/{req_id}",
        json={"action": "accept"},
        headers=expert_h,
    )
    assert acc_res.status_code == 200, acc_res.text

    dm_send = client.post(
        f"/api/v1/social/messages/{info['expert_user_id']}",
        json={"content": "Chào bạn, cảm ơn đã kết nối!"},
        headers=user_h,
    )
    assert dm_send.status_code == 201, dm_send.text
    dm_list = client.get(f"/api/v1/social/messages/{info['user_id']}", headers=expert_h)
    assert dm_list.status_code == 200
    assert any("cảm ơn đã kết nối" in m["content"] for m in dm_list.json()["data"])

    # B7: Audited Emergency Access on consultation conversation (short reason -> 422, valid reason -> 200 + audit log)
    convs = client.get("/api/v1/admin/conversations", headers=admin_h)
    assert convs.status_code == 200
    cid = convs.json()["data"][0]["id"]

    bad_em = client.post(
        f"/api/v1/admin/conversations/{cid}/emergency-access",
        json={"reason": "ngắn"},
        headers=admin_h,
    )
    assert bad_em.status_code == 422

    ok_em = client.post(
        f"/api/v1/admin/conversations/{cid}/emergency-access",
        json={"reason": "Xác minh tín hiệu khủng hoảng an toàn theo quy trình"},
        headers=admin_h,
    )
    assert ok_em.status_code == 200, ok_em.text
    assert ok_em.json()["data"]["audited"] is True

    db = SessionLocal()
    try:
        audit_row = (
            db.query(AdminAuditLog)
            .filter(AdminAuditLog.action == "emergency_access_consultation")
            .first()
        )
        assert audit_row is not None
    finally:
        db.close()

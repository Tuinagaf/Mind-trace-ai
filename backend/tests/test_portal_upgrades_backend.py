"""Backend tests for avatar upload, Admin RBAC user roles API, Expert recurring/blocked slots,
enriched client analytics, and cross-role notifications."""

from fastapi.testclient import TestClient

from app.core.database import SessionLocal
from app.core.rate_limit import reset_rate_limiter_for_tests
from app.main import app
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


def test_avatar_upload_admin_rbac_expert_slots_and_client_analytics():
    db = SessionLocal()
    try:
        info = seed_demo_e2e(db)
    finally:
        db.close()

    user_headers = _login(DEMO_USER_EMAIL, DEMO_PASSWORD)
    expert_headers = _login(DEMO_EXPERT_EMAIL, DEMO_PASSWORD)
    admin_headers = _login(DEMO_ADMIN_EMAIL, DEMO_PASSWORD)

    # 1. User avatar upload (invalid file -> 422, valid PNG -> 200 & GET serves bytes)
    bad_up = client.post(
        "/api/v1/me/profile/avatar",
        headers=user_headers,
        files={"file": ("bad.txt", b"not an image", "text/plain")},
    )
    assert bad_up.status_code == 422

    png_bytes = b"\x89PNG\r\n\x1a\n" + b"\x00" * 64
    ok_up = client.post(
        "/api/v1/me/profile/avatar",
        headers=user_headers,
        files={"file": ("avatar.png", png_bytes, "image/png")},
    )
    assert ok_up.status_code == 200, ok_up.text
    avatar_url = ok_up.json()["data"]["avatar_url"]
    assert avatar_url.startswith("/api/v1/me/profile/avatar/")

    get_img = client.get(avatar_url)
    assert get_img.status_code == 200
    assert get_img.content == png_bytes

    # 2. Admin RBAC: list users, grant & revoke role, block self-revoke ops_admin
    users_res = client.get("/api/v1/admin/users?search=Minh", headers=admin_headers)
    assert users_res.status_code == 200, users_res.text
    assert users_res.json()["data"]["total"] >= 1

    target_uid = info["user_id"]
    grant_res = client.post(
        f"/api/v1/admin/users/{target_uid}/roles",
        json={"role": "content_editor"},
        headers=admin_headers,
    )
    assert grant_res.status_code == 201, grant_res.text
    assert "content_editor" in grant_res.json()["data"]["admin_roles"]

    self_revoke = client.delete(
        f"/api/v1/admin/users/{info['admin_user_id']}/roles/ops_admin",
        headers=admin_headers,
    )
    assert self_revoke.status_code == 409

    revoke_res = client.delete(
        f"/api/v1/admin/users/{target_uid}/roles/content_editor",
        headers=admin_headers,
    )
    assert revoke_res.status_code == 200, revoke_res.text
    assert "content_editor" not in revoke_res.json()["data"]["admin_roles"]

    # 3. Expert recurring slots & open/blocked status toggle
    rec_res = client.post(
        "/api/v1/professionals/me/slots/recurring",
        json={"weekdays": [0, 2, 4], "start_hour": 16, "end_hour": 17, "weeks": 1, "status": "open"},
        headers=expert_headers,
    )
    assert rec_res.status_code == 201, rec_res.text

    slots_res = client.get("/api/v1/professionals/me/slots", headers=expert_headers)
    assert slots_res.status_code == 200
    open_slot = next(s for s in slots_res.json()["data"] if s["status"] == "open")

    block_res = client.patch(
        f"/api/v1/professionals/me/slots/{open_slot['id']}",
        json={"status": "blocked"},
        headers=expert_headers,
    )
    assert block_res.status_code == 200, block_res.text
    assert block_res.json()["data"]["status"] == "blocked"

    # 4. Enriched client analytics & metrics for consented client
    detail_res = client.get(
        f"/api/v1/professionals/me/clients/{target_uid}",
        headers=expert_headers,
    )
    assert detail_res.status_code == 200, detail_res.text
    detail = detail_res.json()["data"]
    assert "wellness_metrics" in detail
    assert detail["wellness_metrics"]["avg_mood_7d"] is not None
    assert len(detail["daily_moods"]) >= 1
    assert len(detail["recent_checkins"]) >= 1

    # 5. All 3 roles have unread notifications seeded/triggered
    for h in (user_headers, expert_headers, admin_headers):
        notif_res = client.get("/api/v1/notifications", headers=h)
        assert notif_res.status_code == 200
        assert notif_res.json()["data"]["unread_count"] >= 1

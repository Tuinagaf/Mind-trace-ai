"""TDD tests for Đợt 5 (Mục c + d):
- Auth sessions listing, strict ownership check, current-session self-revoke protection (409), revoke-others
- Community personal activity (/community/me/posts, /community/me/comments, PATCH /community/posts/{id}/hide)
"""

import uuid

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.main import app

Base.metadata.create_all(bind=engine)
client = TestClient(app)


def _register(prefix: str):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    password = "StrongPass123!"
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "full_name": f"User {prefix}"},
    )
    assert reg.status_code == 201
    return email, password


def _login_device(email: str, password: str, platform: str = "ios"):
    res = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
        headers={"X-Client-Platform": platform},
    )
    assert res.status_code == 200
    data = res.json().get("data") or res.json()
    token = data["access_token"]
    refresh = data.get("refresh_token")
    client.cookies.clear()
    return {"Authorization": f"Bearer {token}", "X-Client-Platform": platform}, refresh


def test_auth_sessions_ownership_and_current_session_protection():
    from app.core.rate_limit import reset_rate_limiter_for_tests

    reset_rate_limiter_for_tests()
    email_a, pw_a = _register("sess_a")
    email_b, pw_b = _register("sess_b")

    headers_a1, _refresh_a1 = _login_device(email_a, pw_a, platform="ios")
    headers_a2, refresh_a2 = _login_device(email_a, pw_a, platform="android")
    headers_b1, _refresh_b1 = _login_device(email_b, pw_b, platform="ios")

    # 1. User A sees 2 active sessions, exactly 1 marked is_current=True
    list_res = client.get("/api/v1/auth/sessions", headers=headers_a1)
    assert list_res.status_code == 200
    sessions = list_res.json()["data"]
    assert len(sessions) == 2
    current_sessions = [s for s in sessions if s["is_current"]]
    other_sessions = [s for s in sessions if not s["is_current"]]
    assert len(current_sessions) == 1
    assert len(other_sessions) == 1

    current_fid = current_sessions[0]["family_id"]
    other_fid = other_sessions[0]["family_id"]

    # 2. Trying to revoke CURRENT session MUST be rejected (409) — never accidentally log self out
    self_revoke = client.delete(f"/api/v1/auth/sessions/{current_fid}", headers=headers_a1)
    assert self_revoke.status_code == 409

    # 3. User B trying to revoke User A's session MUST return 404 (strict ownership isolation)
    cross_revoke = client.delete(f"/api/v1/auth/sessions/{other_fid}", headers=headers_b1)
    assert cross_revoke.status_code == 404

    # 4. User A revokes their OTHER device -> 200 & that device's refresh token is invalidated
    ok_revoke = client.delete(f"/api/v1/auth/sessions/{other_fid}", headers=headers_a1)
    assert ok_revoke.status_code == 200
    assert ok_revoke.json()["data"]["revoked"] is True

    # Refresh with revoked device token fails (401)
    bad_refresh = client.post(
        "/api/v1/auth/refresh",
        json={"refresh_token": refresh_a2},
        headers={"X-Client-Platform": "android"},
    )
    assert bad_refresh.status_code == 401

    # Current session A1 is STILL active
    after_list = client.get("/api/v1/auth/sessions", headers=headers_a1)
    assert after_list.status_code == 200
    assert len(after_list.json()["data"]) == 1
    assert after_list.json()["data"][0]["family_id"] == current_fid

    # 5. Add a 3rd device and revoke-others -> revokes only others, preserves current session
    _login_device(email_a, pw_a, platform="android")
    rev_others = client.post("/api/v1/auth/sessions/revoke-others", headers=headers_a1)
    assert rev_others.status_code == 200
    assert rev_others.json()["data"]["revoked_sessions"] >= 1

    final_list = client.get("/api/v1/auth/sessions", headers=headers_a1)
    assert len(final_list.json()["data"]) == 1
    assert final_list.json()["data"][0]["is_current"] is True


def test_community_personal_activity_and_author_hide_toggle():
    from app.core.rate_limit import reset_rate_limiter_for_tests

    reset_rate_limiter_for_tests()
    email_a, pw_a = _register("comm_a")
    email_b, pw_b = _register("comm_b")
    headers_a, _ = _login_device(email_a, pw_a, platform="ios")
    headers_b, _ = _login_device(email_b, pw_b, platform="ios")

    # Author creates a post and a comment
    post_res = client.post(
        "/api/v1/community/posts",
        json={
            "title": "Hành trình tự chăm sóc tuần này",
            "content": "Mình đã thử viết nhật ký 5 phút mỗi tối và thấy nhẹ lòng hơn.",
            "topic_code": "talk",
            "is_anonymous": True,
        },
        headers=headers_a,
    )
    assert post_res.status_code == 201
    post_id = post_res.json()["data"]["id"]

    cmt_res = client.post(
        f"/api/v1/community/posts/{post_id}/comments",
        json={"content": "Cập nhật thêm: ngủ sớm hơn 30 phút rất hiệu quả!"},
        headers=headers_a,
    )
    assert cmt_res.status_code in (200, 201)

    # /community/me/posts returns author's post
    my_posts = client.get("/api/v1/community/me/posts", headers=headers_a)
    assert my_posts.status_code == 200
    assert any(p["id"] == post_id for p in my_posts.json()["data"])

    # /community/me/comments returns author's comment
    my_comments = client.get("/api/v1/community/me/comments", headers=headers_a)
    assert my_comments.status_code == 200
    assert any(c["post_id"] == post_id for c in my_comments.json()["data"])

    # Non-author cannot hide someone else's post (404/403)
    forbid_hide = client.patch(
        f"/api/v1/community/posts/{post_id}/hide",
        json={"is_hidden": True},
        headers=headers_b,
    )
    assert forbid_hide.status_code in (403, 404)

    # Author hides their own post -> disappears from public feed, remains in /community/me/posts
    hide_res = client.patch(
        f"/api/v1/community/posts/{post_id}/hide",
        json={"is_hidden": True},
        headers=headers_a,
    )
    assert hide_res.status_code == 200
    assert hide_res.json()["data"]["is_hidden"] is True

    pub_feed = client.get("/api/v1/community/posts?limit=50")
    assert pub_feed.status_code == 200
    assert post_id not in [p["id"] for p in pub_feed.json()["data"]]

    my_posts_after = client.get("/api/v1/community/me/posts", headers=headers_a)
    matched = next(p for p in my_posts_after.json()["data"] if p["id"] == post_id)
    assert matched["is_hidden"] is True

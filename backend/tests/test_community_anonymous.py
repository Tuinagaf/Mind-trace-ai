"""Tests for community anonymous posts, crisis filtering, and author privacy."""

import re
import uuid

from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app, raise_server_exceptions=False)


def _register_and_login(prefix: str, full_name: str = "Nguyen Van Test") -> dict:
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    pw = "Passw0rd123!"
    r = client.post("/api/v1/auth/register", json={"email": email, "password": pw, "full_name": full_name})
    assert r.status_code in (200, 201), r.text
    login = client.post("/api/v1/auth/login", json={"email": email, "password": pw})
    assert login.status_code == 200, login.text
    token = login.json()["data"]["access_token"]
    return {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def test_anonymous_post_hides_identity_and_has_stable_label():
    """Đăng bài is_anonymous=true không lộ user_id/author_id/tên/email và có anonymous_label."""
    h1 = _register_and_login("comm_anon", full_name="Tran Thi Bi Mat")
    res = client.post(
        "/api/v1/community/posts",
        headers=h1,
        json={
            "title": "Chia sẻ ẩn danh",
            "topic_code": "talk",
            "content": "Hôm nay mình cảm thấy hơi áp lực công việc.",
            "tags": ["chia-se"],
            "is_anonymous": True,
        },
    )
    assert res.status_code == 201, res.text
    body = res.json()
    data = body.get("data", body)

    for forbidden_key in ("user_id", "author_id", "email", "full_name", "avatar"):
        assert forbidden_key not in data
    assert data.get("is_anonymous") is True
    label = data.get("anonymous_label", "")
    assert re.match(r"^Người ẩn danh #[0-9A-Za-z]{4}$", label), f"Unexpected label: {label}"
    assert "Tran Thi Bi Mat" not in str(data)


def test_anonymous_post_delete_by_author_only():
    """Chủ bài ẩn danh xóa được bài; người khác xóa -> 403 hoặc 404."""
    h1 = _register_and_login("comm_del_owner")
    h2 = _register_and_login("comm_del_other")

    res = client.post(
        "/api/v1/community/posts",
        headers=h1,
        json={"title": "Bài để xóa", "topic_code": "talk", "content": "Nội dung bình thường.", "tags": [], "is_anonymous": True},
    )
    assert res.status_code == 201, res.text
    post_id = res.json().get("data", res.json())["id"]

    other_del = client.delete(f"/api/v1/community/posts/{post_id}", headers=h2)
    assert other_del.status_code in (403, 404), other_del.text
    assert other_del.json()["success"] is False

    owner_del = client.delete(f"/api/v1/community/posts/{post_id}", headers=h1)
    assert owner_del.status_code == 200, owner_del.text


def test_crisis_post_filtered_from_public_and_returns_115_support():
    """Bài có từ khóa khủng hoảng bị lọc khỏi feed công khai, vẫn hiện cho chủ bài với content_warning, và trả gợi ý 115."""
    h1 = _register_and_login("comm_crisis_owner")
    h2 = _register_and_login("comm_crisis_other")

    res = client.post(
        "/api/v1/community/posts",
        headers=h1,
        json={
            "title": "Mình rất bế tắc",
            "topic_code": "talk",
            "content": "Đôi khi mình nghĩ đến việc tự tử.",
            "tags": ["tam-su"],
            "is_anonymous": True,
        },
    )
    assert res.status_code == 201, res.text
    created = res.json().get("data", res.json())
    post_id = created["id"]
    assert created.get("content_warning") is True
    assert "115" in str(created.get("support", ""))

    # Public / other user does not see crisis post
    pub_list = client.get("/api/v1/community/posts", headers=h2).json()["data"]
    pub_ids = [p["id"] for p in pub_list]
    assert post_id not in pub_ids
    for p in pub_list:
        assert "author_id" not in p

    # Owner still sees own post with content_warning
    own_list = client.get("/api/v1/community/posts", headers=h1).json()["data"]
    own_matches = [p for p in own_list if p["id"] == post_id]
    assert len(own_matches) == 1
    assert own_matches[0].get("content_warning") is True

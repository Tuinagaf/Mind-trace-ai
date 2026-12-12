"""Tests for Community v2: topics, title/content validation, magic-byte image upload, reactions, saves, nested comments, sort, and notifications."""

import json
import uuid

from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.database import Base, SessionLocal, engine
from app.core.security import create_access_token
from app.main import app
from app.models.community import CommunityPost
from app.models.system import Notification
from app.repositories.user_repository import UserRepository

Base.metadata.create_all(bind=engine)
client = TestClient(app)

# Minimal valid 1x1 PNG bytes (magic header + valid chunks)
VALID_PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n"
    b"\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde"
    b"\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0\x00\x00\x03\x01\x01\x00\x18\xdd\x8d\xb0"
    b"\x00\x00\x00\x00IEND\xaeB`\x82"
)


def _make_user(prefix: str):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    db = SessionLocal()
    try:
        user = UserRepository.create_user(
            db=db,
            email=email,
            hashed_password="hashed_pw_placeholder",
            full_name=f"Name {prefix}",
            is_verified=True,
        )
        db.commit()
        uid = user.id
    finally:
        db.close()
    token = create_access_token(uid)
    return uid, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def test_community_topics_and_post_validation_422():
    from app.core.community_topics import COMMUNITY_TOPICS

    assert {"talk", "study_work", "love_family", "healing"}.issubset(set(COMMUNITY_TOPICS.keys()))

    _, headers = _make_user("c2_val")

    # Missing topic_code -> 422
    assert (
        client.post(
            "/api/v1/community/posts",
            headers=headers,
            json={"title": "Tiêu đề", "content": "Nội dung hợp lệ", "is_anonymous": True},
        ).status_code
        == 422
    )

    # Invalid topic_code -> 422
    assert (
        client.post(
            "/api/v1/community/posts",
            headers=headers,
            json={"title": "Tiêu đề", "topic_code": "invalid_topic", "content": "Nội dung", "is_anonymous": True},
        ).status_code
        == 422
    )

    # Title > 120 chars -> 422
    assert (
        client.post(
            "/api/v1/community/posts",
            headers=headers,
            json={"title": "x" * 121, "topic_code": "talk", "content": "Nội dung", "is_anonymous": True},
        ).status_code
        == 422
    )

    # Valid post with reply_intent -> 201
    r_ok = client.post(
        "/api/v1/community/posts",
        headers=headers,
        json={
            "title": "Chia sẻ buổi tối",
            "topic_code": "healing",
            "content": "Hôm nay mình thấy nhẹ lòng hơn.",
            "is_anonymous": True,
            "reply_intent": "listen",
        },
    )
    assert r_ok.status_code == 201
    data = r_ok.json()["data"]
    assert data["topic_code"] == "healing"
    assert data["reply_intent"] == "listen"


def test_community_image_upload_magic_bytes_size_auth_and_get(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "COMMUNITY_UPLOAD_DIR", str(tmp_path))

    _, h1 = _make_user("c2_img_owner")
    _, h2 = _make_user("c2_img_other")

    r_post = client.post(
        "/api/v1/community/posts",
        headers=h1,
        json={"title": "Bài có ảnh", "topic_code": "talk", "content": "Nội dung có ảnh."},
    )
    assert r_post.status_code == 201
    pid = r_post.json()["data"]["id"]

    # Fake PNG (plain text renamed .png) -> 415
    r_fake = client.post(
        f"/api/v1/community/posts/{pid}/image",
        headers=h1,
        files={"file": ("fake.png", b"this is plain text not a png", "image/png")},
    )
    assert r_fake.status_code == 415

    # Too large (> 10 MB) -> 413
    oversized = VALID_PNG_BYTES + (b"\x00" * (10 * 1024 * 1024 + 10))
    r_big = client.post(
        f"/api/v1/community/posts/{pid}/image",
        headers=h1,
        files={"file": ("big.png", oversized, "image/png")},
    )
    assert r_big.status_code == 413

    # Other user uploading -> 403 or 404
    r_other = client.post(
        f"/api/v1/community/posts/{pid}/image",
        headers=h2,
        files={"file": ("ok.png", VALID_PNG_BYTES, "image/png")},
    )
    assert r_other.status_code in (403, 404)

    # Valid PNG by owner -> 201, GET returns exact bytes
    r_ok = client.post(
        f"/api/v1/community/posts/{pid}/image",
        headers=h1,
        files={"file": ("ok.png", VALID_PNG_BYTES, "image/png")},
    )
    assert r_ok.status_code == 201

    r_get = client.get(f"/api/v1/community/posts/{pid}/image")
    assert r_get.status_code == 200
    assert r_get.content == VALID_PNG_BYTES


def test_reactions_toggle_saves_nested_comments_sort_and_fixed_notification():
    u1_id, h1 = _make_user("c2_author")
    u2_id, h2 = _make_user("c2_reader")

    # Create two posts: p1 (older, will get reactions+comments) and p2 (newer, no engagement)
    p1 = client.post(
        "/api/v1/community/posts",
        headers=h1,
        json={"title": "Bài cũ hơn", "topic_code": "study_work", "content": "Nội dung 1"},
    ).json()["data"]["id"]
    p2 = client.post(
        "/api/v1/community/posts",
        headers=h1,
        json={"title": "Bài mới hơn", "topic_code": "study_work", "content": "Nội dung 2"},
    ).json()["data"]["id"]

    # Reaction toggle (on -> off -> on), counts accurate, no reactor list exposed
    r_on = client.post(f"/api/v1/community/posts/{p1}/reactions", headers=h2, json={"kind": "empathy"})
    assert r_on.status_code == 200
    assert r_on.json()["data"]["active"] is True
    assert r_on.json()["data"]["counts"]["empathy"] == 1

    r_off = client.post(f"/api/v1/community/posts/{p1}/reactions", headers=h2, json={"kind": "empathy"})
    assert r_off.status_code == 200
    assert r_off.json()["data"]["active"] is False
    assert r_off.json()["data"]["counts"]["empathy"] == 0

    # Turn on empathy + encourage so p1 becomes popular
    assert client.post(f"/api/v1/community/posts/{p1}/reactions", headers=h2, json={"kind": "empathy"}).status_code == 200
    assert client.post(f"/api/v1/community/posts/{p1}/reactions", headers=h2, json={"kind": "encourage"}).status_code == 200

    r_get_react = client.get(f"/api/v1/community/posts/{p1}/reactions")
    assert r_get_react.status_code == 200
    raw_react = json.dumps(r_get_react.json())
    assert u2_id not in raw_react
    assert "users" not in r_get_react.json()["data"]
    assert r_get_react.json()["data"]["counts"]["empathy"] == 1
    assert r_get_react.json()["data"]["counts"]["encourage"] == 1

    # Save / unsave & GET /saved only own items
    assert client.post(f"/api/v1/community/posts/{p1}/save", headers=h2).status_code == 200
    saved_u2 = client.get("/api/v1/community/saved", headers=h2).json()["data"]
    assert any(item["id"] == p1 for item in saved_u2)
    saved_u1 = client.get("/api/v1/community/saved", headers=h1).json()["data"]
    assert not any(item["id"] == p1 for item in saved_u1)
    assert client.delete(f"/api/v1/community/posts/{p1}/save", headers=h2).status_code == 200
    assert not any(item["id"] == p1 for item in client.get("/api/v1/community/saved", headers=h2).json()["data"])

    # Nested comments: depth 0 -> depth 1 -> depth 2 ok; depth 3 -> 422
    secret_comment = "SECRET_COMMENT_BODY_DO_NOT_LEAK_IN_NOTIF"
    c0 = client.post(
        f"/api/v1/community/posts/{p1}/comments",
        headers=h2,
        json={"content": secret_comment, "is_anonymous": True},
    )
    assert c0.status_code == 200
    c0_id = c0.json()["data"]["comment_id"]

    # Direct comment by u2 on u1's post -> fixed notification without comment content
    db = SessionLocal()
    try:
        notifs = db.query(Notification).filter(Notification.user_id == u1_id).all()
        assert any(n.message == "Có bình luận mới trên bài viết của bạn." for n in notifs)
        assert all(secret_comment not in n.message for n in notifs)
    finally:
        db.close()

    c1 = client.post(
        f"/api/v1/community/posts/{p1}/comments",
        headers=h1,
        json={"content": "Reply depth 1", "parent_id": c0_id},
    )
    assert c1.status_code == 200
    c1_id = c1.json()["data"]["comment_id"]

    c2 = client.post(
        f"/api/v1/community/posts/{p1}/comments",
        headers=h2,
        json={"content": "Reply depth 2", "parent_id": c1_id},
    )
    assert c2.status_code == 200
    c2_id = c2.json()["data"]["comment_id"]

    # Depth 3 -> 422
    c3 = client.post(
        f"/api/v1/community/posts/{p1}/comments",
        headers=h1,
        json={"content": "Reply depth 3 rejected", "parent_id": c2_id},
    )
    assert c3.status_code == 422

    # Sort popular vs sort new within topic study_work
    list_new = client.get("/api/v1/community/posts?topic=study_work&sort=new&limit=50").json()["data"]
    list_pop = client.get("/api/v1/community/posts?topic=study_work&sort=popular&limit=50").json()["data"]
    ids_new = [p["id"] for p in list_new if p["id"] in (p1, p2)]
    ids_pop = [p["id"] for p in list_pop if p["id"] in (p1, p2)]
    assert ids_new == [p2, p1]
    assert ids_pop == [p1, p2]

    # Hidden post: not shown in list and rejects new comments with 409
    db = SessionLocal()
    try:
        post_row = db.query(CommunityPost).filter(CommunityPost.id == p1).first()
        post_row.is_hidden = True
        db.commit()
    finally:
        db.close()

    list_after_hide = client.get("/api/v1/community/posts?topic=study_work&limit=50").json()["data"]
    assert all(p["id"] != p1 for p in list_after_hide)
    assert (
        client.post(
            f"/api/v1/community/posts/{p1}/comments",
            headers=h2,
            json={"content": "Comment on hidden post"},
        ).status_code
        == 409
    )


def test_list_posts_likes_count_reflects_total_reactions():
    """Bật reaction 'empathy' và 'listen' trên một bài; GET danh sách trả likes_count = 2 (tổng reaction), không phụ thuộc cột cũ."""
    _u1, h1 = _make_user("comm_lc_a")
    _u2, h2 = _make_user("comm_lc_b")

    res = client.post(
        "/api/v1/community/posts",
        headers=h1,
        json={"title": "Đếm tổng phản ứng", "topic_code": "healing", "content": "Nội dung kiểm tra likes_count động."},
    )
    assert res.status_code == 201, res.text
    post_id = res.json()["data"]["id"]

    # Bật reaction empathy và listen
    r1 = client.post(f"/api/v1/community/posts/{post_id}/reactions", headers=h2, json={"kind": "empathy"})
    assert r1.status_code == 200 and r1.json()["data"]["active"] is True
    r2 = client.post(f"/api/v1/community/posts/{post_id}/reactions", headers=h2, json={"kind": "listen"})
    assert r2.status_code == 200 and r2.json()["data"]["active"] is True

    # GET danh sách bài trả likes_count = 2 (tổng reaction)
    listing = client.get("/api/v1/community/posts?topic=healing&limit=50", headers=h1)
    assert listing.status_code == 200, listing.text
    matches = [p for p in listing.json()["data"] if p["id"] == post_id]
    assert len(matches) == 1
    assert matches[0]["likes_count"] == 2

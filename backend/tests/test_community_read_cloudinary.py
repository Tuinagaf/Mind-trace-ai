"""TDD tests for GET /community/posts/{id}, GET /comments, search escaping, and mockable Cloudinary image storage."""

import json
import logging
import uuid

from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.database import Base, SessionLocal, engine
from app.core.security import create_access_token
from app.main import app
from app.models.community import CommunityPost
from app.repositories.user_repository import UserRepository

Base.metadata.create_all(bind=engine)
client = TestClient(app)

VALID_PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n"
    b"\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x02\x00\x00\x00\x90wS\xde"
    b"\x00\x00\x00\x0cIDATx\x9cc\xf8\xcf\xc0\x00\x00\x03\x01\x01\x00\x18\xdd\x8d\xb0"
    b"\x00\x00\x00\x00IEND\xaeB`\x82"
)


def _make_user(prefix: str, full_name: str = "Nguyen Van Bi Mat"):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    db = SessionLocal()
    try:
        user = UserRepository.create_user(
            db=db,
            email=email,
            hashed_password="hashed_pw_placeholder",
            full_name=full_name,
            is_verified=True,
        )
        db.commit()
        uid = user.id
    finally:
        db.close()
    token = create_access_token(uid)
    return uid, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def test_get_single_post_crisis_hidden_and_nested_comments_anonymity():
    """GET /posts/{id}: bài hợp lệ 200 (có likes_count động), crisis người khác 404 (tác giả 200), ẩn 404;
    GET /posts/{id}/comments: cây phẳng đúng depth 0..2, không lộ author_id/tên khi ẩn danh."""
    u1_id, h1 = _make_user("rd_u1", full_name="Tran Thi An Danh")
    u2_id, h2 = _make_user("rd_u2", full_name="Le Van Binh Luan")

    # 1) Bài bình thường
    r_p = client.post(
        "/api/v1/community/posts",
        headers=h1,
        json={"title": "Chia sẻ buổi sáng", "topic_code": "healing", "content": "Hôm nay trời nắng đẹp.", "is_anonymous": True},
    )
    assert r_p.status_code == 201, r_p.text
    post_id = r_p.json()["data"]["id"]

    # Bật 1 reaction để kiểm likes_count động
    assert client.post(f"/api/v1/community/posts/{post_id}/reactions", headers=h2, json={"kind": "empathy"}).status_code == 200

    r_get = client.get(f"/api/v1/community/posts/{post_id}", headers=h2)
    assert r_get.status_code == 200, r_get.text
    p_data = r_get.json()["data"]
    assert p_data["id"] == post_id
    assert p_data["likes_count"] == 1
    assert "Tran Thi An Danh" not in json.dumps(p_data)

    # Tạo bình luận depth 0 -> 1 -> 2 ẩn danh
    c0 = client.post(
        f"/api/v1/community/posts/{post_id}/comments",
        headers=h2,
        json={"content": "Bình luận gốc", "is_anonymous": True},
    )
    assert c0.status_code == 200
    c0_id = c0.json()["data"]["comment_id"]

    c1 = client.post(
        f"/api/v1/community/posts/{post_id}/comments",
        headers=h1,
        json={"content": "Trả lời cấp 1", "parent_id": c0_id, "is_anonymous": True},
    )
    assert c1.status_code == 200
    c1_id = c1.json()["data"]["comment_id"]

    c2 = client.post(
        f"/api/v1/community/posts/{post_id}/comments",
        headers=h2,
        json={"content": "Trả lời cấp 2", "parent_id": c1_id, "is_anonymous": True},
    )
    assert c2.status_code == 200

    r_cmts = client.get(f"/api/v1/community/posts/{post_id}/comments", headers=h1)
    assert r_cmts.status_code == 200, r_cmts.text
    cmts = r_cmts.json()["data"]
    assert len(cmts) == 3
    assert [c["depth"] for c in cmts] == [0, 1, 2]
    assert cmts[1]["parent_id"] == c0_id
    assert cmts[2]["parent_id"] == c1_id
    raw_cmts = json.dumps(cmts)
    assert "author_id" not in raw_cmts
    assert u1_id not in raw_cmts
    assert u2_id not in raw_cmts
    assert "Le Van Binh Luan" not in raw_cmts
    assert "Tran Thi An Danh" not in raw_cmts

    # 2) Bài crisis: tác giả xem được (200), người khác -> 404
    r_cr = client.post(
        "/api/v1/community/posts",
        headers=h1,
        json={"title": "Bế tắc", "topic_code": "talk", "content": "Mình nghĩ đến việc tự tử.", "is_anonymous": True},
    )
    assert r_cr.status_code == 201
    cr_id = r_cr.json()["data"]["id"]
    assert client.get(f"/api/v1/community/posts/{cr_id}", headers=h1).status_code == 200
    assert client.get(f"/api/v1/community/posts/{cr_id}", headers=h2).status_code == 404

    # 3) Bài bị ẩn: GET post và GET comments đều 404
    db = SessionLocal()
    try:
        row = db.query(CommunityPost).filter(CommunityPost.id == post_id).first()
        row.is_hidden = True
        db.commit()
    finally:
        db.close()

    assert client.get(f"/api/v1/community/posts/{post_id}", headers=h1).status_code == 404
    assert client.get(f"/api/v1/community/posts/{post_id}/comments", headers=h1).status_code == 404


def test_search_posts_case_insensitive_escape_percent_length_and_no_author_match():
    """search: khớp title & content không phân biệt hoa thường; % không khớp tất cả; 101 ký tự -> 422; không khớp tên tác giả."""
    unique_author = f"AuthorSecret_{uuid.uuid4().hex[:6]}"
    unique_word = f"HoaCuc_{uuid.uuid4().hex[:6]}"
    _uid, h1 = _make_user("rd_search", full_name=unique_author)

    r1 = client.post(
        "/api/v1/community/posts",
        headers=h1,
        json={"title": f"Vườn {unique_word}", "topic_code": "healing", "content": "Nội dung 100% tự nhiên.", "is_anonymous": False},
    )
    assert r1.status_code == 201
    p1 = r1.json()["data"]["id"]

    r2 = client.post(
        "/api/v1/community/posts",
        headers=h1,
        json={"title": "Bài viết khác", "topic_code": "talk", "content": "Không có từ khóa đặc biệt.", "is_anonymous": False},
    )
    assert r2.status_code == 201
    p2 = r2.json()["data"]["id"]

    # 101 ký tự -> 422
    assert client.get(f"/api/v1/community/posts?search={'a' * 101}").status_code == 422

    # Khớp không phân biệt hoa thường
    r_q = client.get(f"/api/v1/community/posts?search={unique_word.lower()}&limit=50")
    assert r_q.status_code == 200
    ids_q = [p["id"] for p in r_q.json()["data"]]
    assert p1 in ids_q
    assert p2 not in ids_q

    # Ký tự % không làm khớp tất cả (chỉ khớp bài có ký tự '%' thật)
    r_pct = client.get("/api/v1/community/posts?search=%25&limit=50")
    assert r_pct.status_code == 200
    ids_pct = [p["id"] for p in r_pct.json()["data"]]
    assert p1 in ids_pct
    assert p2 not in ids_pct

    # Không tìm theo tên tác giả
    r_auth = client.get(f"/api/v1/community/posts?search={unique_author}&limit=50")
    assert r_auth.status_code == 200
    assert p1 not in [p["id"] for p in r_auth.json()["data"]]


def test_image_storage_selection_no_secret_in_logs_and_mock_upload_read(monkeypatch, caplog):
    """Thiếu biến -> local + cảnh báo không chứa secret; đủ biến + IMAGE_STORAGE=cloudinary -> Cloudinary;
    upload qua mock storage lưu ref và GET trả đúng bytes."""
    from app.services.image_storage import (
        CloudinaryImageStorage,
        LocalImageStorage,
        get_image_storage,
    )

    secret_val = "SUPER_SECRET_CLOUDINARY_KEY_999"

    # 1) IMAGE_STORAGE=cloudinary nhưng thiếu CLOUDINARY_CLOUD_NAME -> fallback local, log không chứa secret
    monkeypatch.setattr(settings, "IMAGE_STORAGE", "cloudinary")
    monkeypatch.setattr(settings, "CLOUDINARY_CLOUD_NAME", "")
    monkeypatch.setattr(settings, "CLOUDINARY_API_KEY", "key_123")
    monkeypatch.setattr(settings, "CLOUDINARY_API_SECRET", secret_val)

    with caplog.at_level(logging.WARNING):
        st_fallback = get_image_storage()
    assert isinstance(st_fallback, LocalImageStorage)
    assert secret_val not in caplog.text

    # 2) Đủ 3 biến và IMAGE_STORAGE=cloudinary -> CloudinaryImageStorage (không gọi mạng)
    monkeypatch.setattr(settings, "CLOUDINARY_CLOUD_NAME", "demo_cloud")
    st_cld = get_image_storage()
    assert isinstance(st_cld, CloudinaryImageStorage)

    # 3) Upload & GET qua mock storage: lưu ref vào DB, GET trả đúng bytes
    store: dict[str, bytes] = {}

    class _FakeStorage:
        def save(self, data: bytes, ext: str) -> str:
            ref = f"cld:mind_trace_community/mock_{uuid.uuid4().hex[:8]}{ext}"
            store[ref] = data
            return ref

        def read(self, ref: str) -> bytes:
            if ref not in store:
                raise FileNotFoundError(ref)
            return store[ref]

    monkeypatch.setattr("app.services.community_service.get_image_storage", lambda: _FakeStorage())

    _uid, h1 = _make_user("rd_img")
    r_p = client.post(
        "/api/v1/community/posts",
        headers=h1,
        json={"title": "Ảnh mock storage", "topic_code": "healing", "content": "Kiểm thử lưu ref."},
    )
    assert r_p.status_code == 201
    pid = r_p.json()["data"]["id"]

    r_up = client.post(
        f"/api/v1/community/posts/{pid}/image",
        headers=h1,
        files={"file": ("ok.png", VALID_PNG_BYTES, "image/png")},
    )
    assert r_up.status_code == 201, r_up.text

    db = SessionLocal()
    try:
        row = db.query(CommunityPost).filter(CommunityPost.id == pid).first()
        assert row.image_path is not None
        assert row.image_path.startswith("cld:mind_trace_community/mock_")
        assert secret_val not in row.image_path
    finally:
        db.close()

    r_get = client.get(f"/api/v1/community/posts/{pid}/image")
    assert r_get.status_code == 200
    assert r_get.content == VALID_PNG_BYTES

"""Tests for detailed clickable notifications + SSE push, friend suggestions,
multi-image community posts, and LinkedIn-style verified expert detail API."""

from __future__ import annotations

import asyncio
import json
import uuid

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.core.security import create_access_token
from app.main import app
from app.models.professional import Professional, ProfessionalVerification
from app.repositories.user_repository import UserRepository
from app.services.notification_service import create_notification_from_template
from app.services.realtime_chat import realtime_chat_hub

Base.metadata.create_all(bind=engine)
client = TestClient(app)


def _make_user(prefix: str, full_name: str | None = None):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    db = SessionLocal()
    try:
        user = UserRepository.create_user(
            db=db,
            email=email,
            hashed_password="hashed_pw_placeholder",
            full_name=full_name or f"Thành viên {prefix}",
            is_verified=True,
        )
        db.commit()
        uid = user.id
    finally:
        db.close()
    token = create_access_token(uid)
    return uid, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def test_notification_routing_metadata_and_realtime_sse_event():
    uid, headers = _make_user("notif_meta")

    async def _run():
        sub = realtime_chat_hub.subscribe(uid)
        db = SessionLocal()
        try:
            create_notification_from_template(db, user_id=uid, template_key="appointment_requested")
            db.commit()
            frame = await asyncio.wait_for(sub[1].get(), timeout=1.0)
            assert "event: notification\n" in frame
            data_line = [ln for ln in frame.splitlines() if ln.startswith("data: ")][0]
            payload = json.loads(data_line[6:])
            assert payload["action_url"] == "/professional"
            assert payload["priority"] == "high"
            assert payload["category"] == "appointment"
        finally:
            db.close()
            realtime_chat_hub.unsubscribe(uid, sub)

    asyncio.run(_run())

    r = client.get("/api/v1/notifications", headers=headers)
    assert r.status_code == 200
    items = r.json()["data"]["items"]
    assert len(items) >= 1
    assert items[0]["action_url"] == "/professional"
    assert items[0]["priority"] == "high"


def test_friend_suggestions_returns_rich_profiles():
    uid1, h1 = _make_user("sugg_me", full_name="Minh Anh")
    uid2, h2 = _make_user("sugg_peer", full_name="Bảo Ngọc")
    uid3, h3 = _make_user("sugg_mutual", full_name="Thanh Tú")

    # Create a mutual friend edge (uid1 <-> uid3 and uid2 <-> uid3) so uid2 ranks top even in large DBs
    r1 = client.post("/api/v1/social/friends/request", headers=h1, json={"receiver_id": uid3})
    assert r1.status_code == 201
    p1 = client.patch(
        f"/api/v1/social/friends/requests/{r1.json()['data']['id']}",
        headers=h3,
        json={"action": "accept"},
    )
    assert p1.status_code == 200
    r2 = client.post("/api/v1/social/friends/request", headers=h2, json={"receiver_id": uid3})
    assert r2.status_code == 201
    p2 = client.patch(
        f"/api/v1/social/friends/requests/{r2.json()['data']['id']}",
        headers=h3,
        json={"action": "accept"},
    )
    assert p2.status_code == 200

    r = client.get("/api/v1/social/users/suggestions?limit=20", headers=h1)
    assert r.status_code == 200
    items = r.json()["data"]
    assert isinstance(items, list)
    peer = next((u for u in items if u["id"] == uid2), None)
    assert peer is not None
    assert peer["display_name"] == "Bảo Ngọc"
    assert peer["mutual_friends_count"] >= 1
    assert "bạn chung" in peer["suggestion_reason"]
    assert "email" not in peer


def test_community_post_supports_multiple_images_and_index_retrieval():
    _uid, headers = _make_user("multi_img")

    r_post = client.post(
        "/api/v1/community/posts",
        headers=headers,
        json={
            "title": "Góc bình yên cuối tuần",
            "topic_code": "healing",
            "content": "Chia sẻ 2 bức ảnh nhỏ giúp mình thư giãn hôm nay.",
            "tags": ["thư-giãn"],
            "is_anonymous": False,
        },
    )
    assert r_post.status_code == 201, r_post.text
    post_id = r_post.json()["data"]["id"]

    png1 = b"\x89PNG\r\n\x1a\n" + b"\x01" * 32
    png2 = b"\x89PNG\r\n\x1a\n" + b"\x02" * 32

    u1 = client.post(
        f"/api/v1/community/posts/{post_id}/image",
        headers=headers,
        files={"file": ("a.png", png1, "image/png")},
    )
    assert u1.status_code == 201, u1.text
    assert len(u1.json()["data"]["image_urls"]) == 1

    u2 = client.post(
        f"/api/v1/community/posts/{post_id}/image",
        headers=headers,
        files={"file": ("b.png", png2, "image/png")},
    )
    assert u2.status_code == 201, u2.text
    urls = u2.json()["data"]["image_urls"]
    assert len(urls) == 2
    assert urls[0] == f"/api/v1/community/posts/{post_id}/image"
    assert urls[1] == f"/api/v1/community/posts/{post_id}/image?index=1"

    # Fetch both images back by index
    g0 = client.get(urls[0])
    g1 = client.get(urls[1])
    assert g0.status_code == 200 and g0.content == png1
    assert g1.status_code == 200 and g1.content == png2

    # Post detail returns image_urls list
    detail = client.get(f"/api/v1/community/posts/{post_id}", headers=headers)
    assert detail.status_code == 200
    assert detail.json()["data"]["image_urls"] == urls


def test_verified_expert_linkedin_detail_endpoint():
    pro_uid, _ = _make_user("ln_expert", full_name="ThS. Trần Thảo Vy")
    db = SessionLocal()
    try:
        pro = Professional(
            id=str(uuid.uuid4()),
            user_id=pro_uid,
            title="ThS. Tâm lý lâm sàng & CBT",
            bio="Chuyên sâu trị liệu lo âu và cân bằng cảm xúc.",
            introduction="Hơn 8 năm đồng hành cùng người trẻ vượt qua kiệt sức công việc.",
            hourly_rate="600.000đ",
            specializations_json=json.dumps(["CBT", "Lo âu", "Giấc ngủ"], ensure_ascii=False),
            specialization_text="Trị liệu nhận thức hành vi (CBT)",
            education="Thạc sĩ Tâm lý học Lâm sàng — ĐH KHXH&NV",
            experience_years=8,
            workplace="Trung tâm Tham vấn Tâm trí An Yên",
            is_verified=True,
        )
        db.add(pro)
        db.flush()
        db.add(
            ProfessionalVerification(
                professional_id=pro.id,
                license_number="SECRET-LIC-999",
                issuing_authority="Hội Tâm lý học Việt Nam",
                verification_status="approved",
            )
        )
        db.commit()
        pro_id = pro.id
    finally:
        db.close()

    res = client.get(f"/api/v1/experts/{pro_id}")
    assert res.status_code == 200, res.text
    data = res.json()["data"]
    assert data["display_name"] == "ThS. Trần Thảo Vy"
    assert data["workplace"] == "Trung tâm Tham vấn Tâm trí An Yên"
    assert data["education"] == "Thạc sĩ Tâm lý học Lâm sàng — ĐH KHXH&NV"
    assert data["experience_years"] == 8
    assert data["issuing_authority"] == "Hội Tâm lý học Việt Nam"
    assert "SECRET-LIC-999" not in json.dumps(data)

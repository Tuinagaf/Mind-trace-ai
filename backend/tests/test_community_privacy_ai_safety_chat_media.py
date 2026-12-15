"""Backend tests for:
1. Expanded Community topics + Knowledge approval workflow + Expert detail knowledge_posts + non-anonymous author_id
2. AI Toxicity Scanner Admin toggle (default OFF, zero quota when OFF, alerts when ON)
3. Public user profile privacy + Per-friend visibility override
4. Messenger-style user reports with image evidence & granted chat access (audited)
5. Rich chat media (image & video) and shared exercise/post cards for Social & Consultation chat
"""

import uuid
from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.database import SessionLocal
from app.main import app
from app.models.admin_role import UserRole
from app.models.professional import Professional
from app.models.user import User

client = TestClient(app)


def _register_user(prefix: str, full_name: str = "Thành viên"):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    r = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": "Password123!", "full_name": full_name},
    )
    assert r.status_code == 201, r.text
    uid = r.json()["data"]["id"]
    login = client.post(
        "/api/v1/auth/login",
        headers={"X-Client-Platform": "ios"},
        json={"email": email, "password": "Password123!"},
    )
    assert login.status_code == 200, login.text
    token = login.json()["data"]["access_token"]
    return uid, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def _make_admin(uid: str):
    db = SessionLocal()
    try:
        u = db.query(User).filter(User.id == uid).first()
        u.role = "ADMIN"
        db.add(UserRole(user_id=uid, role="moderator"))
        db.add(UserRole(user_id=uid, role="ops_admin"))
        db.commit()
    finally:
        db.close()


def _make_verified_expert(uid: str, title: str = "ThS. Tâm lý Lâm sàng"):
    db = SessionLocal()
    try:
        pro = Professional(
            user_id=uid,
            title=title,
            bio="Chuyên gia tâm lý",
            hourly_rate="500000",
            specializations_json='["CBT", "Giấc ngủ"]',
            experience_years=6,
            is_verified=True,
        )
        db.add(pro)
        db.commit()
        db.refresh(pro)
        return pro.id
    finally:
        db.close()


def test_knowledge_post_approval_attribution_and_expert_profile():
    expert_uid, expert_h = _register_user("know_exp", full_name="TS. Nguyễn Lan")
    pro_id = _make_verified_expert(expert_uid, title="TS. Tâm lý Nguyễn Lan")
    admin_uid, admin_h = _register_user("know_adm", full_name="Admin MindTrace")
    _make_admin(admin_uid)
    _viewer_uid, viewer_h = _register_user("know_view", full_name="Người đọc")

    # Expert posts knowledge -> pending_approval, hidden from public feed until approved
    r_exp = client.post(
        "/api/v1/community/posts",
        headers=expert_h,
        json={
            "title": "Hiểu đúng về vệ sinh giấc ngủ",
            "topic_code": "knowledge",
            "content": "Ngủ đủ giấc giúp cân bằng cortisol và cảm xúc mỗi ngày.",
            "is_anonymous": True,  # forced non-anonymous for knowledge attribution
        },
    )
    assert r_exp.status_code == 201, r_exp.text
    exp_post = r_exp.json()["data"]
    assert exp_post["approval_status"] == "pending_approval"
    assert exp_post["is_anonymous"] is False

    feed_before = client.get("/api/v1/community/posts?topic=knowledge", headers=viewer_h).json()["data"]
    assert all(p["id"] != exp_post["id"] for p in feed_before)

    # Admin posts knowledge -> auto-approved immediately with Admin attribution
    r_adm = client.post(
        "/api/v1/community/posts",
        headers=admin_h,
        json={
            "title": "Hướng dẫn thực hành chánh niệm cơ bản",
            "topic_code": "knowledge",
            "content": "Bắt đầu với 5 phút thở chậm mỗi sáng.",
            "is_anonymous": False,
        },
    )
    assert r_adm.status_code == 201, r_adm.text
    adm_post = r_adm.json()["data"]
    assert adm_post["approval_status"] == "approved"
    assert "Quản trị viên" in (adm_post.get("author_attribution") or "")

    # Admin reviews & approves expert's knowledge post
    r_rev = client.post(
        f"/api/v1/admin/community/knowledge-posts/{exp_post['id']}/review",
        headers=admin_h,
        json={"decision": "approve", "note": "Kiến thức chuẩn xác"},
    )
    assert r_rev.status_code == 200, r_rev.text

    feed_after = client.get("/api/v1/community/posts?topic=knowledge", headers=viewer_h).json()["data"]
    found = next((p for p in feed_after if p["id"] == exp_post["id"]), None)
    assert found is not None
    assert "Chuyên gia" in (found.get("author_attribution") or "")
    assert found["author_professional_id"] == pro_id
    assert found["author_profile_id"] == expert_uid
    assert "author_id" not in found

    # Expert detail LinkedIn page includes the approved knowledge post!
    r_pro = client.get(f"/api/v1/experts/{pro_id}")
    assert r_pro.status_code == 200
    k_posts = r_pro.json()["data"]["knowledge_posts"]
    assert any(kp["id"] == exp_post["id"] for kp in k_posts)

    # Community reactions return counts + current viewer my_reactions consistently
    r_rx = client.post(
        f"/api/v1/community/posts/{exp_post['id']}/reactions",
        headers=expert_h,
        json={"kind": "empathy"},
    )
    assert r_rx.status_code == 200
    rx_data = r_rx.json()["data"]
    assert rx_data["counts"]["empathy"] == 1
    assert "empathy" in rx_data["my_reactions"]

    # Feed & detail reflect viewer's my_reactions vs another user having []
    r_feed_self = client.get("/api/v1/community/posts?topic=knowledge", headers=expert_h).json()["data"]
    found_self = next(p for p in r_feed_self if p["id"] == exp_post["id"])
    assert found_self["reaction_counts"]["empathy"] == 1
    assert "empathy" in found_self["my_reactions"]

    r_feed_other = client.get("/api/v1/community/posts?topic=knowledge", headers=admin_h).json()["data"]
    found_other = next(p for p in r_feed_other if p["id"] == exp_post["id"])
    assert found_other["reaction_counts"]["empathy"] == 1
    assert found_other["my_reactions"] == []


def test_ai_toxicity_scanner_admin_toggle_and_alert_flow():
    admin_uid, admin_h = _register_user("ai_safe_adm", full_name="Mod Admin")
    _make_admin(admin_uid)
    _u_uid, u_h = _register_user("ai_safe_usr", full_name="Người đăng")

    # Ensure OFF -> posting does NOT scan (0 quota)
    r_off = client.patch("/api/v1/admin/ai-safety/config", headers=admin_h, json={"enabled": False})
    assert r_off.status_code == 200
    assert r_off.json()["data"]["enabled"] is False

    p_unscanned = client.post(
        "/api/v1/community/posts",
        headers=u_h,
        json={"title": "Bài bình thường", "topic_code": "talk", "content": "Hôm nay trời đẹp quá."},
    ).json()["data"]
    assert p_unscanned["ai_safety_status"] == "unscanned"

    # Turn ON -> toxic post is automatically flagged & appears in Admin AI alerts
    r_on = client.patch("/api/v1/admin/ai-safety/config", headers=admin_h, json={"enabled": True})
    assert r_on.status_code == 200
    assert r_on.json()["data"]["enabled"] is True

    p_toxic = client.post(
        "/api/v1/community/posts",
        headers=u_h,
        json={
            "title": "Lời khuyên sai lệch",
            "topic_code": "healing",
            "content": "Đừng uống thuốc bác sĩ nữa, bỏ thuốc ngay đi nhé.",
        },
    ).json()["data"]
    assert p_toxic["ai_safety_status"] == "flagged"

    alerts = client.get("/api/v1/admin/ai-safety/alerts", headers=admin_h).json()["data"]
    assert any(a["post_id"] == p_toxic["id"] for a in alerts)

    # Admin hides flagged post
    r_act = client.post(
        f"/api/v1/admin/ai-safety/alerts/{p_toxic['id']}/action",
        headers=admin_h,
        json={"action": "hide"},
    )
    assert r_act.status_code == 200
    assert r_act.json()["data"]["is_hidden"] is True

    # Reset back to OFF so other tests don't trigger LLM calls
    client.patch("/api/v1/admin/ai-safety/config", headers=admin_h, json={"enabled": False})


def test_user_profile_privacy_per_friend_override_and_messenger_report_and_rich_chat(tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "COMMUNITY_UPLOAD_DIR", str(tmp_path))
    monkeypatch.setattr(settings, "IMAGE_STORAGE", "local")

    u1_id, h1 = _register_user("priv_owner", full_name="An Nhiên")
    u2_id, h2 = _register_user("priv_friend", full_name="Quốc Bảo")
    _u3_id, h3 = _register_user("priv_stranger", full_name="Người lạ")
    admin_id, h_adm = _register_user("priv_adm", full_name="Admin Kiểm Duyệt")
    _make_admin(admin_id)

    # Set u1 bio
    client.patch("/api/v1/me/profile", headers=h1, json={"bio": "Yêu thiền và đọc sách", "gender": "female"})

    # Make u1 & u2 friends
    req = client.post("/api/v1/social/friends/request", headers=h1, json={"receiver_id": u2_id}).json()["data"]
    assert client.patch(
        f"/api/v1/social/friends/requests/{req['id']}", headers=h2, json={"action": "accept"}
    ).status_code == 200

    # Set u1 profile to friends_only
    assert client.put(
        "/api/v1/social/privacy/profile",
        headers=h1,
        json={
            "profile_visibility": "friends_only",
            "show_bio": True,
            "show_birth_date": False,
            "show_gender": True,
            "show_posts": True,
            "show_role": True,
        },
    ).status_code == 200

    # Stranger sees hidden profile; friend sees bio
    p_stranger = client.get(f"/api/v1/social/users/{u1_id}/profile", headers=h3).json()["data"]
    assert p_stranger["is_profile_hidden"] is True

    p_friend = client.get(f"/api/v1/social/users/{u1_id}/profile", headers=h2).json()["data"]
    assert p_friend["is_profile_hidden"] is False
    assert p_friend["bio"] == "Yêu thiền và đọc sách"

    # Per-friend override: hide bio from u2 specifically!
    assert client.put(
        f"/api/v1/social/privacy/friends/{u2_id}",
        headers=h1,
        json={"can_view_profile": True, "show_bio": False, "show_birth_date": False, "show_gender": False, "show_posts": True},
    ).status_code == 200
    p_friend2 = client.get(f"/api/v1/social/users/{u1_id}/profile", headers=h2).json()["data"]
    assert p_friend2["bio"] is None
    assert p_friend2["gender"] is None

    # Rich chat: shareable-items returns real exercises, posts, experts; send exercise + expert + image + mp4 video
    r_share_items = client.get("/api/v1/social/shareable-items", headers=h1)
    assert r_share_items.status_code == 200
    si_data = r_share_items.json()["data"]
    assert len(si_data["exercises"]) > 0
    assert "tab=library" in si_data["exercises"][0]["url"]
    assert "experts" in si_data

    r_ex = client.post(
        f"/api/v1/social/messages/{u2_id}",
        headers=h1,
        json={
            "content": "Thử bài thở này nhé!",
            "message_type": "share_exercise",
            "attachment": {"id": "ex-breath-446", "title": "Thở chậm 4-4-6", "duration_minutes": 5, "url": "/wellness-plan"},
        },
    )
    assert r_ex.status_code == 201
    assert r_ex.json()["data"]["message_type"] == "share_exercise"
    assert r_ex.json()["data"]["attachment"]["url"] == "/wellness-plan?exercise=ex-breath-446&tab=library"

    r_exp = client.post(
        f"/api/v1/social/messages/{u2_id}",
        headers=h1,
        json={
            "content": "",
            "message_type": "share_expert",
            "attachment": {
                "expert_id": "pro-123",
                "full_name": "TS. Nguyễn Thảo",
                "title": "Chuyên gia tâm lý",
                "specialty": "Lo âu, Giấc ngủ",
                "hourly_rate": "500.000đ/giờ",
            },
        },
    )
    assert r_exp.status_code == 201
    assert r_exp.json()["data"]["message_type"] == "share_expert"
    assert r_exp.json()["data"]["attachment"]["url"] == "/experts/pro-123"

    png_bytes = b"\x89PNG\r\n\x1a\n" + b"\x00" * 48
    r_img = client.post(
        f"/api/v1/social/messages/{u2_id}/media",
        headers=h1,
        files={"file": ("photo.png", png_bytes, "image/png")},
        data={"caption": "Ảnh minh họa"},
    )
    assert r_img.status_code == 201
    img_msg = r_img.json()["data"]
    assert img_msg["message_type"] == "image"
    assert img_msg["media_url"]

    # Participant can fetch media; stranger gets 404
    assert client.get(img_msg["media_url"], headers=h2).status_code == 200
    assert client.get(img_msg["media_url"], headers=h3).status_code == 404

    mp4_bytes = b"\x00\x00\x00\x18ftypmp42" + b"\x00" * 48
    r_vid = client.post(
        f"/api/v1/social/messages/{u1_id}/media",
        headers=h2,
        files={"file": ("clip.mp4", mp4_bytes, "video/mp4")},
        data={"caption": "Video thư giãn"},
    )
    assert r_vid.status_code == 201
    assert r_vid.json()["data"]["message_type"] == "video"

    # Messenger-style user report by u1 against u2 with evidence image + grant_chat_access=True
    r_rep = client.post(
        f"/api/v1/social/users/{u2_id}/report",
        headers=h1,
        data={"reason": "Quấy rối trong tin nhắn", "details": "Gửi tin nhắn gây khó chịu", "grant_chat_access": "true"},
        files={"evidence_image": ("proof.png", png_bytes, "image/png")},
    )
    assert r_rep.status_code == 201, r_rep.text
    rep_id = r_rep.json()["data"]["id"]

    # Admin sees report, downloads image evidence, inspects granted chat, and resolves
    r_list = client.get("/api/v1/admin/user-reports", headers=h_adm)
    assert r_list.status_code == 200
    assert any(item["id"] == rep_id for item in r_list.json()["data"])

    r_ev = client.get(f"/api/v1/admin/user-reports/{rep_id}/evidence", headers=h_adm)
    assert r_ev.status_code == 200
    assert r_ev.content == png_bytes

    r_chat = client.get(f"/api/v1/admin/user-reports/{rep_id}/chat-messages", headers=h_adm)
    assert r_chat.status_code == 200
    assert r_chat.json()["data"]["audited"] is True
    assert len(r_chat.json()["data"]["messages"]) >= 3

    r_res = client.post(
        f"/api/v1/admin/user-reports/{rep_id}/resolve",
        headers=h_adm,
        json={"action": "warn", "note": "Đã gửi cảnh cáo"},
    )
    assert r_res.status_code == 200
    assert r_res.json()["data"]["status"] == "resolved"

"""Tests for A5: knowledge publish, placeholder seed, and community report moderation."""

import json
import uuid

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.core.security import create_access_token
from app.main import app
from app.models.admin_role import AdminAuditLog
from app.models.community import CommunityPost, CommunityReport
from app.models.knowledge import KnowledgeArticle
from app.models.system import Notification
from app.repositories.user_repository import UserRepository
from app.services.role_service import grant_role
from scripts.seed_placeholder_knowledge import seed_placeholder_knowledge

Base.metadata.create_all(bind=engine)
client = TestClient(app)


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
    return uid, email, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def test_seed_placeholder_knowledge_10_drafts_idempotent():
    db = SessionLocal()
    try:
        seed_placeholder_knowledge(db)
        seed_placeholder_knowledge(db)
        rows = (
            db.query(KnowledgeArticle)
            .filter(KnowledgeArticle.slug.like("demo-placeholder-%"))
            .order_by(KnowledgeArticle.slug.asc())
            .all()
        )
        assert len(rows) == 10
        for row in rows:
            assert row.status == "draft"
            assert row.title.startswith("[DEMO – CHƯA DUYỆT]")
            assert row.published_at is None
    finally:
        db.close()


def test_knowledge_publish_rbac_404_409_and_public_hides_draft():
    _, _, plain_headers = _make_user("kn_plain")
    mod_id, _, mod_headers = _make_user("kn_mod")
    ed_id, _, ed_headers = _make_user("kn_ed")
    slug = f"test-article-{uuid.uuid4().hex[:8]}"

    db = SessionLocal()
    try:
        grant_role(db, None, mod_id, "moderator")
        grant_role(db, None, ed_id, "content_editor")
        art = KnowledgeArticle(
            slug=slug,
            title="[DEMO – CHƯA DUYỆT] Bài kiểm thử",
            body="Nội dung mẫu để kiểm thử giao diện, không phải kiến thức y khoa.",
            status="draft",
        )
        db.add(art)
        db.commit()
    finally:
        db.close()

    # Public GET /api/v1/knowledge must NOT expose draft
    pub_before = client.get("/api/v1/knowledge")
    assert pub_before.status_code == 200
    assert slug not in [a["slug"] for a in pub_before.json()["data"]]

    # Plain user and moderator -> 403
    assert client.post(f"/api/v1/admin/knowledge/{slug}/publish", headers=plain_headers).status_code == 403
    assert client.post(f"/api/v1/admin/knowledge/{slug}/publish", headers=mod_headers).status_code == 403

    # Missing slug -> 404
    assert client.post("/api/v1/admin/knowledge/no-such-slug/publish", headers=ed_headers).status_code == 404

    # content_editor publishes -> 200
    res_pub = client.post(f"/api/v1/admin/knowledge/{slug}/publish", headers=ed_headers)
    assert res_pub.status_code == 200
    assert res_pub.json()["data"]["status"] == "published"

    # Publish second time -> 409
    res_dup = client.post(f"/api/v1/admin/knowledge/{slug}/publish", headers=ed_headers)
    assert res_dup.status_code == 409

    # Public GET /api/v1/knowledge now includes published article
    pub_after = client.get("/api/v1/knowledge")
    assert pub_after.status_code == 200
    assert slug in [a["slug"] for a in pub_after.json()["data"]]

    # Audit check
    db = SessionLocal()
    try:
        logs = (
            db.query(AdminAuditLog)
            .filter(
                AdminAuditLog.actor_user_id == ed_id,
                AdminAuditLog.action == "knowledge_publish",
            )
            .all()
        )
        assert len(logs) >= 1
        assert set(logs[-1].detail.keys()) == {"source", "role"}
    finally:
        db.close()


def test_community_reports_list_and_resolve_hide_dismiss_audit_notification():
    _, _, plain_headers = _make_user("rep_plain")
    author_id, _, _ = _make_user("rep_author")
    reporter_id, reporter_email, _ = _make_user("rep_reporter")
    mod_id, _, mod_headers = _make_user("rep_mod")

    db = SessionLocal()
    try:
        grant_role(db, None, mod_id, "moderator")
        post_hide = CommunityPost(
            id=str(uuid.uuid4()),
            author_id=author_id,
            title="Bài viết cần ẩn",
            content="Nội dung kiểm thử ẩn bài.",
            is_anonymous=True,
        )
        post_keep = CommunityPost(
            id=str(uuid.uuid4()),
            author_id=author_id,
            title="Bài viết giữ lại",
            content="Nội dung kiểm thử dismiss.",
            is_anonymous=True,
        )
        db.add_all([post_hide, post_keep])
        db.flush()
        rep1 = CommunityReport(
            id=str(uuid.uuid4()),
            post_id=post_hide.id,
            reporter_id=reporter_id,
            reason="spam_secret_reason",
            status="open",
        )
        rep2 = CommunityReport(
            id=str(uuid.uuid4()),
            post_id=post_keep.id,
            reporter_id=reporter_id,
            reason="other",
            status="open",
        )
        db.add_all([rep1, rep2])
        db.commit()
        post_hide_id, post_keep_id = post_hide.id, post_keep.id
        rep1_id, rep2_id = rep1.id, rep2.id
    finally:
        db.close()

    # Plain user -> 403
    assert client.get("/api/v1/admin/reports", headers=plain_headers).status_code == 403
    assert (
        client.post(f"/api/v1/admin/reports/{rep1_id}/resolve", headers=plain_headers, json={"action": "hide_post"}).status_code
        == 403
    )

    # Moderator lists reports (no PII/reporter_id/email)
    res_list = client.get("/api/v1/admin/reports", headers=mod_headers)
    assert res_list.status_code == 200
    raw_list = json.dumps(res_list.json())
    assert reporter_email not in raw_list
    assert reporter_id not in raw_list
    for item in res_list.json()["data"]:
        for forbidden in ("email", "full_name", "reporter_id", "user_id"):
            assert forbidden not in item

    # Missing report -> 404
    assert (
        client.post(f"/api/v1/admin/reports/{uuid.uuid4()}/resolve", headers=mod_headers, json={"action": "dismiss"}).status_code
        == 404
    )

    # Resolve hide_post -> 200, post hidden from public GET /api/v1/community/posts
    res_hide = client.post(
        f"/api/v1/admin/reports/{rep1_id}/resolve",
        headers=mod_headers,
        json={"action": "hide_post"},
    )
    assert res_hide.status_code == 200
    assert res_hide.json()["data"]["status"] == "resolved"

    # Second resolve -> 409
    assert (
        client.post(f"/api/v1/admin/reports/{rep1_id}/resolve", headers=mod_headers, json={"action": "dismiss"}).status_code
        == 409
    )

    # Resolve dismiss -> 200, post_keep still visible
    res_dis = client.post(
        f"/api/v1/admin/reports/{rep2_id}/resolve",
        headers=mod_headers,
        json={"action": "dismiss"},
    )
    assert res_dis.status_code == 200

    pub_posts = client.get("/api/v1/community/posts?limit=50")
    assert pub_posts.status_code == 200
    pub_ids = [p["id"] for p in pub_posts.json()["data"]]
    assert post_hide_id not in pub_ids
    assert post_keep_id in pub_ids

    # Check audit log + fixed notification to reporter (no post_id, no reason)
    db = SessionLocal()
    try:
        logs = (
            db.query(AdminAuditLog)
            .filter(
                AdminAuditLog.actor_user_id == mod_id,
                AdminAuditLog.action == "report_resolve",
            )
            .all()
        )
        assert len(logs) == 2
        for l in logs:
            assert set(l.detail.keys()) == {"source", "role", "decision"}
            assert "spam_secret_reason" not in json.dumps(l.detail)

        notifs = db.query(Notification).filter(Notification.user_id == reporter_id).all()
        assert len(notifs) == 2
        for n in notifs:
            assert n.message == "Báo cáo của bạn đã được xử lý."
            assert post_hide_id not in n.message
            assert "spam_secret_reason" not in n.message
    finally:
        db.close()

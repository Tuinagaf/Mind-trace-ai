"""Tests for Unified Global Search (/api/v1/search) — diacritic-insensitive matching & strict privacy."""

from __future__ import annotations

import uuid

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.core.encryption import encrypt_field
from app.core.security import create_access_token
from app.main import app
from app.models.community import CommunityPost
from app.models.knowledge import KnowledgeArticle
from app.models.professional import Professional
from app.models.wellness import JournalEntry, WellnessExercise
from app.repositories.user_repository import UserRepository

Base.metadata.create_all(bind=engine)
client = TestClient(app)


def _make_user(prefix: str, role: str = "user") -> tuple[str, dict]:
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    db = SessionLocal()
    try:
        u = UserRepository.create_user(
            db=db,
            email=email,
            hashed_password="hashed_pw_placeholder",
            full_name=f"User {prefix}",
            is_verified=True,
        )
        u.role = role
        db.commit()
        uid = u.id
    finally:
        db.close()
    token = create_access_token(uid)
    return uid, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def test_global_search_requires_auth():
    r = client.get("/api/v1/search?q=dass")
    assert r.status_code == 401


def test_global_search_suggestions_diacritics_and_strict_journal_privacy():
    u1_id, u1_h = _make_user("gs_u1")
    u2_id, u2_h = _make_user("gs_u2")
    pro_uid, _ = _make_user("gs_pro", role="professional")

    tag = uuid.uuid4().hex[:6]
    db = SessionLocal()
    try:
        # Verified expert vs unverified expert
        db.add(
            Professional(
                user_id=pro_uid,
                title=f"ThS. Trị liệu Giấc ngủ {tag}",
                bio="Chuyên sâu CBT-I",
                hourly_rate="500000",
                hourly_rate_vnd=500000,
                specializations_json='["Giấc ngủ", "Lo âu"]',
                experience_years=6,
                is_verified=True,
            )
        )
        # Active wellness exercise
        db.add(
            WellnessExercise(
                id=f"ex_{tag}",
                title=f"Bài tập Hít thở Phục hồi {tag}",
                category="breathing",
                duration_minutes=5,
                energy_required="low",
                intensity="gentle",
                short_description="Giảm nhịp tim và thư giãn nhanh",
                is_active=True,
            )
        )
        # Published vs draft knowledge article
        db.add(
            KnowledgeArticle(
                slug=f"giac-ngu-{tag}",
                title=f"Vệ sinh Giấc ngủ Chuẩn hóa {tag}",
                body="Hướng dẫn ngủ ngon và giảm căng thẳng buổi tối.",
                status="published",
            )
        )
        db.add(
            KnowledgeArticle(
                slug=f"draft-secret-{tag}",
                title=f"Bài nháp bí mật {tag}",
                body="Không được hiện khi tìm kiếm.",
                status="draft",
            )
        )
        # Approved vs hidden community post
        db.add(
            CommunityPost(
                author_id=u2_id,
                title=f"Kinh nghiệm vượt qua căng thẳng {tag}",
                content="Mình đã tập thở đều mỗi tối và thấy nhẹ lòng hơn.",
                topic_code="chia_se",
                approval_status="approved",
                is_hidden=False,
            )
        )
        db.add(
            CommunityPost(
                author_id=u2_id,
                title=f"Bài bị ẩn {tag}",
                content="Nội dung ẩn không được tìm thấy.",
                topic_code="chia_se",
                approval_status="approved",
                is_hidden=True,
            )
        )
        # Private journal belonging ONLY to u1 (encrypted)
        db.add(
            JournalEntry(
                user_id=u1_id,
                title=f"Nhật ký Trầm tĩnh {tag}",
                content=encrypt_field(f"Bí mật nội tâm riêng tư của U1 {tag}"),
                mood_score=4,
                mood_tag="Bình yên",
                is_private=True,
            )
        )
        db.commit()
    finally:
        db.close()

    # 1. Empty query returns quick suggestions
    r_empty = client.get("/api/v1/search", headers=u1_h)
    assert r_empty.status_code == 200, r_empty.text
    d_empty = r_empty.json()["data"]
    assert d_empty["is_suggestions"] is True
    assert len(d_empty["groups"]["features"]) >= 4

    # 2. Accent-insensitive search across ALL categories for u1
    r_u1 = client.get(f"/api/v1/search?q={tag}", headers=u1_h)
    assert r_u1.status_code == 200, r_u1.text
    g1 = r_u1.json()["data"]["groups"]
    assert len(g1["experts"]) == 1
    assert len(g1["exercises"]) == 1
    assert len(g1["knowledge"]) == 1
    assert "draft" not in g1["knowledge"][0]["web_route"]
    assert len(g1["community"]) == 1
    assert "bị ẩn" not in g1["community"][0]["title"].lower()
    assert len(g1["journals"]) == 1

    # 3. Strict privacy: u2 MUST NOT see u1's private journal!
    r_u2 = client.get(f"/api/v1/search?q={tag}", headers=u2_h)
    assert r_u2.status_code == 200
    g2 = r_u2.json()["data"]["groups"]
    assert g2["journals"] == []

    # 4. Vietnamese accent-insensitive feature + exercise query ("hit tho" matches "Hít thở")
    r_vi = client.get(f"/api/v1/search?q=hit+tho+{tag}&types=exercises", headers=u1_h)
    assert r_vi.status_code == 200
    assert len(r_vi.json()["data"]["groups"]["exercises"]) == 1
    assert r_vi.json()["data"]["groups"]["experts"] == []

    # 5. Deep-link routes point directly to the selected item on Web & Mobile
    assert g1["exercises"][0]["web_route"] == f"/wellness-plan?exercise=ex_{tag}"
    assert g1["exercises"][0]["mobile_route"] == f"/(user)/explore?segment=wellness&exerciseId=ex_{tag}"
    assert g1["community"][0]["web_route"].startswith("/community/")
    assert g1["journals"][0]["mobile_route"].startswith("/features/journal?entry=")

    # 6. Empty query with explicit category tab browses that category (not features!)
    r_browse_k = client.get("/api/v1/search?types=knowledge&limit=5", headers=u1_h)
    assert r_browse_k.status_code == 200
    d_bk = r_browse_k.json()["data"]
    assert d_bk["is_suggestions"] is False
    assert len(d_bk["groups"]["knowledge"]) >= 1
    assert d_bk["groups"]["features"] == []

"""Tests for GET /api/v1/admin/stats (ops_admin only, aggregate stats + small-cell suppression)."""

import json
import uuid

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base, SessionLocal, engine
from app.core.deps import get_db
from app.core.security import create_access_token
from app.main import app
from app.models.admin_role import AdminAuditLog
from app.models.community import CommunityPost, CommunityReport
from app.models.professional import Professional, ProfessionalVerification
from app.models.wellness import EmotionCheckin, JournalEntry
from app.repositories.user_repository import UserRepository
from app.services.role_service import grant_role

Base.metadata.create_all(bind=engine)
client = TestClient(app)


def _make_user_with_token(db, prefix: str):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    user = UserRepository.create_user(
        db=db,
        email=email,
        hashed_password="hashed_pw_placeholder",
        full_name=f"Private Name {prefix}",
        is_verified=True,
    )
    db.commit()
    token = create_access_token(user.id)
    return user.id, email, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def _isolated_session():
    iso_engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=iso_engine)
    IsoSession = sessionmaker(autocommit=False, autoflush=False, bind=iso_engine)
    return IsoSession, iso_engine


def test_admin_stats_auth_401_and_rbac_403():
    # Unauthenticated -> 401
    res_401 = client.get("/api/v1/admin/stats")
    assert res_401.status_code == 401
    assert res_401.json()["success"] is False

    db = SessionLocal()
    try:
        _, _, plain_headers = _make_user_with_token(db, "stats_plain")
        mod_id, _, mod_headers = _make_user_with_token(db, "stats_mod")
        grant_role(db, None, mod_id, "moderator")
    finally:
        db.close()

    # Plain user -> 403
    res_plain = client.get("/api/v1/admin/stats", headers=plain_headers)
    assert res_plain.status_code == 403
    assert res_plain.json()["error"]["code"] == "AUTH_FORBIDDEN"

    # Moderator -> 403
    res_mod = client.get("/api/v1/admin/stats", headers=mod_headers)
    assert res_mod.status_code == 403
    assert res_mod.json()["error"]["code"] == "AUTH_FORBIDDEN"


def test_admin_stats_small_cell_suppression_and_no_pii_and_no_audit():
    IsoSession, iso_engine = _isolated_session()

    def _override_db():
        db = IsoSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_db
    try:
        db = IsoSession()
        try:
            ops_id, ops_email, ops_headers = _make_user_with_token(db, "stats_ops")
            grant_role(db, None, ops_id, "ops_admin")

            # Seed 11 approved professionals (>= 10 -> not suppressed) and 3 pending (< 10 -> suppressed)
            user_ids = [ops_id]
            for i in range(11):
                uid, _, _ = _make_user_with_token(db, f"pro_app_{i}")
                user_ids.append(uid)
                pro = Professional(
                    id=str(uuid.uuid4()),
                    user_id=uid,
                    title="Chuyên gia",
                    bio="Bio",
                    hourly_rate="500k",
                    specializations_json='["Lo âu"]',
                    is_verified=True,
                    is_demonstration_data=False,
                )
                db.add(pro)
                db.flush()
                db.add(
                    ProfessionalVerification(
                        professional_id=pro.id,
                        license_number=f"LIC-APP-{i}",
                        issuing_authority="Bộ Y Tế",
                        verification_status="approved",
                    )
                )

            for i in range(3):
                uid, _, _ = _make_user_with_token(db, f"pro_pend_{i}")
                user_ids.append(uid)
                pro = Professional(
                    id=str(uuid.uuid4()),
                    user_id=uid,
                    title="Chuyên gia chờ duyệt",
                    bio="Bio",
                    hourly_rate="500k",
                    specializations_json='["Lo âu"]',
                    is_verified=False,
                    is_demonstration_data=False,
                )
                db.add(pro)
                db.flush()
                db.add(
                    ProfessionalVerification(
                        professional_id=pro.id,
                        license_number=f"LIC-PEND-{i}",
                        issuing_authority="Bộ Y Tế",
                        verification_status="pending",
                    )
                )

            # 2 active users in 30d: user_ids[0] has checkin + journal, user_ids[1] has journal only
            db.add(
                EmotionCheckin(
                    user_id=user_ids[0],
                    mood_score=4,
                    mood_label="Bình yên",
                    energy_level=4,
                )
            )
            db.add(
                EmotionCheckin(
                    user_id=user_ids[0],
                    mood_score=3,
                    mood_label="Ổn",
                    energy_level=3,
                )
            )
            db.add(
                JournalEntry(
                    user_id=user_ids[0],
                    title="T1",
                    content="C1",
                    is_private=True,
                )
            )
            db.add(
                JournalEntry(
                    user_id=user_ids[1],
                    title="T2",
                    content="C2",
                    is_private=True,
                )
            )

            # Community post + 2 open reports (< 10 -> suppressed by reason) + 1 resolved report
            post = CommunityPost(
                author_id=user_ids[0],
                title="Bài viết",
                content="Nội dung",
                is_anonymous=True,
            )
            db.add(post)
            db.flush()
            db.add(CommunityReport(post_id=post.id, reporter_id=user_ids[1], reason="spam", status="open"))
            db.add(CommunityReport(post_id=post.id, reporter_id=user_ids[2], reason="spam", status="pending"))
            db.add(CommunityReport(post_id=post.id, reporter_id=user_ids[3], reason="abuse", status="resolved"))
            db.commit()

            audit_before = db.query(AdminAuditLog).count()
        finally:
            db.close()

        res = client.get("/api/v1/admin/stats", headers=ops_headers)
        assert res.status_code == 200
        body = res.json()
        assert body["success"] is True
        data = body["data"]

        expected_keys = {
            "total_users",
            "active_users_30d",
            "checkins_30d",
            "community_posts",
            "open_reports",
            "professionals_by_status",
            "reports_by_reason",
        }
        assert set(data.keys()) == expected_keys

        # System-wide totals are NOT suppressed (even if < 10)
        assert data["total_users"] == 15
        assert data["active_users_30d"] == 2
        assert data["checkins_30d"] == 2
        assert data["community_posts"] == 1
        assert data["open_reports"] == 2

        # Sub-groups: < 10 suppressed & null, >= 10 shown
        assert data["professionals_by_status"]["approved"] == {"count": 11, "suppressed": False}
        assert data["professionals_by_status"]["pending"] == {"count": None, "suppressed": True}
        assert data["reports_by_reason"]["spam"] == {"count": None, "suppressed": True}

        # No PII / user_id / email / full_name leaked
        raw = json.dumps(body)
        assert ops_email not in raw
        assert ops_id not in raw
        assert "Private Name" not in raw
        assert "user_id" not in raw
        assert "full_name" not in raw
        assert "email" not in raw

        # Read-only: must NOT write admin_audit_logs
        db = IsoSession()
        try:
            assert db.query(AdminAuditLog).count() == audit_before
        finally:
            db.close()
    finally:
        app.dependency_overrides.pop(get_db, None)
        iso_engine.dispose()


def test_admin_stats_empty_data_returns_zeros_and_empty_dicts():
    IsoSession, iso_engine = _isolated_session()

    def _override_db():
        db = IsoSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_db
    try:
        db = IsoSession()
        try:
            ops_id, _, ops_headers = _make_user_with_token(db, "stats_empty_ops")
            grant_role(db, None, ops_id, "ops_admin")
        finally:
            db.close()

        res = client.get("/api/v1/admin/stats", headers=ops_headers)
        assert res.status_code == 200
        data = res.json()["data"]
        assert data["total_users"] == 1
        assert data["active_users_30d"] == 0
        assert data["checkins_30d"] == 0
        assert data["community_posts"] == 0
        assert data["open_reports"] == 0
        assert data["professionals_by_status"] == {}
        assert data["reports_by_reason"] == {}
    finally:
        app.dependency_overrides.pop(get_db, None)
        iso_engine.dispose()

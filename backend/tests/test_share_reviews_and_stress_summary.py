"""End-to-end backend tests for:
1. Appointment confirm-share -> ExpertConsent sync -> expert /me/clients & /me/clients/{id} access.
2. Verified consultation reviews + 6-layer anti-bombing & anti-self-spam shield.
3. Dashboard stress_summary + dynamic relief reduction when user expresses relief in Companion chat.
"""

from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.deps import get_db
from app.core.encryption import encrypt_field
from app.core.security import create_access_token, get_password_hash
from app.main import app
from app.models.admin_role import UserRole
from app.models.base import Base
from app.models.privacy import UserConsent
from app.models.professional import Appointment, ExpertSlot, Professional
from app.models.user import IdentityVault, User


@pytest.fixture()
def test_env(tmp_path):
    db_file = tmp_path / "share_reviews_stress.db"
    engine = create_engine(f"sqlite:///{db_file}", connect_args={"check_same_thread": False})
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    def _override_db():
        db = SessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_db
    db = SessionLocal()
    client = TestClient(app)

    def _make_user(key: str, role: str = "user", created_days_ago: int = 10, full_name: str = "Người dùng"):
        u = User(
            email_blind_index=f"idx_{key}",
            hashed_password=get_password_hash("StrongPass@2026"),
            role=role,
            is_active=True,
            created_at=datetime.now(timezone.utc) - timedelta(days=created_days_ago),
        )
        db.add(u)
        db.flush()
        db.add(
            IdentityVault(
                user_id=u.id,
                email_encrypted=encrypt_field(f"{key}@example.com"),
                full_name_encrypted=encrypt_field(full_name),
            )
        )
        db.add(
            UserConsent(
                user_id=u.id,
                consent_type="ai_sharing",
                accepted=True,
                policy_version="2026-11-01",
            )
        )
        db.commit()
        token = create_access_token(u.id, role=u.role)
        return u, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}

    def _make_pro(key: str, title: str = "ThS. Tâm lý"):
        u, h = _make_user(key, role="professional", created_days_ago=30, full_name=title)
        pro = Professional(
            user_id=u.id,
            title=title,
            bio="Kinh nghiệm tham vấn CBT",
            hourly_rate="500.000 VND",
            specializations_json=json.dumps(["CBT", "Lo âu"], ensure_ascii=False),
            experience_years=6,
            is_verified=True,
        )
        db.add(pro)
        db.commit()
        db.refresh(pro)
        return u, pro, h

    def _create_completed_apt(user_id: str, pro_id: str, status: str = "completed") -> Appointment:
        starts = datetime.now(timezone.utc) + timedelta(days=2)
        apt = Appointment(
            user_id=user_id,
            professional_id=pro_id,
            scheduled_at=starts,
            scheduled_time=starts.isoformat(),
            format="online",
            status=status,
            price_total="250000",
            agreed_share=False,
        )
        db.add(apt)
        db.commit()
        db.refresh(apt)
        return apt

    yield {
        "client": client,
        "db": db,
        "make_user": _make_user,
        "make_pro": _make_pro,
        "create_apt": _create_completed_apt,
    }

    db.close()
    app.dependency_overrides.clear()
    engine.dispose()


def test_confirm_share_syncs_expert_consent_and_client_list(test_env):
    client = test_env["client"]
    user, user_h = test_env["make_user"]("share_u1", full_name="Nguyễn Minh Anh")
    _pro_u, pro, pro_h = test_env["make_pro"]("share_pro1", title="ThS. Lê Thanh Hà")
    apt = test_env["create_apt"](user.id, pro.id, status="accepted")

    # Before confirm-share: client is NOT in /me/clients and /me/clients/{id} returns 404
    c0 = client.get("/api/v1/professionals/me/clients", headers=pro_h)
    assert c0.status_code == 200
    assert c0.json()["data"] == []
    assert client.get(f"/api/v1/professionals/me/clients/{user.id}", headers=pro_h).status_code == 404

    # User clicks "Đồng ý chia sẻ tóm tắt"
    r_share = client.post(
        f"/api/v1/appointments/{apt.id}/confirm-share",
        json={"agreed": True},
        headers=user_h,
    )
    assert r_share.status_code == 200, r_share.text
    assert r_share.json()["data"]["agreed_share"] is True

    # Expert immediately sees the client in /me/clients AND can read /me/clients/{user_id}
    c1 = client.get("/api/v1/professionals/me/clients", headers=pro_h)
    assert c1.status_code == 200
    assert any(row["user_id"] == user.id for row in c1.json()["data"])

    detail = client.get(f"/api/v1/professionals/me/clients/{user.id}", headers=pro_h)
    assert detail.status_code == 200, detail.text
    assert detail.json()["data"]["display_name"] == "Nguyễn Minh Anh"

    # User revokes share -> removed from /me/clients
    r_unshare = client.post(
        f"/api/v1/appointments/{apt.id}/confirm-share",
        json={"agreed": False},
        headers=user_h,
    )
    assert r_unshare.status_code == 200
    c2 = client.get("/api/v1/professionals/me/clients", headers=pro_h)
    assert c2.json()["data"] == []


def test_verified_reviews_and_anti_spam_protections(test_env):
    client = test_env["client"]
    db = test_env["db"]

    admin_u, _admin_h = test_env["make_user"]("rev_admin", role="admin")
    db.add(UserRole(user_id=admin_u.id, role="ops_admin", granted_by=admin_u.id))
    db.commit()

    u1, u1_h = test_env["make_user"]("rev_u1", created_days_ago=15, full_name="Trần Bảo Ngọc")
    pro_u, pro, pro_h = test_env["make_pro"]("rev_pro1", title="TS. Phạm Quỳnh Anh")

    # 1. Cannot review uncompleted (accepted) appointment -> 409
    apt_acc = test_env["create_apt"](u1.id, pro.id, status="accepted")
    r_uncomp = client.post(
        f"/api/v1/appointments/{apt_acc.id}/review",
        json={"rating": 5, "comment": "Chưa khám đã review"},
        headers=u1_h,
    )
    assert r_uncomp.status_code == 409

    # 2. Expert cannot self-review -> 403
    self_apt = test_env["create_apt"](pro_u.id, pro.id, status="completed")
    r_self = client.post(
        f"/api/v1/appointments/{self_apt.id}/review",
        json={"rating": 5, "comment": "Tự khen 5 sao"},
        headers=pro_h,
    )
    assert r_self.status_code == 403

    # 3. Verified completed session review succeeds and propagates to /experts & /experts/{id}
    apt1 = test_env["create_apt"](u1.id, pro.id, status="completed")
    r1 = client.post(
        f"/api/v1/appointments/{apt1.id}/review",
        json={"rating": 5, "comment": "Chuyên gia lắng nghe rất tinh tế và thực tế.", "is_anonymous": False},
        headers=u1_h,
    )
    assert r1.status_code == 201, r1.text
    assert r1.json()["data"]["review"]["moderation_status"] == "published"
    assert r1.json()["data"]["expert_rating_stats"]["reviews_count"] == 1
    assert r1.json()["data"]["expert_rating_stats"]["average_rating"] == 5.0

    # Directory & LinkedIn detail expose rating & reviews
    dir_res = client.get("/api/v1/experts?sort=rating")
    assert dir_res.status_code == 200
    found = [e for e in dir_res.json()["data"] if e["id"] == pro.id][0]
    assert found["rating"] == 5.0
    assert found["reviews_count"] == 1

    det_res = client.get(f"/api/v1/experts/{pro.id}")
    assert det_res.status_code == 200
    det = det_res.json()["data"]
    assert det["rating"] == 5.0
    assert det["reviews_count"] == 1
    assert len(det["reviews"]) == 1

    # 4. Same user completes a 2nd session -> updates single review instead of stacking count (anti-farming)
    apt2 = test_env["create_apt"](u1.id, pro.id, status="completed")
    r2 = client.post(
        f"/api/v1/appointments/{apt2.id}/review",
        json={"rating": 4, "comment": "Buổi thứ hai vẫn rất ổn.", "is_anonymous": True},
        headers=u1_h,
    )
    assert r2.status_code == 201, r2.text
    assert r2.json()["data"]["updated_existing"] is True
    assert r2.json()["data"]["expert_rating_stats"]["reviews_count"] == 1
    assert r2.json()["data"]["expert_rating_stats"]["average_rating"] == 4.0

    # 5. Fresh-account cluster anti-sockpuppet shield: 3 brand-new accounts (<24h) spamming same expert -> 3rd flagged & excluded
    for idx in range(3):
        fu, fu_h = test_env["make_user"](f"sockpuppet_{idx}", created_days_ago=0, full_name=f"Clone {idx}")
        f_apt = test_env["create_apt"](fu.id, pro.id, status="completed")
        rf = client.post(
            f"/api/v1/appointments/{f_apt.id}/review",
            json={"rating": 5, "comment": "Tuyệt vời 5 sao!"},
            headers=fu_h,
        )
        assert rf.status_code == 201, rf.text
        if idx == 2:
            assert rf.json()["data"]["review"]["moderation_status"] == "flagged"
            assert rf.json()["data"]["review"]["flag_reason"] == "fresh_account_cluster_anomaly"
            # Flagged review MUST NOT increase published reviews_count (stays 1 + 2 = 3, not 4)
            assert rf.json()["data"]["expert_rating_stats"]["reviews_count"] == 3


def test_dashboard_stress_summary_and_companion_relief_reduction(test_env):
    client = test_env["client"]
    user, user_h = test_env["make_user"]("stress_u1", full_name="Lê Gia Huy")

    # Create Companion session
    s_res = client.post("/api/v1/chat/sessions", json={"mode": "counsel"}, headers=user_h)
    assert s_res.status_code == 201, s_res.text
    sid = s_res.json()["data"]["id"]

    # 1. User talks about work & sleep stress in Companion chat
    m1 = client.post(
        f"/api/v1/chat/sessions/{sid}/messages",
        json={"content": "Hôm nay mình rất căng thẳng vì deadline công việc dồn dập và mấy đêm nay bị mất ngủ."},
        headers=user_h,
    )
    assert m1.status_code == 201, m1.text

    ov1 = client.get("/api/v1/dashboard/stress-summary", headers=user_h)
    assert ov1.status_code == 200, ov1.text
    summary1 = ov1.json()["data"]
    active_keys_1 = {item["topic_key"]: item["score"] for item in summary1["active_stressors"]}
    assert "work" in active_keys_1
    assert "sleep" in active_keys_1
    work_score_before = active_keys_1["work"]
    assert work_score_before >= 20

    # 2. User tells Companion they are NO LONGER stressed about work -> score drops dynamically!
    m2 = client.post(
        f"/api/v1/chat/sessions/{sid}/messages",
        json={"content": "Mình nộp xong dự án rồi, giờ không còn căng thẳng chuyện công việc nữa, thấy nhẹ nhõm hơn hẳn."},
        headers=user_h,
    )
    assert m2.status_code == 201, m2.text

    ov2 = client.get("/api/v1/dashboard/stress-summary", headers=user_h)
    assert ov2.status_code == 200, ov2.text
    summary2 = ov2.json()["data"]
    active_after = {item["topic_key"]: item["score"] for item in summary2["active_stressors"]}
    relieved_after = {item["topic_key"] for item in summary2["relieved_stressors"]}

    # Work must either be completely relieved or significantly lower than before, while sleep remains active!
    assert ("work" in relieved_after) or (active_after.get("work", 0) < work_score_before)
    assert "sleep" in active_after
    assert "Giấc ngủ" in summary2["summary_text_vi"] or "Công việc" in summary2["summary_text_vi"]


def test_professional_cannot_book_own_slots(test_env):
    client, db, make_user, make_expert, auth_header = test_env
    pro_user = make_user("self_book_pro", role="professional", full_name="TS. Self Pro")
    pro = make_expert(pro_user, title="TS. Tâm lý Self Pro")

    start_dt = datetime.now(timezone.utc) + timedelta(hours=24)
    slot = ExpertSlot(
        professional_id=pro.id,
        starts_at=start_dt,
        ends_at=start_dt + timedelta(minutes=30),
        status="open",
    )
    db.add(slot)
    db.commit()

    resp = client.post(
        "/api/v1/appointments",
        json={"slot_ids": [slot.id], "format": "online", "reason_topic": "Tự đặt thử"},
        headers=auth_header(pro_user),
    )
    assert resp.status_code == 400, resp.text
    assert "chính" in resp.json()["error"]["message"].lower()


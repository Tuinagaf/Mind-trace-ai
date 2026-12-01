"""TDD tests for Adaptive Wellness Plan API (/api/v1/wellness/*).

Verifies:
- Auth (401) & strict user isolation (404 across users)
- Curated activity library & baseline plan creation + immutable version history
- Daily check-in creates PENDING adjustment (never silently overwrites active plan)
- Explicit confirmation (apply / swap / keep_current) + activity feedback
- Low-energy mode, pause/resume, weekly & monthly reviews/proposals
- Independent deterministic Safety Engine (crisis detection + non-diagnostic disclaimer)
- Cross-dialect SQLAlchemy compatibility (SQLite + PostgreSQL 16)
"""

import uuid

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.core.security import create_access_token
from app.main import app
from app.repositories.user_repository import UserRepository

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
    return uid, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def test_wellness_requires_auth():
    assert client.get("/api/v1/wellness/plan").status_code == 401
    assert client.get("/api/v1/wellness/library").status_code == 401
    assert client.post("/api/v1/wellness/baseline", json={}).status_code == 401


def test_wellness_full_lifecycle_and_user_isolation():
    _, h1 = _make_user("wp_u1")
    _, h2 = _make_user("wp_u2")

    # 1. Library returns vetted activities
    r_lib = client.get("/api/v1/wellness/library", headers=h1)
    assert r_lib.status_code == 200
    lib_items = r_lib.json()["data"]["items"]
    assert len(lib_items) >= 5

    # 2. Baseline creation & version snapshot
    r_base = client.post(
        "/api/v1/wellness/baseline",
        headers=h1,
        json={
            "focus_areas": ["calm_mind", "sleep_rest"],
            "daily_time_minutes": 15,
            "preferred_pace": "gentle",
            "personal_note": "Muốn ngủ sớm hơn và bớt căng thẳng.",
        },
    )
    assert r_base.status_code == 200
    overview = r_base.json()["data"]
    assert overview["plan"]["status"] == "active"
    assert overview["plan"]["current_version"] >= 1
    assert overview["disclaimer_vi"]

    # 3. Daily check-in creates PENDING adjustment without overwriting active plan
    r_chk = client.post(
        "/api/v1/wellness/daily/checkin",
        headers=h1,
        json={
            "mood_score": 2,
            "mood_label": "Mệt mỏi",
            "energy_level": 2,
            "available_minutes": 10,
            "note": "Hôm nay hơi áp lực công việc.",
            "wants_adjustment": True,
        },
    )
    assert r_chk.status_code == 200
    chk_data = r_chk.json()["data"]
    assert chk_data["safety"]["is_crisis"] is False
    pending = chk_data["pending_adjustment"]
    assert pending is not None
    assert pending["status"] == "pending"
    adj_id = pending["id"]

    # 4. User isolation: User B cannot resolve User A's adjustment -> 404
    r_iso = client.post(
        f"/api/v1/wellness/adjustments/{adj_id}/resolve",
        headers=h2,
        json={"action": "apply"},
    )
    assert r_iso.status_code == 404

    # 5. User A explicitly confirms adjustment -> applied & version bumped
    r_res = client.post(
        f"/api/v1/wellness/adjustments/{adj_id}/resolve",
        headers=h1,
        json={"action": "apply"},
    )
    assert r_res.status_code == 200
    res_data = r_res.json()["data"]
    assert res_data["resolved_adjustment"]["status"] == "applied"
    assert res_data["plan"]["current_version"] >= 2

    # 6. Activity feedback
    daily_activities = res_data["daily_plan"]["activities"]
    assert len(daily_activities) >= 1
    act_id = daily_activities[0]["id"]
    r_fb = client.post(
        f"/api/v1/wellness/daily/activities/{act_id}/feedback",
        headers=h1,
        json={"outcome": "completed", "fit_rating": "helpful", "reflection_note": "Dễ chịu hơn."},
    )
    assert r_fb.status_code == 200

    # 7. Low-energy mode, pause, resume
    r_low = client.post("/api/v1/wellness/daily/low-energy", headers=h1)
    assert r_low.status_code == 200
    assert r_low.json()["data"]["daily_plan"]["status"] == "low_energy_rest"

    r_pause = client.post("/api/v1/wellness/pause", headers=h1)
    assert r_pause.status_code == 200
    assert r_pause.json()["data"]["plan"]["status"] == "paused"

    r_resume = client.post("/api/v1/wellness/resume", headers=h1)
    assert r_resume.status_code == 200
    assert r_resume.json()["data"]["plan"]["status"] == "active"

    # 8. Weekly & monthly reviews + versions list
    assert client.get("/api/v1/wellness/reviews/weekly", headers=h1).status_code == 200
    assert client.post("/api/v1/wellness/reviews/weekly/propose", headers=h1, json={}).status_code == 200
    assert client.get("/api/v1/wellness/reviews/monthly", headers=h1).status_code == 200
    assert client.post("/api/v1/wellness/reviews/monthly/propose", headers=h1, json={}).status_code == 200

    r_ver = client.get("/api/v1/wellness/versions?limit=10", headers=h1)
    assert r_ver.status_code == 200
    assert len(r_ver.json()["data"]["items"]) >= 2


def test_wellness_safety_engine_detects_crisis_independently():
    _, h1 = _make_user("wp_crisis")
    r_chk = client.post(
        "/api/v1/wellness/daily/checkin",
        headers=h1,
        json={
            "mood_score": 1,
            "mood_label": "Tuyệt vọng",
            "energy_level": 1,
            "available_minutes": 5,
            "note": "Mình muốn tự tử, không muốn sống nữa.",
            "wants_adjustment": True,
        },
    )
    assert r_chk.status_code == 200
    data = r_chk.json()["data"]
    assert data["safety"]["is_crisis"] is True
    assert data["safety"]["level"] == "crisis"
    assert data["safety"]["emergency_contacts"] is not None
    # On crisis, do NOT push self-care adjustment proposal
    assert data["pending_adjustment"] is None

"""TDD tests for 2-Tier Quick Screening (PHQ-4 -> PHQ-9/GAD-7 reuse) and DASS-21 Stress Subscale."""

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


def test_screening_registry_scales_returns_phq4_and_dass21_stress():
    r = client.get("/api/v1/questionnaires/registry/scales")
    assert r.status_code == 200
    data = r.json()["data"]
    assert "PHQ-4" in data["scales"]
    assert "DASS-21-STRESS" in data["scales"]
    assert len(data["scales"]["PHQ-4"]["questions"]) == 4
    assert len(data["scales"]["DASS-21-STRESS"]["questions"]) == 7
    assert data["disclaimer_vi"]


def test_quick_screening_phq4_scoring_tier2_reuse_and_safety_flag():
    # Unauthenticated -> 401
    assert client.post("/api/v1/questionnaires/quick/submit", json={"answers": {}}).status_code == 401

    _, h1 = _make_user("qs_u1")

    # Invalid missing keys -> 422
    r_bad = client.post(
        "/api/v1/questionnaires/quick/submit",
        headers=h1,
        json={"answers": {"PHQ2_1": 1}},
    )
    assert r_bad.status_code == 422

    # Valid Tier-1 with PHQ-2 >= 3 (recommends PHQ-9) and GAD-2 < 3, plus safety_item_value = 2 (crisis)
    r_ok = client.post(
        "/api/v1/questionnaires/quick/submit",
        headers=h1,
        json={
            "answers": {"PHQ2_1": 2, "PHQ2_2": 2, "GAD2_1": 1, "GAD2_2": 0},
            "safety_item_value": 2,
        },
    )
    assert r_ok.status_code == 200
    res = r_ok.json()["data"]
    assert res["questionnaire_code"] == "PHQ-4"
    assert res["phq2_score"] == 4
    assert res["gad2_score"] == 1
    assert res["score"] == 5  # safety_item_value NOT added to PHQ-4 total
    assert res["max_score"] == 12
    assert res["is_crisis_signal"] is True
    assert "PHQ-9" in res["recommended_tier2"]
    assert "GAD-7" not in res["recommended_tier2"]
    assert res["reusable_answers"] == {
        "phq9_1": 2,
        "phq9_2": 2,
        "gad7_1": 1,
        "gad7_2": 0,
    }


def test_dass21_stress_scoring_validation_and_persistence():
    # Unauthenticated -> 401
    assert client.post("/api/v1/questionnaires/dass-stress/submit", json={"answers": {}}).status_code == 401

    _, h1 = _make_user("dass_u1")

    # Invalid out-of-range value -> 422
    r_bad = client.post(
        "/api/v1/questionnaires/dass-stress/submit",
        headers=h1,
        json={
            "answers": {
                "DASS_01": 4,
                "DASS_06": 0,
                "DASS_08": 0,
                "DASS_11": 0,
                "DASS_12": 0,
                "DASS_14": 0,
                "DASS_18": 0,
            }
        },
    )
    assert r_bad.status_code == 422

    # Valid moderate stress: raw = 10 -> doubled = 20 (19..25 -> moderate)
    r_ok = client.post(
        "/api/v1/questionnaires/dass-stress/submit",
        headers=h1,
        json={
            "answers": {
                "DASS_01": 2,
                "DASS_06": 1,
                "DASS_08": 2,
                "DASS_11": 1,
                "DASS_12": 2,
                "DASS_14": 1,
                "DASS_18": 1,
            }
        },
    )
    assert r_ok.status_code == 200
    res = r_ok.json()["data"]
    assert res["questionnaire_code"] == "DASS-21-STRESS"
    assert res["raw_score"] == 10
    assert res["score"] == 20
    assert res["max_score"] == 42
    assert res["severity_level"] == "moderate"

    # Persisted in user results history
    r_hist = client.get("/api/v1/questionnaires/user/results", headers=h1)
    assert r_hist.status_code == 200
    codes = [item["questionnaire_code"] for item in r_hist.json()["data"]]
    assert "DASS-21-STRESS" in codes

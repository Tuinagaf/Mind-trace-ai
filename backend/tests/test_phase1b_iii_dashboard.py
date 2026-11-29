from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from datetime import timedelta
import pytest

from app.core.database import Base
from app.core.deps import get_db
from app.core.security import create_access_token, get_password_hash
from app.core.encryption import compute_blind_index, encrypt_field
from app.main import app
from app.models.models import ConversationStressSignal, EmotionCheckin, IdentityVault, User


@pytest.fixture()
def dash_client():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    db = TestingSessionLocal()
    user = User(
        id="dash-user-1",
        email_blind_index=compute_blind_index("dash1@example.com"),
        hashed_password=get_password_hash("DashPass@2026"),
        role="USER",
        is_active=True,
        is_verified=True,
    )
    db.add(user)
    db.add(
        IdentityVault(
            user_id=user.id,
            full_name_encrypted=encrypt_field("Dash User 1"),
            email_encrypted=encrypt_field("dash1@example.com"),
        )
    )
    db.commit()

    token = create_access_token(user.id)
    client = TestClient(app)
    client.cookies.set("csrf_token", "test-csrf")
    client.headers.update({"X-CSRF-Token": "test-csrf"})
    yield client, token, db, user

    db.close()
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


def test_checkin_without_stress_level_is_valid(dash_client):
    client, token, _db, _user = dash_client
    res = client.post(
        "/api/v1/dashboard/checkin",
        headers={"Authorization": f"Bearer {token}", "Idempotency-Key": "dash-test-1"},
        json={"mood_score": 4, "mood_label": "calm", "energy_level": 4},
    )
    assert res.status_code == 201
    body = res.json()
    assert body["success"] is True
    assert body["data"]["stress_level"] is None


def test_checkin_stress_level_out_of_range_and_extra_field_return_422(dash_client):
    client, token, _db, _user = dash_client
    headers = {"Authorization": f"Bearer {token}"}

    for bad_val in (0, 6):
        res = client.post(
            "/api/v1/dashboard/checkin",
            headers=headers,
            json={"mood_score": 4, "mood_label": "calm", "stress_level": bad_val},
        )
        assert res.status_code == 422

    res_extra = client.post(
        "/api/v1/dashboard/checkin",
        headers=headers,
        json={"mood_score": 4, "mood_label": "calm", "unknown_field": 123},
    )
    assert res_extra.status_code == 422


def test_overview_empty_and_self_reported_stress_avg(dash_client):
    client, token, _db, _user = dash_client
    headers = {"Authorization": f"Bearer {token}"}

    # Invalid timezone -> 422
    bad_tz = client.get("/api/v1/dashboard/overview", headers={**headers, "X-Timezone": "Mars/Olympus"})
    assert bad_tz.status_code == 422

    # Empty state
    empty = client.get("/api/v1/dashboard/overview", headers=headers)
    assert empty.status_code == 200
    d_empty = empty.json()["data"]
    assert d_empty["checkins_count"] == 0
    assert d_empty["weekly_mood_average"] is None
    assert d_empty["emotion_distribution"] == []
    assert len(d_empty["mood_trends"]) == 7
    assert all(item["mood"] is None and item["stress"] is None for item in d_empty["mood_trends"])

    # One checkin without stress_level, two with stress_level=2 and 5 -> avg=3.5
    tz_headers = {**headers, "X-Timezone": "Asia/Ho_Chi_Minh"}
    r_c1 = client.post("/api/v1/dashboard/checkin", headers={**tz_headers, "Idempotency-Key": "dash-avg-1"}, json={"mood_score": 4, "mood_label": "calm"})
    assert r_c1.status_code == 201
    # Lùi created_at 2 ngày (giữ nguyên local_day hôm nay) để seed đủ 3 bản ghi tính trung bình trong ngày
    c1 = _db.query(EmotionCheckin).filter(EmotionCheckin.id == r_c1.json()["data"]["id"]).first()
    c1.created_at = c1.created_at - timedelta(days=2)
    _db.commit()
    r_c2 = client.post("/api/v1/dashboard/checkin", headers={**tz_headers, "Idempotency-Key": "dash-avg-2"}, json={"mood_score": 3, "mood_label": "calm", "stress_level": 2})
    assert r_c2.status_code == 201
    c2 = _db.query(EmotionCheckin).filter(EmotionCheckin.id == r_c2.json()["data"]["id"]).first()
    c2.created_at = c2.created_at - timedelta(days=1)
    _db.commit()
    r_c3 = client.post("/api/v1/dashboard/checkin", headers={**tz_headers, "Idempotency-Key": "dash-avg-3"}, json={"mood_score": 5, "mood_label": "happy", "stress_level": 5})
    assert r_c3.status_code == 201

    res = client.get("/api/v1/dashboard/overview", headers=headers)
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["checkins_count"] == 3
    assert data["weekly_mood_average"] == 4.0
    assert len(data["mood_trends"]) == 7
    # Previous 6 days have null stress, today has (2+5)/2 = 3.5
    assert all(item["stress"] is None for item in data["mood_trends"][:-1])
    assert data["mood_trends"][-1]["stress"] == 3.5
    assert sum(item["percent"] for item in data["emotion_distribution"]) == 100
    assert data["conversation_stress"] is None


def test_conversation_stress_isolation_sessions_count_and_delta(dash_client):
    client, token, db, user = dash_client
    headers = {"Authorization": f"Bearer {token}"}

    # Create second user with their own signals (must never leak to user 1)
    other = User(
        id="dash-user-2",
        email_blind_index=compute_blind_index("dash2@example.com"),
        hashed_password=get_password_hash("DashPass@2026"),
        role="USER",
        is_active=True,
        is_verified=True,
    )
    db.add(other)
    db.flush()

    # Valid session 1 for user 1: before=4, after=2
    db.add(ConversationStressSignal(user_id=user.id, conversation_id="c1", phase="before", score_1_5=4, confidence=0.9, label="m", model_version="v1", prompt_version="p1", input_hash="h1", is_crisis_flagged=False))
    db.add(ConversationStressSignal(user_id=user.id, conversation_id="c1", phase="after", score_1_5=2, confidence=0.9, label="m", model_version="v1", prompt_version="p1", input_hash="h2", is_crisis_flagged=False))
    # Valid session 2 for user 1: before=5, after=3
    db.add(ConversationStressSignal(user_id=user.id, conversation_id="c2", phase="before", score_1_5=5, confidence=0.9, label="m", model_version="v1", prompt_version="p1", input_hash="h3", is_crisis_flagged=False))
    db.add(ConversationStressSignal(user_id=user.id, conversation_id="c2", phase="after", score_1_5=3, confidence=0.9, label="m", model_version="v1", prompt_version="p1", input_hash="h4", is_crisis_flagged=False))
    # Incomplete session (only before) -> ignored
    db.add(ConversationStressSignal(user_id=user.id, conversation_id="c3", phase="before", score_1_5=5, confidence=0.9, label="m", model_version="v1", prompt_version="p1", input_hash="h5", is_crisis_flagged=False))
    # Crisis session -> ignored
    db.add(ConversationStressSignal(user_id=user.id, conversation_id="c4", phase="before", score_1_5=5, confidence=0.9, label="m", model_version="v1", prompt_version="p1", input_hash="h6", is_crisis_flagged=True))
    db.add(ConversationStressSignal(user_id=user.id, conversation_id="c4", phase="after", score_1_5=1, confidence=0.9, label="m", model_version="v1", prompt_version="p1", input_hash="h7", is_crisis_flagged=False))
    # Other user's session -> ignored
    db.add(ConversationStressSignal(user_id=other.id, conversation_id="c-other", phase="before", score_1_5=1, confidence=0.9, label="m", model_version="v1", prompt_version="p1", input_hash="h8", is_crisis_flagged=False))
    db.add(ConversationStressSignal(user_id=other.id, conversation_id="c-other", phase="after", score_1_5=5, confidence=0.9, label="m", model_version="v1", prompt_version="p1", input_hash="h9", is_crisis_flagged=False))
    db.commit()

    res = client.get("/api/v1/dashboard/overview", headers=headers)
    assert res.status_code == 200
    data = res.json()["data"]
    # Self-reported mood_trends[].stress stays None (never mixed with conversation_stress)
    assert all(item["stress"] is None for item in data["mood_trends"])
    cs = data["conversation_stress"]
    assert cs == {
        "before_avg": 4.5,
        "after_avg": 2.5,
        "delta": -2.0,
        "sessions_count": 2,
        "is_estimate": True,
    }


def test_checkin_records_tz_source_recorded_missing_and_invalid(dash_client):
    client, token, db, _user = dash_client
    headers = {"Authorization": f"Bearer {token}"}

    # 1. Valid X-Timezone -> tz_source='recorded', tz_name='America/New_York', local_day set
    r_valid = client.post(
        "/api/v1/dashboard/checkin",
        headers={**headers, "X-Timezone": "America/New_York", "Idempotency-Key": "tz-test-1"},
        json={"mood_score": 4, "mood_label": "calm"},
    )
    assert r_valid.status_code == 201
    c_valid = db.query(EmotionCheckin).filter(EmotionCheckin.id == r_valid.json()["data"]["id"]).first()
    assert c_valid.tz_source == "recorded"
    assert c_valid.tz_name == "America/New_York"
    assert c_valid.local_day is not None and len(c_valid.local_day) == 10
    c_valid.created_at = c_valid.created_at - timedelta(days=3)
    db.commit()

    # 2. Missing X-Timezone -> tz_source='unknown', tz_name=None, local_day=None
    r_missing = client.post(
        "/api/v1/dashboard/checkin",
        headers={**headers, "Idempotency-Key": "tz-test-2"},
        json={"mood_score": 3, "mood_label": "neutral"},
    )
    assert r_missing.status_code == 201
    c_missing = db.query(EmotionCheckin).filter(EmotionCheckin.id == r_missing.json()["data"]["id"]).first()
    assert c_missing.tz_source == "unknown"
    assert c_missing.tz_name is None
    assert c_missing.local_day is None
    c_missing.created_at = c_missing.created_at - timedelta(days=2)
    db.commit()

    # 3. Invalid X-Timezone -> tz_source='unknown', tz_name=None, local_day=None (no guessing)
    r_invalid = client.post(
        "/api/v1/dashboard/checkin",
        headers={**headers, "X-Timezone": "Mars/Olympus", "Idempotency-Key": "tz-test-3"},
        json={"mood_score": 2, "mood_label": "tired"},
    )
    assert r_invalid.status_code == 201
    c_invalid = db.query(EmotionCheckin).filter(EmotionCheckin.id == r_invalid.json()["data"]["id"]).first()
    assert c_invalid.tz_source == "unknown"
    assert c_invalid.tz_name is None
    assert c_invalid.local_day is None
    c_invalid.created_at = c_invalid.created_at - timedelta(days=1)
    db.commit()

    # 4. Alias X-Timezone: Asia/Saigon -> canonical Asia/Ho_Chi_Minh
    r_alias = client.post(
        "/api/v1/dashboard/checkin",
        headers={**headers, "X-Timezone": "Asia/Saigon", "Idempotency-Key": "tz-test-4"},
        json={"mood_score": 5, "mood_label": "happy"},
    )
    assert r_alias.status_code == 201
    c_alias = db.query(EmotionCheckin).filter(EmotionCheckin.id == r_alias.json()["data"]["id"]).first()
    assert c_alias.tz_source == "recorded"
    assert c_alias.tz_name == "Asia/Ho_Chi_Minh"
    assert c_alias.local_day is not None and len(c_alias.local_day) == 10


def test_backfilled_default_only_returns_null_trends_and_incomplete_true(dash_client):
    client, token, db, user = dash_client
    headers = {"Authorization": f"Bearer {token}", "X-Timezone": "Asia/Ho_Chi_Minh"}

    from datetime import datetime, timezone
    from zoneinfo import ZoneInfo

    today_str = datetime.now(timezone.utc).astimezone(ZoneInfo("Asia/Ho_Chi_Minh")).date().isoformat()
    db.add(
        EmotionCheckin(
            user_id=user.id,
            mood_score=4,
            stress_level=3,
            mood_label="calm",
            energy_level=4,
            tz_name="Asia/Ho_Chi_Minh",
            local_day=today_str,
            tz_source="backfilled_default",
        )
    )
    db.commit()

    res = client.get("/api/v1/dashboard/overview", headers=headers)
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["timezone_data_incomplete"] is True
    assert data["checkins_count"] == 0
    assert data["weekly_mood_average"] is None
    assert data["emotion_distribution"] == []
    assert all(item["mood"] is None and item["stress"] is None for item in data["mood_trends"])

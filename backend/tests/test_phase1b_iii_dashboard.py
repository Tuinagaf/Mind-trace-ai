from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
import pytest

from app.core.database import Base
from app.core.deps import get_db
from app.core.security import create_access_token, get_password_hash
from app.core.encryption import compute_blind_index, encrypt_field
from app.main import app
from app.models.models import IdentityVault, User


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
    yield client, token, db, user

    db.close()
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


def test_checkin_without_stress_level_is_valid(dash_client):
    client, token, _db, _user = dash_client
    res = client.post(
        "/api/v1/dashboard/checkin",
        headers={"Authorization": f"Bearer {token}"},
        json={"mood_score": 4, "mood_label": "calm", "energy_level": 4},
    )
    assert res.status_code == 200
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
    client.post("/api/v1/dashboard/checkin", headers=headers, json={"mood_score": 4, "mood_label": "calm"})
    client.post("/api/v1/dashboard/checkin", headers=headers, json={"mood_score": 3, "mood_label": "calm", "stress_level": 2})
    client.post("/api/v1/dashboard/checkin", headers=headers, json={"mood_score": 5, "mood_label": "happy", "stress_level": 5})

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

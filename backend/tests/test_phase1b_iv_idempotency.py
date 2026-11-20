"""Tests cho Idempotency-Key trên POST /api/v1/dashboard/checkin (Phase 1B-iv)."""

from datetime import datetime, timedelta, timezone
import json
import uuid
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
import pytest

from app.core.database import Base
from app.core.deps import get_db
from app.core.encryption import compute_blind_index, encrypt_field
from app.core.exceptions import ErrorCode
from app.core.security import create_access_token, get_password_hash
from app.main import app
from app.models.models import EmotionCheckin, IdempotencyKey, IdentityVault, User


@pytest.fixture()
def idemp_client():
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
        id="idemp-user-1",
        email_blind_index=compute_blind_index("idemp1@example.com"),
        hashed_password=get_password_hash("IdempPass@2026"),
        role="USER",
        is_active=True,
        is_verified=True,
    )
    db.add(user)
    db.add(
        IdentityVault(
            user_id=user.id,
            full_name_encrypted=encrypt_field("Idemp User 1"),
            email_encrypted=encrypt_field("idemp1@example.com"),
        )
    )
    db.commit()

    token = create_access_token(user.id)
    client = TestClient(app)
    yield client, token, db, user

    db.close()
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


def test_checkin_missing_idempotency_key_returns_400(idemp_client):
    client, token, db, _user = idemp_client
    before = db.query(EmotionCheckin).count()
    res = client.post(
        "/api/v1/dashboard/checkin",
        headers={"Authorization": f"Bearer {token}", "X-Timezone": "Asia/Ho_Chi_Minh"},
        json={"mood_score": 4, "mood_label": "calm", "energy_level": 4},
    )
    assert res.status_code == 400
    assert res.json()["error"]["code"] == ErrorCode.BAD_REQUEST
    assert db.query(EmotionCheckin).count() == before


def test_checkin_same_key_same_body_returns_cached_and_single_row(idemp_client):
    client, token, db, _user = idemp_client
    key = str(uuid.uuid4())
    payload = {"mood_score": 4, "mood_label": "calm", "energy_level": 4, "stress_level": 2, "note": "Ổn định"}
    headers = {
        "Authorization": f"Bearer {token}",
        "Idempotency-Key": key,
        "X-Timezone": "Asia/Ho_Chi_Minh",
    }

    res1 = client.post("/api/v1/dashboard/checkin", headers=headers, json=payload)
    assert res1.status_code == 200
    res2 = client.post("/api/v1/dashboard/checkin", headers=headers, json=payload)
    assert res2.status_code == res1.status_code
    assert res2.json()["data"] == res1.json()["data"]
    assert db.query(EmotionCheckin).count() == 1


def test_checkin_same_key_different_body_returns_409(idemp_client):
    client, token, db, _user = idemp_client
    key = str(uuid.uuid4())
    headers = {
        "Authorization": f"Bearer {token}",
        "Idempotency-Key": key,
        "X-Timezone": "Asia/Ho_Chi_Minh",
    }

    res1 = client.post(
        "/api/v1/dashboard/checkin",
        headers=headers,
        json={"mood_score": 4, "mood_label": "calm", "energy_level": 4},
    )
    assert res1.status_code == 200

    res2 = client.post(
        "/api/v1/dashboard/checkin",
        headers=headers,
        json={"mood_score": 2, "mood_label": "sad", "energy_level": 2},
    )
    assert res2.status_code == 409
    assert res2.json()["error"]["code"] == ErrorCode.IDEMPOTENCY_CONFLICT
    assert db.query(EmotionCheckin).count() == 1


def test_checkin_same_key_same_body_different_timezone_returns_cached(idemp_client):
    client, token, db, _user = idemp_client
    key = str(uuid.uuid4())
    payload = {"mood_score": 5, "mood_label": "happy", "energy_level": 5}

    res1 = client.post(
        "/api/v1/dashboard/checkin",
        headers={
            "Authorization": f"Bearer {token}",
            "Idempotency-Key": key,
            "X-Timezone": "Asia/Ho_Chi_Minh",
        },
        json=payload,
    )
    assert res1.status_code == 200

    res2 = client.post(
        "/api/v1/dashboard/checkin",
        headers={
            "Authorization": f"Bearer {token}",
            "Idempotency-Key": key,
            "X-Timezone": "America/New_York",
        },
        json=payload,
    )
    assert res2.status_code == res1.status_code
    assert res2.json()["data"] == res1.json()["data"]
    assert db.query(EmotionCheckin).count() == 1
    row = db.query(EmotionCheckin).first()
    assert row.tz_name == "Asia/Ho_Chi_Minh"


def test_idempotency_table_stores_only_checkin_id_and_status_no_note(idemp_client):
    client, token, db, _user = idemp_client
    key = str(uuid.uuid4())
    secret_note = "Nội dung ghi chú riêng tư không được lưu trong idempotency_keys"
    payload = {"mood_score": 4, "mood_label": "calm", "energy_level": 4, "note": secret_note}
    headers = {
        "Authorization": f"Bearer {token}",
        "Idempotency-Key": key,
        "X-Timezone": "Asia/Ho_Chi_Minh",
    }

    res1 = client.post("/api/v1/dashboard/checkin", headers=headers, json=payload)
    assert res1.status_code == 200
    checkin_id = res1.json()["data"]["id"]

    idemp_row = db.query(IdempotencyKey).filter(IdempotencyKey.key == key).first()
    assert idemp_row is not None
    assert secret_note not in idemp_row.response_json
    assert json.loads(idemp_row.response_json) == {"checkin_id": checkin_id, "status_code": 200}

    res2 = client.post("/api/v1/dashboard/checkin", headers=headers, json=payload)
    assert res2.status_code == 200
    assert res2.json()["data"] == res1.json()["data"]
    assert res2.json()["data"]["note"] == secret_note


def test_expired_idempotency_key_treated_as_new_key(idemp_client):
    client, token, db, _user = idemp_client
    key = str(uuid.uuid4())
    payload = {"mood_score": 4, "mood_label": "calm", "energy_level": 4}
    headers = {
        "Authorization": f"Bearer {token}",
        "Idempotency-Key": key,
        "X-Timezone": "Asia/Ho_Chi_Minh",
    }

    res1 = client.post("/api/v1/dashboard/checkin", headers=headers, json=payload)
    assert res1.status_code == 200

    idemp_row = db.query(IdempotencyKey).filter(IdempotencyKey.key == key).first()
    assert idemp_row is not None
    idemp_row.expires_at = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(seconds=1)
    db.commit()

    res2 = client.post("/api/v1/dashboard/checkin", headers=headers, json=payload)
    assert res2.status_code == 200
    assert res2.json()["data"]["id"] != res1.json()["data"]["id"]
    assert db.query(EmotionCheckin).count() == 2

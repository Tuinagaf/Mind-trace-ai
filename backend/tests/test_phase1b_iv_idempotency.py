"""Tests cho Idempotency-Key trên POST /api/v1/dashboard/checkin (Phase 1B-iv)."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import json
import threading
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
    client.cookies.set("csrf_token", "test-csrf")
    client.headers.update({"X-CSRF-Token": "test-csrf"})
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
    assert res1.status_code == 201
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
    assert res1.status_code == 201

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
    assert res1.status_code == 201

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
    assert res1.status_code == 201
    checkin_id = res1.json()["data"]["id"]

    idemp_row = db.query(IdempotencyKey).filter(IdempotencyKey.key == key).first()
    assert idemp_row is not None
    assert secret_note not in idemp_row.response_json
    assert json.loads(idemp_row.response_json) == {"checkin_id": checkin_id, "status_code": 201}

    res2 = client.post("/api/v1/dashboard/checkin", headers=headers, json=payload)
    assert res2.status_code == 201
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
    assert res1.status_code == 201

    idemp_row = db.query(IdempotencyKey).filter(IdempotencyKey.key == key).first()
    assert idemp_row is not None
    idemp_row.expires_at = datetime.now(timezone.utc).replace(tzinfo=None) - timedelta(seconds=1)
    first_chk = db.query(EmotionCheckin).filter(EmotionCheckin.id == res1.json()["data"]["id"]).first()
    first_chk.created_at = first_chk.created_at - timedelta(hours=25)
    db.commit()

    res2 = client.post("/api/v1/dashboard/checkin", headers=headers, json=payload)
    assert res2.status_code == 201
    assert res2.json()["data"]["id"] != res1.json()["data"]["id"]
    assert db.query(EmotionCheckin).count() == 2


def test_concurrent_same_idempotency_key_creates_single_row_no_500(tmp_path, monkeypatch):
    from app.repositories.dashboard_repository import DashboardRepository

    db_file = tmp_path / "concurrent_idemp.db"
    engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False, "timeout": 30},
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
    try:
        setup_db = TestingSessionLocal()
        user = User(
            id="idemp-concurrent-user",
            email_blind_index=compute_blind_index("concurrent@example.com"),
            hashed_password=get_password_hash("Concurrent@2026"),
            role="USER",
            is_active=True,
            is_verified=True,
        )
        setup_db.add(user)
        setup_db.add(
            IdentityVault(
                user_id=user.id,
                full_name_encrypted=encrypt_field("Concurrent User"),
                email_encrypted=encrypt_field("concurrent@example.com"),
            )
        )
        setup_db.commit()
        setup_db.close()

        token = create_access_token("idemp-concurrent-user")
        key = str(uuid.uuid4())
        payload = {"mood_score": 4, "mood_label": "calm", "energy_level": 4, "note": "Song song"}
        headers = {
            "Authorization": f"Bearer {token}",
            "Idempotency-Key": key,
            "X-Timezone": "Asia/Ho_Chi_Minh",
        }

        orig_get_key = DashboardRepository.get_idempotency_key
        barrier = threading.Barrier(2, timeout=5)
        lock = threading.Lock()
        initial_calls = 0

        def synced_get_key(db, user_id, route, k, now_naive=None):
            nonlocal initial_calls
            res = orig_get_key(db, user_id, route, k, now_naive=now_naive)
            with lock:
                initial_calls += 1
                should_wait = initial_calls <= 2
            if should_wait:
                barrier.wait()
            return res

        monkeypatch.setattr(DashboardRepository, "get_idempotency_key", staticmethod(synced_get_key))

        def send_request():
            with TestClient(app) as c:
                c.cookies.set("csrf_token", "test-csrf")
                c.headers.update({"X-CSRF-Token": "test-csrf"})
                return c.post("/api/v1/dashboard/checkin", headers=headers, json=payload)

        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(send_request)
            f2 = pool.submit(send_request)
            r1 = f1.result(timeout=10)
            r2 = f2.result(timeout=10)

        assert r1.status_code == 201
        assert r2.status_code == 201
        assert r1.json()["data"]["id"] == r2.json()["data"]["id"]

        verify_db = TestingSessionLocal()
        try:
            assert verify_db.query(EmotionCheckin).count() == 1
            assert verify_db.query(IdempotencyKey).count() == 1
        finally:
            verify_db.close()
    finally:
        app.dependency_overrides.clear()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()

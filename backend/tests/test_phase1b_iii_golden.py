from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
from zoneinfo import ZoneInfo
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.core.deps import get_db
from app.core.encryption import compute_blind_index, encrypt_field
from app.core.security import create_access_token, get_password_hash
from app.main import app
from app.models.models import EmotionCheckin, IdentityVault, User
import app.services.dashboard_service as dashboard_service_module

GOLDEN_DIR = Path(__file__).parent / "golden"
FIXED_NOW_UTC = datetime(2026, 11, 20, 12, 30, 0, tzinfo=timezone.utc)
TIMEZONES = ["Asia/Ho_Chi_Minh", "Asia/Kolkata", "America/New_York"]


class _FrozenDatetime(datetime):
    @classmethod
    def now(cls, tz=None):
        if tz is None:
            return FIXED_NOW_UTC.replace(tzinfo=None)
        return FIXED_NOW_UTC.astimezone(tz)


@pytest.fixture()
def golden_client(monkeypatch, tz_name):
    monkeypatch.setattr(dashboard_service_module, "datetime", _FrozenDatetime)
    tz_obj = ZoneInfo(tz_name)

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

    def _make_user(uid: str, email: str):
        u = User(
            id=uid,
            email_blind_index=compute_blind_index(email),
            hashed_password=get_password_hash("GoldenPass@2026"),
            role="USER",
            is_active=True,
            is_verified=True,
        )
        db.add(u)
        db.flush()
        db.add(
            IdentityVault(
                user_id=u.id,
                full_name_encrypted=encrypt_field(uid),
                email_encrypted=encrypt_field(email),
            )
        )
        return u

    _make_user("golden-empty", "empty@golden.test")
    _make_user("golden-normal", "normal@golden.test")
    _make_user("golden-heavy", "heavy@golden.test")

    # Normal user: 10 checkins across 7 days, including 15-min boundary timestamps (e.g. 18:15 UTC = 23:45 IST)
    normal_specs = [
        (0, 18, 20, 4, 2, "calm"),
        (1, 0, 10, 3, None, "happy"),
        (1, 18, 25, 5, 1, "Bình yên"),
        (2, 12, 0, 2, 4, "anxious"),
        (3, 18, 35, 4, 3, "neutral"),
        (4, 5, 5, 3, None, "tired"),
        (5, 16, 50, 1, 5, "sad"),
        (6, 17, 10, 4, 2, "calm"),
        (7, 23, 50, 2, 4, "happy"),
        (8, 12, 0, 5, 1, "calm"),  # outside 7d for Asia/Ho_Chi_Minh, check boundary
    ]
    for days_ago, hh, mm, mood, stress, label in normal_specs:
        dt = (FIXED_NOW_UTC - timedelta(days=days_ago)).replace(hour=hh, minute=mm, second=0, microsecond=0, tzinfo=None)
        local_day = dt.replace(tzinfo=timezone.utc).astimezone(tz_obj).date().isoformat()
        db.add(
            EmotionCheckin(
                user_id="golden-normal",
                mood_score=mood,
                stress_level=stress,
                mood_label=label,
                energy_level=3,
                tz_name=tz_name,
                local_day=local_day,
                tz_source="recorded",
                created_at=dt,
            )
        )

    # Heavy user: 480 checkins over 8 days at 15-min / 24-min intervals
    labels = ["calm", "happy", "neutral", "anxious", "sad", "tired"]
    for i in range(480):
        dt = (FIXED_NOW_UTC - timedelta(minutes=i * 24)).replace(tzinfo=None)
        local_day = dt.replace(tzinfo=timezone.utc).astimezone(tz_obj).date().isoformat()
        db.add(
            EmotionCheckin(
                user_id="golden-heavy",
                mood_score=(i % 5) + 1,
                stress_level=((i % 5) + 1) if i % 3 != 0 else None,
                mood_label=labels[i % len(labels)],
                energy_level=(i % 5) + 1,
                tz_name=tz_name,
                local_day=local_day,
                tz_source="recorded",
                created_at=dt,
            )
        )

    db.commit()
    client = TestClient(app)
    client.cookies.set("csrf_token", "test-csrf")
    client.headers.update({"X-CSRF-Token": "test-csrf"})
    tokens = {
        "empty": create_access_token("golden-empty"),
        "normal": create_access_token("golden-normal"),
        "heavy": create_access_token("golden-heavy"),
    }
    yield client, tokens

    db.close()
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)


@pytest.mark.parametrize("user_key", ["empty", "normal", "heavy"])
@pytest.mark.parametrize("tz_name", TIMEZONES)
def test_dashboard_overview_matches_golden_json(golden_client, user_key, tz_name):
    client, tokens = golden_client
    res = client.get(
        "/api/v1/dashboard/overview",
        headers={"Authorization": f"Bearer {tokens[user_key]}", "X-Timezone": tz_name},
    )
    assert res.status_code == 200
    actual_str = json.dumps(res.json()["data"], sort_keys=True, ensure_ascii=False, indent=2)
    safe_tz = tz_name.replace("/", "__")
    golden_path = GOLDEN_DIR / f"{user_key}__{safe_tz}.json"
    expected_str = golden_path.read_text(encoding="utf-8").strip()
    assert actual_str == expected_str


def test_dst_new_york_midnight_boundary_preserves_recorded_local_days(monkeypatch):
    """Check-in lúc 2026-03-07 23:30 và 2026-03-08 00:30 America/New_York phải rơi vào 2 ngày local_day khác nhau (07/03 và 08/03)."""
    t_before = datetime(2026, 3, 8, 4, 30, 0, tzinfo=timezone.utc)  # 2026-03-07 23:30 EST (UTC-5)
    t_after = datetime(2026, 3, 8, 12, 30, 0, tzinfo=timezone.utc)  # 2026-03-08 08:30 EDT (cách 8h, cùng ngày UTC 03-08)
    t_read = datetime(2026, 3, 9, 12, 0, 0, tzinfo=timezone.utc)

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
    u = User(
        id="dst-ny-user",
        email_blind_index=compute_blind_index("dst@ny.test"),
        hashed_password=get_password_hash("DstPass@2026"),
        role="USER",
        is_active=True,
        is_verified=True,
    )
    db.add(u)
    db.flush()
    db.add(IdentityVault(user_id=u.id, full_name_encrypted=encrypt_field("DST NY"), email_encrypted=encrypt_field("dst@ny.test")))
    db.commit()
    token = create_access_token(u.id)
    client = TestClient(app)
    client.cookies.set("csrf_token", "test-csrf")
    client.headers.update({"X-CSRF-Token": "test-csrf"})

    def _make_frozen_dt(target_dt):
        class _Frozen(datetime):
            @classmethod
            def now(cls, tz=None):
                return target_dt.replace(tzinfo=None) if tz is None else target_dt.astimezone(tz)
        return _Frozen

    # Record check-in 1 at 2026-03-07 23:30 America/New_York
    monkeypatch.setattr(dashboard_service_module, "datetime", _make_frozen_dt(t_before))
    r1 = client.post(
        "/api/v1/dashboard/checkin",
        headers={"Authorization": f"Bearer {token}", "X-Timezone": "America/New_York", "Idempotency-Key": "dst-test-1"},
        json={"mood_score": 2, "mood_label": "anxious", "energy_level": 2},
    )
    assert r1.status_code == 201
    c1 = db.query(EmotionCheckin).filter(EmotionCheckin.id == r1.json()["data"]["id"]).first()
    c1.created_at = t_before.replace(tzinfo=None)
    db.commit()

    # Record check-in 2 at 2026-03-08 08:30 America/New_York
    monkeypatch.setattr(dashboard_service_module, "datetime", _make_frozen_dt(t_after))
    r2 = client.post(
        "/api/v1/dashboard/checkin",
        headers={"Authorization": f"Bearer {token}", "X-Timezone": "America/New_York", "Idempotency-Key": "dst-test-2"},
        json={"mood_score": 4, "mood_label": "calm", "energy_level": 4},
    )
    assert r2.status_code == 201
    c2 = db.query(EmotionCheckin).filter(EmotionCheckin.id == r2.json()["data"]["id"]).first()
    c2.created_at = t_after.replace(tzinfo=None)
    db.commit()

    # Freeze overview read time to 2026-03-09 12:00 UTC and query with UTC;
    # recorded local_day must keep 03-07 and 03-08 separate rather than collapsing both into 03-08 UTC.
    monkeypatch.setattr(dashboard_service_module, "datetime", _make_frozen_dt(t_read))
    res = client.get(
        "/api/v1/dashboard/overview",
        headers={"Authorization": f"Bearer {token}", "X-Timezone": "UTC"},
    )
    assert res.status_code == 200
    trends = {item["date"]: item["mood"] for item in res.json()["data"]["mood_trends"]}

    db.close()
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)

    assert trends.get("2026-03-07") == 2.0
    assert trends.get("2026-03-08") == 4.0


def test_backfilled_only_golden_json(monkeypatch):
    """Người dùng chỉ có backfilled_default -> mood_trends toàn null, timezone_data_incomplete=true."""
    monkeypatch.setattr(dashboard_service_module, "datetime", _FrozenDatetime)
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
    u = User(
        id="golden-backfilled",
        email_blind_index=compute_blind_index("backfilled@golden.test"),
        hashed_password=get_password_hash("GoldenPass@2026"),
        role="USER",
        is_active=True,
        is_verified=True,
    )
    db.add(u)
    db.flush()
    db.add(IdentityVault(user_id=u.id, full_name_encrypted=encrypt_field("Backfilled"), email_encrypted=encrypt_field("backfilled@golden.test")))
    db.add(
        EmotionCheckin(
            user_id=u.id,
            mood_score=5,
            stress_level=2,
            mood_label="calm",
            energy_level=4,
            tz_name="Asia/Ho_Chi_Minh",
            local_day="2026-11-20",
            tz_source="backfilled_default",
            created_at=FIXED_NOW_UTC.replace(tzinfo=None),
        )
    )
    db.commit()

    client = TestClient(app)
    client.cookies.set("csrf_token", "test-csrf")
    client.headers.update({"X-CSRF-Token": "test-csrf"})
    token = create_access_token(u.id)
    res = client.get(
        "/api/v1/dashboard/overview",
        headers={"Authorization": f"Bearer {token}", "X-Timezone": "Asia/Ho_Chi_Minh"},
    )
    assert res.status_code == 200
    actual_str = json.dumps(res.json()["data"], sort_keys=True, ensure_ascii=False, indent=2)
    golden_path = GOLDEN_DIR / "backfilled_only__Asia__Ho_Chi_Minh.json"
    expected_str = golden_path.read_text(encoding="utf-8").strip()

    db.close()
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)

    assert actual_str == expected_str

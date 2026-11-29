"""TDD tests for 2 check-ins/day limit (Asia/Ho_Chi_Minh, >=8h gap, slot_label, GET /dashboard/checkin/today)."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi.testclient import TestClient

from app.core.rate_limit import get_rate_limiter
from app.main import app
from app.services import dashboard_service

client = TestClient(app)


def _reset_rl() -> None:
    rl = get_rate_limiter()
    if hasattr(rl, "_buckets"):
        rl._buckets.clear()


def _make_user(prefix: str) -> dict:
    _reset_rl()
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    pw = "CheckinPass123!"
    r_reg = client.post(
        "/api/v1/auth/register",
        headers={"X-Client-Platform": "ios"},
        json={"email": email, "password": pw, "full_name": f"User {prefix}"},
    )
    assert r_reg.status_code in (200, 201), r_reg.text
    r_log = client.post(
        "/api/v1/auth/login",
        headers={"X-Client-Platform": "ios"},
        json={"email": email, "password": pw},
    )
    assert r_log.status_code == 200, r_log.text
    token = r_log.json()["data"]["access_token"]
    return {
        "Authorization": f"Bearer {token}",
        "X-Client-Platform": "ios",
        "X-Timezone": "Asia/Ho_Chi_Minh",
    }


def _post_checkin(headers: dict, mood_score: int = 4) -> object:
    return client.post(
        "/api/v1/dashboard/checkin",
        headers={**headers, "Idempotency-Key": str(uuid.uuid4())},
        json={"mood_score": mood_score, "mood_label": "tốt", "energy_level": 4},
    )


def test_checkin_two_per_day_8h_gap_and_today_endpoint(monkeypatch):
    """Lần 1 -> 201 (morning); lần 2 cách <8h -> 409; lần 2 đúng >=8h -> 201 (evening); lần 3 trong ngày -> 409."""
    headers = _make_user("chk_lim")

    # 08:00 VN = 01:00 UTC ngày 2026-11-29 -> slot morning
    t1 = datetime(2026, 11, 29, 1, 0, 0, tzinfo=timezone.utc)
    monkeypatch.setattr(dashboard_service, "_now_utc", lambda: t1, raising=False)

    r1 = _post_checkin(headers, mood_score=4)
    assert r1.status_code == 201, r1.text
    assert r1.json()["data"]["slot_label"] == "morning"

    # Kiểm GET /dashboard/checkin/today ngay sau lần 1
    r_today1 = client.get("/api/v1/dashboard/checkin/today", headers=headers)
    assert r_today1.status_code == 200, r_today1.text
    td1 = r_today1.json()["data"]
    assert len(td1["checkins_today"]) == 1
    assert td1["can_checkin"] is False
    assert td1["next_allowed_at"] is not None

    # 15:59 VN = 08:59 UTC (cách 7h59m < 8h) -> 409
    t_early = datetime(2026, 11, 29, 8, 59, 0, tzinfo=timezone.utc)
    monkeypatch.setattr(dashboard_service, "_now_utc", lambda: t_early, raising=False)
    r_early = _post_checkin(headers, mood_score=3)
    assert r_early.status_code == 409, r_early.text

    # 17:00 VN = 10:00 UTC (cách 9h >= 8h) -> 201 (evening)
    t2 = datetime(2026, 11, 29, 10, 0, 0, tzinfo=timezone.utc)
    monkeypatch.setattr(dashboard_service, "_now_utc", lambda: t2, raising=False)
    r2 = _post_checkin(headers, mood_score=5)
    assert r2.status_code == 201, r2.text
    assert r2.json()["data"]["slot_label"] == "evening"

    # Lần 3 trong cùng ngày (23:30 VN = 16:30 UTC) -> 409
    t3 = datetime(2026, 11, 29, 16, 30, 0, tzinfo=timezone.utc)
    monkeypatch.setattr(dashboard_service, "_now_utc", lambda: t3, raising=False)
    r3 = _post_checkin(headers, mood_score=4)
    assert r3.status_code == 409, r3.text

    r_today2 = client.get("/api/v1/dashboard/checkin/today", headers=headers)
    assert r_today2.status_code == 200
    td2 = r_today2.json()["data"]
    assert len(td2["checkins_today"]) == 2
    assert td2["can_checkin"] is False


def test_checkin_new_day_vietnam_timezone_utc_1730_is_next_day_0030(monkeypatch):
    """Kiểm múi giờ VN: UTC 17:30 ngày D = 00:30 ngày D+1 VN -> được check-in ngày mới."""
    headers = _make_user("chk_tz")

    # Ngày D VN (2026-11-29): 08:00 VN (01:00 UTC) và 16:30 VN (09:30 UTC)
    monkeypatch.setattr(
        dashboard_service,
        "_now_utc",
        lambda: datetime(2026, 11, 29, 1, 0, 0, tzinfo=timezone.utc),
        raising=False,
    )
    assert _post_checkin(headers).status_code == 201

    monkeypatch.setattr(
        dashboard_service,
        "_now_utc",
        lambda: datetime(2026, 11, 29, 9, 30, 0, tzinfo=timezone.utc),
        raising=False,
    )
    r_second = _post_checkin(headers)
    assert r_second.status_code == 201
    assert r_second.json()["data"]["slot_label"] == "other"  # 16:30 VN -> other

    # UTC 17:30 ngày 2026-11-29 = 00:30 ngày 2026-11-30 giờ VN -> sang ngày mới, được check-in!
    monkeypatch.setattr(
        dashboard_service,
        "_now_utc",
        lambda: datetime(2026, 11, 29, 17, 30, 0, tzinfo=timezone.utc),
        raising=False,
    )
    r_next_day = _post_checkin(headers)
    assert r_next_day.status_code == 201, r_next_day.text
    assert r_next_day.json()["data"]["slot_label"] == "morning"

"""TDD tests for anonymous activity_events, traffic (DAU/WAU/MAU), retention (small-cell), and admin appeals list."""

import json
import uuid
from datetime import date, datetime, timedelta, timezone

from fastapi.testclient import TestClient
from sqlalchemy import inspect

from app.core.database import Base, SessionLocal, engine
from app.core.rate_limit import get_rate_limiter
from app.core.security import create_access_token
from app.main import app
from app.models.professional import Professional, ProfessionalVerification
from app.models.user import User
from app.repositories.user_repository import UserRepository
from app.services.role_service import grant_role

Base.metadata.create_all(bind=engine)
client = TestClient(app)


def _reset_rl():
    rl = get_rate_limiter()
    if hasattr(rl, "_buckets"):
        rl._buckets.clear()


def _make_user(prefix: str, *, created_at: datetime | None = None, ops_admin: bool = False):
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
        if created_at is not None:
            user.created_at = created_at
        db.commit()
        uid = user.id
        if ops_admin:
            grant_role(db, None, uid, "ops_admin")
    finally:
        db.close()
    token = create_access_token(uid)
    return uid, email, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def test_auth_401_and_non_admin_403():
    """Chưa đăng nhập: 401; user thường gọi stats/traffic, stats/retention, appeals: 403."""
    _uid, _email, user_h = _make_user("act_regular")
    for path in (
        "/api/v1/admin/stats/traffic",
        "/api/v1/admin/stats/retention",
        "/api/v1/admin/appeals",
    ):
        assert client.get(path).status_code == 401
        assert client.get(path, headers=user_h).status_code == 403


def test_auth_me_records_idempotent_app_open_and_no_raw_user_id_in_db():
    """Khi người dùng bật anonymous_analytics, gọi /auth/me ghi app_open; gọi nhiều lần cùng ngày chỉ 1 bản ghi; DB không có user_id thô."""
    _reset_rl()
    uid, _email, user_h = _make_user("act_me")

    r_opt = client.put(
        "/api/v1/me/consents/anonymous_analytics",
        headers=user_h,
        json={"granted": True},
    )
    assert r_opt.status_code == 200, r_opt.text

    r1 = client.get("/api/v1/auth/me", headers=user_h)
    assert r1.status_code == 200, r1.text
    r2 = client.get("/api/v1/auth/me", headers=user_h)
    assert r2.status_code == 200, r2.text

    from app.models.admin_role import ActivityEvent
    from app.services.activity_service import compute_activity_user_hash

    cols = {c["name"] for c in inspect(engine).get_columns("activity_events")}
    assert "user_id" not in cols
    assert "user_id_hash" in cols

    expected_hash = compute_activity_user_hash(uid)
    assert expected_hash and expected_hash != uid

    today_utc = datetime.now(timezone.utc).date()
    db = SessionLocal()
    try:
        rows = (
            db.query(ActivityEvent)
            .filter(
                ActivityEvent.user_id_hash == expected_hash,
                ActivityEvent.day == today_utc,
                ActivityEvent.kind == "app_open",
            )
            .all()
        )
        assert len(rows) == 1
        assert rows[0].user_id_hash != uid
    finally:
        db.close()


def test_traffic_retention_appeals_and_no_sensitive_admin_fields():
    """traffic: DAU đúng, 367 ngày 422, granularity sai 422;
    retention: cohort < 10 suppressed & null, cohort >= 10 tính đúng D1;
    appeals: lọc status đúng, không có email;
    quét route admin không trả messages/journal/memory/phq/gad."""
    _admin_id, _admin_email, admin_h = _make_user("act_admin", ops_admin=True)

    # Traffic validation: 367 ngày -> 422; granularity sai -> 422
    r_367 = client.get("/api/v1/admin/stats/traffic?from=2025-01-01&to=2026-01-02&granularity=day", headers=admin_h)
    assert r_367.status_code == 422, r_367.text
    r_gran = client.get("/api/v1/admin/stats/traffic?from=2026-11-01&to=2026-11-10&granularity=hour", headers=admin_h)
    assert r_gran.status_code == 422, r_gran.text

    from app.models.admin_role import ActivityEvent
    from app.services.activity_service import compute_activity_user_hash

    # Chọn 2 ngày hoàn toàn chưa có user trong DB để test luôn deterministic kể cả sau downgrade/upgrade
    today_utc = datetime.now(timezone.utc).date()
    db = SessionLocal()
    try:
        existing_counts = {}
        for (c_at,) in db.query(User.created_at).all():
            if c_at is not None:
                d_key = c_at.date() if c_at.tzinfo is None else c_at.astimezone(timezone.utc).date()
                existing_counts[d_key] = existing_counts.get(d_key, 0) + 1
    finally:
        db.close()

    empty_days = [
        today_utc - timedelta(days=offset)
        for offset in range(2, 60)
        if existing_counts.get(today_utc - timedelta(days=offset), 0) == 0
    ]
    d_big = empty_days[0]
    d_small = empty_days[1]

    dt_big = datetime(d_big.year, d_big.month, d_big.day, 10, 0, tzinfo=timezone.utc)
    dt_small = datetime(d_small.year, d_small.month, d_small.day, 10, 0, tzinfo=timezone.utc)

    big_uids = []
    for i in range(10):
        u_id, _, _ = _make_user(f"coh_big_{i}", created_at=dt_big)
        big_uids.append(u_id)
    small_uid, _, _ = _make_user("coh_small_0", created_at=dt_small)

    # Ghi sự kiện app_open: 4/10 người trong cohort big mở lại vào D_big + 1 (D1 = 0.4)
    # Và 1 người trong cohort small mở lại vào D_small + 1
    db = SessionLocal()
    try:
        for u_id in big_uids[:4]:
            h = compute_activity_user_hash(u_id)
            db.add(ActivityEvent(user_id_hash=h, day=d_big + timedelta(days=1), kind="app_open"))
        db.add(
            ActivityEvent(
                user_id_hash=compute_activity_user_hash(small_uid),
                day=d_small + timedelta(days=1),
                kind="app_open",
            )
        )
        db.commit()
    finally:
        db.close()

    # Traffic cho đúng ngày d_big + 1 -> active_users >= 4
    day_target = (d_big + timedelta(days=1)).isoformat()
    r_tr = client.get(
        f"/api/v1/admin/stats/traffic?from={day_target}&to={day_target}&granularity=day",
        headers=admin_h,
    )
    assert r_tr.status_code == 200, r_tr.text
    tr_items = r_tr.json()["data"]
    assert len(tr_items) == 1
    assert tr_items[0]["period_start"] == day_target
    assert tr_items[0]["active_users"] >= 4
    assert tr_items[0]["app_opens"] >= 4

    # Retention
    r_ret = client.get("/api/v1/admin/stats/retention", headers=admin_h)
    assert r_ret.status_code == 200, r_ret.text
    ret_data = r_ret.json()["data"]
    assert "overall" in ret_data and "cohorts" in ret_data
    by_day = {c["cohort_day"]: c for c in ret_data["cohorts"]}

    assert d_small.isoformat() in by_day
    assert by_day[d_small.isoformat()]["suppressed"] is True
    assert by_day[d_small.isoformat()]["d1_rate"] is None

    assert d_big.isoformat() in by_day
    assert by_day[d_big.isoformat()]["suppressed"] is False
    assert by_day[d_big.isoformat()]["cohort_size"] >= 10
    assert abs(by_day[d_big.isoformat()]["d1_rate"] - 0.4) < 1e-4

    # Appeals list: tạo 1 chuyên gia suspended có kháng cáo open
    exp_uid, exp_email, _ = _make_user("act_exp_appeal")
    db = SessionLocal()
    try:
        pro = Professional(
            user_id=exp_uid,
            title="ThS Tâm lý",
            bio="Bio",
            hourly_rate="500000",
            specializations_json=json.dumps(["lo-au"]),
            is_verified=False,
            is_demonstration_data=False,
        )
        db.add(pro)
        db.flush()
        ver = ProfessionalVerification(
            professional_id=pro.id,
            license_number="LIC-APP-1",
            issuing_authority="Sở Y Tế",
            verification_status="suspended",
            appeal_status="open",
            appeal_text="Tôi xin giải trình về sự cố kỹ thuật hôm đó.",
            appeal_deadline=datetime.now(timezone.utc) + timedelta(days=5),
            submitted_at=datetime.now(timezone.utc),
        )
        db.add(ver)
        db.commit()
        pro_id = pro.id
    finally:
        db.close()

    r_app_open = client.get("/api/v1/admin/appeals?status=open", headers=admin_h)
    assert r_app_open.status_code == 200, r_app_open.text
    appeals = r_app_open.json()["data"]
    assert any(a["expert_id"] == pro_id and a["appeal_status"] == "open" for a in appeals)
    assert exp_email not in json.dumps(appeals)
    for item in appeals:
        assert "email" not in item

    r_app_upheld = client.get("/api/v1/admin/appeals?status=upheld", headers=admin_h)
    assert r_app_upheld.status_code == 200
    assert all(a["expert_id"] != pro_id for a in r_app_upheld.json()["data"])

    # Quét các route admin: không trả messages/journal/memory/phq/gad
    for url in (
        "/api/v1/admin/stats",
        "/api/v1/admin/stats/traffic",
        "/api/v1/admin/stats/retention",
        "/api/v1/admin/appeals",
    ):
        resp = client.get(url, headers=admin_h)
        assert resp.status_code == 200
        raw = json.dumps(resp.json()).lower()
        for banned in ("journal_entries", "user_memory", "messages", "phq9", "gad7"):
            assert banned not in raw

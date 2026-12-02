"""TDD tests for Đợt 3 (Mục f): Idempotent 24h / 1h Appointment Reminders."""

from datetime import datetime, timedelta, timezone
import uuid

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.main import app
from app.models.professional import Appointment, Professional
from app.models.user import User
from app.repositories.user_repository import UserRepository

Base.metadata.create_all(bind=engine)
client = TestClient(app)


def _register_and_login(prefix: str):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    password = "StrongPass123!"
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "full_name": "Reminder Tester"},
    )
    assert reg.status_code == 201
    res = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
        headers={"X-Client-Platform": "ios"},
    )
    assert res.status_code == 200
    payload = res.json()
    token = payload.get("access_token") or payload.get("data", {}).get("access_token")
    client.cookies.clear()
    db = SessionLocal()
    try:
        user = UserRepository.find_by_email(db, email)
        assert user is not None
        uid = user.id
    finally:
        db.close()
    return uid, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def _seed_appointment(user_id: str, pro_user_id: str, *, delta: timedelta, status: str = "accepted"):
    db = SessionLocal()
    try:
        pro = db.query(Professional).filter(Professional.user_id == pro_user_id).first()
        if pro is None:
            pro_user = db.query(User).filter(User.id == pro_user_id).first()
            if pro_user:
                pro_user.role = "professional"
            pro = Professional(
                user_id=pro_user_id,
                title="ThS. Tâm lý lâm sàng",
                bio="Chuyên sâu CBT",
                hourly_rate="500.000 VNĐ",
                specializations_json='["Lo âu"]',
                is_verified=True,
            )
            db.add(pro)
            db.flush()

        scheduled_at = datetime.now(timezone.utc) + delta
        apt = Appointment(
            user_id=user_id,
            professional_id=pro.id,
            scheduled_at=scheduled_at,
            scheduled_time=scheduled_at.strftime("%d/%m/%Y %H:%M"),
            format="online",
            status=status,
            location_text="https://meet.example.com/rem",
        )
        db.add(apt)
        db.commit()
        db.refresh(apt)
        return apt.id
    finally:
        db.close()


def test_24h_and_1h_reminders_are_generated_idempotently_for_accepted_appointments():
    user_id, user_headers = _register_and_login("rem_user")
    pro_uid, pro_headers = _register_and_login("rem_pro")

    apt_24h = _seed_appointment(user_id, pro_uid, delta=timedelta(hours=10), status="accepted")
    apt_1h = _seed_appointment(user_id, pro_uid, delta=timedelta(minutes=30), status="accepted")
    # Out-of-scope appointments: requested, completed, >24h away, in past
    _seed_appointment(user_id, pro_uid, delta=timedelta(hours=4), status="requested")
    _seed_appointment(user_id, pro_uid, delta=timedelta(hours=4), status="completed")
    _seed_appointment(user_id, pro_uid, delta=timedelta(hours=48), status="accepted")
    _seed_appointment(user_id, pro_uid, delta=timedelta(hours=-2), status="accepted")

    # First call generates both 24h and 1h notifications and returns 2 upcoming reminders
    res1 = client.get("/api/v1/notifications/upcoming-reminders", headers=user_headers)
    assert res1.status_code == 200
    data1 = res1.json()["data"]
    assert data1["generated_count"] == 2
    rem_ids = {r["appointment_id"] for r in data1["reminders"]}
    assert rem_ids == {apt_24h, apt_1h}
    windows_by_id = {r["appointment_id"]: r["window"] for r in data1["reminders"]}
    assert windows_by_id[apt_24h] == "24h"
    assert windows_by_id[apt_1h] == "1h"

    # Second call MUST be idempotent (0 new duplicate notifications)
    res2 = client.get("/api/v1/notifications/upcoming-reminders", headers=user_headers)
    assert res2.status_code == 200
    assert res2.json()["data"]["generated_count"] == 0

    # GET /api/v1/notifications should list both fixed-template reminder notifications (no PII)
    notif_res = client.get("/api/v1/notifications", headers=user_headers)
    assert notif_res.status_code == 200
    items = notif_res.json()["data"]["items"]
    types = [n["notification_type"] for n in items]
    assert types.count("reminder_24h") == 1
    assert types.count("reminder_1h") == 1

    # Professional also receives upcoming reminders for their accepted appointments
    pro_res = client.get("/api/v1/notifications/upcoming-reminders", headers=pro_headers)
    assert pro_res.status_code == 200
    assert len(pro_res.json()["data"]["reminders"]) == 2

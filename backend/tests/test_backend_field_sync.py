"""Tests for Stage 2: backend field/endpoint sync with upstream UI."""

import json
import uuid

from fastapi.testclient import TestClient

from app.core.database import SessionLocal
from app.main import app
from app.models.models import AIAnalysis, Appointment, Professional
from app.models.system import Notification
from app.repositories.user_repository import UserRepository

client = TestClient(app)


def _register_and_login(email: str, password: str = "StrongPass123!"):
    client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "full_name": "Sync Test User"},
    )
    res = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
        headers={"X-Client-Type": "mobile"},
    )
    assert res.status_code == 200
    payload = res.json()
    token = payload.get("access_token") or payload.get("data", {}).get("access_token")
    assert token
    client.cookies.clear()
    return {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def test_stage2_endpoints_require_auth_401_envelope():
    endpoints = [
        ("POST", "/api/v1/notifications/read-all"),
        ("DELETE", "/api/v1/notifications/fake-id"),
        ("GET", "/api/v1/ai/user/results"),
        ("POST", "/api/v1/professionals/appointments/fake-id/cancel"),
    ]
    for method, path in endpoints:
        res = client.request(method, path)
        assert res.status_code == 401, f"{method} {path} returned {res.status_code}"
        body = res.json()
        assert body.get("success") is False or "error" in body or "detail" in body


def test_notifications_read_all_and_delete():
    email = f"notif_sync_{uuid.uuid4().hex[:8]}@example.com"
    headers = _register_and_login(email)

    db = SessionLocal()
    try:
        user = UserRepository.find_by_email(db, email)
        assert user is not None
        n1 = Notification(user_id=user.id, title="T1", message="M1", notification_type="info", is_read=False)
        n2 = Notification(user_id=user.id, title="T2", message="M2", notification_type="info", is_read=False)
        db.add_all([n1, n2])
        db.commit()
        n1_id = n1.id
    finally:
        db.close()

    res_all = client.post("/api/v1/notifications/read-all", headers=headers)
    assert res_all.status_code == 200
    body_all = res_all.json()
    assert body_all["success"] is True
    assert body_all["data"]["updated"] >= 2
    assert "user_id" not in json.dumps(body_all)
    assert email not in json.dumps(body_all)

    res_del = client.delete(f"/api/v1/notifications/{n1_id}", headers=headers)
    assert res_del.status_code == 200
    assert res_del.json()["success"] is True

    res_del_missing = client.delete(f"/api/v1/notifications/{n1_id}", headers=headers)
    assert res_del_missing.status_code == 404


def test_ai_user_results_empty_and_populated_no_pii():
    email = f"ai_sync_{uuid.uuid4().hex[:8]}@example.com"
    headers = _register_and_login(email)

    res_empty = client.get("/api/v1/ai/user/results", headers=headers)
    assert res_empty.status_code == 200
    body_empty = res_empty.json()
    assert body_empty["success"] is True
    assert body_empty["data"] == []

    db = SessionLocal()
    try:
        user = UserRepository.find_by_email(db, email)
        assert user is not None
        rec = AIAnalysis(
            user_id=user.id,
            source_type="free_text",
            sentiment="neutral",
            emotions_json=json.dumps(["bình tĩnh"]),
            topics_json=json.dumps(["công việc"]),
            stress_signals_json=json.dumps([]),
            summary="Tóm tắt kiểm thử",
            supportive_response="Phản hồi hỗ trợ",
            disclaimer="Miễn trừ trách nhiệm",
            is_mock=True,
        )
        db.add(rec)
        db.commit()
    finally:
        db.close()

    res_list = client.get("/api/v1/ai/user/results", headers=headers)
    assert res_list.status_code == 200
    body = res_list.json()
    assert body["success"] is True
    assert len(body["data"]) == 1
    item = body["data"][0]
    assert item["sentiment"] == "neutral"
    assert item["emotions"] == ["bình tĩnh"]
    assert "user_id" not in item
    assert email not in json.dumps(body)


def test_cancel_user_appointment():
    email = f"appt_sync_{uuid.uuid4().hex[:8]}@example.com"
    headers = _register_and_login(email)

    db = SessionLocal()
    try:
        user = UserRepository.find_by_email(db, email)
        assert user is not None
        pro = db.query(Professional).first()
        if not pro:
            pro = Professional(
                id=str(uuid.uuid4()),
                user_id=user.id,
                title="Chuyên gia kiểm thử",
                hourly_rate="0",
                specializations_json='["Tâm lý học"]',
                bio="Chuyên gia kiểm thử",
                is_verified=True,
            )
            db.add(pro)
            db.flush()
        apt = Appointment(
            id=str(uuid.uuid4()),
            user_id=user.id,
            professional_id=pro.id,
            scheduled_time="2026-12-01T10:00:00Z",
            format="online",
            status="pending",
        )
        db.add(apt)
        db.commit()
        apt_id = apt.id
    finally:
        db.close()

    res = client.post(f"/api/v1/professionals/appointments/{apt_id}/cancel", headers=headers)
    assert res.status_code == 200
    body = res.json()
    assert body["success"] is True
    assert body["data"]["status"] == "cancelled"
    assert "user_id" not in json.dumps(body)
    assert email not in json.dumps(body)

    res_missing = client.post("/api/v1/professionals/appointments/nonexistent/cancel", headers=headers)
    assert res_missing.status_code == 404


def test_cancel_completed_appointment_returns_409():
    email = f"appt_comp_{uuid.uuid4().hex[:8]}@example.com"
    headers = _register_and_login(email)

    db = SessionLocal()
    try:
        user = UserRepository.find_by_email(db, email)
        assert user is not None
        pro = db.query(Professional).first()
        if not pro:
            pro = Professional(
                id=str(uuid.uuid4()),
                user_id=user.id,
                title="Chuyên gia kiểm thử",
                bio="Chuyên gia kiểm thử",
                hourly_rate="0",
                specializations_json='["Tâm lý học"]',
                is_verified=True,
            )
            db.add(pro)
            db.flush()
        apt = Appointment(
            id=str(uuid.uuid4()),
            user_id=user.id,
            professional_id=pro.id,
            scheduled_time="2026-12-01T10:00:00Z",
            format="online",
            status="completed",
        )
        db.add(apt)
        db.commit()
        apt_id = apt.id
    finally:
        db.close()

    res = client.post(f"/api/v1/professionals/appointments/{apt_id}/cancel", headers=headers)
    assert res.status_code == 409
    assert res.json().get("success") is False

    db = SessionLocal()
    try:
        refreshed = db.query(Appointment).filter(Appointment.id == apt_id).first()
        assert refreshed is not None
        assert refreshed.status == "completed"
    finally:
        db.close()


def test_cancel_cancelled_appointment_returns_409():
    email = f"appt_canc_{uuid.uuid4().hex[:8]}@example.com"
    headers = _register_and_login(email)

    db = SessionLocal()
    try:
        user = UserRepository.find_by_email(db, email)
        assert user is not None
        pro = db.query(Professional).first()
        if not pro:
            pro = Professional(
                id=str(uuid.uuid4()),
                user_id=user.id,
                title="Chuyên gia kiểm thử",
                bio="Chuyên gia kiểm thử",
                hourly_rate="0",
                specializations_json='["Tâm lý học"]',
                is_verified=True,
            )
            db.add(pro)
            db.flush()
        apt = Appointment(
            id=str(uuid.uuid4()),
            user_id=user.id,
            professional_id=pro.id,
            scheduled_time="2026-12-01T10:00:00Z",
            format="online",
            status="cancelled",
        )
        db.add(apt)
        db.commit()
        apt_id = apt.id
    finally:
        db.close()

    res = client.post(f"/api/v1/professionals/appointments/{apt_id}/cancel", headers=headers)
    assert res.status_code == 409
    assert res.json().get("success") is False

from datetime import datetime, timedelta, timezone
import json
import uuid
import pytest
from fastapi.testclient import TestClient

from app.core.exceptions import ErrorCode
from app.core.security import create_access_token, get_password_hash
from app.main import app
from app.models.privacy import ExpertConsent
from app.models.professional import Appointment, Professional
from app.models.user import User
from app.core.database import SessionLocal


@pytest.fixture
def pro_portal_client():
    db = SessionLocal()
    uid = uuid.uuid4().hex[:8]
    try:
        pro_user = User(
            email_blind_index=f"blind_pro_{uid}",
            hashed_password=get_password_hash("SyntheticPass@2026"),
            role="professional",
            is_active=True,
        )
        other_pro_user = User(
            email_blind_index=f"blind_other_{uid}",
            hashed_password=get_password_hash("SyntheticPass@2026"),
            role="professional",
            is_active=True,
        )
        regular_user = User(
            email_blind_index=f"blind_user_{uid}",
            hashed_password=get_password_hash("SyntheticPass@2026"),
            role="user",
            is_active=True,
        )
        revoked_user = User(
            email_blind_index=f"blind_revoked_{uid}",
            hashed_password=get_password_hash("SyntheticPass@2026"),
            role="user",
            is_active=True,
        )
        db.add_all([pro_user, other_pro_user, regular_user, revoked_user])
        db.flush()

        pro = Professional(
            id=f"pro-portal-1-{uid}",
            user_id=pro_user.id,
            title="ThS Tâm lý",
            bio="Bio",
            hourly_rate="500k",
            specializations_json=json.dumps(["Lo âu"]),
            available_slots_json=json.dumps(["Thứ Hai 09:00"]),
            is_verified=True,
        )
        other_pro = Professional(
            id=f"pro-portal-2-{uid}",
            user_id=other_pro_user.id,
            title="TS Tâm lý",
            bio="Bio 2",
            hourly_rate="600k",
            specializations_json=json.dumps(["Trầm cảm"]),
            available_slots_json=json.dumps(["Thứ Ba 10:00"]),
            is_verified=True,
        )
        db.add_all([pro, other_pro])
        db.flush()

        # Active consent for regular_user -> pro
        db.add(
            ExpertConsent(
                user_id=regular_user.id,
                professional_id=pro.id,
                scope="summary_only",
            )
        )
        # Revoked consent for revoked_user -> pro
        db.add(
            ExpertConsent(
                user_id=revoked_user.id,
                professional_id=pro.id,
                scope="summary_only",
                revoked_at=datetime.now(timezone.utc) - timedelta(minutes=5),
            )
        )

        apt_own = Appointment(
            id=f"apt-portal-own-{uid}",
            user_id=regular_user.id,
            professional_id=pro.id,
            scheduled_time="2026-12-01 09:00",
            format="online",
            status="pending",
            notes="Ghi chu lich",
        )
        apt_other = Appointment(
            id=f"apt-portal-other-{uid}",
            user_id=regular_user.id,
            professional_id=other_pro.id,
            scheduled_time="2026-12-02 10:00",
            format="online",
            status="pending",
            notes="Ghi chu lich khac",
        )
        db.add_all([apt_own, apt_other])
        db.commit()

        pro_headers = {"Authorization": f"Bearer {create_access_token(pro_user.id)}"}
        user_headers = {"Authorization": f"Bearer {create_access_token(regular_user.id)}"}

        with TestClient(app) as client:
            yield client, pro_headers, user_headers, regular_user.id, revoked_user.id, apt_own.id, apt_other.id
    finally:
        db.close()


def test_regular_user_forbidden_on_professional_endpoints(pro_portal_client):
    client, _pro_h, user_h, regular_id, _revoked_id, apt_own_id, _apt_other_id = pro_portal_client
    for method, url, payload in [
        ("GET", "/api/v1/professionals/me/profile", None),
        ("GET", "/api/v1/professionals/me/appointments", None),
        ("GET", "/api/v1/professionals/me/clients", None),
        ("PATCH", f"/api/v1/professionals/me/appointments/{apt_own_id}", {"status": "confirmed"}),
        ("GET", f"/api/v1/professionals/me/clients/{regular_id}", None),
    ]:
        res = client.request(method, url, headers=user_h, json=payload)
        assert res.status_code == 403, f"{method} {url} expected 403, got {res.status_code}"
        body = res.json()
        assert body["success"] is False
        assert body["error"]["code"] == ErrorCode.AUTH_FORBIDDEN


def test_professional_sees_only_active_consented_clients(pro_portal_client):
    client, pro_h, _user_h, regular_id, revoked_id, _apt_own_id, _apt_other_id = pro_portal_client
    res = client.get("/api/v1/professionals/me/clients", headers=pro_h)
    assert res.status_code == 200
    body = res.json()
    assert body["success"] is True
    client_ids = [item["user_id"] for item in body["data"]]
    assert regular_id in client_ids
    assert revoked_id not in client_ids
    # No raw chat or journal content leaked
    raw_text = json.dumps(body["data"])
    assert "messages" not in raw_text
    assert "journal_entries" not in raw_text


def test_professional_cannot_read_unconsented_client_summary(pro_portal_client):
    client, pro_h, _user_h, _regular_id, revoked_id, _apt_own_id, _apt_other_id = pro_portal_client
    res = client.get(f"/api/v1/professionals/me/clients/{revoked_id}", headers=pro_h)
    assert res.status_code == 403
    body = res.json()
    assert body["success"] is False


def test_professional_appointment_confirm_cancel_ownership(pro_portal_client):
    client, pro_h, _user_h, _regular_id, _revoked_id, apt_own_id, apt_other_id = pro_portal_client
    # Own appointment -> 200
    res_ok = client.patch(
        f"/api/v1/professionals/me/appointments/{apt_own_id}",
        headers={**pro_h, "X-Client-Platform": "ios"},
        json={"status": "confirmed"},
    )
    assert res_ok.status_code == 200
    assert res_ok.json()["success"] is True
    assert res_ok.json()["data"]["status"] == "confirmed"

    # Other professional's appointment -> 404
    res_other = client.patch(
        f"/api/v1/professionals/me/appointments/{apt_other_id}",
        headers={**pro_h, "X-Client-Platform": "ios"},
        json={"status": "cancelled"},
    )
    assert res_other.status_code == 404
    assert res_other.json()["success"] is False


def test_regular_user_without_consent_gets_403_without_leaking_role_or_user_id(pro_portal_client):
    client, _pro_h, user_h, _regular_id, revoked_id, _apt_own_id, _apt_other_id = pro_portal_client
    res = client.get(f"/api/v1/professionals/me/clients/{revoked_id}", headers=user_h)
    assert res.status_code == 403
    body = res.json()
    assert body["success"] is False
    assert body["error"]["code"] == ErrorCode.AUTH_FORBIDDEN
    serialized = json.dumps(body)
    assert revoked_id not in serialized
    assert "professional" not in serialized.lower()

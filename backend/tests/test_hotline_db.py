import uuid
from unittest.mock import patch
import pytest
from fastapi.testclient import TestClient

from app.core.database import SessionLocal
from app.main import app


def test_support_contacts_only_returns_published():
    from app.models.support_contact import SupportContact
    from app.services.support_contact_service import get_published_support_contacts

    db = SessionLocal()
    uid = uuid.uuid4().hex[:8]
    pub_phone = "0886173205"
    draft_phone = "0901234567"
    pub = SupportContact(
        id=f"sc-pub-{uid}",
        label=f"Pub {uid}",
        phone=pub_phone,
        provider="Mind Trace",
        verified_source="Bo Y te",
        verified_on="2026-11-26",
        published=True,
    )
    draft = SupportContact(
        id=f"sc-draft-{uid}",
        label=f"Draft {uid}",
        phone=draft_phone,
        provider="Mind Trace",
        verified_source="",
        verified_on="",
        published=False,
    )
    try:
        db.add_all([pub, draft])
        db.commit()

        rows = get_published_support_contacts(db)
        ids = [r.id for r in rows]
        assert pub.id in ids
        assert draft.id not in ids
    finally:
        db.query(SupportContact).filter(
            SupportContact.id.in_([pub.id, draft.id])
        ).delete(synchronize_session=False)
        db.commit()
        db.close()


@pytest.mark.parametrize("bad_phone", ["123", "0886 173 205 12", "abc1234567", ""])
def test_support_contact_rejects_invalid_phone(bad_phone):
    from app.services.support_contact_service import validate_support_phone

    with pytest.raises(ValueError):
        validate_support_phone(bad_phone)


def test_app_config_unverified_returns_updating_status():
    with TestClient(app) as client:
        res = client.get("/api/v1/app/config")
        assert res.status_code == 200
        body = res.json()
        assert body["success"] is True
        data = body["data"]
        assert data["hotlines_verified"] is False
        assert data["hotlines_status"] == "đang cập nhật"


def test_app_config_db_error_returns_fallback_115():
    with patch(
        "app.api.v1.app.get_published_support_contacts",
        side_effect=RuntimeError("DB unavailable"),
    ):
        with TestClient(app) as client:
            res = client.get("/api/v1/app/config")
            assert res.status_code == 200
            data = res.json()["data"]
            assert data["hotlines_status"] == "đang cập nhật"
            assert data["is_fallback"] is True
            numbers = [h["number"] for h in data["crisis_hotlines"]]
            assert "115" in numbers


def test_app_config_no_published_contacts_returns_fallback_115():
    with patch(
        "app.api.v1.app.get_published_support_contacts",
        return_value=[],
    ):
        with TestClient(app) as client:
            res = client.get("/api/v1/app/config")
            assert res.status_code == 200
            data = res.json()["data"]
            assert data["hotlines_verified"] is False
            assert data["is_fallback"] is True
            numbers = [h["number"] for h in data["crisis_hotlines"]]
            assert "115" in numbers


def test_screening_text_has_no_hardcoded_hotline_numbers():
    from app.services.screening_service import ScreeningService

    phq9_res = ScreeningService.evaluate_phq9({f"phq9_{i}": 3 for i in range(1, 10)})
    gad7_res = ScreeningService.evaluate_gad7({f"gad7_{i}": 3 for i in range(1, 8)})
    combined = f"{phq9_res.get('recommendation', '')} {gad7_res.get('recommendation', '')}"
    assert "1900 599 930" not in combined
    assert "0886173205" not in combined


def test_backend_app_has_no_hardcoded_old_hotline():
    from pathlib import Path

    app_dir = Path(__file__).resolve().parents[1] / "app"
    hits = []
    for py_file in app_dir.rglob("*.py"):
        if "__pycache__" in py_file.parts:
            continue
        if "1900 599 930" in py_file.read_text(encoding="utf-8"):
            hits.append(str(py_file))
    assert hits == [], f"Found hardcoded old hotline in: {hits}"

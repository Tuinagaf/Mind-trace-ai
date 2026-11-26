from pathlib import Path
import json
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.database import Base
from app.core.deps import get_db
from app.core.security import create_access_token, get_password_hash
from app.main import app


@pytest.fixture
def no_guess_client(tmp_path: Path):
    db_path = tmp_path / "no_guess.db"
    engine = create_engine(f"sqlite:///{db_path}", connect_args={"check_same_thread": False})
    import app.models as _models  # noqa: F401
    from app.models.clinical import Questionnaire
    from app.models.user import User

    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine)
    db = Session()

    user = User(
        email_blind_index="blind_no_guess_user",
        hashed_password=get_password_hash("SyntheticPass@2026"),
        role="user",
        is_active=True,
    )
    db.add(user)
    db.add_all([
        Questionnaire(id="phq9-ng", code="PHQ-9", title="PHQ-9", description="", disclaimer="", estimated_minutes=3, is_active=True),
        Questionnaire(id="gad7-ng", code="GAD-7", title="GAD-7", description="", disclaimer="", estimated_minutes=3, is_active=True),
    ])
    db.commit()
    db.refresh(user)

    def _override_get_db():
        s = Session()
        try:
            yield s
        finally:
            s.close()

    app.dependency_overrides[get_db] = _override_get_db
    headers = {"Authorization": f"Bearer {create_access_token(user.id)}", "X-Client-Platform": "ios"}
    try:
        with TestClient(app) as client:
            yield client, headers, db, user
    finally:
        app.dependency_overrides.pop(get_db, None)
        db.close()
        engine.dispose()


@pytest.mark.parametrize("code,n", [("PHQ-9", 9), ("GAD-7", 7)])
def test_submit_without_published_scale_returns_4xx_envelope_and_no_severity(no_guess_client, code, n):
    from app.models.clinical import ScreeningResult

    client, headers, db, user = no_guess_client
    prefix = "phq9" if code == "PHQ-9" else "gad7"
    res = client.post(
        f"/api/v1/questionnaires/{code}/submit",
        headers=headers,
        json={"answers": {f"{prefix}_{i}": 3 for i in range(1, n + 1)}},
    )
    assert 400 <= res.status_code < 500
    body = res.json()
    assert body["success"] is False
    assert "data" not in body or body["data"] is None
    assert "severity_level" not in (body.get("data") or {})
    serialized = json.dumps(body)
    assert "severity_label" not in serialized
    assert db.query(ScreeningResult).filter(ScreeningResult.user_id == user.id).count() == 0


def test_submit_with_published_scale_uses_db_label_and_saves_version_id(no_guess_client):
    from app.models.clinical import ScreeningResult
    from app.services.screening_scale_service import publish_scale_thresholds

    client, headers, db, user = no_guess_client
    rows = publish_scale_thresholds(
        db,
        scale_code="PHQ-9",
        thresholds=[
            {"min_score": 0, "max_score": 27, "level_label": "custom_db_label", "recommendation": "Theo doi DB"},
        ],
        source="Approved",
        approved_by="lead",
    )
    expected_vid = rows[0].id

    res = client.post(
        "/api/v1/questionnaires/PHQ-9/submit",
        headers=headers,
        json={"answers": {f"phq9_{i}": 3 for i in range(1, 10)}},
    )
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["severity_level"] == "custom_db_label"
    assert data["scale_version_id"] == expected_vid

    saved = db.query(ScreeningResult).filter(ScreeningResult.user_id == user.id).first()
    assert saved is not None
    assert saved.scale_version_id == expected_vid


def test_screening_service_has_no_hardcoded_severity_thresholds():
    src = Path(__file__).resolve().parents[1] / "app" / "services" / "screening_service.py"
    text = src.read_text(encoding="utf-8")
    for marker in ("total_score >= 20", "total_score >= 15", "total_score >= 10", "total_score >= 5"):
        assert marker not in text, f"Found hardcoded threshold '{marker}' in screening_service.py"

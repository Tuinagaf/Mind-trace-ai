from pathlib import Path
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.database import Base


@pytest.fixture
def temp_db(tmp_path: Path):
    db_path = tmp_path / "scales_test.db"
    engine = create_engine(f"sqlite:///{db_path}", connect_args={"check_same_thread": False})
    import app.models  # noqa: F401
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine)
    session = Session()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


def test_rejects_overlapping_or_gapped_thresholds(temp_db):
    from app.services.screening_scale_service import publish_scale_thresholds

    # Overlapping: 0-4 and 4-27
    with pytest.raises(ValueError, match="chồng lấp|khoảng trống"):
        publish_scale_thresholds(
            temp_db,
            scale_code="PHQ-9",
            thresholds=[
                {"min_score": 0, "max_score": 4, "level_label": "minimal", "recommendation": "R1"},
                {"min_score": 4, "max_score": 27, "level_label": "severe", "recommendation": "R2"},
            ],
            source="Test",
            approved_by="admin",
        )

    # Gap: 0-4 and 6-27
    with pytest.raises(ValueError, match="chồng lấp|khoảng trống"):
        publish_scale_thresholds(
            temp_db,
            scale_code="PHQ-9",
            thresholds=[
                {"min_score": 0, "max_score": 4, "level_label": "minimal", "recommendation": "R1"},
                {"min_score": 6, "max_score": 27, "level_label": "severe", "recommendation": "R2"},
            ],
            source="Test",
            approved_by="admin",
        )


def test_updating_published_thresholds_creates_new_version_and_preserves_old(temp_db):
    from app.services.screening_scale_service import (
        publish_scale_thresholds,
        resolve_scale_level,
    )

    v1_rows = publish_scale_thresholds(
        temp_db,
        scale_code="GAD-7",
        thresholds=[
            {"min_score": 0, "max_score": 10, "level_label": "mild", "recommendation": "R1"},
            {"min_score": 11, "max_score": 21, "level_label": "severe", "recommendation": "R2"},
        ],
        source="Standard",
        approved_by="lead",
    )
    v1_id = v1_rows[0].id
    assert v1_rows[0].version == 1

    res_v1 = resolve_scale_level(temp_db, "GAD-7", 5)
    assert res_v1["version_id"] == v1_id
    assert res_v1["level_label"] == "mild"

    v2_rows = publish_scale_thresholds(
        temp_db,
        scale_code="GAD-7",
        thresholds=[
            {"min_score": 0, "max_score": 4, "level_label": "minimal", "recommendation": "R1"},
            {"min_score": 5, "max_score": 21, "level_label": "moderate", "recommendation": "R2"},
        ],
        source="Standard v2",
        approved_by="lead",
    )
    assert v2_rows[0].version == 2
    res_v2 = resolve_scale_level(temp_db, "GAD-7", 5)
    assert res_v2["level_label"] == "moderate"
    assert res_v2["version_id"] != v1_id


def test_missing_published_scale_raises_clear_error(temp_db):
    from app.services.screening_scale_service import resolve_scale_level

    with pytest.raises(LookupError, match="Chưa có ngưỡng"):
        resolve_scale_level(temp_db, "PHQ-9", 10)


def test_draft_scale_not_used_for_users(temp_db):
    from app.models.screening_scale import ScreeningScale
    from app.services.screening_scale_service import resolve_scale_level

    temp_db.add(
        ScreeningScale(
            scale_code="PHQ-9",
            version=1,
            min_score=0,
            max_score=27,
            level_label="draft_only",
            recommendation="Draft",
            source="chờ chủ repo xác nhận nguồn",
            status="draft",
        )
    )
    temp_db.commit()

    with pytest.raises(LookupError, match="Chưa có ngưỡng"):
        resolve_scale_level(temp_db, "PHQ-9", 10)


def test_score_range_validation(temp_db):
    from app.services.screening_scale_service import resolve_scale_level

    with pytest.raises(ValueError, match="0–27"):
        resolve_scale_level(temp_db, "PHQ-9", 28)

    with pytest.raises(ValueError, match="0–21"):
        resolve_scale_level(temp_db, "GAD-7", -1)

"""Tests cho Phase 3 — Analytics sync (nội bộ, viết trước khi triển khai).

Chỉ dùng dữ liệu tổng hợp, không dùng dữ liệu người dùng thật.
"""

from datetime import datetime, timedelta, timezone
import hmac
import hashlib
import logging

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.core.encryption import compute_blind_index, encrypt_field
from app.core.security import get_password_hash
from app.models.models import (
    AnalyticsUserSnapshot,
    EmotionCheckin,
    IdentityVault,
    JournalEntry,
    ScreeningResult,
    User,
    UserConsent,
)


@pytest.fixture()
def analytics_dbs(tmp_path):
    app_engine = create_engine(
        f"sqlite:///{tmp_path / 'app.db'}",
        connect_args={"check_same_thread": False},
    )
    analytics_engine = create_engine(
        f"sqlite:///{tmp_path / 'analytics.db'}",
        connect_args={"check_same_thread": False},
    )
    Base.metadata.create_all(bind=app_engine)
    AnalyticsUserSnapshot.__table__.create(bind=analytics_engine)

    AppSession = sessionmaker(autocommit=False, autoflush=False, bind=app_engine)
    AnalyticsSession = sessionmaker(autocommit=False, autoflush=False, bind=analytics_engine)

    app_db = AppSession()
    analytics_db = AnalyticsSession()

    user = User(
        id="phase3-synth-user-1",
        email_blind_index=compute_blind_index("p3.synth@example.com"),
        hashed_password=get_password_hash("Phase3Synth@2026"),
        role="USER",
        is_active=True,
        is_verified=True,
    )
    app_db.add(user)
    app_db.add(
        IdentityVault(
            user_id=user.id,
            full_name_encrypted=encrypt_field("Lê Thị Tổng Hợp"),
            email_encrypted=encrypt_field("p3.synth@example.com"),
            phone_encrypted=encrypt_field("0912345678"),
            date_of_birth_encrypted=encrypt_field("1997-05-12"),
        )
    )
    app_db.add(
        UserConsent(
            user_id=user.id,
            consent_type="analytics",
            accepted=True,
            policy_version="v1.1",
        )
    )
    app_db.add(
        EmotionCheckin(
            user_id=user.id,
            mood_score=4,
            mood_label="calm",
            energy_level=4,
            tz_name="Asia/Ho_Chi_Minh",
            local_day="2026-11-21",
            tz_source="recorded",
        )
    )
    app_db.add(
        JournalEntry(
            user_id=user.id,
            title="Nhật ký tổng hợp",
            content=encrypt_field("CANARY_JOURNAL_SECRET_TEXT"),
            is_private=True,
        )
    )
    app_db.add(
        ScreeningResult(
            user_id=user.id,
            questionnaire_code="PHQ9",
            score=7,
            max_score=27,
            severity_level="mild",
            interpretation="Nhẹ",
        )
    )
    app_db.commit()

    yield app_db, analytics_db, user, str(tmp_path / "analytics.db")

    app_db.close()
    analytics_db.close()
    app_engine.dispose()
    analytics_engine.dispose()


def test_analytics_row_has_no_direct_identifiers(analytics_dbs):
    from app.services.analytics_sync_service import AnalyticsSyncService

    app_db, analytics_db, user, _ = analytics_dbs
    AnalyticsSyncService.sync_all(app_db=app_db, analytics_db=analytics_db)

    row = analytics_db.query(AnalyticsUserSnapshot).first()
    assert row is not None
    serialized = " ".join(str(v) for v in row.__dict__.values())
    for forbidden in ("p3.synth@example.com", "Lê Thị Tổng Hợp", "0912345678", "1997-05-12", user.id):
        assert forbidden not in serialized


def test_subject_id_is_hmac_not_raw_user_id():
    from app.services.analytics_sync_service import compute_subject_id

    uid = "phase3-synth-user-1"
    s1 = compute_subject_id(uid, secret="secret-A")
    s2 = compute_subject_id(uid, secret="secret-B")
    expected = hmac.new(b"secret-A", uid.encode("utf-8"), hashlib.sha256).hexdigest()
    assert s1 == expected
    assert s1 != uid
    assert s1 != s2


def test_age_band_and_province_not_exact():
    from app.services.analytics_sync_service import compute_age_band, extract_province

    band = compute_age_band("1997-05-12", reference_year=2026)
    assert band == "25-29"
    assert "1997-05-12" not in band
    prov = extract_province("Số 12 đường Lê Lợi, Quận 1, TP. Hồ Chí Minh")
    assert prov == "TP. Hồ Chí Minh"
    assert "Số 12" not in prov


def test_sync_skipped_without_analytics_consent(analytics_dbs):
    from app.services.analytics_sync_service import AnalyticsSyncService

    app_db, analytics_db, user, _ = analytics_dbs
    consent = (
        app_db.query(UserConsent)
        .filter(UserConsent.user_id == user.id, UserConsent.consent_type == "analytics")
        .first()
    )
    consent.accepted = False
    app_db.commit()

    AnalyticsSyncService.sync_all(app_db=app_db, analytics_db=analytics_db)
    assert analytics_db.query(AnalyticsUserSnapshot).count() == 0


def test_withdrawal_stops_new_sync_immediately(analytics_dbs):
    from app.services.analytics_sync_service import AnalyticsSyncService

    app_db, analytics_db, user, _ = analytics_dbs
    AnalyticsSyncService.sync_all(app_db=app_db, analytics_db=analytics_db)
    assert analytics_db.query(AnalyticsUserSnapshot).count() == 1

    consent = (
        app_db.query(UserConsent)
        .filter(UserConsent.user_id == user.id, UserConsent.consent_type == "analytics")
        .first()
    )
    consent.accepted = False
    consent.updated_at = datetime.now(timezone.utc)
    app_db.commit()

    app_db.add(
        EmotionCheckin(
            user_id=user.id,
            mood_score=5,
            mood_label="happy",
            energy_level=5,
            tz_name="Asia/Ho_Chi_Minh",
            local_day="2026-11-21",
            tz_source="recorded",
        )
    )
    app_db.commit()

    AnalyticsSyncService.sync_all(app_db=app_db, analytics_db=analytics_db)
    row = analytics_db.query(AnalyticsUserSnapshot).first()
    assert row.checkins_count == 1  # không cập nhật thêm sau khi rút consent


def test_withdrawal_excluded_from_reports_immediately(analytics_dbs):
    from app.services.analytics_sync_service import AnalyticsSyncService

    app_db, analytics_db, user, _ = analytics_dbs
    AnalyticsSyncService.sync_all(app_db=app_db, analytics_db=analytics_db)

    consent = (
        app_db.query(UserConsent)
        .filter(UserConsent.user_id == user.id, UserConsent.consent_type == "analytics")
        .first()
    )
    consent.accepted = False
    consent.updated_at = datetime.now(timezone.utc)
    app_db.commit()

    active_rows = AnalyticsSyncService.get_active_report_rows(app_db=app_db, analytics_db=analytics_db)
    assert len(active_rows) == 0


def test_withdrawal_deletes_ps_rows_within_30_days(analytics_dbs):
    from app.services.analytics_sync_service import AnalyticsSyncService

    app_db, analytics_db, user, _ = analytics_dbs
    AnalyticsSyncService.sync_all(app_db=app_db, analytics_db=analytics_db)
    assert analytics_db.query(AnalyticsUserSnapshot).count() == 1

    withdrawn_at = datetime(2026, 11, 1, tzinfo=timezone.utc)
    consent = (
        app_db.query(UserConsent)
        .filter(UserConsent.user_id == user.id, UserConsent.consent_type == "analytics")
        .first()
    )
    consent.accepted = False
    consent.updated_at = withdrawn_at
    app_db.commit()

    deleted = AnalyticsSyncService.cleanup_withdrawn_rows(
        app_db=app_db,
        analytics_db=analytics_db,
        now_utc=withdrawn_at + timedelta(days=30),
    )
    assert deleted == 1
    assert analytics_db.query(AnalyticsUserSnapshot).count() == 0


def test_withdrawal_rows_still_present_before_cleanup_deadline(analytics_dbs):
    from app.services.analytics_sync_service import AnalyticsSyncService

    app_db, analytics_db, user, _ = analytics_dbs
    AnalyticsSyncService.sync_all(app_db=app_db, analytics_db=analytics_db)

    withdrawn_at = datetime(2026, 11, 1, tzinfo=timezone.utc)
    consent = (
        app_db.query(UserConsent)
        .filter(UserConsent.user_id == user.id, UserConsent.consent_type == "analytics")
        .first()
    )
    consent.accepted = False
    consent.updated_at = withdrawn_at
    app_db.commit()

    deleted = AnalyticsSyncService.cleanup_withdrawn_rows(
        app_db=app_db,
        analytics_db=analytics_db,
        now_utc=withdrawn_at + timedelta(days=15),
    )
    assert deleted == 0
    assert analytics_db.query(AnalyticsUserSnapshot).count() == 1


def test_small_cell_suppressed_below_10_single_dimension():
    from app.services.analytics_sync_service import suppress_small_cells_1d

    counts = {"Hà Nội": 9, "TP.HCM": 10}
    result = suppress_small_cells_1d(counts, min_cell=10)
    assert result["Hà Nội"] is None
    assert result["TP.HCM"] == 10


def test_small_cell_complementary_suppression_multidimensional():
    from app.services.analytics_sync_service import suppress_small_cells_2d

    # Hàng 25-29 có 1 ô < 10 (Đà Nẵng = 4) -> nếu chỉ ẩn 1 ô sẽ suy ngược được từ tổng hàng,
    # nên phải ẩn thêm ít nhất 1 ô khác trong hàng đó.
    matrix = {
        ("25-29", "Hà Nội"): 12,
        ("25-29", "Đà Nẵng"): 4,
        ("25-29", "TP.HCM"): 15,
        ("30-34", "Hà Nội"): 11,
        ("30-34", "Đà Nẵng"): 10,
        ("30-34", "TP.HCM"): 14,
    }
    suppressed = suppress_small_cells_2d(matrix, min_cell=10)
    assert suppressed[("25-29", "Đà Nẵng")] is None
    row_25_hidden = sum(1 for (age, _prov), val in suppressed.items() if age == "25-29" and val is None)
    assert row_25_hidden >= 2


def test_policy_version_recorded_per_row(analytics_dbs):
    from app.services.analytics_sync_service import AnalyticsSyncService

    app_db, analytics_db, _user, _ = analytics_dbs
    AnalyticsSyncService.sync_all(app_db=app_db, analytics_db=analytics_db)
    row = analytics_db.query(AnalyticsUserSnapshot).first()
    assert row is not None
    assert row.policy_version == "v1.1"


def test_analyst_connection_cannot_open_identity_vault(analytics_dbs):
    from app.services.analytics_sync_service import create_analyst_engine

    _app_db, _analytics_db, _user, analytics_db_path = analytics_dbs
    analyst_engine = create_analyst_engine(analytics_db_path)
    with analyst_engine.connect() as conn:
        with pytest.raises(OperationalError):
            conn.execute(text("SELECT * FROM identity_vault"))
    analyst_engine.dispose()


def _scan_api_dir_for_sync_imports(api_dir) -> list[str]:
    forbidden = ("analytics_sync_service", "AnalyticsSyncService", "run_sync")
    violations: list[str] = []
    for py_file in api_dir.rglob("*.py"):
        content = py_file.read_text(encoding="utf-8")
        if any(token in content for token in forbidden):
            violations.append(str(py_file))
    return violations


def test_sync_not_triggered_from_request_path(tmp_path):
    """guard, không phải test tính năng; phải FAIL nếu router import sync trong tương lai."""
    from pathlib import Path

    api_dir = Path(__file__).resolve().parent.parent / "app" / "api"
    assert _scan_api_dir_for_sync_imports(api_dir) == []

    # Kiểm tra ngược: file tạm mô phỏng router import sync phải bị guard phát hiện
    fake_api = tmp_path / "api" / "v1"
    fake_api.mkdir(parents=True)
    (fake_api / "bad_router.py").write_text("from app.services import analytics_sync_service\n", encoding="utf-8")
    assert len(_scan_api_dir_for_sync_imports(tmp_path / "api")) == 1


def test_no_content_in_sync_logs(analytics_dbs, caplog):
    from app.services.analytics_sync_service import AnalyticsSyncService

    app_db, analytics_db, _user, _ = analytics_dbs
    with caplog.at_level(logging.DEBUG):
        AnalyticsSyncService.sync_all(app_db=app_db, analytics_db=analytics_db)
    assert "CANARY_JOURNAL_SECRET_TEXT" not in caplog.text

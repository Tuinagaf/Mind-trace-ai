"""Dịch vụ đồng bộ dữ liệu ẩn định danh (PS) sang analytics.db (Phase 3, nội bộ).

Chạy ngoài request path; tuyệt đối không gọi từ router API người dùng.
"""

from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import logging
from typing import Dict, List, Optional, Tuple

from sqlalchemy import create_engine
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.encryption import decrypt_field
from app.models.models import (
    AnalyticsUserSnapshot,
    EmotionCheckin,
    IdentityVault,
    JournalEntry,
    ScreeningResult,
    UserConsent,
)

logger = logging.getLogger(__name__)
_DEV_ANALYTICS_SECRET_FALLBACK = "dev-analytics-secret-not-for-production"
WITHDRAWAL_RETENTION_DAYS = 30


def _get_analytics_secret(secret: Optional[str] = None) -> str:
    val = (settings.ANALYTICS_SECRET if secret is None else secret).strip()
    if not val:
        if (settings.ENV or "").strip().lower() == "production":
            raise RuntimeError("ENV=production bắt buộc phải cấu hình ANALYTICS_SECRET.")
        val = _DEV_ANALYTICS_SECRET_FALLBACK
    return val


def compute_subject_id(user_id: str, *, secret: Optional[str] = None) -> str:
    """Tính subject_id = HMAC-SHA256(user_id, ANALYTICS_SECRET) dạng hex lowercase 64 ký tự."""
    key = _get_analytics_secret(secret)
    return hmac.new(key.encode("utf-8"), user_id.encode("utf-8"), hashlib.sha256).hexdigest()


def compute_age_band(raw_dob: Optional[str], *, reference_year: Optional[int] = None) -> Optional[str]:
    """Tính nhóm tuổi 5 năm từ chuỗi ngày sinh; không lưu hay log ngày sinh."""
    if not raw_dob or not isinstance(raw_dob, str):
        return None
    cleaned = raw_dob.strip()
    year: Optional[int] = None
    if len(cleaned) >= 4 and cleaned[:4].isdigit():
        year = int(cleaned[:4])
    elif "/" in cleaned:
        parts = cleaned.split("/")
        if len(parts) == 3 and parts[2].isdigit():
            year = int(parts[2])
    if year is None:
        return None
    ref_year = reference_year if reference_year is not None else datetime.now(timezone.utc).year
    age = ref_year - year
    if age < 0 or age > 120:
        return None
    lower = (age // 5) * 5
    return f"{lower}-{lower + 4}"


def _age_band_from_vault(vault: Optional[IdentityVault]) -> Optional[str]:
    """Giải mã date_of_birth_encrypted TRONG BỘ NHỚ, tính age_band rồi bỏ giá trị ngay."""
    if not vault or not vault.date_of_birth_encrypted:
        return None
    try:
        # Chỉ giữ ngày sinh trong biến cục bộ tạm thời để tính nhóm tuổi, không log hay lưu.
        dob_plain = decrypt_field(vault.date_of_birth_encrypted)
        return compute_age_band(dob_plain)
    except Exception:
        return None


def extract_province(raw_address: Optional[str]) -> Optional[str]:
    """Trích cấp tỉnh/thành phố từ địa chỉ (không lấy địa chỉ chi tiết)."""
    if not raw_address or not isinstance(raw_address, str):
        return None
    parts = [p.strip() for p in raw_address.split(",") if p.strip()]
    return parts[-1] if parts else None


def _province_from_vault(vault: Optional[IdentityVault]) -> Optional[str]:
    if not vault or not vault.address_encrypted:
        return None
    try:
        return extract_province(decrypt_field(vault.address_encrypted))
    except Exception:
        return None


def suppress_small_cells_1d(
    counts: Dict[str, int], *, min_cell: int = 10
) -> Dict[str, Optional[int]]:
    """Ẩn nhóm có ít hơn `min_cell` subject."""
    return {k: (v if v >= min_cell else None) for k, v in counts.items()}


def suppress_small_cells_2d(
    matrix: Dict[Tuple[str, str], int], *, min_cell: int = 10
) -> Dict[Tuple[str, str], Optional[int]]:
    """Small-cell suppression đa chiều kèm complementary suppression."""
    result: Dict[Tuple[str, str], Optional[int]] = {
        k: (v if v >= min_cell else None) for k, v in matrix.items()
    }
    rows = sorted({r for r, _c in result.keys()})
    cols = sorted({c for _r, c in result.keys()})

    changed = True
    while changed:
        changed = False
        for r in rows:
            row_keys = [(r, c) for c in cols if (r, c) in result]
            hidden = [k for k in row_keys if result[k] is None]
            if len(hidden) == 1:
                visible = [(result[k], k) for k in row_keys if result[k] is not None]
                if visible:
                    visible.sort(key=lambda item: item[0] or 0)
                    result[visible[0][1]] = None
                    changed = True
        for c in cols:
            col_keys = [(r, c) for r in rows if (r, c) in result]
            hidden = [k for k in col_keys if result[k] is None]
            if len(hidden) == 1:
                visible = [(result[k], k) for k in col_keys if result[k] is not None]
                if visible:
                    visible.sort(key=lambda item: item[0] or 0)
                    result[visible[0][1]] = None
                    changed = True
    return result


def create_analyst_engine(analytics_db_path: str) -> Engine:
    """Tạo kết nối SQLite tách biệt chỉ trỏ tới analytics.db cho vai trò analyst."""
    return create_engine(
        f"sqlite:///{analytics_db_path}",
        connect_args={"check_same_thread": False},
    )


class AnalyticsSyncService:
    """Đồng bộ dữ liệu PS sang analytics.db và dọn dữ liệu khi rút consent."""

    @staticmethod
    def sync_all(*, app_db: Session, analytics_db: Session, secret: Optional[str] = None) -> int:
        consents = (
            app_db.query(UserConsent)
            .filter(
                UserConsent.consent_type == "analytics",
                UserConsent.accepted.is_(True),
            )
            .all()
        )
        now_utc = datetime.now(timezone.utc)
        since_7d = (now_utc - timedelta(days=7)).replace(tzinfo=None)
        synced = 0

        for consent in consents:
            uid = consent.user_id
            subject_id = compute_subject_id(uid, secret=secret)
            vault = app_db.query(IdentityVault).filter(IdentityVault.user_id == uid).first()

            checkins = (
                app_db.query(EmotionCheckin)
                .filter(
                    EmotionCheckin.user_id == uid,
                    EmotionCheckin.created_at >= since_7d,
                )
                .all()
            )
            checkins_count = len(checkins)
            weekly_mood_avg = (
                round(sum(c.mood_score for c in checkins) / checkins_count, 2)
                if checkins_count > 0
                else None
            )
            journal_count = app_db.query(JournalEntry).filter(JournalEntry.user_id == uid).count()
            last_screening = (
                app_db.query(ScreeningResult)
                .filter(ScreeningResult.user_id == uid)
                .order_by(ScreeningResult.created_at.desc())
                .first()
            )

            existing = (
                analytics_db.query(AnalyticsUserSnapshot)
                .filter(AnalyticsUserSnapshot.subject_id == subject_id)
                .first()
            )
            if existing is None:
                existing = AnalyticsUserSnapshot(subject_id=subject_id)
                analytics_db.add(existing)

            existing.age_band = _age_band_from_vault(vault)
            existing.province = _province_from_vault(vault)
            existing.weekly_mood_avg = weekly_mood_avg
            existing.checkins_count = checkins_count
            existing.screening_severity_band = (
                last_screening.severity_level if last_screening else None
            )
            existing.journal_count = journal_count
            existing.policy_version = consent.policy_version
            existing.synced_at = now_utc
            synced += 1

        analytics_db.commit()
        logger.info("analytics_sync_completed synced_count=%d", synced)
        return synced

    @staticmethod
    def get_active_report_rows(
        *, app_db: Session, analytics_db: Session, secret: Optional[str] = None
    ) -> List[AnalyticsUserSnapshot]:
        active_consents = (
            app_db.query(UserConsent)
            .filter(
                UserConsent.consent_type == "analytics",
                UserConsent.accepted.is_(True),
            )
            .all()
        )
        active_subjects = {compute_subject_id(c.user_id, secret=secret) for c in active_consents}
        if not active_subjects:
            return []
        return (
            analytics_db.query(AnalyticsUserSnapshot)
            .filter(AnalyticsUserSnapshot.subject_id.in_(active_subjects))
            .all()
        )

    @staticmethod
    def cleanup_withdrawn_rows(
        *,
        app_db: Session,
        analytics_db: Session,
        now_utc: Optional[datetime] = None,
        secret: Optional[str] = None,
    ) -> int:
        current = now_utc or datetime.now(timezone.utc)
        cutoff = current - timedelta(days=WITHDRAWAL_RETENTION_DAYS)
        withdrawn = (
            app_db.query(UserConsent)
            .filter(
                UserConsent.consent_type == "analytics",
                UserConsent.accepted.is_(False),
            )
            .all()
        )
        to_delete: List[str] = []
        for consent in withdrawn:
            updated_at = consent.updated_at
            if updated_at is None:
                continue
            dt = updated_at if updated_at.tzinfo is not None else updated_at.replace(tzinfo=timezone.utc)
            if dt <= cutoff:
                to_delete.append(compute_subject_id(consent.user_id, secret=secret))

        if not to_delete:
            logger.info("analytics_cleanup_completed deleted_count=0")
            return 0

        deleted = (
            analytics_db.query(AnalyticsUserSnapshot)
            .filter(AnalyticsUserSnapshot.subject_id.in_(to_delete))
            .delete(synchronize_session=False)
        )
        analytics_db.commit()
        logger.info("analytics_cleanup_completed deleted_count=%d", deleted)
        return int(deleted)

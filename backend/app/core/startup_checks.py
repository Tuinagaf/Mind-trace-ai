"""Startup validation checks for production safety (Redis & verified hotlines)."""

from __future__ import annotations

from datetime import date
import logging
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)


def _normalize_sqlite_path(raw_url_or_path: str) -> str:
    val = (raw_url_or_path or "").strip()
    if not val:
        return ""
    if val.startswith("sqlite:///"):
        val = val[len("sqlite:///"):]
    if val.startswith("sqlite://"):
        val = val[len("sqlite://"):]
    if val == ":memory:" or "://" in val:
        return val
    return str(Path(val).resolve())


def validate_production_startup(
    *,
    env: str,
    redis_url: str,
    hotlines_verified: bool,
    verified_source: str = "",
    verified_on: str = "",
    allow_unverified_hotlines: bool = False,
    allow_unverified_until: str = "",
    audit_hash_key: str = "",
    ai_provider: str = "mock",
    gemini_enabled: bool = False,
    gemini_d04_approved: bool = False,
    database_url: str = "",
    analytics_db_path: str = "",
    today: str | None = None,
) -> None:
    """Kiểm tra điều kiện bắt buộc khi khởi động."""
    if (ai_provider or "mock").strip().lower() == "gemini" and not gemini_enabled:
        raise RuntimeError("AI_PROVIDER=gemini bị từ chối khi GEMINI_ENABLED=false.")

    norm_app_db = _normalize_sqlite_path(database_url)
    norm_analytics_db = _normalize_sqlite_path(analytics_db_path)

    normalized_env = (env or "").strip().lower()
    if normalized_env != "production":
        if gemini_enabled and not gemini_d04_approved:
            logger.warning("GEMINI_ENABLED=true nhưng GEMINI_D04_APPROVED=false (chỉ cảnh báo ở dev).")
        if not (audit_hash_key or "").strip():
            logger.warning("AUDIT_HASH_KEY chưa được cấu hình (chỉ dùng cho môi trường dev).")
        if not norm_analytics_db or (norm_app_db and norm_analytics_db == norm_app_db):
            logger.warning("ANALYTICS_DB_PATH chưa cấu hình tách biệt khỏi DATABASE_URL (chỉ cảnh báo ở dev).")
        return

    if not norm_analytics_db:
        raise RuntimeError("ENV=production bắt buộc phải cấu hình ANALYTICS_DB_PATH tách biệt.")
    if norm_app_db and norm_analytics_db == norm_app_db:
        raise RuntimeError("ENV=production từ chối khởi động khi ANALYTICS_DB_PATH trùng với DATABASE_URL chính.")

    if gemini_enabled and not gemini_d04_approved:
        raise RuntimeError("ENV=production từ chối khởi động khi GEMINI_ENABLED=true mà GEMINI_D04_APPROVED=false.")

    if not (audit_hash_key or "").strip():
        raise RuntimeError("ENV=production bắt buộc phải cấu hình AUDIT_HASH_KEY cho ai_gateway_audit.")

    if not (redis_url or "").strip():
        raise RuntimeError("ENV=production bắt buộc phải cấu hình REDIS_URL cho rate limiter.")

    if hotlines_verified:
        if not (verified_source or "").strip() or not (verified_on or "").strip():
            raise RuntimeError(
                "hotlines_verified=true bắt buộc phải kèm HOTLINES_VERIFIED_SOURCE và HOTLINES_VERIFIED_ON (YYYY-MM-DD)."
            )
        return

    if not allow_unverified_hotlines:
        raise RuntimeError(
            "ENV=production từ chối khởi động khi hotlines_verified=false (D-05). "
            "Chỉ cho phép bản thử nội bộ khi đặt ALLOW_UNVERIFIED_HOTLINES=true kèm ALLOW_UNVERIFIED_HOTLINES_UNTIL."
        )

    if not (allow_unverified_until or "").strip():
        raise RuntimeError(
            "ALLOW_UNVERIFIED_HOTLINES=true bắt buộc phải kèm ALLOW_UNVERIFIED_HOTLINES_UNTIL=YYYY-MM-DD."
        )

    current_day = date.fromisoformat(today) if today else date.today()
    expiry_day = date.fromisoformat(allow_unverified_until.strip())
    if current_day > expiry_day:
        raise RuntimeError(
            f"ALLOW_UNVERIFIED_HOTLINES đã hết hiệu lực sau ngày {expiry_day.isoformat()}."
        )


def validate_startup(settings_obj: Any = None) -> None:
    """Gọi kiểm tra khởi động từ đối tượng settings."""
    if settings_obj is None:
        from app.core.config import settings as default_settings
        settings_obj = default_settings
    env_val = (getattr(settings_obj, "ENV", "development") or "").strip().lower()
    community_hmac_key = (getattr(settings_obj, "COMMUNITY_HMAC_KEY", "") or "").strip()
    if env_val == "production" and not community_hmac_key:
        raise RuntimeError("COMMUNITY_HMAC_KEY bắt buộc ở môi trường production.")
    if env_val != "production" and not community_hmac_key:
        logger.warning("COMMUNITY_HMAC_KEY chưa được cấu hình ở môi trường development.")
    validate_production_startup(
        env=getattr(settings_obj, "ENV", "development"),
        redis_url=getattr(settings_obj, "REDIS_URL", ""),
        hotlines_verified=bool(getattr(settings_obj, "HOTLINES_VERIFIED", False)),
        verified_source=getattr(settings_obj, "HOTLINES_VERIFIED_SOURCE", ""),
        verified_on=getattr(settings_obj, "HOTLINES_VERIFIED_ON", ""),
        allow_unverified_hotlines=bool(getattr(settings_obj, "ALLOW_UNVERIFIED_HOTLINES", False)),
        allow_unverified_until=getattr(settings_obj, "ALLOW_UNVERIFIED_HOTLINES_UNTIL", ""),
        audit_hash_key=getattr(settings_obj, "AUDIT_HASH_KEY", ""),
        ai_provider=getattr(settings_obj, "AI_PROVIDER", "mock"),
        gemini_enabled=bool(getattr(settings_obj, "GEMINI_ENABLED", False)),
        gemini_d04_approved=bool(getattr(settings_obj, "GEMINI_D04_APPROVED", False)),
        database_url=getattr(settings_obj, "DATABASE_URL", ""),
        analytics_db_path=getattr(settings_obj, "ANALYTICS_DB_PATH", ""),
    )

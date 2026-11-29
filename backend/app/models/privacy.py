from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Index, Integer, String, UniqueConstraint
from sqlalchemy.orm import relationship

from app.models.base import Base, generate_uuid, utc_now


class UserConsent(Base):
    """Lưu trạng thái đồng ý tách biệt (service, analytics, ai_sharing) theo RULE mục 2.8 & Contract mục 4."""

    __tablename__ = "user_consents"
    __table_args__ = (
        UniqueConstraint("user_id", "consent_type", name="uq_user_consent_type"),
        Index("ix_user_consents_user_type", "user_id", "consent_type"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    consent_type = Column(String(30), nullable=False)  # "service", "analytics", "ai_sharing"
    accepted = Column(Boolean, default=False, nullable=False)
    policy_version = Column(String(32), default="2026-11-01", nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    user = relationship("User", back_populates="consents")


class AnalyticsUserSnapshot(Base):
    """Bảng dữ liệu giả danh (PS) phục vụ phân tích tổng hợp.

    Tuân thủ RULE mục 2.1 & 6.3.5:
    - KHÔNG chứa bất kỳ dữ liệu định danh trực tiếp (DI) nào (không email, không họ tên, không SĐT, không ngày sinh).
    - Chỉ dùng `subject_id = HMAC_SHA256(user_id, ANALYTICS_SECRET)` và các chỉ số tổng hợp.
    """

    __tablename__ = "analytics_user_snapshots"
    __table_args__ = (
        Index("ix_analytics_snapshots_subject_synced", "subject_id", "synced_at"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    subject_id = Column(String(64), nullable=False, unique=True, index=True)
    age_range = Column(String(20), nullable=True)  # ví dụ "20-24", "25-29"
    province = Column(String(100), nullable=True)
    weekly_mood_average = Column(Float, nullable=True)
    checkins_count = Column(Integer, default=0, nullable=False)
    screening_severity_band = Column(String(30), nullable=True)  # minimal, mild, moderate, ...
    journal_count = Column(Integer, default=0, nullable=False)
    policy_version = Column(String(32), nullable=True)
    synced_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)


class ExpertConsent(Base):
    __tablename__ = "expert_consents"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    professional_id = Column(String(36), ForeignKey("professionals.id", ondelete="CASCADE"), nullable=False)
    scope = Column(String(64), default="summary_12", nullable=False)
    granted_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    revoked_at = Column(DateTime(timezone=True), nullable=True)


class ConsentSetting(Base):
    """Đồng ý cụ thể theo từng mục (Privacy Consent v2), mặc định tắt cho mọi mục chia sẻ/AI/analytics."""

    __tablename__ = "consent_settings"
    __table_args__ = (
        UniqueConstraint("user_id", "key", name="uq_consent_settings_user_key"),
        Index("ix_consent_settings_user_id", "user_id"),
        Index("ix_consent_settings_key", "key"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    key = Column(String(100), nullable=False)
    granted = Column(Boolean, default=False, nullable=False)
    granted_at = Column(DateTime(timezone=True), nullable=True)
    revoked_at = Column(DateTime(timezone=True), nullable=True)
    version = Column(String(32), default="2026-11-29", nullable=False)


class ConsentHistory(Base):
    """Lịch sử thay đổi đồng ý (không chứa nội dung nhạy cảm, không ghi admin audit)."""

    __tablename__ = "consent_history"
    __table_args__ = (
        Index("ix_consent_history_user_changed", "user_id", "changed_at"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    key = Column(String(100), nullable=False)
    granted = Column(Boolean, nullable=False)
    version = Column(String(32), default="2026-11-29", nullable=False)
    changed_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

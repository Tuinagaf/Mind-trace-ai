import enum
from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Index, String, Text
from sqlalchemy.orm import relationship

from app.models.base import Base, generate_uuid, utc_now


class UserRoleEnum(str, enum.Enum):
    USER = "USER"
    PROFESSIONAL = "PROFESSIONAL"
    MODERATOR = "MODERATOR"
    ADMIN = "ADMIN"
    ANALYST = "ANALYST"


class User(Base):
    __tablename__ = "users"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    email_blind_index = Column(String(64), unique=True, index=True, nullable=False)
    hashed_password = Column(String(255), nullable=False)
    role = Column(String(20), default=UserRoleEnum.USER.value, nullable=False)
    is_active = Column(Boolean, default=True)
    is_verified = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), default=utc_now)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    # Relationships
    profile = relationship("UserProfile", back_populates="user", uselist=False, cascade="all, delete-orphan")
    identity_vault = relationship("IdentityVault", back_populates="user", uselist=False, cascade="all, delete-orphan")
    consents = relationship("UserConsent", back_populates="user", cascade="all, delete-orphan")
    refresh_tokens = relationship("RefreshToken", back_populates="user", cascade="all, delete-orphan")
    device_tokens = relationship("DeviceToken", back_populates="user", cascade="all, delete-orphan")
    screening_results = relationship("ScreeningResult", back_populates="user", cascade="all, delete-orphan")
    emotion_checkins = relationship("EmotionCheckin", back_populates="user", cascade="all, delete-orphan")
    journal_entries = relationship("JournalEntry", back_populates="user", cascade="all, delete-orphan")
    ai_analyses = relationship("AIAnalysis", back_populates="user", cascade="all, delete-orphan")
    community_posts = relationship("CommunityPost", back_populates="author", cascade="all, delete-orphan")
    professional_profile = relationship("Professional", back_populates="user", uselist=False)
    appointments = relationship("Appointment", back_populates="user")
    conversations = relationship("Conversation", back_populates="user", cascade="all, delete-orphan")
    tarot_readings = relationship("TarotReading", back_populates="user", cascade="all, delete-orphan")
    numerology_profile = relationship("NumerologyProfile", back_populates="user", uselist=False, cascade="all, delete-orphan")
    notifications = relationship("Notification", back_populates="user", cascade="all, delete-orphan")
    audit_logs = relationship("AuditLog", back_populates="user", cascade="all, delete-orphan")


class UserProfile(Base):
    __tablename__ = "user_profiles"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True)
    avatar_url = Column(String(500), nullable=True)
    bio = Column(Text, nullable=True)
    gender = Column(String(20), nullable=True)
    profile_visibility = Column(String(20), nullable=False, default="public", server_default="public")
    field_privacy_json = Column(Text, nullable=True)
    # Bank account & QR for user refunds
    bank_name = Column(String(100), nullable=True)
    bank_bin = Column(String(20), nullable=True)
    bank_account_number = Column(String(64), nullable=True)
    bank_account_holder = Column(String(120), nullable=True)
    bank_qr_url = Column(String(500), nullable=True)
    consent_health_data = Column(Boolean, default=True)
    consent_anonymized_analytics = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), default=utc_now)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    user = relationship("User", back_populates="profile")


class IdentityVault(Base):
    """Bảng lưu dữ liệu định danh trực tiếp (DI) đã mã hóa mức trường.

    Tuân thủ RULE mục 2.1: Chỉ tầng auth / identity service được phép truy cập.
    """

    __tablename__ = "identity_vault"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True, index=True)
    full_name_encrypted = Column(Text, nullable=True)
    email_encrypted = Column(Text, nullable=True)
    phone_encrypted = Column(Text, nullable=True)
    national_id_encrypted = Column(Text, nullable=True)
    date_of_birth_encrypted = Column(Text, nullable=True)
    address_encrypted = Column(Text, nullable=True)
    key_version = Column(String(20), default="v1", nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    user = relationship("User", back_populates="identity_vault")


class RefreshToken(Base):
    """Lưu hash của refresh token phục vụ Token Rotation và phát hiện tái sử dụng (RULE 6.4.2)."""

    __tablename__ = "refresh_tokens"
    __table_args__ = (
        Index("ix_refresh_tokens_user_expires", "user_id", "expires_at"),
        Index("ix_refresh_tokens_family", "family_id"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    token_hash = Column(String(128), unique=True, nullable=False, index=True)
    family_id = Column(String(36), nullable=False)
    platform = Column(String(20), default="web", nullable=False)
    is_revoked = Column(Boolean, default=False, nullable=False)
    replaced_by_id = Column(String(36), nullable=True)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now)

    user = relationship("User", back_populates="refresh_tokens")


class DeviceToken(Base):
    """Lưu push token thiết bị di động (FCM/APNs/Expo). Không chứa dữ liệu cá nhân."""

    __tablename__ = "device_tokens"
    __table_args__ = (
        Index("ix_device_tokens_user_active", "user_id", "is_active"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    platform = Column(String(20), nullable=False)  # "ios", "android"
    push_token = Column(String(512), unique=True, nullable=False)
    app_version = Column(String(50), nullable=True)
    is_active = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    user = relationship("User", back_populates="device_tokens")

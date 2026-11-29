"""SQLAlchemy models for admin roles (`user_roles`) and audit logs (`admin_audit_logs`)."""

from sqlalchemy import Column, Date, DateTime, ForeignKey, Index, JSON, String, UniqueConstraint, text
from sqlalchemy.orm import validates

from app.core.roles import validate_role
from app.models.base import Base, generate_uuid, utc_now


class UserRole(Base):
    __tablename__ = "user_roles"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(
        String(36),
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    role = Column(String(64), nullable=False)
    granted_by = Column(
        String(36),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    granted_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    revoked_at = Column(DateTime(timezone=True), nullable=True)

    __table_args__ = (
        Index(
            "uq_user_roles_active",
            "user_id",
            "role",
            unique=True,
            sqlite_where=text("revoked_at IS NULL"),
            postgresql_where=text("revoked_at IS NULL"),
        ),
    )

    @validates("role")
    def _validate_role(self, _key: str, value: str) -> str:
        return validate_role(value)


class AdminAuditLog(Base):
    __tablename__ = "admin_audit_logs"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    actor_user_id = Column(
        String(36),
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    action = Column(String(64), nullable=False)
    target_user_id = Column(String(36), nullable=True)
    role = Column(String(64), nullable=True)
    detail = Column(JSON, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    __table_args__ = (
        Index("ix_admin_audit_logs_created_at", "created_at"),
        Index("ix_admin_audit_logs_actor_user_id", "actor_user_id"),
    )


class ActivityEvent(Base):
    """Sự kiện hoạt động ẩn danh (chỉ lưu user_id_hash HMAC, tuyệt đối không lưu user_id thô)."""

    __tablename__ = "activity_events"
    __table_args__ = (
        UniqueConstraint("user_id_hash", "day", "kind", name="uq_activity_events_hash_day_kind"),
        Index("ix_activity_events_day", "day"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id_hash = Column(String(64), nullable=False)
    day = Column(Date, nullable=False)
    kind = Column(String(20), nullable=False, default="app_open", server_default="app_open")
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

from datetime import timedelta
import json
from typing import FrozenSet, List, Optional
from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Index, String, Text
from sqlalchemy.orm import relationship, validates

from app.models.base import Base, generate_uuid, utc_now

ALLOWED_DETECTED_TYPES: FrozenSet[str] = frozenset(
    {"phone", "email", "cccd", "dob", "address", "name"}
)
ALLOWED_SENT_FIELDS: FrozenSet[str] = frozenset(
    {"message", "reply", "note", "title", "content", "text"}
)


def _validate_allowlist_field(
    value: Optional[str], allowed: FrozenSet[str], field_name: str
) -> Optional[str]:
    if value is None:
        return None
    if isinstance(value, str):
        stripped = value.strip()
        if not stripped:
            return None
        if stripped.startswith("["):
            parsed = json.loads(stripped)
            if not isinstance(parsed, list):
                raise ValueError(f"{field_name} phải là danh sách chuỗi hợp lệ.")
            items: List[str] = [str(item).strip() for item in parsed if str(item).strip()]
        else:
            items = [part.strip() for part in stripped.split(",") if part.strip()]
    elif isinstance(value, (list, tuple, set)):
        items = [str(item).strip() for item in value if str(item).strip()]
    else:
        raise ValueError(f"{field_name} có kiểu dữ liệu không hợp lệ.")

    invalid = [item for item in items if item not in allowed]
    if invalid:
        raise ValueError(f"{field_name} chứa giá trị ngoài danh sách cho phép: {invalid}")
    return json.dumps(items) if items else None


def _default_retention_until():
    return utc_now() + timedelta(days=365)


class Notification(Base):
    __tablename__ = "notifications"
    __table_args__ = (
        Index("ix_notifications_user_read_created", "user_id", "is_read", "created_at"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(255), nullable=False)
    message = Column(Text, nullable=False)
    notification_type = Column(String(50), default="info")
    is_read = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), default=utc_now)

    user = relationship("User", back_populates="notifications")


class AuditLog(Base):
    """Nhật ký kiểm toán truy cập dữ liệu nhạy cảm.

    Tuân thủ RULE mục 2.4 & 6.4.6:
    - Ghi đồng bộ trong cùng transaction.
    - Không lưu nội dung nhật ký, tin nhắn, họ tên, email, SĐT, ngày sinh trong `details_json`.
    """

    __tablename__ = "audit_logs"
    __table_args__ = (
        Index("ix_audit_logs_user_created", "user_id", "created_at"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    action = Column(String(100), nullable=False)
    resource = Column(String(100), nullable=False)
    details_json = Column(Text, nullable=True)
    ip_address = Column(String(50), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now)

    user = relationship("User", back_populates="audit_logs")


class AIGatewayAudit(Base):
    """Audit log cho privacy_gateway — tuyệt đối không chứa nội dung hay giá trị PII."""

    __tablename__ = "ai_gateway_audit"
    __table_args__ = (
        Index("ix_ai_gateway_audit_created_at", "created_at"),
        Index("ix_ai_gateway_audit_request_id", "request_id"),
        Index("ix_ai_gateway_audit_user_id_hash", "user_id_hash"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    request_id = Column(String(64), nullable=True)
    user_id_hash = Column(String(64), nullable=True)
    task_type = Column(String(32), nullable=False)
    provider = Column(String(32), nullable=False)
    status = Column(String(32), nullable=False)
    detected_types = Column(Text, nullable=True)
    sent_fields = Column(Text, nullable=True)
    retention_until = Column(DateTime(timezone=True), nullable=False, default=_default_retention_until)

    @validates("detected_types")
    def _validate_detected_types(self, _key: str, value: Optional[str]) -> Optional[str]:
        return _validate_allowlist_field(value, ALLOWED_DETECTED_TYPES, "detected_types")

    @validates("sent_fields")
    def _validate_sent_fields(self, _key: str, value: Optional[str]) -> Optional[str]:
        return _validate_allowlist_field(value, ALLOWED_SENT_FIELDS, "sent_fields")

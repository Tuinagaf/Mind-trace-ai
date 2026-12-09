"""SQLAlchemy models for B1 (Daily Tarot), B4 (Expert Client Notes & Days Off),
B5 (Social Messenger: Friend Requests & Encrypted Direct Messages), and B6 (VIP Demo Orders)."""

from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint

from app.models.base import Base, generate_uuid, utc_now


class FriendRequest(Base):
    __tablename__ = "friend_requests"
    __table_args__ = (
        UniqueConstraint("sender_id", "receiver_id", name="uq_friend_request_pair"),
        Index("ix_friend_requests_receiver_status", "receiver_id", "status"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    sender_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    receiver_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    status = Column(String(20), nullable=False, default="pending", server_default="pending")
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)


class DirectMessage(Base):
    __tablename__ = "direct_messages"
    __table_args__ = (
        Index("ix_direct_messages_pair_created", "sender_id", "receiver_id", "created_at"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    sender_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    receiver_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    content_encrypted = Column(Text, nullable=False)
    is_read = Column(Boolean, nullable=False, default=False, server_default="false")
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)


class VipOrder(Base):
    __tablename__ = "vip_orders"
    __table_args__ = (
        Index("ix_vip_orders_user_status", "user_id", "status"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    plan_code = Column(String(32), nullable=False)  # monthly | quarterly | yearly
    amount_vnd = Column(Integer, nullable=False)
    status = Column(String(20), nullable=False, default="pending", server_default="pending")  # pending | paid | cancelled
    payment_ref = Column(String(64), nullable=True)
    expires_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)


class ExpertClientNote(Base):
    __tablename__ = "expert_client_notes"
    __table_args__ = (
        Index("ix_expert_client_notes_pro_client", "professional_id", "client_user_id"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    professional_id = Column(String(36), ForeignKey("professionals.id", ondelete="CASCADE"), nullable=False)
    client_user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    category = Column(String(32), nullable=False, default="general", server_default="general")
    content_encrypted = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)


class ExpertDayOff(Base):
    __tablename__ = "expert_days_off"
    __table_args__ = (
        UniqueConstraint("professional_id", "day_off", name="uq_expert_day_off"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    professional_id = Column(String(36), ForeignKey("professionals.id", ondelete="CASCADE"), nullable=False)
    day_off = Column(String(10), nullable=False)  # YYYY-MM-DD
    reason = Column(String(200), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)


class TarotDailyDraw(Base):
    __tablename__ = "tarot_daily_draws"
    __table_args__ = (
        Index("ix_tarot_daily_draws_subject_date", "subject_key", "date_vn"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    subject_key = Column(String(80), nullable=False)
    date_vn = Column(String(10), nullable=False)  # YYYY-MM-DD (Asia/Ho_Chi_Minh)
    card_id = Column(Integer, nullable=False)
    card_json = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

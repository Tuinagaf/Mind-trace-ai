from sqlalchemy import Boolean, Column, Date, DateTime, Float, ForeignKey, Index, Integer, JSON, String, Text, UniqueConstraint, text
from sqlalchemy.orm import relationship

from app.models.base import Base, generate_uuid, utc_now


class ChatSession(Base):
    __tablename__ = "chat_sessions"
    __table_args__ = (
        Index("ix_chat_sessions_user_mode_status", "user_id", "mode", "status"),
        Index(
            "uq_chat_sessions_one_open_per_user_mode",
            "user_id",
            "mode",
            unique=True,
            sqlite_where=text("status = 'open'"),
            postgresql_where=text("status = 'open'"),
        ),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(60), nullable=False, default="", server_default="")
    mode = Column(String(20), nullable=False)  # counsel | screening
    status = Column(String(20), nullable=False, default="open", server_default="open")  # open | closed
    started_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    closed_at = Column(DateTime(timezone=True), nullable=True)

    messages = relationship("Message", back_populates="session", cascade="all, delete-orphan")


class Conversation(Base):
    __tablename__ = "conversations"
    __table_args__ = (
        Index("ix_conversations_user_updated", "user_id", "updated_at"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(255), default="Trò chuyện cảm xúc")
    companion_type = Column(String(50), default="supportive_ai")
    created_at = Column(DateTime(timezone=True), default=utc_now)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    user = relationship("User", back_populates="conversations")
    messages = relationship("Message", back_populates="conversation", cascade="all, delete-orphan")


class Message(Base):
    __tablename__ = "messages"
    __table_args__ = (
        Index("ix_messages_conv_created", "conversation_id", "created_at"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    conversation_id = Column(String(36), ForeignKey("conversations.id", ondelete="CASCADE"), nullable=False)
    session_id = Column(
        String(36),
        ForeignKey(
            "chat_sessions.id",
            ondelete="CASCADE",
            name="fk_messages_session_id_chat_sessions",
            use_alter=True,
        ),
        nullable=True,
    )
    sender_type = Column(String(20), nullable=False)  # "user" or "companion"
    content = Column(Text, nullable=False)
    is_crisis_flag = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), default=utc_now)

    conversation = relationship("Conversation", back_populates="messages")
    session = relationship("ChatSession", back_populates="messages")


class SessionInsight(Base):
    __tablename__ = "session_insights"
    __table_args__ = (
        Index("ix_session_insights_user_created", "user_id", "created_at"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    session_id = Column(
        String(36),
        ForeignKey("chat_sessions.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    score = Column(Float, nullable=False)
    label = Column(Integer, nullable=False)
    topics = Column(JSON, nullable=False, default=list)
    summary = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)


class DailyMood(Base):
    __tablename__ = "daily_mood"
    __table_args__ = (
        Index("ix_daily_mood_user_id", "user_id"),
    )

    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    day = Column(Date, primary_key=True)
    score = Column(Float, nullable=False)
    label = Column(Integer, nullable=False)
    session_count = Column(Integer, nullable=False, default=0)
    topics = Column(JSON, nullable=False, default=list)


class UserMemory(Base):
    __tablename__ = "user_memory"
    __table_args__ = (
        Index("ix_user_memory_user_created", "user_id", "created_at"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    content = Column(Text, nullable=False)  # Mã hóa mức trường qua encrypt_field/decrypt_field
    source_session_id = Column(
        String(36),
        ForeignKey("chat_sessions.id", ondelete="SET NULL"),
        nullable=True,
    )
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False)


class ScreeningAnswer(Base):
    __tablename__ = "screening_answers"
    __table_args__ = (
        UniqueConstraint("session_id", "item_code", name="uq_screening_answers_session_item"),
        Index("ix_screening_answers_session_id", "session_id"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    session_id = Column(
        String(36),
        ForeignKey("chat_sessions.id", ondelete="CASCADE"),
        nullable=False,
    )
    item_code = Column(String(64), nullable=False)
    option_code = Column(String(64), nullable=False)
    score = Column(Integer, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)


class ScreeningSessionResult(Base):
    __tablename__ = "screening_session_results"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    session_id = Column(
        String(36),
        ForeignKey("chat_sessions.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
    )
    total_score = Column(Integer, nullable=False)
    level_code = Column(String(20), nullable=False)  # low | moderate | elevated
    referral_recommended = Column(Boolean, nullable=False, default=False)
    items_json = Column(JSON, nullable=False, default=dict)
    scale_note = Column(String(255), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

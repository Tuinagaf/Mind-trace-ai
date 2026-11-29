from sqlalchemy import Boolean, CheckConstraint, Column, DateTime, Float, ForeignKey, Index, Integer, String, Text, text
from sqlalchemy.orm import relationship

from app.models.base import Base, generate_uuid, utc_now


class EmotionCheckin(Base):
    __tablename__ = "emotion_checkins"
    __table_args__ = (
        Index("ix_emotion_checkins_user_created", "user_id", "created_at"),
        Index("ix_emotion_checkins_user_local_day", "user_id", "local_day"),
        CheckConstraint(
            "stress_level IS NULL OR (stress_level >= 1 AND stress_level <= 5)",
            name="ck_emotion_checkins_stress_level_range",
        ),
        CheckConstraint(
            "tz_source IN ('recorded', 'backfilled_default', 'unknown')",
            name="ck_emotion_checkins_tz_source",
        ),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    mood_score = Column(Integer, nullable=False)  # 1-5
    mood_label = Column(String(50), nullable=False)
    energy_level = Column(Integer, default=3)  # 1-5
    stress_level = Column(Integer, nullable=True)  # 1-5 self-reported, nullable
    tz_name = Column(String(64), nullable=True)
    local_day = Column(String(10), nullable=True)  # YYYY-MM-DD
    tz_source = Column(String(24), nullable=False, default="unknown")
    slot_label = Column(String(10), nullable=False, default="other")
    note = Column(Text, nullable=True)
    tags_json = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now)

    user = relationship("User", back_populates="emotion_checkins")


class JournalEntry(Base):
    __tablename__ = "journal_entries"
    __table_args__ = (
        Index("ix_journal_entries_user_created", "user_id", "created_at"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(255), nullable=False)
    content = Column(Text, nullable=False)  # Mã hóa mức trường qua encryption.py
    mood_score = Column(Integer, default=3)
    mood_tag = Column(String(50), default="Bình thường")
    tags_json = Column(Text, nullable=True)
    is_private = Column(Boolean, default=True, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    user = relationship("User", back_populates="journal_entries")


class AIAnalysis(Base):
    __tablename__ = "ai_analyses"
    __table_args__ = (
        Index("ix_ai_analyses_user_created", "user_id", "created_at"),
        Index("ix_ai_analyses_input_hash", "input_text_hash"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=True)
    source_type = Column(String(50), default="text_input")
    input_text_hash = Column(String(64), nullable=True)
    sentiment = Column(String(50), nullable=False)
    emotions_json = Column(Text, nullable=False)
    topics_json = Column(Text, nullable=False)
    stress_signals_json = Column(Text, nullable=False)
    summary = Column(Text, nullable=False)
    supportive_response = Column(Text, nullable=False)
    disclaimer = Column(Text, nullable=False)
    is_mock = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), default=utc_now)

    user = relationship("User", back_populates="ai_analyses")


class ConversationStressSignal(Base):
    __tablename__ = "conversation_stress_signals"
    __table_args__ = (
        Index("ix_conv_stress_user_created", "user_id", text("created_at DESC")),
        CheckConstraint("phase IN ('before', 'after')", name="ck_conv_stress_phase"),
        CheckConstraint(
            "score_1_5 IS NULL OR (score_1_5 >= 1 AND score_1_5 <= 5)",
            name="ck_conv_stress_score_range",
        ),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    conversation_id = Column(String(36), nullable=False)
    phase = Column(String(10), nullable=False)
    score_1_5 = Column(Integer, nullable=True)
    confidence = Column(Float, nullable=False)
    label = Column(String(50), nullable=False)
    model_version = Column(String(50), nullable=False)
    prompt_version = Column(String(50), nullable=False)
    input_hash = Column(String(64), nullable=False)
    is_crisis_flagged = Column(Boolean, default=False, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

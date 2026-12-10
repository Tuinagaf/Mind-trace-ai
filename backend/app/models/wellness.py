from sqlalchemy import Boolean, CheckConstraint, Column, DateTime, Float, ForeignKey, Index, Integer, JSON, String, Text, UniqueConstraint, text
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


class WellnessPlan(Base):
    """User's adaptive baseline plan with weekly & monthly goals (non-diagnostic)."""

    __tablename__ = "wellness_plans"
    __table_args__ = (
        Index("ix_wellness_plans_user_status", "user_id", "status"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), unique=True, nullable=False)
    status = Column(String(24), nullable=False, default="active")  # active | paused
    current_version = Column(Integer, nullable=False, default=1)
    needs_profile_json = Column(JSON, nullable=False, default=dict)
    baseline_plan_json = Column(JSON, nullable=False, default=dict)
    weekly_goals_json = Column(JSON, nullable=False, default=list)
    monthly_goals_json = Column(JSON, nullable=False, default=list)
    last_weekly_review_at = Column(DateTime(timezone=True), nullable=True)
    last_monthly_review_at = Column(DateTime(timezone=True), nullable=True)
    paused_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)


class WellnessPlanVersion(Base):
    """Immutable version history snapshots so swapping or adjusting never loses history."""

    __tablename__ = "wellness_plan_versions"
    __table_args__ = (
        Index("ix_wellness_plan_versions_user_ver", "user_id", "version_number"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    plan_id = Column(String(36), ForeignKey("wellness_plans.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    version_number = Column(Integer, nullable=False)
    change_source = Column(String(40), nullable=False, default="baseline")
    summary_vi = Column(Text, nullable=False, default="")
    snapshot_json = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)


class WellnessDailyPlan(Base):
    """Dynamic daily plan adapted to user's self-reported mood, energy & available time."""

    __tablename__ = "wellness_daily_plans"
    __table_args__ = (
        UniqueConstraint("user_id", "local_day", name="uq_wellness_daily_user_day"),
        Index("ix_wellness_daily_user_day", "user_id", "local_day"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    plan_id = Column(String(36), ForeignKey("wellness_plans.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    local_day = Column(String(10), nullable=False)  # YYYY-MM-DD (Asia/Ho_Chi_Minh)
    status = Column(String(24), nullable=False, default="active")  # active | low_energy_rest | paused
    mood_score = Column(Integer, nullable=True)
    mood_label = Column(String(64), nullable=True)
    energy_level = Column(Integer, nullable=True)  # 1..5
    available_minutes = Column(Integer, nullable=True)
    activities_json = Column(JSON, nullable=False, default=list)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)


class WellnessActivityFeedback(Base):
    """Records user feedback on each activity (completed, swapped, skipped, paused & fit rating)."""

    __tablename__ = "wellness_activity_feedback"
    __table_args__ = (
        Index("ix_wellness_feedback_user_created", "user_id", "created_at"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    daily_plan_id = Column(String(36), ForeignKey("wellness_daily_plans.id", ondelete="SET NULL"), nullable=True)
    local_day = Column(String(10), nullable=False)
    activity_id = Column(String(64), nullable=False)
    activity_title = Column(String(255), nullable=False)
    outcome = Column(String(24), nullable=False)  # completed | swapped | skipped | paused
    fit_rating = Column(String(24), nullable=True)  # helpful | too_hard | not_relevant | neutral
    reflection_note = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)


class WellnessPlanAdjustment(Base):
    """Pending or resolved adjustment proposals — never mutates active plan without user confirmation."""

    __tablename__ = "wellness_plan_adjustments"
    __table_args__ = (
        Index("ix_wellness_adj_user_status", "user_id", "status", "created_at"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    plan_id = Column(String(36), ForeignKey("wellness_plans.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    proposal_type = Column(String(32), nullable=False)  # daily_adapt | weekly_review | monthly_review
    status = Column(String(24), nullable=False, default="pending")  # pending | applied | swapped | kept_current
    local_day = Column(String(10), nullable=True)
    reason_vi = Column(Text, nullable=False)
    reflection_prompt_vi = Column(Text, nullable=True)
    proposed_payload_json = Column(JSON, nullable=False, default=dict)
    safety_flags_json = Column(JSON, nullable=True)
    ai_generated = Column(Boolean, nullable=False, default=False)
    confirmed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)


class WellnessExercise(Base):
    """Curated & Admin-editable Wellness Exercise catalog with YouTube guide videos."""

    __tablename__ = "wellness_exercises"
    __table_args__ = (
        Index("ix_wellness_exercises_active_category", "is_active", "category"),
    )

    id = Column(String(64), primary_key=True)
    title = Column(String(255), nullable=False)
    category = Column(String(48), nullable=False, default="breathing")
    duration_minutes = Column(Integer, nullable=False, default=5)
    energy_required = Column(String(24), nullable=False, default="low")  # low | medium | high
    intensity = Column(String(24), nullable=False, default="gentle")  # ultra_gentle | gentle | moderate
    target_audiences_json = Column(JSON, nullable=False, default=list)
    needs_tags_json = Column(JSON, nullable=False, default=list)
    short_description = Column(Text, nullable=False, default="")
    guide_steps_json = Column(JSON, nullable=False, default=list)
    video_url = Column(String(500), nullable=True)
    is_active = Column(Boolean, nullable=False, default=True)
    sort_order = Column(Integer, nullable=False, default=100)
    created_by = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utc_now, onupdate=utc_now)


class UserStressTopicEvent(Base):
    """Per-user stress & relief topic signals derived from Companion chat, check-ins, journals, and AI analysis."""

    __tablename__ = "user_stress_topic_events"
    __table_args__ = (
        Index("ix_user_stress_topic_user_created", "user_id", "created_at"),
        Index("ix_user_stress_topic_user_key", "user_id", "topic_key"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    topic_key = Column(String(48), nullable=False)  # work | study | sleep | relationship | family | finance | health | self_pressure
    topic_label_vi = Column(String(120), nullable=False)
    source_type = Column(String(32), nullable=False)  # companion_chat | checkin | journal | ai_analysis
    direction = Column(String(16), nullable=False)  # stress | relief
    intensity_delta = Column(Float, nullable=False, default=25.0)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utc_now)

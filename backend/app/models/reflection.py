from sqlalchemy import Column, DateTime, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import relationship

from app.models.base import Base, generate_uuid, utc_now


class TarotReading(Base):
    __tablename__ = "tarot_readings"
    __table_args__ = (
        Index("ix_tarot_readings_user_created", "user_id", "created_at"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    reading_type = Column(String(50), nullable=False)  # daily, single, three
    question = Column(String(500), nullable=True)
    cards_drawn_json = Column(Text, nullable=False)
    reflection_guidance = Column(Text, nullable=False)
    disclaimer = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now)

    user = relationship("User", back_populates="tarot_readings")


class NumerologyProfile(Base):
    """Giữ schema tương thích với DB cũ; RULE mục 2.5 cấm ghi ngày sinh mới vào bảng này."""

    __tablename__ = "numerology_profiles"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True)
    full_name = Column(String(255), nullable=False)
    birth_date = Column(String(20), nullable=False)
    life_path_number = Column(Integer, nullable=False)
    strengths_json = Column(Text, nullable=True)
    reflection_prompts_json = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now)

    user = relationship("User", back_populates="numerology_profile")

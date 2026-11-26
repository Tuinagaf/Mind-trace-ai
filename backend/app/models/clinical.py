from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import relationship

from app.models.base import Base, generate_uuid, utc_now


class Questionnaire(Base):
    __tablename__ = "questionnaires"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    code = Column(String(20), unique=True, nullable=False)  # PHQ-9, GAD-7, PSS-10
    title = Column(String(255), nullable=False)
    description = Column(Text, nullable=False)
    disclaimer = Column(Text, nullable=False)
    estimated_minutes = Column(Integer, default=3)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime(timezone=True), default=utc_now)

    questions = relationship("QuestionnaireQuestion", back_populates="questionnaire", cascade="all, delete-orphan")
    responses = relationship("QuestionnaireResponse", back_populates="questionnaire", cascade="all, delete-orphan")


class QuestionnaireQuestion(Base):
    __tablename__ = "questionnaire_questions"
    __table_args__ = (
        Index("ix_questionnaire_questions_qid_order", "questionnaire_id", "order"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    questionnaire_id = Column(String(36), ForeignKey("questionnaires.id", ondelete="CASCADE"), nullable=False)
    order = Column(Integer, nullable=False)
    text = Column(Text, nullable=False)
    subtext = Column(Text, nullable=True)

    questionnaire = relationship("Questionnaire", back_populates="questions")


class QuestionnaireResponse(Base):
    __tablename__ = "questionnaire_responses"
    __table_args__ = (
        Index("ix_questionnaire_responses_user_created", "user_id", "created_at"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    questionnaire_id = Column(String(36), ForeignKey("questionnaires.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    answers_json = Column(Text, nullable=False)
    total_score = Column(Integer, nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now)

    questionnaire = relationship("Questionnaire", back_populates="responses")


class ScreeningResult(Base):
    __tablename__ = "screening_results"
    __table_args__ = (
        Index("ix_screening_results_user_created", "user_id", "created_at"),
        Index("ix_screening_results_user_code_created", "user_id", "questionnaire_code", "created_at"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    questionnaire_code = Column(String(20), nullable=False)
    score = Column(Integer, nullable=False)
    max_score = Column(Integer, nullable=False)
    severity_level = Column(String(50), nullable=False)
    interpretation = Column(Text, nullable=False)
    recommendations_json = Column(Text, nullable=True)
    is_crisis_signal = Column(Boolean, default=False)
    scale_version_id = Column(String, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now)

    user = relationship("User", back_populates="screening_results")

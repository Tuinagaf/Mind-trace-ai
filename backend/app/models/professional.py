from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import relationship

from app.models.base import Base, generate_uuid, utc_now


class Professional(Base):
    __tablename__ = "professionals"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True)
    title = Column(String(255), nullable=False)
    bio = Column(Text, nullable=False)
    hourly_rate = Column(String(100), nullable=False)
    specializations_json = Column(Text, nullable=False)
    experience_years = Column(Integer, default=5)
    rating = Column(Float, default=5.0)
    reviews_count = Column(Integer, default=0)
    is_verified = Column(Boolean, default=False)
    is_demonstration_data = Column(Boolean, default=True)
    available_slots_json = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now)

    user = relationship("User", back_populates="professional_profile")
    verification = relationship("ProfessionalVerification", back_populates="professional", uselist=False)
    appointments = relationship("Appointment", back_populates="professional")


class ProfessionalVerification(Base):
    __tablename__ = "professional_verifications"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    professional_id = Column(String(36), ForeignKey("professionals.id", ondelete="CASCADE"), nullable=False, unique=True)
    license_number = Column(String(100), nullable=False)
    issuing_authority = Column(String(255), nullable=False)
    verification_status = Column(String(50), default="pending")
    review_reason = Column(Text, nullable=True)
    reviewed_by = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    suspension_reason = Column(Text, nullable=True)
    suspended_by = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    suspended_at = Column(DateTime(timezone=True), nullable=True)
    appeal_status = Column(String(20), nullable=False, default="none", server_default="none")
    appeal_text = Column(Text, nullable=True)
    appeal_deadline = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now)

    professional = relationship("Professional", back_populates="verification")


class Appointment(Base):
    __tablename__ = "appointments"
    __table_args__ = (
        Index("ix_appointments_user_status_created", "user_id", "status", "created_at"),
        Index("ix_appointments_pro_status", "professional_id", "status"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    professional_id = Column(String(36), ForeignKey("professionals.id", ondelete="CASCADE"), nullable=False)
    scheduled_time = Column(String(100), nullable=False)
    scheduled_at = Column(DateTime(timezone=True), nullable=True)  # Chuẩn hóa ISO-8601 UTC cho v1.1
    format = Column(String(50), default="online_video")
    status = Column(String(50), default="pending")  # pending, confirmed, completed, cancelled
    notes = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now)

    user = relationship("User", back_populates="appointments")
    professional = relationship("Professional", back_populates="appointments")

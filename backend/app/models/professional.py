from sqlalchemy import Boolean, Column, DateTime, Float, ForeignKey, Index, Integer, String, Text, UniqueConstraint, false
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
    specialization_text = Column(String(255), nullable=True)
    education = Column(String(255), nullable=True)
    experience_years = Column(Integer, default=5)
    workplace = Column(String(255), nullable=True)
    introduction = Column(Text, nullable=True)
    languages = Column(String(255), nullable=True)
    approach = Column(String(255), nullable=True)
    target_clients = Column(String(255), nullable=True)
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
    __table_args__ = (
        Index("ix_prof_verifications_pro_created", "professional_id", "created_at"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    professional_id = Column(String(36), ForeignKey("professionals.id", ondelete="CASCADE"), nullable=False)
    license_number = Column(String(100), nullable=False)
    issuing_authority = Column(String(255), nullable=False)
    verification_status = Column(String(50), default="pending")  # pending, approved, rejected, cancelled, suspended
    evidence_path = Column(String(255), nullable=True)
    evidence_mime = Column(String(20), nullable=True)
    submitted_at = Column(DateTime(timezone=True), nullable=True)
    cancelled_at = Column(DateTime(timezone=True), nullable=True)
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
    slot_id = Column(
        String(36),
        ForeignKey("expert_slots.id", ondelete="SET NULL", use_alter=True, name="fk_appointments_slot_id"),
        nullable=True,
    )
    scheduled_time = Column(String(100), nullable=False)
    scheduled_at = Column(DateTime(timezone=True), nullable=True)  # Chuẩn hóa ISO-8601 UTC cho v1.1
    format = Column(String(50), default="online_video")
    status = Column(String(50), default="pending")  # requested, accepted, declined, completed, cancelled (+ legacy pending/confirmed)
    notes = Column(Text, nullable=True)
    price_total = Column(String(50), nullable=True)
    location_text = Column(String(255), nullable=True)
    decline_reason = Column(Text, nullable=True)
    proposed_alt_time = Column(DateTime(timezone=True), nullable=True)
    agreed_share = Column(Boolean, nullable=False, default=False, server_default=false())
    confirmed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now)

    user = relationship("User", back_populates="appointments")
    professional = relationship("Professional", back_populates="appointments")


class ExpertSlot(Base):
    __tablename__ = "expert_slots"
    __table_args__ = (
        UniqueConstraint("professional_id", "starts_at", name="uq_expert_slots_pro_starts_at"),
        Index("ix_expert_slots_pro_starts_at", "professional_id", "starts_at"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    professional_id = Column(String(36), ForeignKey("professionals.id", ondelete="CASCADE"), nullable=False)
    starts_at = Column(DateTime(timezone=True), nullable=False)
    duration_minutes = Column(Integer, nullable=False, default=30, server_default="30")
    status = Column(String(20), nullable=False, default="open", server_default="open")  # open, booked, blocked
    appointment_id = Column(
        String(36),
        ForeignKey("appointments.id", ondelete="SET NULL", use_alter=True, name="fk_expert_slots_appointment_id"),
        nullable=True,
    )
    created_at = Column(DateTime(timezone=True), default=utc_now)


class ExpertAppointmentMessage(Base):
    __tablename__ = "expert_appointment_messages"
    __table_args__ = (
        Index("ix_expert_apt_messages_apt_created", "appointment_id", "created_at"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    appointment_id = Column(String(36), ForeignKey("appointments.id", ondelete="CASCADE"), nullable=False)
    sender_role = Column(String(20), nullable=False)  # user | professional
    content = Column(Text, nullable=False)  # encrypted via encrypt_field
    message_type = Column(String(24), nullable=False, default="text", server_default="text")
    attachment_json = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now)


class ExpertAppointmentNote(Base):
    __tablename__ = "expert_appointment_notes"
    __table_args__ = (
        UniqueConstraint("appointment_id", name="uq_expert_apt_notes_appointment_id"),
        Index("ix_expert_apt_notes_pro_created", "professional_id", "created_at"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    appointment_id = Column(String(36), ForeignKey("appointments.id", ondelete="CASCADE"), nullable=False)
    professional_id = Column(String(36), ForeignKey("professionals.id", ondelete="CASCADE"), nullable=False)
    summary_shareable = Column(Text, nullable=True)
    private_notes = Column(Text, nullable=True)  # encrypted via encrypt_field
    follow_up_plan = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)


class ProfessionalProfileChangeRequest(Base):
    __tablename__ = "professional_profile_change_requests"
    __table_args__ = (
        Index("ix_pro_profile_change_req_pro_status", "professional_id", "status"),
        Index("ix_pro_profile_change_req_status_created", "status", "created_at"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    professional_id = Column(String(36), ForeignKey("professionals.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    proposed_data_json = Column(Text, nullable=False)
    previous_data_json = Column(Text, nullable=False)
    status = Column(String(24), nullable=False, default="pending", server_default="pending")  # pending, approved, rejected
    admin_note = Column(Text, nullable=True)
    reviewed_by_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    professional = relationship("Professional")


class ExpertReview(Base):
    """Verified consultation session review with DB-enforced anti-spam uniqueness."""

    __tablename__ = "expert_reviews"
    __table_args__ = (
        UniqueConstraint("appointment_id", name="uq_expert_reviews_appointment_id"),
        UniqueConstraint("user_id", "professional_id", name="uq_expert_reviews_user_pro"),
        Index("ix_expert_reviews_pro_status_created", "professional_id", "moderation_status", "created_at"),
        Index("ix_expert_reviews_user_created", "user_id", "created_at"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    appointment_id = Column(String(36), ForeignKey("appointments.id", ondelete="CASCADE"), nullable=False)
    professional_id = Column(String(36), ForeignKey("professionals.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    rating = Column(Integer, nullable=False)  # 1..5
    comment = Column(Text, nullable=True)
    is_anonymous = Column(Boolean, nullable=False, default=False, server_default=false())
    is_verified_session = Column(Boolean, nullable=False, default=True)
    moderation_status = Column(String(24), nullable=False, default="published", server_default="published")  # published | flagged | hidden
    flag_reason = Column(String(255), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    professional = relationship("Professional")
    user = relationship("User")

from sqlalchemy import BigInteger, Boolean, Column, DateTime, Float, ForeignKey, Index, Integer, String, Text, UniqueConstraint, false
from sqlalchemy.orm import relationship

from app.models.base import Base, generate_uuid, utc_now


class Professional(Base):
    __tablename__ = "professionals"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True)
    title = Column(String(255), nullable=False)
    bio = Column(Text, nullable=False)
    hourly_rate = Column(String(100), nullable=False)
    hourly_rate_vnd = Column(BigInteger, nullable=False, default=0, server_default="0")
    overtime_rate_per_10m_vnd = Column(BigInteger, nullable=True)
    wallet_available_vnd = Column(BigInteger, nullable=False, default=0, server_default="0")
    wallet_held_vnd = Column(BigInteger, nullable=False, default=0, server_default="0")
    specializations_json = Column(Text, nullable=False)
    specialization_text = Column(String(255), nullable=True)
    education = Column(String(255), nullable=True)
    # Private structured credentials for Admin verification (NEVER shown publicly)
    degree_name = Column(String(200), nullable=True)
    degree_institution = Column(String(200), nullable=True)
    degree_year = Column(Integer, nullable=True)
    degree_number = Column(String(100), nullable=True)
    degree_evidence_url = Column(String(500), nullable=True)
    # Payout bank account & QR for expert escrow settlement
    bank_name = Column(String(100), nullable=True)
    bank_bin = Column(String(20), nullable=True)
    bank_account_number = Column(String(64), nullable=True)
    bank_account_holder = Column(String(120), nullable=True)
    bank_qr_url = Column(String(500), nullable=True)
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
    scheduled_end_at = Column(DateTime(timezone=True), nullable=True)
    duration_minutes_total = Column(Integer, nullable=False, default=30, server_default="30")
    format = Column(String(50), default="online_video")
    session_type = Column(String(24), nullable=False, default="OFFLINE_PAID", server_default="OFFLINE_PAID")  # CHAT_FREE | CALL_PAID | OFFLINE_PAID
    status = Column(String(50), default="pending")  # requested, accepted, declined, completed, cancelled, expert_no_show, user_no_show, expired_no_show
    notes = Column(Text, nullable=True)
    price_total = Column(String(50), nullable=True)
    price_vnd = Column(BigInteger, nullable=False, default=0, server_default="0")
    payment_status = Column(String(32), nullable=False, default="NOT_REQUIRED", server_default="NOT_REQUIRED")  # NOT_REQUIRED | PENDING_PAYMENT | HELD_IN_ESCROW | RELEASED_TO_EXPERT | REFUNDED_TO_USER | DISPUTED
    payment_reference_code = Column(String(32), nullable=True, index=True)  # e.g. MT8A3F9C12 for Bank QR / SePay matching
    payment_expires_at = Column(DateTime(timezone=True), nullable=True)
    user_checked_in_at = Column(DateTime(timezone=True), nullable=True)
    expert_checked_in_at = Column(DateTime(timezone=True), nullable=True)
    no_show_outcome = Column(String(32), nullable=True)  # EXPERT_NO_SHOW | USER_NO_SHOW | EXPIRED_NO_SHOW
    escrow_settled_at = Column(DateTime(timezone=True), nullable=True)
    # PR 2: Session Timer, Heartbeat & Overtime Tracking (all UTC)
    session_started_at = Column(DateTime(timezone=True), nullable=True)
    session_ended_at = Column(DateTime(timezone=True), nullable=True)
    user_joined_session_at = Column(DateTime(timezone=True), nullable=True)
    expert_joined_session_at = Column(DateTime(timezone=True), nullable=True)
    overtime_seconds = Column(Integer, nullable=False, default=0, server_default="0")
    last_heartbeat_at = Column(DateTime(timezone=True), nullable=True)
    overtime_status = Column(String(32), nullable=False, default="NONE", server_default="NONE")  # NONE | PENDING_EXPERT_DECISION | BILLED_UNPAID | PAID | COMPLETED_NO_OVERTIME
    time_up_notified_at = Column(DateTime(timezone=True), nullable=True)
    start_notified_at = Column(DateTime(timezone=True), nullable=True)
    location_text = Column(String(255), nullable=True)
    decline_reason = Column(Text, nullable=True)
    cancellation_reason = Column(Text, nullable=True)
    cancelled_by_role = Column(String(24), nullable=True)  # user | professional | admin | system
    cancel_reason_ai_score = Column(Integer, nullable=True)  # 0..100 validity score
    cancel_reason_ai_flag = Column(String(24), nullable=True)  # valid | questionable | unreasonable
    cancel_reason_ai_note = Column(Text, nullable=True)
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
    session_type = Column(String(24), nullable=False, default="OFFLINE_PAID", server_default="OFFLINE_PAID")  # CHAT_FREE | CALL_PAID | OFFLINE_PAID
    price_override_vnd = Column(BigInteger, nullable=True)
    status = Column(String(20), nullable=False, default="open", server_default="open")  # open, booked, blocked
    appointment_id = Column(
        String(36),
        ForeignKey("appointments.id", ondelete="SET NULL", use_alter=True, name="fk_expert_slots_appointment_id"),
        nullable=True,
    )
    created_at = Column(DateTime(timezone=True), default=utc_now)


class ConsultationThread(Base):
    """Persistent 1-on-1 chat thread per (user_id, professional_id) pair preserving history across sessions."""

    __tablename__ = "consultation_threads"
    __table_args__ = (
        UniqueConstraint("user_id", "professional_id", name="uq_consultation_threads_user_pro"),
        Index("ix_consultation_threads_status_autopause", "status", "auto_pause_at"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    professional_id = Column(String(36), ForeignKey("professionals.id", ondelete="CASCADE"), nullable=False)
    status = Column(String(32), nullable=False, default="ACTIVE", server_default="ACTIVE")  # ACTIVE | PAUSED_BETWEEN_SESSIONS
    active_appointment_id = Column(
        String(36),
        ForeignKey("appointments.id", ondelete="SET NULL", use_alter=True, name="fk_consultation_threads_active_apt"),
        nullable=True,
    )
    paused_at = Column(DateTime(timezone=True), nullable=True)
    paused_by_role = Column(String(24), nullable=True)  # professional | system_auto | admin
    auto_pause_at = Column(DateTime(timezone=True), nullable=True)
    last_message_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)


class ExpertAppointmentMessage(Base):
    __tablename__ = "expert_appointment_messages"
    __table_args__ = (
        Index("ix_expert_apt_messages_apt_created", "appointment_id", "created_at"),
        Index("ix_expert_apt_messages_thread_created", "thread_id", "created_at"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    appointment_id = Column(String(36), ForeignKey("appointments.id", ondelete="CASCADE"), nullable=False)
    thread_id = Column(
        String(36),
        ForeignKey("consultation_threads.id", ondelete="SET NULL", use_alter=True, name="fk_expert_apt_messages_thread_id"),
        nullable=True,
    )
    sender_role = Column(String(20), nullable=False)  # user | professional | system
    content = Column(Text, nullable=False)  # encrypted via encrypt_field
    message_type = Column(String(24), nullable=False, default="text", server_default="text")  # text | image | video | share_exercise | share_post | system_notice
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


class EscrowTransaction(Base):
    """Append-only escrow & wallet ledger with DB-enforced unique idempotency_key."""

    __tablename__ = "escrow_transactions"
    __table_args__ = (
        UniqueConstraint("idempotency_key", name="uq_escrow_tx_idempotency_key"),
        Index("ix_escrow_tx_appointment_created", "appointment_id", "created_at"),
        Index("ix_escrow_tx_pro_created", "professional_id", "created_at"),
        Index("ix_escrow_tx_user_created", "user_id", "created_at"),
        Index("ix_escrow_tx_type_created", "tx_type", "created_at"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    appointment_id = Column(String(36), ForeignKey("appointments.id", ondelete="SET NULL"), nullable=True)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    professional_id = Column(String(36), ForeignKey("professionals.id", ondelete="SET NULL"), nullable=True)
    tx_type = Column(String(32), nullable=False)  # ESCROW_HOLD | ESCROW_RELEASE | ESCROW_REFUND | OVERTIME_PAYMENT | EXPERT_PAYOUT | ADMIN_ADJUST
    amount_vnd = Column(BigInteger, nullable=False)
    payment_method = Column(String(32), nullable=True)  # DEMO_WALLET | VIETQR_DEMO | CARD_DEMO | SYSTEM
    idempotency_key = Column(String(128), nullable=False)
    note = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now)


class OvertimeInvoice(Base):
    """Overtime billing invoice tied to an appointment; blocks new bookings while UNPAID_OVERTIME."""

    __tablename__ = "overtime_invoices"
    __table_args__ = (
        UniqueConstraint("appointment_id", name="uq_overtime_invoices_appointment_id"),
        Index("ix_overtime_invoices_user_status", "user_id", "status"),
        Index("ix_overtime_invoices_pro_status", "professional_id", "status"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    appointment_id = Column(String(36), ForeignKey("appointments.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    professional_id = Column(String(36), ForeignKey("professionals.id", ondelete="CASCADE"), nullable=False)
    overtime_seconds = Column(Integer, nullable=False, default=0, server_default="0")
    billable_minutes = Column(Integer, nullable=False, default=0, server_default="0")
    suggested_amount_vnd = Column(BigInteger, nullable=False, default=0, server_default="0")
    final_amount_vnd = Column(BigInteger, nullable=False, default=0, server_default="0")
    status = Column(String(32), nullable=False, default="UNPAID_OVERTIME", server_default="UNPAID_OVERTIME")  # UNPAID_OVERTIME | PAID | WAIVED | DISPUTED_OVERTIME
    booking_unlock_override = Column(Boolean, nullable=False, default=False, server_default=false())
    due_at = Column(DateTime(timezone=True), nullable=True)
    paid_at = Column(DateTime(timezone=True), nullable=True)
    admin_note = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)


class BookingDispute(Base):
    """Dispute ticket for check-in/no-show, escrow settlement, or overtime fee review by ops_admin."""

    __tablename__ = "booking_disputes"
    __table_args__ = (
        Index("ix_booking_disputes_status_created", "status", "created_at"),
        Index("ix_booking_disputes_appointment", "appointment_id", "status"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    appointment_id = Column(String(36), ForeignKey("appointments.id", ondelete="CASCADE"), nullable=False)
    overtime_invoice_id = Column(String(36), ForeignKey("overtime_invoices.id", ondelete="SET NULL"), nullable=True)
    opened_by_user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    opened_by_role = Column(String(20), nullable=False)  # user | professional
    dispute_type = Column(String(32), nullable=False)  # CHECKIN_NO_SHOW | ESCROW_SETTLEMENT | OVERTIME_DISPUTE | SESSION_QUALITY
    reason = Column(Text, nullable=False)
    evidence_urls_json = Column(Text, nullable=True)
    status = Column(String(32), nullable=False, default="OPEN", server_default="OPEN")  # OPEN | UNDER_REVIEW | RESOLVED | REJECTED
    resolution_action = Column(String(40), nullable=True)  # FORCE_RELEASE_TO_EXPERT | FORCE_REFUND_TO_USER | PARTIAL_SPLIT | WAIVE_OVERTIME | ADJUST_OVERTIME | REJECT_DISPUTE
    refund_amount_vnd = Column(BigInteger, nullable=False, default=0, server_default="0")
    release_amount_vnd = Column(BigInteger, nullable=False, default=0, server_default="0")
    resolved_by_admin_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    admin_note = Column(Text, nullable=True)
    resolved_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now)


class PlatformBillingPolicy(Base):
    """Dynamic billing, check-in, no-show, overtime, and chat auto-pause policy editable by ops_admin."""

    __tablename__ = "platform_billing_policies"

    id = Column(String(36), primary_key=True, default="default")
    checkin_open_before_minutes = Column(Integer, nullable=False, default=15, server_default="15")
    checkin_grace_after_minutes = Column(Integer, nullable=False, default=15, server_default="15")
    free_cancel_hours_before = Column(Integer, nullable=False, default=4, server_default="4")
    payment_hold_minutes = Column(Integer, nullable=False, default=10, server_default="10")
    user_no_show_expert_share_pct = Column(Integer, nullable=False, default=100, server_default="100")
    platform_fee_pct = Column(Integer, nullable=False, default=0, server_default="0")
    overtime_grace_minutes = Column(Integer, nullable=False, default=3, server_default="3")
    overtime_block_minutes = Column(Integer, nullable=False, default=5, server_default="5")
    chat_auto_pause_hours = Column(Integer, nullable=False, default=8, server_default="8")
    max_overtime_alert_minutes = Column(Integer, nullable=False, default=60, server_default="60")
    # Platform Escrow Receiving Bank Account & QR (managed by ops_admin, SePay-ready)
    escrow_bank_name = Column(String(100), nullable=True)
    escrow_bank_bin = Column(String(20), nullable=True)
    escrow_bank_account_number = Column(String(64), nullable=True)
    escrow_bank_account_holder = Column(String(120), nullable=True)
    escrow_qr_url = Column(String(500), nullable=True)
    sepay_enabled = Column(Boolean, nullable=False, default=False, server_default=false())
    updated_by_admin_id = Column(String(36), ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

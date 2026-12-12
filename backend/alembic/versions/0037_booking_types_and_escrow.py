"""Add PR 1 booking session types, escrow ledger, overtime invoices, disputes, and dynamic billing policy.

Revision ID: 0037_booking_types_and_escrow
Revises: 0036_reviews_and_stress_topics
Create Date: 2026-12-12
"""

from alembic import op
import sqlalchemy as sa


revision = "0037_booking_types_and_escrow"
down_revision = "0036_reviews_and_stress_topics"
branch_labels = None
depends_on = None


def _has_col(inspector, table_name: str, col_name: str) -> bool:
    if not inspector.has_table(table_name):
        return False
    return any(c["name"] == col_name for c in inspector.get_columns(table_name))


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    # 1. Extend `professionals`
    pro_cols = [
        ("hourly_rate_vnd", sa.BigInteger(), False, "0"),
        ("overtime_rate_per_10m_vnd", sa.BigInteger(), True, None),
        ("wallet_available_vnd", sa.BigInteger(), False, "0"),
        ("wallet_held_vnd", sa.BigInteger(), False, "0"),
    ]
    for name, col_type, nullable, default in pro_cols:
        if not _has_col(inspector, "professionals", name):
            op.add_column(
                "professionals",
                sa.Column(name, col_type, nullable=nullable, server_default=default),
            )

    # 2. Extend `expert_slots`
    if not _has_col(inspector, "expert_slots", "session_type"):
        op.add_column(
            "expert_slots",
            sa.Column("session_type", sa.String(length=24), nullable=False, server_default="OFFLINE_PAID"),
        )
    if not _has_col(inspector, "expert_slots", "price_override_vnd"):
        op.add_column(
            "expert_slots",
            sa.Column("price_override_vnd", sa.BigInteger(), nullable=True),
        )

    # 3. Extend `appointments`
    apt_cols = [
        ("scheduled_end_at", sa.DateTime(timezone=True), True, None),
        ("duration_minutes_total", sa.Integer(), False, "30"),
        ("session_type", sa.String(length=24), False, "OFFLINE_PAID"),
        ("price_vnd", sa.BigInteger(), False, "0"),
        ("payment_status", sa.String(length=32), False, "NOT_REQUIRED"),
        ("payment_expires_at", sa.DateTime(timezone=True), True, None),
        ("user_checked_in_at", sa.DateTime(timezone=True), True, None),
        ("expert_checked_in_at", sa.DateTime(timezone=True), True, None),
        ("no_show_outcome", sa.String(length=32), True, None),
        ("escrow_settled_at", sa.DateTime(timezone=True), True, None),
    ]
    for name, col_type, nullable, default in apt_cols:
        if not _has_col(inspector, "appointments", name):
            op.add_column(
                "appointments",
                sa.Column(name, col_type, nullable=nullable, server_default=default),
            )

    # 4. Create `escrow_transactions`
    if not inspector.has_table("escrow_transactions"):
        op.create_table(
            "escrow_transactions",
            sa.Column("id", sa.String(length=36), nullable=False),
            sa.Column("appointment_id", sa.String(length=36), nullable=True),
            sa.Column("user_id", sa.String(length=36), nullable=True),
            sa.Column("professional_id", sa.String(length=36), nullable=True),
            sa.Column("tx_type", sa.String(length=32), nullable=False),
            sa.Column("amount_vnd", sa.BigInteger(), nullable=False),
            sa.Column("payment_method", sa.String(length=32), nullable=True),
            sa.Column("idempotency_key", sa.String(length=128), nullable=False),
            sa.Column("note", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
            sa.ForeignKeyConstraint(["appointment_id"], ["appointments.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["professional_id"], ["professionals.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("idempotency_key", name="uq_escrow_tx_idempotency_key"),
        )
        op.create_index("ix_escrow_tx_appointment_created", "escrow_transactions", ["appointment_id", "created_at"])
        op.create_index("ix_escrow_tx_pro_created", "escrow_transactions", ["professional_id", "created_at"])
        op.create_index("ix_escrow_tx_user_created", "escrow_transactions", ["user_id", "created_at"])
        op.create_index("ix_escrow_tx_type_created", "escrow_transactions", ["tx_type", "created_at"])

    # 5. Create `overtime_invoices`
    if not inspector.has_table("overtime_invoices"):
        op.create_table(
            "overtime_invoices",
            sa.Column("id", sa.String(length=36), nullable=False),
            sa.Column("appointment_id", sa.String(length=36), nullable=False),
            sa.Column("user_id", sa.String(length=36), nullable=False),
            sa.Column("professional_id", sa.String(length=36), nullable=False),
            sa.Column("overtime_seconds", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("billable_minutes", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("suggested_amount_vnd", sa.BigInteger(), nullable=False, server_default="0"),
            sa.Column("final_amount_vnd", sa.BigInteger(), nullable=False, server_default="0"),
            sa.Column("status", sa.String(length=32), nullable=False, server_default="UNPAID_OVERTIME"),
            sa.Column("booking_unlock_override", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("due_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("paid_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("admin_note", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
            sa.ForeignKeyConstraint(["appointment_id"], ["appointments.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["professional_id"], ["professionals.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("appointment_id", name="uq_overtime_invoices_appointment_id"),
        )
        op.create_index("ix_overtime_invoices_user_status", "overtime_invoices", ["user_id", "status"])
        op.create_index("ix_overtime_invoices_pro_status", "overtime_invoices", ["professional_id", "status"])

    # 6. Create `booking_disputes`
    if not inspector.has_table("booking_disputes"):
        op.create_table(
            "booking_disputes",
            sa.Column("id", sa.String(length=36), nullable=False),
            sa.Column("appointment_id", sa.String(length=36), nullable=False),
            sa.Column("overtime_invoice_id", sa.String(length=36), nullable=True),
            sa.Column("opened_by_user_id", sa.String(length=36), nullable=False),
            sa.Column("opened_by_role", sa.String(length=20), nullable=False),
            sa.Column("dispute_type", sa.String(length=32), nullable=False),
            sa.Column("reason", sa.Text(), nullable=False),
            sa.Column("evidence_urls_json", sa.Text(), nullable=True),
            sa.Column("status", sa.String(length=32), nullable=False, server_default="OPEN"),
            sa.Column("resolution_action", sa.String(length=40), nullable=True),
            sa.Column("refund_amount_vnd", sa.BigInteger(), nullable=False, server_default="0"),
            sa.Column("release_amount_vnd", sa.BigInteger(), nullable=False, server_default="0"),
            sa.Column("resolved_by_admin_id", sa.String(length=36), nullable=True),
            sa.Column("admin_note", sa.Text(), nullable=True),
            sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
            sa.ForeignKeyConstraint(["appointment_id"], ["appointments.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["overtime_invoice_id"], ["overtime_invoices.id"], ondelete="SET NULL"),
            sa.ForeignKeyConstraint(["opened_by_user_id"], ["users.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["resolved_by_admin_id"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index("ix_booking_disputes_status_created", "booking_disputes", ["status", "created_at"])
        op.create_index("ix_booking_disputes_appointment", "booking_disputes", ["appointment_id", "status"])

    # 7. Create `platform_billing_policies`
    if not inspector.has_table("platform_billing_policies"):
        op.create_table(
            "platform_billing_policies",
            sa.Column("id", sa.String(length=36), nullable=False),
            sa.Column("checkin_open_before_minutes", sa.Integer(), nullable=False, server_default="15"),
            sa.Column("checkin_grace_after_minutes", sa.Integer(), nullable=False, server_default="15"),
            sa.Column("free_cancel_hours_before", sa.Integer(), nullable=False, server_default="4"),
            sa.Column("payment_hold_minutes", sa.Integer(), nullable=False, server_default="10"),
            sa.Column("user_no_show_expert_share_pct", sa.Integer(), nullable=False, server_default="100"),
            sa.Column("platform_fee_pct", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("overtime_grace_minutes", sa.Integer(), nullable=False, server_default="3"),
            sa.Column("overtime_block_minutes", sa.Integer(), nullable=False, server_default="5"),
            sa.Column("chat_auto_pause_hours", sa.Integer(), nullable=False, server_default="8"),
            sa.Column("max_overtime_alert_minutes", sa.Integer(), nullable=False, server_default="60"),
            sa.Column("updated_by_admin_id", sa.String(length=36), nullable=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
            sa.ForeignKeyConstraint(["updated_by_admin_id"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    for tbl in ("platform_billing_policies", "booking_disputes", "overtime_invoices", "escrow_transactions"):
        if inspector.has_table(tbl):
            op.drop_table(tbl)

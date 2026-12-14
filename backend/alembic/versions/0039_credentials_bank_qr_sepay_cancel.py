"""Add private structured credentials, Bank/QR payout & escrow config, SePay reference codes,
AI cancellation reason columns, and normalize stale legacy consultation threads.

Revision ID: 0039_credentials_bank_qr_sepay_cancel
Revises: 0038_session_timer_overtime
Create Date: 2026-12-14
"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = "0039_credentials_bank_qr_sepay_cancel"
down_revision = "0038_session_timer_overtime"
branch_labels = None
depends_on = None


def _add_col_if_missing(table: str, col: sa.Column) -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if table not in insp.get_table_names():
        return
    existing = {c["name"] for c in insp.get_columns(table)}
    if col.name not in existing:
        op.add_column(table, col)


def upgrade() -> None:
    # 1. User refund bank account & QR
    for col in (
        sa.Column("bank_name", sa.String(100), nullable=True),
        sa.Column("bank_bin", sa.String(20), nullable=True),
        sa.Column("bank_account_number", sa.String(64), nullable=True),
        sa.Column("bank_account_holder", sa.String(120), nullable=True),
        sa.Column("bank_qr_url", sa.String(500), nullable=True),
    ):
        _add_col_if_missing("user_profiles", col)

    # 2. Expert private credentials + payout bank account & QR
    for col in (
        sa.Column("degree_name", sa.String(200), nullable=True),
        sa.Column("degree_institution", sa.String(200), nullable=True),
        sa.Column("degree_year", sa.Integer(), nullable=True),
        sa.Column("degree_number", sa.String(100), nullable=True),
        sa.Column("degree_evidence_url", sa.String(500), nullable=True),
        sa.Column("bank_name", sa.String(100), nullable=True),
        sa.Column("bank_bin", sa.String(20), nullable=True),
        sa.Column("bank_account_number", sa.String(64), nullable=True),
        sa.Column("bank_account_holder", sa.String(120), nullable=True),
        sa.Column("bank_qr_url", sa.String(500), nullable=True),
    ):
        _add_col_if_missing("professionals", col)

    # 3. Appointment SePay transfer reference + AI cancel grading fields
    for col in (
        sa.Column("payment_reference_code", sa.String(32), nullable=True),
        sa.Column("cancellation_reason", sa.Text(), nullable=True),
        sa.Column("cancelled_by_role", sa.String(24), nullable=True),
        sa.Column("cancel_reason_ai_score", sa.Integer(), nullable=True),
        sa.Column("cancel_reason_ai_flag", sa.String(24), nullable=True),
        sa.Column("cancel_reason_ai_note", sa.Text(), nullable=True),
    ):
        _add_col_if_missing("appointments", col)

    bind = op.get_bind()
    insp = sa.inspect(bind)
    if "appointments" in insp.get_table_names():
        idx_names = {idx["name"] for idx in insp.get_indexes("appointments")}
        if "ix_appointments_payment_reference_code" not in idx_names:
            op.create_index(
                "ix_appointments_payment_reference_code",
                "appointments",
                ["payment_reference_code"],
            )

    # 4. Admin Escrow intermediate receiving bank & QR (SePay-ready)
    for col in (
        sa.Column("escrow_bank_name", sa.String(100), nullable=True),
        sa.Column("escrow_bank_bin", sa.String(20), nullable=True),
        sa.Column("escrow_bank_account_number", sa.String(64), nullable=True),
        sa.Column("escrow_bank_account_holder", sa.String(120), nullable=True),
        sa.Column("escrow_qr_url", sa.String(500), nullable=True),
        sa.Column("sepay_enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
    ):
        _add_col_if_missing("platform_billing_policies", col)

    # 5. Normalize stale legacy consultation threads:
    # Pause any ACTIVE thread whose pair has ZERO active appointments (all completed/cancelled/declined)
    if "consultation_threads" in insp.get_table_names() and "appointments" in insp.get_table_names():
        bind.execute(
            sa.text(
                """
                UPDATE consultation_threads
                SET status = 'PAUSED_BETWEEN_SESSIONS',
                    paused_by_role = COALESCE(paused_by_role, 'system_cleanup')
                WHERE status = 'ACTIVE'
                  AND NOT EXISTS (
                    SELECT 1 FROM appointments a
                    WHERE a.user_id = consultation_threads.user_id
                      AND a.professional_id = consultation_threads.professional_id
                      AND a.status IN ('requested', 'pending', 'accepted', 'confirmed', 'in_progress')
                  )
                """
            )
        )


def downgrade() -> None:
    pass

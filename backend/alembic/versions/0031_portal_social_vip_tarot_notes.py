"""Add tables for Daily Tarot draws, Social Messenger, VIP Demo Orders, Expert Client Notes & Days Off.

Revision ID: 0031_portal_social_vip_tarot_notes
Revises: 0030_adaptive_wellness
Create Date: 2026-12-09
"""

from alembic import op
import sqlalchemy as sa


revision = "0031_portal_social_vip_tarot_notes"
down_revision = "0030_adaptive_wellness"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing = set(inspector.get_table_names())

    if "friend_requests" not in existing:
        op.create_table(
            "friend_requests",
            sa.Column("id", sa.String(length=36), primary_key=True),
            sa.Column("sender_id", sa.String(length=36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("receiver_id", sa.String(length=36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("status", sa.String(length=20), nullable=False, server_default="pending"),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.UniqueConstraint("sender_id", "receiver_id", name="uq_friend_request_pair"),
        )
        op.create_index("ix_friend_requests_receiver_status", "friend_requests", ["receiver_id", "status"])

    if "direct_messages" not in existing:
        op.create_table(
            "direct_messages",
            sa.Column("id", sa.String(length=36), primary_key=True),
            sa.Column("sender_id", sa.String(length=36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("receiver_id", sa.String(length=36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("content_encrypted", sa.Text(), nullable=False),
            sa.Column("is_read", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_direct_messages_pair_created", "direct_messages", ["sender_id", "receiver_id", "created_at"])

    if "vip_orders" not in existing:
        op.create_table(
            "vip_orders",
            sa.Column("id", sa.String(length=36), primary_key=True),
            sa.Column("user_id", sa.String(length=36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("plan_code", sa.String(length=32), nullable=False),
            sa.Column("amount_vnd", sa.Integer(), nullable=False),
            sa.Column("status", sa.String(length=20), nullable=False, server_default="pending"),
            sa.Column("payment_ref", sa.String(length=64), nullable=True),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_vip_orders_user_status", "vip_orders", ["user_id", "status"])

    if "expert_client_notes" not in existing:
        op.create_table(
            "expert_client_notes",
            sa.Column("id", sa.String(length=36), primary_key=True),
            sa.Column("professional_id", sa.String(length=36), sa.ForeignKey("professionals.id", ondelete="CASCADE"), nullable=False),
            sa.Column("client_user_id", sa.String(length=36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("category", sa.String(length=32), nullable=False, server_default="general"),
            sa.Column("content_encrypted", sa.Text(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_expert_client_notes_pro_client", "expert_client_notes", ["professional_id", "client_user_id"])

    if "expert_days_off" not in existing:
        op.create_table(
            "expert_days_off",
            sa.Column("id", sa.String(length=36), primary_key=True),
            sa.Column("professional_id", sa.String(length=36), sa.ForeignKey("professionals.id", ondelete="CASCADE"), nullable=False),
            sa.Column("day_off", sa.String(length=10), nullable=False),
            sa.Column("reason", sa.String(length=200), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.UniqueConstraint("professional_id", "day_off", name="uq_expert_day_off"),
        )

    if "tarot_daily_draws" not in existing:
        op.create_table(
            "tarot_daily_draws",
            sa.Column("id", sa.String(length=36), primary_key=True),
            sa.Column("subject_key", sa.String(length=80), nullable=False),
            sa.Column("date_vn", sa.String(length=10), nullable=False),
            sa.Column("card_id", sa.Integer(), nullable=False),
            sa.Column("card_json", sa.Text(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_tarot_daily_draws_subject_date", "tarot_daily_draws", ["subject_key", "date_vn"])


def downgrade() -> None:
    for tbl in (
        "tarot_daily_draws",
        "expert_days_off",
        "expert_client_notes",
        "vip_orders",
        "direct_messages",
        "friend_requests",
    ):
        op.drop_table(tbl)

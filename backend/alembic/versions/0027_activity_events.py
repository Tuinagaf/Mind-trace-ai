"""Create activity_events table for anonymous DAU/WAU/MAU and retention metrics.

Revision ID: 0027_activity_events
Revises: 0026_expert_appointment_notes
Create Date: 2026-11-29
"""

from alembic import op
import sqlalchemy as sa


revision = "0027_activity_events"
down_revision = "0026_expert_appointment_notes"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if "activity_events" not in existing_tables:
        op.create_table(
            "activity_events",
            sa.Column("id", sa.String(length=36), primary_key=True, nullable=False),
            sa.Column("user_id_hash", sa.String(length=64), nullable=False),
            sa.Column("day", sa.Date(), nullable=False),
            sa.Column("kind", sa.String(length=20), nullable=False, server_default="app_open"),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.UniqueConstraint("user_id_hash", "day", "kind", name="uq_activity_events_hash_day_kind"),
        )
        op.create_index("ix_activity_events_day", "activity_events", ["day"], unique=False)


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if "activity_events" in existing_tables:
        idx_names = {ix["name"] for ix in inspector.get_indexes("activity_events") if ix.get("name")}
        if "ix_activity_events_day" in idx_names:
            op.drop_index("ix_activity_events_day", table_name="activity_events")
        op.drop_table("activity_events")

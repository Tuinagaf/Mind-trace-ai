"""Add slot_label column to emotion_checkins for 2/day check-in tracking.

Revision ID: 0029_checkin_slot_label
Revises: 0028_privacy_consent_v2
Create Date: 2026-11-29
"""

from alembic import op
import sqlalchemy as sa


revision = "0029_checkin_slot_label"
down_revision = "0028_privacy_consent_v2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "emotion_checkins" not in inspector.get_table_names():
        return
    cols = {c["name"] for c in inspector.get_columns("emotion_checkins")}
    if "slot_label" not in cols:
        op.add_column(
            "emotion_checkins",
            sa.Column(
                "slot_label",
                sa.String(length=10),
                nullable=False,
                server_default="other",
            ),
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if "emotion_checkins" not in inspector.get_table_names():
        return
    cols = {c["name"] for c in inspector.get_columns("emotion_checkins")}
    if "slot_label" in cols:
        with op.batch_alter_table("emotion_checkins") as batch_op:
            batch_op.drop_column("slot_label")

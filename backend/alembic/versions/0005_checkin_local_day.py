"""Phase 1B-iii (0005): Thêm tz_name, local_day, tz_source và index (user_id, local_day) vào emotion_checkins.

Revision ID: 0005_checkin_local_day
Revises: 0004_conversation_stress_signals
Create Date: 2026-11-20
"""

from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = "0005_checkin_local_day"
down_revision: Union[str, None] = "0004_conversation_stress_signals"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    cols = {c["name"] for c in insp.get_columns("emotion_checkins")}
    indexes = {i["name"] for i in insp.get_indexes("emotion_checkins")}

    with op.batch_alter_table("emotion_checkins") as batch_op:
        if "tz_name" not in cols:
            batch_op.add_column(sa.Column("tz_name", sa.String(64), nullable=True))
        if "local_day" not in cols:
            batch_op.add_column(sa.Column("local_day", sa.String(10), nullable=True))
        if "tz_source" not in cols:
            batch_op.add_column(
                sa.Column(
                    "tz_source",
                    sa.String(24),
                    nullable=False,
                    server_default=sa.text("'unknown'"),
                )
            )
            batch_op.create_check_constraint(
                "ck_emotion_checkins_tz_source",
                "tz_source IN ('recorded', 'backfilled_default', 'unknown')",
            )

    if "ix_emotion_checkins_user_local_day" not in indexes:
        op.create_index(
            "ix_emotion_checkins_user_local_day",
            "emotion_checkins",
            ["user_id", "local_day"],
        )


def downgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    cols = {c["name"] for c in insp.get_columns("emotion_checkins")}
    indexes = {i["name"] for i in insp.get_indexes("emotion_checkins")}

    if "ix_emotion_checkins_user_local_day" in indexes:
        op.drop_index("ix_emotion_checkins_user_local_day", table_name="emotion_checkins")

    with op.batch_alter_table("emotion_checkins") as batch_op:
        if "tz_source" in cols:
            batch_op.drop_constraint("ck_emotion_checkins_tz_source", type_="check")
            batch_op.drop_column("tz_source")
        if "local_day" in cols:
            batch_op.drop_column("local_day")
        if "tz_name" in cols:
            batch_op.drop_column("tz_name")

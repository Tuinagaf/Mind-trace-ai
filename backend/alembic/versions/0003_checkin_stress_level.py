"""Phase 1B-iii (0003): Thêm cột stress_level (1-5, nullable) vào emotion_checkins.

Revision ID: 0003_checkin_stress_level
Revises: 0002_phase1_blind_index
Create Date: 2026-11-20
"""

from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = "0003_checkin_stress_level"
down_revision: Union[str, None] = "0002_phase1_blind_index"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    cols = {c["name"] for c in insp.get_columns("emotion_checkins")}
    if "stress_level" not in cols:
        with op.batch_alter_table("emotion_checkins") as batch_op:
            batch_op.add_column(sa.Column("stress_level", sa.Integer(), nullable=True))
            batch_op.create_check_constraint(
                "ck_emotion_checkins_stress_level_range",
                "stress_level IS NULL OR (stress_level >= 1 AND stress_level <= 5)",
            )


def downgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    cols = {c["name"] for c in insp.get_columns("emotion_checkins")}
    if "stress_level" in cols:
        with op.batch_alter_table("emotion_checkins") as batch_op:
            batch_op.drop_constraint("ck_emotion_checkins_stress_level_range", type_="check")
            batch_op.drop_column("stress_level")

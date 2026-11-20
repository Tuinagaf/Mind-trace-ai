"""Phase 1B-iii (0004): Tạo bảng conversation_stress_signals (không lưu nội dung tin nhắn).

Revision ID: 0004_conversation_stress_signals
Revises: 0003_checkin_stress_level
Create Date: 2026-11-20
"""

from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = "0004_conversation_stress_signals"
down_revision: Union[str, None] = "0003_checkin_stress_level"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if "conversation_stress_signals" not in insp.get_table_names():
        op.create_table(
            "conversation_stress_signals",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("conversation_id", sa.String(36), nullable=False),
            sa.Column("phase", sa.String(10), nullable=False),
            sa.Column("score_1_5", sa.Integer(), nullable=True),
            sa.Column("confidence", sa.Float(), nullable=False),
            sa.Column("label", sa.String(50), nullable=False),
            sa.Column("model_version", sa.String(50), nullable=False),
            sa.Column("prompt_version", sa.String(50), nullable=False),
            sa.Column("input_hash", sa.String(64), nullable=False),
            sa.Column("is_crisis_flagged", sa.Boolean(), nullable=False, server_default=sa.text("0")),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.CheckConstraint("phase IN ('before', 'after')", name="ck_conv_stress_phase"),
            sa.CheckConstraint(
                "score_1_5 IS NULL OR (score_1_5 >= 1 AND score_1_5 <= 5)",
                name="ck_conv_stress_score_range",
            ),
        )
        op.create_index(
            "ix_conv_stress_user_created",
            "conversation_stress_signals",
            ["user_id", sa.text("created_at DESC")],
        )


def downgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if "conversation_stress_signals" in insp.get_table_names():
        op.drop_index("ix_conv_stress_user_created", table_name="conversation_stress_signals")
        op.drop_table("conversation_stress_signals")

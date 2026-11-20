"""Phase 1B-iii (0005b): Cách ly hội thoại dùng chung conv_active bằng conversations.legacy_shared.

Revision ID: 0005b_legacy_shared_conversations
Revises: 0005_checkin_local_day
Create Date: 2026-11-20
"""

from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = "0005b_legacy_shared_conversations"
down_revision: Union[str, None] = "0005_checkin_local_day"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    cols = {c["name"] for c in insp.get_columns("conversations")}
    if "legacy_shared" not in cols:
        with op.batch_alter_table("conversations") as batch_op:
            batch_op.add_column(
                sa.Column(
                    "legacy_shared",
                    sa.Boolean(),
                    nullable=False,
                    server_default=sa.text("0"),
                )
            )
    bind.execute(
        sa.text("UPDATE conversations SET legacy_shared = 1 WHERE id = 'conv_active'")
    )


def downgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    cols = {c["name"] for c in insp.get_columns("conversations")}
    if "legacy_shared" in cols:
        with op.batch_alter_table("conversations") as batch_op:
            batch_op.drop_column("legacy_shared")

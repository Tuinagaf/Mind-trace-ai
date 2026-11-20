"""Phase 1 addendum: Bổ sung email_blind_index cho bảng users.

Revision ID: 0002_phase1_blind_index
Revises: 0001_phase1_privacy
Create Date: 2026-11-20
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0002_phase1_blind_index"
down_revision: Union[str, None] = "0001_phase1_privacy"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    cols = {c["name"] for c in sa.inspect(bind).get_columns("users")}
    indexes = {i["name"] for i in sa.inspect(bind).get_indexes("users")}

    if "email_blind_index" not in cols:
        with op.batch_alter_table("users") as batch_op:
            batch_op.add_column(sa.Column("email_blind_index", sa.String(64), nullable=True))

    if "ix_users_email_blind_index" not in indexes:
        op.create_index("ix_users_email_blind_index", "users", ["email_blind_index"], unique=True)


def downgrade() -> None:
    bind = op.get_bind()
    cols = {c["name"] for c in sa.inspect(bind).get_columns("users")}
    indexes = {i["name"] for i in sa.inspect(bind).get_indexes("users")}

    if "ix_users_email_blind_index" in indexes:
        op.drop_index("ix_users_email_blind_index", table_name="users")

    if "email_blind_index" in cols:
        with op.batch_alter_table("users") as batch_op:
            batch_op.drop_column("email_blind_index")

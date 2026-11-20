"""Phase 1B-iv (0006): Tạo bảng idempotency_keys với unique (user_id, route, key).

Revision ID: 0006_idempotency_keys
Revises: 0005_checkin_local_day
Create Date: 2026-11-20
"""

from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = "0006_idempotency_keys"
down_revision: Union[str, None] = "0005_checkin_local_day"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if "idempotency_keys" not in insp.get_table_names():
        op.create_table(
            "idempotency_keys",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("route", sa.String(128), nullable=False),
            sa.Column("key", sa.String(128), nullable=False),
            sa.Column("request_hash", sa.String(64), nullable=False),
            sa.Column("response_json", sa.Text(), nullable=False),
            sa.Column("status_code", sa.Integer(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
            sa.UniqueConstraint("user_id", "route", "key", name="uq_idempotency_user_route_key"),
        )
        op.create_index("ix_idempotency_keys_expires_at", "idempotency_keys", ["expires_at"])


def downgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if "idempotency_keys" in insp.get_table_names():
        indexes = {i["name"] for i in insp.get_indexes("idempotency_keys")}
        if "ix_idempotency_keys_expires_at" in indexes:
            op.drop_index("ix_idempotency_keys_expires_at", table_name="idempotency_keys")
        op.drop_table("idempotency_keys")

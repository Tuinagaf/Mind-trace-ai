"""Phase 2 (0008): Tạo bảng ai_gateway_audit không chứa nội dung.

Revision ID: 0008_ai_gateway_audit
Revises: 0007_encrypt_messages_content
Create Date: 2026-11-21
"""

from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = "0008_ai_gateway_audit"
down_revision: Union[str, None] = "0007_encrypt_messages_content"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if "ai_gateway_audit" not in insp.get_table_names():
        op.create_table(
            "ai_gateway_audit",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("request_id", sa.String(64), nullable=True),
            sa.Column("user_id_hash", sa.String(64), nullable=True),
            sa.Column("task_type", sa.String(32), nullable=False),
            sa.Column("provider", sa.String(32), nullable=False),
            sa.Column("status", sa.String(32), nullable=False),
            sa.Column("detected_types", sa.Text(), nullable=True),
            sa.Column("sent_fields", sa.Text(), nullable=True),
            sa.Column("retention_until", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_ai_gateway_audit_created_at", "ai_gateway_audit", ["created_at"])
        op.create_index("ix_ai_gateway_audit_request_id", "ai_gateway_audit", ["request_id"])
        op.create_index("ix_ai_gateway_audit_user_id_hash", "ai_gateway_audit", ["user_id_hash"])


def downgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if "ai_gateway_audit" in insp.get_table_names():
        indexes = {i["name"] for i in insp.get_indexes("ai_gateway_audit")}
        for idx_name in (
            "ix_ai_gateway_audit_user_id_hash",
            "ix_ai_gateway_audit_request_id",
            "ix_ai_gateway_audit_created_at",
        ):
            if idx_name in indexes:
                op.drop_index(idx_name, table_name="ai_gateway_audit")
        op.drop_table("ai_gateway_audit")

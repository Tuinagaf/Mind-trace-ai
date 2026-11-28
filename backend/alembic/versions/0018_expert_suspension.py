"""Add suspension and 7-day appeal fields on professional_verifications.

Revision ID: 0018_expert_suspension
Revises: 0017_knowledge_and_moderation
Create Date: 2026-11-28
"""

from alembic import op
import sqlalchemy as sa


revision = "0018_expert_suspension"
down_revision = "0017_knowledge_and_moderation"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    cols = {c["name"] for c in sa.inspect(bind).get_columns("professional_verifications")}

    if "suspension_reason" not in cols:
        op.add_column("professional_verifications", sa.Column("suspension_reason", sa.Text(), nullable=True))
    if "suspended_by" not in cols:
        op.add_column(
            "professional_verifications",
            sa.Column(
                "suspended_by",
                sa.String(length=36),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
                nullable=True,
            ),
        )
    if "suspended_at" not in cols:
        op.add_column(
            "professional_verifications",
            sa.Column("suspended_at", sa.DateTime(timezone=True), nullable=True),
        )
    if "appeal_status" not in cols:
        op.add_column(
            "professional_verifications",
            sa.Column("appeal_status", sa.String(length=20), nullable=False, server_default="none"),
        )
    if "appeal_text" not in cols:
        op.add_column("professional_verifications", sa.Column("appeal_text", sa.Text(), nullable=True))
    if "appeal_deadline" not in cols:
        op.add_column(
            "professional_verifications",
            sa.Column("appeal_deadline", sa.DateTime(timezone=True), nullable=True),
        )


def downgrade() -> None:
    bind = op.get_bind()
    cols = {c["name"] for c in sa.inspect(bind).get_columns("professional_verifications")}
    with op.batch_alter_table("professional_verifications") as batch_op:
        for col_name in (
            "appeal_deadline",
            "appeal_text",
            "appeal_status",
            "suspended_at",
            "suspended_by",
            "suspension_reason",
        ):
            if col_name in cols:
                batch_op.drop_column(col_name)

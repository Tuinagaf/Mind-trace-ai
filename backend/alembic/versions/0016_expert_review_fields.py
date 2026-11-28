"""Add review_reason and ensure reviewed_by/reviewed_at on professional_verifications.

Revision ID: 0016_expert_review_fields
Revises: 0015_admin_roles_audit
Create Date: 2026-11-28
"""

from alembic import op
import sqlalchemy as sa


revision = "0016_expert_review_fields"
down_revision = "0015_admin_roles_audit"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    cols = {c["name"] for c in sa.inspect(bind).get_columns("professional_verifications")}
    if "review_reason" not in cols:
        op.add_column("professional_verifications", sa.Column("review_reason", sa.Text(), nullable=True))
    if "reviewed_by" not in cols:
        op.add_column(
            "professional_verifications",
            sa.Column(
                "reviewed_by",
                sa.String(length=36),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
                nullable=True,
            ),
        )
    if "reviewed_at" not in cols:
        op.add_column(
            "professional_verifications",
            sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
        )


def downgrade() -> None:
    bind = op.get_bind()
    cols = {c["name"] for c in sa.inspect(bind).get_columns("professional_verifications")}
    with op.batch_alter_table("professional_verifications") as batch_op:
        if "review_reason" in cols:
            batch_op.drop_column("review_reason")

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

    with op.batch_alter_table("professional_verifications") as batch_op:
        if "suspension_reason" not in cols:
            batch_op.add_column(sa.Column("suspension_reason", sa.Text(), nullable=True))
        if "suspended_by" not in cols:
            batch_op.add_column(sa.Column("suspended_by", sa.String(length=36), nullable=True))
            batch_op.create_foreign_key(
                "fk_prof_verifications_suspended_by_users",
                "users",
                ["suspended_by"],
                ["id"],
                ondelete="SET NULL",
            )
        if "suspended_at" not in cols:
            batch_op.add_column(sa.Column("suspended_at", sa.DateTime(timezone=True), nullable=True))
        if "appeal_status" not in cols:
            batch_op.add_column(
                sa.Column("appeal_status", sa.String(length=20), nullable=False, server_default="none")
            )
        if "appeal_text" not in cols:
            batch_op.add_column(sa.Column("appeal_text", sa.Text(), nullable=True))
        if "appeal_deadline" not in cols:
            batch_op.add_column(sa.Column("appeal_deadline", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    cols = {c["name"] for c in inspector.get_columns("professional_verifications")}
    fk_names = {fk["name"] for fk in inspector.get_foreign_keys("professional_verifications") if fk.get("name")}

    with op.batch_alter_table("professional_verifications") as batch_op:
        if "fk_prof_verifications_suspended_by_users" in fk_names:
            batch_op.drop_constraint("fk_prof_verifications_suspended_by_users", type_="foreignkey")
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

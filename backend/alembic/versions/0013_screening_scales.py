"""add screening_scales table and scale_version_id on screening_results

Revision ID: 0013_screening_scales
Revises: 0010_expert_consents_and_role
Create Date: 2026-11-26 11:24:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "0013_screening_scales"
down_revision = "0012_support_contacts"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "screening_scales",
        sa.Column("id", sa.String(), nullable=False),
        sa.Column("scale_code", sa.String(length=20), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False, server_default=sa.text("1")),
        sa.Column("min_score", sa.Integer(), nullable=False),
        sa.Column("max_score", sa.Integer(), nullable=False),
        sa.Column("level_label", sa.String(length=64), nullable=False),
        sa.Column("recommendation", sa.Text(), nullable=False, server_default=""),
        sa.Column("source", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("status", sa.String(length=20), nullable=False, server_default="draft"),
        sa.Column("approved_by", sa.String(length=120), nullable=True),
        sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_screening_scales_code_status", "screening_scales", ["scale_code", "status"])
    bind = op.get_bind()
    cols = {c["name"] for c in sa.inspect(bind).get_columns("screening_results")}
    if "scale_version_id" not in cols:
        with op.batch_alter_table("screening_results") as batch_op:
            batch_op.add_column(sa.Column("scale_version_id", sa.String(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("screening_results") as batch_op:
        batch_op.drop_column("scale_version_id")
    op.drop_index("ix_screening_scales_code_status", table_name="screening_scales")
    op.drop_table("screening_scales")

"""add support_contacts table

Revision ID: 0012_support_contacts
Revises: 0010_expert_consents_and_role
Create Date: 2026-11-26 10:46:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "0012_support_contacts"
down_revision = "0010_expert_consents_and_role"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "support_contacts",
        sa.Column("id", sa.String(), nullable=False),
        sa.Column("label", sa.String(length=255), nullable=False),
        sa.Column("phone", sa.String(length=32), nullable=False),
        sa.Column("provider", sa.String(length=120), nullable=False, server_default=""),
        sa.Column("verified_source", sa.String(length=255), nullable=False, server_default=""),
        sa.Column("verified_on", sa.String(length=32), nullable=False, server_default=""),
        sa.Column("published", sa.Boolean(), nullable=False, server_default=sa.text("0")),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )


def downgrade() -> None:
    op.drop_table("support_contacts")

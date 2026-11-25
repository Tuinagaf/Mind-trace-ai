"""Add expert_consents table and ensure users.role column."""

from alembic import op
import sqlalchemy as sa


revision = "0010_expert_consents_and_role"
down_revision = "0009_analytics_subjects"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    user_cols = {c["name"] for c in inspector.get_columns("users")}
    if "role" not in user_cols:
        op.add_column("users", sa.Column("role", sa.String(32), nullable=False, server_default="user"))

    tables = set(inspector.get_table_names())
    if "expert_consents" not in tables:
        op.create_table(
            "expert_consents",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("professional_id", sa.String(36), sa.ForeignKey("professionals.id", ondelete="CASCADE"), nullable=False),
            sa.Column("scope", sa.String(64), nullable=False, server_default="summary_12"),
            sa.Column("granted_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        )
        op.create_index("ix_expert_consents_user_pro", "expert_consents", ["user_id", "professional_id"])


def downgrade() -> None:
    op.drop_index("ix_expert_consents_user_pro", table_name="expert_consents")
    op.drop_table("expert_consents")

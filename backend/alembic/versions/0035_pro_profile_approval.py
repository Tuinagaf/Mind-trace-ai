"""Add extended professional profile fields and admin profile change approval workflow.

Revision ID: 0035_pro_profile_approval
Revises: 0034_wellness_exercises
Create Date: 2026-12-10
"""

from alembic import op
import sqlalchemy as sa


revision = "0035_pro_profile_approval"
down_revision = "0034_wellness_exercises"
branch_labels = None
depends_on = None


def _has_column(inspector, table_name: str, column_name: str) -> bool:
    return any(col["name"] == column_name for col in inspector.get_columns(table_name))


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    if inspector.has_table("professionals"):
        if not _has_column(inspector, "professionals", "languages"):
            op.add_column("professionals", sa.Column("languages", sa.String(length=255), nullable=True))
        if not _has_column(inspector, "professionals", "approach"):
            op.add_column("professionals", sa.Column("approach", sa.String(length=255), nullable=True))
        if not _has_column(inspector, "professionals", "target_clients"):
            op.add_column("professionals", sa.Column("target_clients", sa.String(length=255), nullable=True))

    if not inspector.has_table("professional_profile_change_requests"):
        op.create_table(
            "professional_profile_change_requests",
            sa.Column("id", sa.String(length=36), nullable=False),
            sa.Column("professional_id", sa.String(length=36), nullable=False),
            sa.Column("user_id", sa.String(length=36), nullable=False),
            sa.Column("proposed_data_json", sa.Text(), nullable=False),
            sa.Column("previous_data_json", sa.Text(), nullable=False),
            sa.Column("status", sa.String(length=24), nullable=False, server_default="pending"),
            sa.Column("admin_note", sa.Text(), nullable=True),
            sa.Column("reviewed_by_id", sa.String(length=36), nullable=True),
            sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
            sa.ForeignKeyConstraint(["professional_id"], ["professionals.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["reviewed_by_id"], ["users.id"], ondelete="SET NULL"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index(
            "ix_pro_profile_change_req_pro_status",
            "professional_profile_change_requests",
            ["professional_id", "status"],
        )
        op.create_index(
            "ix_pro_profile_change_req_status_created",
            "professional_profile_change_requests",
            ["status", "created_at"],
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if inspector.has_table("professional_profile_change_requests"):
        op.drop_index("ix_pro_profile_change_req_status_created", table_name="professional_profile_change_requests")
        op.drop_index("ix_pro_profile_change_req_pro_status", table_name="professional_profile_change_requests")
        op.drop_table("professional_profile_change_requests")
    if inspector.has_table("professionals"):
        for col in ("target_clients", "approach", "languages"):
            if _has_column(inspector, "professionals", col):
                op.drop_column("professionals", col)

"""Create user_roles and admin_audit_logs tables.

Revision ID: 0015_admin_roles_audit
Revises: 0014_community_anonymous
Create Date: 2026-11-28
"""

from alembic import op
import sqlalchemy as sa


revision = "0015_admin_roles_audit"
down_revision = "0014_community_anonymous"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if "user_roles" not in existing_tables:
        op.create_table(
            "user_roles",
            sa.Column("id", sa.String(length=36), primary_key=True, nullable=False),
            sa.Column(
                "user_id",
                sa.String(length=36),
                sa.ForeignKey("users.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("role", sa.String(length=64), nullable=False),
            sa.Column(
                "granted_by",
                sa.String(length=36),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("granted_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        )
        op.create_index("ix_user_roles_user_id", "user_roles", ["user_id"], unique=False)
        op.create_index(
            "uq_user_roles_active",
            "user_roles",
            ["user_id", "role"],
            unique=True,
            sqlite_where=sa.text("revoked_at IS NULL"),
            postgresql_where=sa.text("revoked_at IS NULL"),
        )

    if "admin_audit_logs" not in existing_tables:
        op.create_table(
            "admin_audit_logs",
            sa.Column("id", sa.String(length=36), primary_key=True, nullable=False),
            sa.Column(
                "actor_user_id",
                sa.String(length=36),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("action", sa.String(length=64), nullable=False),
            sa.Column("target_user_id", sa.String(length=36), nullable=True),
            sa.Column("role", sa.String(length=64), nullable=True),
            sa.Column("detail", sa.JSON(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index(
            "ix_admin_audit_logs_created_at",
            "admin_audit_logs",
            ["created_at"],
            unique=False,
        )
        op.create_index(
            "ix_admin_audit_logs_actor_user_id",
            "admin_audit_logs",
            ["actor_user_id"],
            unique=False,
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if "admin_audit_logs" in existing_tables:
        op.drop_index("ix_admin_audit_logs_actor_user_id", table_name="admin_audit_logs")
        op.drop_index("ix_admin_audit_logs_created_at", table_name="admin_audit_logs")
        op.drop_table("admin_audit_logs")

    if "user_roles" in existing_tables:
        op.drop_index("uq_user_roles_active", table_name="user_roles")
        op.drop_index("ix_user_roles_user_id", table_name="user_roles")
        op.drop_table("user_roles")

"""Create user_memory table for encrypted user-controlled memory.

Revision ID: 0021_user_memory
Revises: 0020_session_insights_daily_mood
Create Date: 2026-11-28
"""

from alembic import op
import sqlalchemy as sa


revision = "0021_user_memory"
down_revision = "0020_session_insights_daily_mood"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if "user_memory" not in existing_tables:
        op.create_table(
            "user_memory",
            sa.Column("id", sa.String(length=36), primary_key=True, nullable=False),
            sa.Column(
                "user_id",
                sa.String(length=36),
                sa.ForeignKey("users.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("content", sa.Text(), nullable=False),
            sa.Column(
                "source_session_id",
                sa.String(length=36),
                sa.ForeignKey("chat_sessions.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index(
            "ix_user_memory_user_created",
            "user_memory",
            ["user_id", "created_at"],
            unique=False,
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if "user_memory" in existing_tables:
        idx_names = {ix["name"] for ix in inspector.get_indexes("user_memory") if ix.get("name")}
        if "ix_user_memory_user_created" in idx_names:
            op.drop_index("ix_user_memory_user_created", table_name="user_memory")
        op.drop_table("user_memory")

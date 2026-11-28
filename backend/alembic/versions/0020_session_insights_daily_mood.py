"""Create session_insights and daily_mood tables.

Revision ID: 0020_session_insights_daily_mood
Revises: 0019_chat_sessions
Create Date: 2026-11-28
"""

from alembic import op
import sqlalchemy as sa


revision = "0020_session_insights_daily_mood"
down_revision = "0019_chat_sessions"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if "session_insights" not in existing_tables:
        op.create_table(
            "session_insights",
            sa.Column("id", sa.String(length=36), primary_key=True, nullable=False),
            sa.Column(
                "session_id",
                sa.String(length=36),
                sa.ForeignKey("chat_sessions.id", ondelete="CASCADE"),
                nullable=False,
                unique=True,
            ),
            sa.Column(
                "user_id",
                sa.String(length=36),
                sa.ForeignKey("users.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("score", sa.Float(), nullable=False),
            sa.Column("label", sa.Integer(), nullable=False),
            sa.Column("topics", sa.JSON(), nullable=False),
            sa.Column("summary", sa.Text(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index(
            "ix_session_insights_user_created",
            "session_insights",
            ["user_id", "created_at"],
            unique=False,
        )

    if "daily_mood" not in existing_tables:
        op.create_table(
            "daily_mood",
            sa.Column(
                "user_id",
                sa.String(length=36),
                sa.ForeignKey("users.id", ondelete="CASCADE"),
                primary_key=True,
                nullable=False,
            ),
            sa.Column("day", sa.Date(), primary_key=True, nullable=False),
            sa.Column("score", sa.Float(), nullable=False),
            sa.Column("label", sa.Integer(), nullable=False),
            sa.Column("session_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("topics", sa.JSON(), nullable=False),
        )
        op.create_index("ix_daily_mood_user_id", "daily_mood", ["user_id"], unique=False)


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if "daily_mood" in existing_tables:
        idx_names = {ix["name"] for ix in inspector.get_indexes("daily_mood") if ix.get("name")}
        if "ix_daily_mood_user_id" in idx_names:
            op.drop_index("ix_daily_mood_user_id", table_name="daily_mood")
        op.drop_table("daily_mood")

    if "session_insights" in existing_tables:
        idx_names = {ix["name"] for ix in inspector.get_indexes("session_insights") if ix.get("name")}
        if "ix_session_insights_user_created" in idx_names:
            op.drop_index("ix_session_insights_user_created", table_name="session_insights")
        op.drop_table("session_insights")

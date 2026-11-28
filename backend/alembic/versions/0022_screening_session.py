"""Create screening_answers and screening_session_results tables.

Revision ID: 0022_screening_session
Revises: 0021_user_memory
Create Date: 2026-11-28

Note: Table `screening_session_results` is used for per-chat-session screening
so it does not conflict with the existing `screening_results` table used by
`/api/v1/questionnaires/*`.
"""

from alembic import op
import sqlalchemy as sa


revision = "0022_screening_session"
down_revision = "0021_user_memory"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if "screening_answers" not in existing_tables:
        op.create_table(
            "screening_answers",
            sa.Column("id", sa.String(length=36), primary_key=True, nullable=False),
            sa.Column(
                "session_id",
                sa.String(length=36),
                sa.ForeignKey("chat_sessions.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("item_code", sa.String(length=64), nullable=False),
            sa.Column("option_code", sa.String(length=64), nullable=False),
            sa.Column("score", sa.Integer(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.UniqueConstraint("session_id", "item_code", name="uq_screening_answers_session_item"),
        )
        op.create_index(
            "ix_screening_answers_session_id",
            "screening_answers",
            ["session_id"],
            unique=False,
        )

    if "screening_session_results" not in existing_tables:
        op.create_table(
            "screening_session_results",
            sa.Column("id", sa.String(length=36), primary_key=True, nullable=False),
            sa.Column(
                "session_id",
                sa.String(length=36),
                sa.ForeignKey("chat_sessions.id", ondelete="CASCADE"),
                nullable=False,
                unique=True,
            ),
            sa.Column("total_score", sa.Integer(), nullable=False),
            sa.Column("level_code", sa.String(length=20), nullable=False),
            sa.Column("referral_recommended", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("items_json", sa.JSON(), nullable=False),
            sa.Column("scale_note", sa.String(length=255), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if "screening_session_results" in existing_tables:
        op.drop_table("screening_session_results")

    if "screening_answers" in existing_tables:
        idx_names = {ix["name"] for ix in inspector.get_indexes("screening_answers") if ix.get("name")}
        if "ix_screening_answers_session_id" in idx_names:
            op.drop_index("ix_screening_answers_session_id", table_name="screening_answers")
        op.drop_table("screening_answers")

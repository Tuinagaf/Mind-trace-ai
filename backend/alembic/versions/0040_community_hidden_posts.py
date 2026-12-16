"""Add community_hidden_posts table for per-user feed hiding.

Revision ID: 0040_community_hidden_posts
Revises: 0039_credentials_bank_sepay
Create Date: 2026-12-17
"""

from __future__ import annotations

from alembic import op
import sqlalchemy as sa


revision = "0040_community_hidden_posts"
down_revision = "0039_credentials_bank_sepay"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if "community_hidden_posts" not in insp.get_table_names():
        op.create_table(
            "community_hidden_posts",
            sa.Column("id", sa.String(length=36), primary_key=True),
            sa.Column(
                "post_id",
                sa.String(length=36),
                sa.ForeignKey("community_posts.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column(
                "user_id",
                sa.String(length=36),
                sa.ForeignKey("users.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.UniqueConstraint("post_id", "user_id", name="uq_community_hidden_post_user"),
        )
        op.create_index(
            "ix_community_hidden_user_created",
            "community_hidden_posts",
            ["user_id", "created_at"],
        )


def downgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if "community_hidden_posts" in insp.get_table_names():
        op.drop_index("ix_community_hidden_user_created", table_name="community_hidden_posts")
        op.drop_table("community_hidden_posts")

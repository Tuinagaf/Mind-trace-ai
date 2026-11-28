"""Add author_hash and anonymous_label to community_posts.

Revision ID: 0014_community_anonymous
Revises: 0013_screening_scales
Create Date: 2026-11-27
"""

from alembic import op
import sqlalchemy as sa


revision = "0014_community_anonymous"
down_revision = "0013_screening_scales"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    cols = {c["name"] for c in sa.inspect(bind).get_columns("community_posts")}
    if "is_anonymous" not in cols:
        op.add_column("community_posts", sa.Column("is_anonymous", sa.Boolean(), nullable=False, server_default=sa.false()))
    if "author_hash" not in cols:
        op.add_column("community_posts", sa.Column("author_hash", sa.String(length=64), nullable=True))
    if "anonymous_label" not in cols:
        op.add_column("community_posts", sa.Column("anonymous_label", sa.String(length=64), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    cols = {c["name"] for c in sa.inspect(bind).get_columns("community_posts")}
    with op.batch_alter_table("community_posts") as batch_op:
        if "anonymous_label" in cols:
            batch_op.drop_column("anonymous_label")
        if "author_hash" in cols:
            batch_op.drop_column("author_hash")

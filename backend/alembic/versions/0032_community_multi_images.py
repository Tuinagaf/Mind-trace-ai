"""Add images_json column to community_posts for multi-image social posts.

Revision ID: 0032_community_multi_images
Revises: 0031_social_vip_tarot_notes
Create Date: 2026-12-10
"""

from alembic import op
import sqlalchemy as sa


revision = "0032_community_multi_images"
down_revision = "0031_social_vip_tarot_notes"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    cols = {c["name"] for c in inspector.get_columns("community_posts")}
    if "images_json" not in cols:
        op.add_column("community_posts", sa.Column("images_json", sa.Text(), nullable=True))


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    cols = {c["name"] for c in inspector.get_columns("community_posts")}
    if "images_json" in cols:
        op.drop_column("community_posts", "images_json")

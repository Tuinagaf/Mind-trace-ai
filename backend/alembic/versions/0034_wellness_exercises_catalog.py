"""Add wellness_exercises catalog table with YouTube video_url and target audiences.

Revision ID: 0034_wellness_exercises
Revises: 0033_community_privacy_chat
Create Date: 2026-12-10
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


revision = "0034_wellness_exercises"
down_revision = "0033_community_privacy_chat"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = inspect(bind)
    if not inspector.has_table("wellness_exercises"):
        op.create_table(
            "wellness_exercises",
            sa.Column("id", sa.String(length=64), primary_key=True),
            sa.Column("title", sa.String(length=255), nullable=False),
            sa.Column("category", sa.String(length=48), nullable=False, server_default="breathing"),
            sa.Column("duration_minutes", sa.Integer(), nullable=False, server_default="5"),
            sa.Column("energy_required", sa.String(length=24), nullable=False, server_default="low"),
            sa.Column("intensity", sa.String(length=24), nullable=False, server_default="gentle"),
            sa.Column("target_audiences_json", sa.JSON(), nullable=False),
            sa.Column("needs_tags_json", sa.JSON(), nullable=False),
            sa.Column("short_description", sa.Text(), nullable=False, server_default=""),
            sa.Column("guide_steps_json", sa.JSON(), nullable=False),
            sa.Column("video_url", sa.String(length=500), nullable=True),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("sort_order", sa.Integer(), nullable=False, server_default="100"),
            sa.Column(
                "created_by",
                sa.String(length=36),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index(
            "ix_wellness_exercises_active_category",
            "wellness_exercises",
            ["is_active", "category"],
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = inspect(bind)
    if inspector.has_table("wellness_exercises"):
        op.drop_index("ix_wellness_exercises_active_category", table_name="wellness_exercises")
        op.drop_table("wellness_exercises")

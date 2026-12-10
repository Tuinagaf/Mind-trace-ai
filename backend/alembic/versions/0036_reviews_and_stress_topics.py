"""Add verified expert_reviews table (anti-spam unique constraints) and user_stress_topic_events table.

Revision ID: 0036_reviews_and_stress_topics
Revises: 0035_pro_profile_approval
Create Date: 2026-12-10
"""

from alembic import op
import sqlalchemy as sa


revision = "0036_reviews_and_stress_topics"
down_revision = "0035_pro_profile_approval"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    if not inspector.has_table("expert_reviews"):
        op.create_table(
            "expert_reviews",
            sa.Column("id", sa.String(length=36), nullable=False),
            sa.Column("appointment_id", sa.String(length=36), nullable=False),
            sa.Column("professional_id", sa.String(length=36), nullable=False),
            sa.Column("user_id", sa.String(length=36), nullable=False),
            sa.Column("rating", sa.Integer(), nullable=False),
            sa.Column("comment", sa.Text(), nullable=True),
            sa.Column("is_anonymous", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("is_verified_session", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("moderation_status", sa.String(length=24), nullable=False, server_default="published"),
            sa.Column("flag_reason", sa.String(length=255), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
            sa.ForeignKeyConstraint(["appointment_id"], ["appointments.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["professional_id"], ["professionals.id"], ondelete="CASCADE"),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
            sa.UniqueConstraint("appointment_id", name="uq_expert_reviews_appointment_id"),
            sa.UniqueConstraint("user_id", "professional_id", name="uq_expert_reviews_user_pro"),
        )
        op.create_index(
            "ix_expert_reviews_pro_status_created",
            "expert_reviews",
            ["professional_id", "moderation_status", "created_at"],
        )
        op.create_index(
            "ix_expert_reviews_user_created",
            "expert_reviews",
            ["user_id", "created_at"],
        )

    if not inspector.has_table("user_stress_topic_events"):
        op.create_table(
            "user_stress_topic_events",
            sa.Column("id", sa.String(length=36), nullable=False),
            sa.Column("user_id", sa.String(length=36), nullable=False),
            sa.Column("topic_key", sa.String(length=48), nullable=False),
            sa.Column("topic_label_vi", sa.String(length=120), nullable=False),
            sa.Column("source_type", sa.String(length=32), nullable=False),
            sa.Column("direction", sa.String(length=16), nullable=False),
            sa.Column("intensity_delta", sa.Float(), nullable=False, server_default="25.0"),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
            sa.PrimaryKeyConstraint("id"),
        )
        op.create_index(
            "ix_user_stress_topic_user_created",
            "user_stress_topic_events",
            ["user_id", "created_at"],
        )
        op.create_index(
            "ix_user_stress_topic_user_key",
            "user_stress_topic_events",
            ["user_id", "topic_key"],
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if inspector.has_table("user_stress_topic_events"):
        op.drop_index("ix_user_stress_topic_user_key", table_name="user_stress_topic_events")
        op.drop_index("ix_user_stress_topic_user_created", table_name="user_stress_topic_events")
        op.drop_table("user_stress_topic_events")
    if inspector.has_table("expert_reviews"):
        op.drop_index("ix_expert_reviews_user_created", table_name="expert_reviews")
        op.drop_index("ix_expert_reviews_pro_status_created", table_name="expert_reviews")
        op.drop_table("expert_reviews")

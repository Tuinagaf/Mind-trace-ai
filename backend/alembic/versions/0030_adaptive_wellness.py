"""Add Adaptive Wellness Plan tables (plans, versions, daily_plans, feedback, adjustments).

Revision ID: 0030_adaptive_wellness
Revises: 0029_checkin_slot_label
Create Date: 2026-12-01
"""

from alembic import op
import sqlalchemy as sa


revision = "0030_adaptive_wellness"
down_revision = "0029_checkin_slot_label"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing = set(inspector.get_table_names())

    if "wellness_plans" not in existing:
        op.create_table(
            "wellness_plans",
            sa.Column("id", sa.String(length=36), primary_key=True),
            sa.Column("user_id", sa.String(length=36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, unique=True),
            sa.Column("status", sa.String(length=24), nullable=False, server_default="active"),
            sa.Column("current_version", sa.Integer(), nullable=False, server_default="1"),
            sa.Column("needs_profile_json", sa.JSON(), nullable=False),
            sa.Column("baseline_plan_json", sa.JSON(), nullable=False),
            sa.Column("weekly_goals_json", sa.JSON(), nullable=False),
            sa.Column("monthly_goals_json", sa.JSON(), nullable=False),
            sa.Column("last_weekly_review_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("last_monthly_review_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("paused_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_wellness_plans_user_status", "wellness_plans", ["user_id", "status"])

    if "wellness_plan_versions" not in existing:
        op.create_table(
            "wellness_plan_versions",
            sa.Column("id", sa.String(length=36), primary_key=True),
            sa.Column("plan_id", sa.String(length=36), sa.ForeignKey("wellness_plans.id", ondelete="CASCADE"), nullable=False),
            sa.Column("user_id", sa.String(length=36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("version_number", sa.Integer(), nullable=False),
            sa.Column("change_source", sa.String(length=40), nullable=False, server_default="baseline"),
            sa.Column("summary_vi", sa.Text(), nullable=False, server_default=""),
            sa.Column("snapshot_json", sa.JSON(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_wellness_plan_versions_user_ver", "wellness_plan_versions", ["user_id", "version_number"])

    if "wellness_daily_plans" not in existing:
        op.create_table(
            "wellness_daily_plans",
            sa.Column("id", sa.String(length=36), primary_key=True),
            sa.Column("plan_id", sa.String(length=36), sa.ForeignKey("wellness_plans.id", ondelete="CASCADE"), nullable=False),
            sa.Column("user_id", sa.String(length=36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("local_day", sa.String(length=10), nullable=False),
            sa.Column("status", sa.String(length=24), nullable=False, server_default="active"),
            sa.Column("mood_score", sa.Integer(), nullable=True),
            sa.Column("mood_label", sa.String(length=64), nullable=True),
            sa.Column("energy_level", sa.Integer(), nullable=True),
            sa.Column("available_minutes", sa.Integer(), nullable=True),
            sa.Column("activities_json", sa.JSON(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.UniqueConstraint("user_id", "local_day", name="uq_wellness_daily_user_day"),
        )
        op.create_index("ix_wellness_daily_user_day", "wellness_daily_plans", ["user_id", "local_day"])

    if "wellness_activity_feedback" not in existing:
        op.create_table(
            "wellness_activity_feedback",
            sa.Column("id", sa.String(length=36), primary_key=True),
            sa.Column("user_id", sa.String(length=36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("daily_plan_id", sa.String(length=36), sa.ForeignKey("wellness_daily_plans.id", ondelete="SET NULL"), nullable=True),
            sa.Column("local_day", sa.String(length=10), nullable=False),
            sa.Column("activity_id", sa.String(length=64), nullable=False),
            sa.Column("activity_title", sa.String(length=255), nullable=False),
            sa.Column("outcome", sa.String(length=24), nullable=False),
            sa.Column("fit_rating", sa.String(length=24), nullable=True),
            sa.Column("reflection_note", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_wellness_feedback_user_created", "wellness_activity_feedback", ["user_id", "created_at"])

    if "wellness_plan_adjustments" not in existing:
        op.create_table(
            "wellness_plan_adjustments",
            sa.Column("id", sa.String(length=36), primary_key=True),
            sa.Column("plan_id", sa.String(length=36), sa.ForeignKey("wellness_plans.id", ondelete="CASCADE"), nullable=False),
            sa.Column("user_id", sa.String(length=36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("proposal_type", sa.String(length=32), nullable=False),
            sa.Column("status", sa.String(length=24), nullable=False, server_default="pending"),
            sa.Column("local_day", sa.String(length=10), nullable=True),
            sa.Column("reason_vi", sa.Text(), nullable=False),
            sa.Column("reflection_prompt_vi", sa.Text(), nullable=True),
            sa.Column("proposed_payload_json", sa.JSON(), nullable=False),
            sa.Column("safety_flags_json", sa.JSON(), nullable=True),
            sa.Column("ai_generated", sa.Boolean(), nullable=False, server_default=sa.text("false")),
            sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_wellness_adj_user_status", "wellness_plan_adjustments", ["user_id", "status", "created_at"])


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing = set(inspector.get_table_names())
    for table in [
        "wellness_plan_adjustments",
        "wellness_activity_feedback",
        "wellness_daily_plans",
        "wellness_plan_versions",
        "wellness_plans",
    ]:
        if table in existing:
            op.drop_table(table)

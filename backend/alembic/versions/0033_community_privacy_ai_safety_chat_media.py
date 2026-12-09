"""Add knowledge post approval, AI safety scan fields, profile privacy, friend privacy overrides,
user reports (Messenger-style), system settings, and rich chat media/share attachments.

Revision ID: 0033_community_privacy_ai_safety_chat_media
Revises: 0032_community_multi_images
Create Date: 2026-12-10
"""

from alembic import op
import sqlalchemy as sa
from sqlalchemy import inspect


revision = "0033_community_privacy_ai_safety_chat_media"
down_revision = "0032_community_multi_images"
branch_labels = None
depends_on = None


def _has_column(inspector, table_name: str, col_name: str) -> bool:
    if not inspector.has_table(table_name):
        return False
    return col_name in {c["name"] for c in inspector.get_columns(table_name)}


def _add_col_if_missing(inspector, table_name: str, col: sa.Column) -> None:
    if not _has_column(inspector, table_name, col.name):
        op.add_column(table_name, col)


def upgrade() -> None:
    bind = op.get_bind()
    inspector = inspect(bind)

    # 1. community_posts: approval workflow + AI safety scanner fields
    _add_col_if_missing(
        inspector,
        "community_posts",
        sa.Column("approval_status", sa.String(24), nullable=False, server_default="approved"),
    )
    _add_col_if_missing(inspector, "community_posts", sa.Column("approved_by_id", sa.String(36), nullable=True))
    _add_col_if_missing(
        inspector, "community_posts", sa.Column("approved_at", sa.DateTime(timezone=True), nullable=True)
    )
    _add_col_if_missing(inspector, "community_posts", sa.Column("approval_note", sa.Text(), nullable=True))
    _add_col_if_missing(inspector, "community_posts", sa.Column("author_role_badge", sa.String(32), nullable=True))
    _add_col_if_missing(
        inspector,
        "community_posts",
        sa.Column("ai_safety_status", sa.String(24), nullable=False, server_default="unscanned"),
    )
    _add_col_if_missing(inspector, "community_posts", sa.Column("ai_safety_score", sa.Integer(), nullable=True))
    _add_col_if_missing(inspector, "community_posts", sa.Column("ai_safety_reason", sa.Text(), nullable=True))
    _add_col_if_missing(
        inspector, "community_posts", sa.Column("ai_scanned_at", sa.DateTime(timezone=True), nullable=True)
    )

    # 2. user_profiles: granular profile visibility & field privacy
    _add_col_if_missing(
        inspector,
        "user_profiles",
        sa.Column("profile_visibility", sa.String(20), nullable=False, server_default="public"),
    )
    _add_col_if_missing(inspector, "user_profiles", sa.Column("field_privacy_json", sa.Text(), nullable=True))

    # 3. direct_messages & expert_appointment_messages: media & share attachments
    _add_col_if_missing(
        inspector,
        "direct_messages",
        sa.Column("message_type", sa.String(24), nullable=False, server_default="text"),
    )
    _add_col_if_missing(inspector, "direct_messages", sa.Column("attachment_json", sa.Text(), nullable=True))

    _add_col_if_missing(
        inspector,
        "expert_appointment_messages",
        sa.Column("message_type", sa.String(24), nullable=False, server_default="text"),
    )
    _add_col_if_missing(
        inspector, "expert_appointment_messages", sa.Column("attachment_json", sa.Text(), nullable=True)
    )

    # 4. friend_privacy_overrides table
    if not inspector.has_table("friend_privacy_overrides"):
        op.create_table(
            "friend_privacy_overrides",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column(
                "owner_user_id",
                sa.String(36),
                sa.ForeignKey("users.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column(
                "friend_user_id",
                sa.String(36),
                sa.ForeignKey("users.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("can_view_profile", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("show_bio", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("show_birth_date", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("show_gender", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("show_posts", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.UniqueConstraint("owner_user_id", "friend_user_id", name="uq_friend_privacy_pair"),
        )
        op.create_index("ix_friend_privacy_owner", "friend_privacy_overrides", ["owner_user_id"])

    # 5. user_reports table (Messenger-style user reports)
    if not inspector.has_table("user_reports"):
        op.create_table(
            "user_reports",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column(
                "reporter_id",
                sa.String(36),
                sa.ForeignKey("users.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column(
                "reported_user_id",
                sa.String(36),
                sa.ForeignKey("users.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("reason", sa.String(120), nullable=False),
            sa.Column("details", sa.Text(), nullable=True),
            sa.Column("evidence_image_ref", sa.String(255), nullable=True),
            sa.Column("grant_chat_access", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("status", sa.String(24), nullable=False, server_default="pending"),
            sa.Column("admin_action", sa.String(40), nullable=True),
            sa.Column("admin_note", sa.Text(), nullable=True),
            sa.Column("reviewed_by_id", sa.String(36), nullable=True),
            sa.Column("reviewed_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_user_reports_status_created", "user_reports", ["status", "created_at"])

    # 6. system_settings table (Admin AI scan toggle)
    if not inspector.has_table("system_settings"):
        op.create_table(
            "system_settings",
            sa.Column("key", sa.String(64), primary_key=True),
            sa.Column("value_json", sa.Text(), nullable=False),
            sa.Column("updated_by_id", sa.String(36), nullable=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = inspect(bind)
    for tbl in ("system_settings", "user_reports", "friend_privacy_overrides"):
        if inspector.has_table(tbl):
            op.drop_table(tbl)

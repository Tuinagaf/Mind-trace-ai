"""Create consent_settings and consent_history tables for granular Privacy Consent v2.

Revision ID: 0028_privacy_consent_v2
Revises: 0027_activity_events
Create Date: 2026-11-29
"""

from alembic import op
import sqlalchemy as sa


revision = "0028_privacy_consent_v2"
down_revision = "0027_activity_events"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if "consent_settings" not in existing_tables:
        op.create_table(
            "consent_settings",
            sa.Column("id", sa.String(length=36), primary_key=True, nullable=False),
            sa.Column(
                "user_id",
                sa.String(length=36),
                sa.ForeignKey("users.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("key", sa.String(length=100), nullable=False),
            sa.Column("granted", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("granted_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("version", sa.String(length=32), nullable=False, server_default="2026-11-29"),
            sa.UniqueConstraint("user_id", "key", name="uq_consent_settings_user_key"),
        )
        op.create_index("ix_consent_settings_user_id", "consent_settings", ["user_id"], unique=False)
        op.create_index("ix_consent_settings_key", "consent_settings", ["key"], unique=False)

    if "consent_history" not in existing_tables:
        op.create_table(
            "consent_history",
            sa.Column("id", sa.String(length=36), primary_key=True, nullable=False),
            sa.Column(
                "user_id",
                sa.String(length=36),
                sa.ForeignKey("users.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("key", sa.String(length=100), nullable=False),
            sa.Column("granted", sa.Boolean(), nullable=False),
            sa.Column("version", sa.String(length=32), nullable=False, server_default="2026-11-29"),
            sa.Column("changed_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index(
            "ix_consent_history_user_changed",
            "consent_history",
            ["user_id", "changed_at"],
            unique=False,
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if "consent_history" in existing_tables:
        idx_names = {ix["name"] for ix in inspector.get_indexes("consent_history") if ix.get("name")}
        if "ix_consent_history_user_changed" in idx_names:
            op.drop_index("ix_consent_history_user_changed", table_name="consent_history")
        op.drop_table("consent_history")

    if "consent_settings" in existing_tables:
        idx_names = {ix["name"] for ix in inspector.get_indexes("consent_settings") if ix.get("name")}
        if "ix_consent_settings_key" in idx_names:
            op.drop_index("ix_consent_settings_key", table_name="consent_settings")
        if "ix_consent_settings_user_id" in idx_names:
            op.drop_index("ix_consent_settings_user_id", table_name="consent_settings")
        op.drop_table("consent_settings")

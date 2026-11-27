"""Phase 3 (0009): Tạo bảng analytics_subjects và view analytics_summary_by_band trên analytics.db.

Revision ID: 0009_analytics_subjects
Revises: 0008_ai_gateway_audit
Create Date: 2026-11-21
"""

from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa


revision: str = "0009_analytics_subjects"
down_revision: Union[str, None] = "0008_ai_gateway_audit"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if "analytics_subjects" not in insp.get_table_names():
        hex_check = (
            "length(subject_id) = 64 AND subject_id NOT GLOB '*[^0-9a-f]*'"
            if bind.dialect.name == "sqlite"
            else "subject_id ~ '^[0-9a-f]{64}$'"
        )
        op.create_table(
            "analytics_subjects",
            sa.Column("subject_id", sa.String(64), primary_key=True),
            sa.Column("age_band", sa.String(16), nullable=True),
            sa.Column("province", sa.String(64), nullable=True),
            sa.Column("weekly_mood_avg", sa.Float(), nullable=True),
            sa.Column("checkin_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("screening_severity_band", sa.String(32), nullable=True),
            sa.Column("journal_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("policy_version", sa.String(32), nullable=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.CheckConstraint(
                hex_check,
                name="ck_analytics_subjects_subject_id_hex64",
            ),
        )
    view_prefix = "CREATE VIEW IF NOT EXISTS" if bind.dialect.name == "sqlite" else "CREATE OR REPLACE VIEW"
    op.execute(
        f"""
        {view_prefix} analytics_summary_by_band AS
        SELECT
            age_band,
            province,
            COUNT(*) AS subject_count,
            AVG(weekly_mood_avg) AS avg_mood
        FROM analytics_subjects
        GROUP BY age_band, province
        HAVING COUNT(*) >= 10
        """
    )


def downgrade() -> None:
    op.execute("DROP VIEW IF EXISTS analytics_summary_by_band")
    bind = op.get_bind()
    insp = sa.inspect(bind)
    if "analytics_subjects" in insp.get_table_names():
        op.drop_table("analytics_subjects")

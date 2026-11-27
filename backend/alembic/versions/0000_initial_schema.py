"""Initial base schema prior to Phase 1 privacy migrations.

Revision ID: 0000_initial_schema
Revises:
Create Date: 2026-11-20
"""

from typing import Sequence, Union
from alembic import op
from sqlalchemy import inspect

revision: str = "0000_initial_schema"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

BASE_TABLES = [
    "users",
    "user_profiles",
    "questionnaires",
    "questionnaire_questions",
    "questionnaire_responses",
    "screening_results",
    "emotion_checkins",
    "journal_entries",
    "ai_analyses",
    "community_posts",
    "community_comments",
    "community_reactions",
    "community_reports",
    "professionals",
    "professional_verifications",
    "appointments",
    "conversations",
    "messages",
    "tarot_readings",
    "numerology_profiles",
    "notifications",
    "audit_logs",
]


def upgrade() -> None:
    from app.core.database import Base
    import app.models  # noqa: F401

    bind = op.get_bind()
    existing = set(inspect(bind).get_table_names())
    for name in BASE_TABLES:
        if name not in existing and name in Base.metadata.tables:
            Base.metadata.tables[name].create(bind=bind, checkfirst=True)


def downgrade() -> None:
    bind = op.get_bind()
    existing = set(inspect(bind).get_table_names())
    for name in reversed(BASE_TABLES):
        if name in existing:
            op.drop_table(name)

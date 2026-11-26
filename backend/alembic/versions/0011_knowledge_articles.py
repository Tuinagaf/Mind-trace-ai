"""add knowledge_articles table

Revision ID: 0011_knowledge_articles
Revises: 0010_expert_consents_and_role
Create Date: 2026-11-26 10:19:00.000000
"""

from alembic import op
import sqlalchemy as sa


revision = "0011_knowledge_articles"
down_revision = "0010_expert_consents_and_role"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "knowledge_articles",
        sa.Column("id", sa.String(), nullable=False),
        sa.Column("slug", sa.String(length=160), nullable=False),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("summary", sa.Text(), nullable=False, server_default=""),
        sa.Column("body", sa.Text(), nullable=False, server_default="CHỜ CHỦ REPO DUYỆT NỘI DUNG"),
        sa.Column("published", sa.Boolean(), nullable=False, server_default=sa.text("0")),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_knowledge_articles_slug", "knowledge_articles", ["slug"], unique=True)


def downgrade() -> None:
    op.drop_index("ix_knowledge_articles_slug", table_name="knowledge_articles")
    op.drop_table("knowledge_articles")

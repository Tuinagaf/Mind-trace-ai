"""Create knowledge_articles table and add is_hidden to community_posts.

Revision ID: 0017_knowledge_and_moderation
Revises: 0016_expert_review_fields
Create Date: 2026-11-28
"""

from alembic import op
import sqlalchemy as sa


revision = "0017_knowledge_and_moderation"
down_revision = "0016_expert_review_fields"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if "knowledge_articles" not in existing_tables:
        op.create_table(
            "knowledge_articles",
            sa.Column("id", sa.String(length=36), primary_key=True, nullable=False),
            sa.Column("slug", sa.String(length=120), nullable=False),
            sa.Column("title", sa.String(length=255), nullable=False),
            sa.Column("body", sa.Text(), nullable=False),
            sa.Column("status", sa.String(length=20), nullable=False, server_default="draft"),
            sa.Column(
                "reviewed_by",
                sa.String(length=36),
                sa.ForeignKey("users.id", ondelete="SET NULL"),
                nullable=True,
            ),
            sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index("ix_knowledge_articles_slug", "knowledge_articles", ["slug"], unique=True)
    else:
        ka_cols = {c["name"] for c in inspector.get_columns("knowledge_articles")}
        if "body" not in ka_cols:
            op.add_column("knowledge_articles", sa.Column("body", sa.Text(), nullable=False, server_default=""))
        if "status" not in ka_cols:
            op.add_column("knowledge_articles", sa.Column("status", sa.String(length=20), nullable=False, server_default="draft"))
        if "reviewed_by" not in ka_cols:
            op.add_column(
                "knowledge_articles",
                sa.Column(
                    "reviewed_by",
                    sa.String(length=36),
                    sa.ForeignKey("users.id", ondelete="SET NULL"),
                    nullable=True,
                ),
            )
        if "published_at" not in ka_cols:
            op.add_column("knowledge_articles", sa.Column("published_at", sa.DateTime(timezone=True), nullable=True))

    post_cols = {c["name"] for c in inspector.get_columns("community_posts")}
    if "is_hidden" not in post_cols:
        op.add_column(
            "community_posts",
            sa.Column("is_hidden", sa.Boolean(), nullable=False, server_default=sa.false()),
        )

    report_cols = {c["name"] for c in inspector.get_columns("community_reports")}
    if "status" not in report_cols:
        op.add_column(
            "community_reports",
            sa.Column("status", sa.String(length=20), nullable=False, server_default="open"),
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    post_cols = {c["name"] for c in inspector.get_columns("community_posts")}
    if "is_hidden" in post_cols:
        with op.batch_alter_table("community_posts") as batch_op:
            batch_op.drop_column("is_hidden")

    if "knowledge_articles" in existing_tables:
        op.drop_index("ix_knowledge_articles_slug", table_name="knowledge_articles")
        op.drop_table("knowledge_articles")

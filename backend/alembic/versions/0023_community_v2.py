"""Community v2 schema: topic/image/reply_intent on posts, kind reactions, saves, nested comments.

Revision ID: 0023_community_v2
Revises: 0022_screening_session
Create Date: 2026-11-28
"""

from alembic import op
import sqlalchemy as sa


revision = "0023_community_v2"
down_revision = "0022_screening_session"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    # 1. community_posts: topic_code, reply_intent, image_path (title & updated_at already exist)
    post_cols = {c["name"] for c in inspector.get_columns("community_posts")}
    with op.batch_alter_table("community_posts") as batch_op:
        if "topic_code" not in post_cols:
            batch_op.add_column(sa.Column("topic_code", sa.String(length=32), nullable=True))
        if "reply_intent" not in post_cols:
            batch_op.add_column(sa.Column("reply_intent", sa.String(length=32), nullable=True))
        if "image_path" not in post_cols:
            batch_op.add_column(sa.Column("image_path", sa.String(length=255), nullable=True))
        if "updated_at" not in post_cols:
            batch_op.add_column(sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True))

    # 2. community_reactions: add kind column & UNIQUE(post_id, user_id, kind)
    react_cols = {c["name"] for c in inspector.get_columns("community_reactions")}
    react_uqs = {uq["name"] for uq in inspector.get_unique_constraints("community_reactions") if uq.get("name")}
    react_idxs = {ix["name"] for ix in inspector.get_indexes("community_reactions") if ix.get("name")}
    if "uq_community_reaction_post_user" in react_idxs and "uq_community_reaction_post_user" not in react_uqs:
        op.drop_index("uq_community_reaction_post_user", table_name="community_reactions")
    with op.batch_alter_table("community_reactions") as batch_op:
        if "kind" not in react_cols:
            batch_op.add_column(
                sa.Column("kind", sa.String(length=20), nullable=False, server_default="empathy")
            )
        if "uq_community_reaction_post_user" in react_uqs:
            batch_op.drop_constraint("uq_community_reaction_post_user", type_="unique")
        if "uq_community_reaction_post_user_kind" not in react_uqs:
            batch_op.create_unique_constraint(
                "uq_community_reaction_post_user_kind",
                ["post_id", "user_id", "kind"],
            )

    # 3. community_saves
    if "community_saves" not in existing_tables:
        op.create_table(
            "community_saves",
            sa.Column("id", sa.String(length=36), primary_key=True, nullable=False),
            sa.Column(
                "post_id",
                sa.String(length=36),
                sa.ForeignKey("community_posts.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column(
                "user_id",
                sa.String(length=36),
                sa.ForeignKey("users.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.UniqueConstraint("post_id", "user_id", name="uq_community_saves_post_user"),
        )
        op.create_index(
            "ix_community_saves_user_created",
            "community_saves",
            ["user_id", "created_at"],
            unique=False,
        )

    # 4. community_comments: parent_id (FK self CASCADE, nullable) and depth (int, 0-2)
    cmt_cols = {c["name"] for c in inspector.get_columns("community_comments")}
    cmt_fks = {fk["name"] for fk in inspector.get_foreign_keys("community_comments") if fk.get("name")}
    with op.batch_alter_table("community_comments") as batch_op:
        if "parent_id" not in cmt_cols:
            batch_op.add_column(sa.Column("parent_id", sa.String(length=36), nullable=True))
        if "fk_community_comments_parent_id" not in cmt_fks:
            batch_op.create_foreign_key(
                "fk_community_comments_parent_id",
                "community_comments",
                ["parent_id"],
                ["id"],
                ondelete="CASCADE",
            )
        if "depth" not in cmt_cols:
            batch_op.add_column(
                sa.Column("depth", sa.Integer(), nullable=False, server_default="0")
            )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if "community_comments" in existing_tables:
        cmt_cols = {c["name"] for c in inspector.get_columns("community_comments")}
        cmt_fks = {fk["name"] for fk in inspector.get_foreign_keys("community_comments") if fk.get("name")}
        with op.batch_alter_table("community_comments") as batch_op:
            if "fk_community_comments_parent_id" in cmt_fks:
                batch_op.drop_constraint("fk_community_comments_parent_id", type_="foreignkey")
            if "depth" in cmt_cols:
                batch_op.drop_column("depth")
            if "parent_id" in cmt_cols:
                batch_op.drop_column("parent_id")

    if "community_saves" in existing_tables:
        idx_names = {ix["name"] for ix in inspector.get_indexes("community_saves") if ix.get("name")}
        if "ix_community_saves_user_created" in idx_names:
            op.drop_index("ix_community_saves_user_created", table_name="community_saves")
        op.drop_table("community_saves")

    if "community_reactions" in existing_tables:
        op.execute(
            sa.text(
                "DELETE FROM community_reactions WHERE id NOT IN ("
                "SELECT MIN(id) FROM community_reactions GROUP BY post_id, user_id)"
            )
        )
        react_cols = {c["name"] for c in inspector.get_columns("community_reactions")}
        react_uqs = {uq["name"] for uq in inspector.get_unique_constraints("community_reactions") if uq.get("name")}
        react_idxs = {ix["name"] for ix in inspector.get_indexes("community_reactions") if ix.get("name")}
        with op.batch_alter_table("community_reactions") as batch_op:
            if "uq_community_reaction_post_user_kind" in react_uqs:
                batch_op.drop_constraint("uq_community_reaction_post_user_kind", type_="unique")
            if "kind" in react_cols:
                batch_op.drop_column("kind")
            if (
                "uq_community_reaction_post_user" not in react_uqs
                and "uq_community_reaction_post_user" not in react_idxs
            ):
                batch_op.create_unique_constraint(
                    "uq_community_reaction_post_user",
                    ["post_id", "user_id"],
                )

    if "community_posts" in existing_tables:
        post_cols = {c["name"] for c in inspector.get_columns("community_posts")}
        with op.batch_alter_table("community_posts") as batch_op:
            for col in ("image_path", "reply_intent", "topic_code"):
                if col in post_cols:
                    batch_op.drop_column(col)

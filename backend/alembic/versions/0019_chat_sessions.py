"""Create chat_sessions table and add nullable session_id FK on messages.

Revision ID: 0019_chat_sessions
Revises: 0018_expert_suspension
Create Date: 2026-11-28
"""

from alembic import op
import sqlalchemy as sa


revision = "0019_chat_sessions"
down_revision = "0018_expert_suspension"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if "chat_sessions" not in existing_tables:
        op.create_table(
            "chat_sessions",
            sa.Column("id", sa.String(length=36), primary_key=True, nullable=False),
            sa.Column(
                "user_id",
                sa.String(length=36),
                sa.ForeignKey("users.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("title", sa.String(length=60), nullable=False, server_default=""),
            sa.Column("mode", sa.String(length=20), nullable=False),
            sa.Column("status", sa.String(length=20), nullable=False, server_default="open"),
            sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True),
        )
        op.create_index(
            "ix_chat_sessions_user_mode_status",
            "chat_sessions",
            ["user_id", "mode", "status"],
            unique=False,
        )
        op.create_index(
            "uq_chat_sessions_one_open_per_user_mode",
            "chat_sessions",
            ["user_id", "mode"],
            unique=True,
            sqlite_where=sa.text("status = 'open'"),
            postgresql_where=sa.text("status = 'open'"),
        )

    msg_cols = {c["name"] for c in inspector.get_columns("messages")}
    msg_fks = {fk["name"] for fk in inspector.get_foreign_keys("messages") if fk.get("name")}
    msg_idxs = {ix["name"] for ix in inspector.get_indexes("messages") if ix.get("name")}
    with op.batch_alter_table("messages") as batch_op:
        if "session_id" not in msg_cols:
            batch_op.add_column(sa.Column("session_id", sa.String(length=36), nullable=True))
        if "fk_messages_session_id_chat_sessions" not in msg_fks:
            batch_op.create_foreign_key(
                "fk_messages_session_id_chat_sessions",
                "chat_sessions",
                ["session_id"],
                ["id"],
                ondelete="CASCADE",
            )
        if "ix_messages_session_id" not in msg_idxs:
            batch_op.create_index("ix_messages_session_id", ["session_id"], unique=False)


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if "messages" in existing_tables:
        msg_cols = {c["name"] for c in inspector.get_columns("messages")}
        fk_names = {fk["name"] for fk in inspector.get_foreign_keys("messages") if fk.get("name")}
        idx_names = {ix["name"] for ix in inspector.get_indexes("messages") if ix.get("name")}
        if "session_id" in msg_cols:
            with op.batch_alter_table("messages") as batch_op:
                if "ix_messages_session_id" in idx_names:
                    batch_op.drop_index("ix_messages_session_id")
                if "fk_messages_session_id_chat_sessions" in fk_names:
                    batch_op.drop_constraint("fk_messages_session_id_chat_sessions", type_="foreignkey")
                batch_op.drop_column("session_id")

    if "chat_sessions" in existing_tables:
        idx_names = {ix["name"] for ix in inspector.get_indexes("chat_sessions") if ix.get("name")}
        if "uq_chat_sessions_one_open_per_user_mode" in idx_names:
            op.drop_index("uq_chat_sessions_one_open_per_user_mode", table_name="chat_sessions")
        if "ix_chat_sessions_user_mode_status" in idx_names:
            op.drop_index("ix_chat_sessions_user_mode_status", table_name="chat_sessions")
        op.drop_table("chat_sessions")

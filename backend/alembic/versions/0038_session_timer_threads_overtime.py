"""Add PR 2 consultation_threads, message thread_id backfill, and appointment session timer/overtime columns.

Revision ID: 0038_session_timer_threads_overtime
Revises: 0037_booking_types_and_escrow
Create Date: 2026-12-13
"""

import uuid
from alembic import op
import sqlalchemy as sa


revision = "0038_session_timer_threads_overtime"
down_revision = "0037_booking_types_and_escrow"
branch_labels = None
depends_on = None


def _has_col(inspector, table_name: str, col_name: str) -> bool:
    if not inspector.has_table(table_name):
        return False
    return any(c["name"] == col_name for c in inspector.get_columns(table_name))


def _has_index(inspector, table_name: str, index_name: str) -> bool:
    if not inspector.has_table(table_name):
        return False
    return any(idx.get("name") == index_name for idx in inspector.get_indexes(table_name))


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    # 1. Extend `appointments` with PR 2 Session Timer & Overtime columns
    apt_cols = [
        ("session_started_at", sa.DateTime(timezone=True), True, None),
        ("session_ended_at", sa.DateTime(timezone=True), True, None),
        ("user_joined_session_at", sa.DateTime(timezone=True), True, None),
        ("expert_joined_session_at", sa.DateTime(timezone=True), True, None),
        ("overtime_seconds", sa.Integer(), False, "0"),
        ("last_heartbeat_at", sa.DateTime(timezone=True), True, None),
        ("overtime_status", sa.String(length=32), False, "NONE"),
        ("time_up_notified_at", sa.DateTime(timezone=True), True, None),
        ("start_notified_at", sa.DateTime(timezone=True), True, None),
    ]
    for name, col_type, nullable, default in apt_cols:
        if not _has_col(inspector, "appointments", name):
            op.add_column(
                "appointments",
                sa.Column(name, col_type, nullable=nullable, server_default=default),
            )

    # 2. Create `consultation_threads` (1 persistent thread per user_id + professional_id)
    if not inspector.has_table("consultation_threads"):
        op.create_table(
            "consultation_threads",
            sa.Column("id", sa.String(length=36), primary_key=True),
            sa.Column("user_id", sa.String(length=36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False),
            sa.Column("professional_id", sa.String(length=36), sa.ForeignKey("professionals.id", ondelete="CASCADE"), nullable=False),
            sa.Column("status", sa.String(length=32), nullable=False, server_default="ACTIVE"),
            sa.Column("active_appointment_id", sa.String(length=36), nullable=True),
            sa.Column("paused_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("paused_by_role", sa.String(length=24), nullable=True),
            sa.Column("auto_pause_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("last_message_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=True),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=True),
            sa.UniqueConstraint("user_id", "professional_id", name="uq_consultation_threads_user_pro"),
        )
        op.create_index(
            "ix_consultation_threads_status_autopause",
            "consultation_threads",
            ["status", "auto_pause_at"],
        )

    # 3. Extend `expert_appointment_messages` with `thread_id`
    if not _has_col(inspector, "expert_appointment_messages", "thread_id"):
        op.add_column(
            "expert_appointment_messages",
            sa.Column("thread_id", sa.String(length=36), nullable=True),
        )
    inspector = sa.inspect(bind)
    if not _has_index(inspector, "expert_appointment_messages", "ix_expert_apt_messages_thread_created"):
        op.create_index(
            "ix_expert_apt_messages_thread_created",
            "expert_appointment_messages",
            ["thread_id", "created_at"],
        )

    # 4. Data backfill: group existing appointments by (user_id, professional_id) -> threads & assign message.thread_id
    rows = bind.execute(
        sa.text(
            "SELECT id, user_id, professional_id, status, created_at "
            "FROM appointments ORDER BY created_at DESC"
        )
    ).fetchall()

    pair_to_thread: dict[tuple[str, str], str] = {}
    existing_threads = bind.execute(
        sa.text("SELECT id, user_id, professional_id FROM consultation_threads")
    ).fetchall()
    for tid, uid, pid in existing_threads:
        pair_to_thread[(uid, pid)] = tid

    apt_to_thread: dict[str, str] = {}
    for apt_id, uid, pid, apt_status, created_at in rows:
        pair = (uid, pid)
        if pair not in pair_to_thread:
            tid = str(uuid.uuid4())
            pair_to_thread[pair] = tid
            t_status = "ACTIVE" if apt_status in ("requested", "pending", "accepted", "confirmed", "in_progress") else "PAUSED_BETWEEN_SESSIONS"
            bind.execute(
                sa.text(
                    "INSERT INTO consultation_threads "
                    "(id, user_id, professional_id, status, active_appointment_id, created_at, updated_at) "
                    "VALUES (:id, :uid, :pid, :status, :apt_id, :created_at, :created_at)"
                ),
                {
                    "id": tid,
                    "uid": uid,
                    "pid": pid,
                    "status": t_status,
                    "apt_id": apt_id,
                    "created_at": created_at,
                },
            )
        apt_to_thread[apt_id] = pair_to_thread[pair]

    for apt_id, tid in apt_to_thread.items():
        bind.execute(
            sa.text(
                "UPDATE expert_appointment_messages SET thread_id = :tid "
                "WHERE appointment_id = :apt_id AND thread_id IS NULL"
            ),
            {"tid": tid, "apt_id": apt_id},
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    if _has_index(inspector, "expert_appointment_messages", "ix_expert_apt_messages_thread_created"):
        op.drop_index("ix_expert_apt_messages_thread_created", table_name="expert_appointment_messages")
    if _has_col(inspector, "expert_appointment_messages", "thread_id"):
        op.drop_column("expert_appointment_messages", "thread_id")

    if inspector.has_table("consultation_threads"):
        op.drop_table("consultation_threads")

    for col in (
        "start_notified_at",
        "time_up_notified_at",
        "overtime_status",
        "last_heartbeat_at",
        "overtime_seconds",
        "expert_joined_session_at",
        "user_joined_session_at",
        "session_ended_at",
        "session_started_at",
    ):
        if _has_col(inspector, "appointments", col):
            op.drop_column("appointments", col)

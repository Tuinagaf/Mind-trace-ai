"""Expert 30-min slots, appointment booking fields, and encrypted appointment messages.

Revision ID: 0024_expert_slots
Revises: 0023_community_v2
Create Date: 2026-11-28
"""

from alembic import op
import sqlalchemy as sa


revision = "0024_expert_slots"
down_revision = "0023_community_v2"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    # 1. expert_slots
    if "expert_slots" not in existing_tables:
        op.create_table(
            "expert_slots",
            sa.Column("id", sa.String(length=36), primary_key=True, nullable=False),
            sa.Column(
                "professional_id",
                sa.String(length=36),
                sa.ForeignKey("professionals.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("duration_minutes", sa.Integer(), nullable=False, server_default="30"),
            sa.Column("status", sa.String(length=20), nullable=False, server_default="open"),
            sa.Column(
                "appointment_id",
                sa.String(length=36),
                sa.ForeignKey("appointments.id", ondelete="SET NULL", name="fk_expert_slots_appointment_id"),
                nullable=True,
            ),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.UniqueConstraint("professional_id", "starts_at", name="uq_expert_slots_pro_starts_at"),
        )
        op.create_index(
            "ix_expert_slots_pro_starts_at",
            "expert_slots",
            ["professional_id", "starts_at"],
            unique=False,
        )

    # 2. appointments: add slot_id, price_total, location_text, decline_reason, proposed_alt_time, agreed_share, confirmed_at
    apt_cols = {c["name"] for c in inspector.get_columns("appointments")}
    apt_fks = {fk["name"] for fk in inspector.get_foreign_keys("appointments") if fk.get("name")}
    with op.batch_alter_table("appointments") as batch_op:
        if "slot_id" not in apt_cols:
            batch_op.add_column(sa.Column("slot_id", sa.String(length=36), nullable=True))
        if "fk_appointments_slot_id" not in apt_fks:
            batch_op.create_foreign_key(
                "fk_appointments_slot_id",
                "expert_slots",
                ["slot_id"],
                ["id"],
                ondelete="SET NULL",
            )
        if "price_total" not in apt_cols:
            batch_op.add_column(sa.Column("price_total", sa.String(length=50), nullable=True))
        if "location_text" not in apt_cols:
            batch_op.add_column(sa.Column("location_text", sa.String(length=255), nullable=True))
        if "decline_reason" not in apt_cols:
            batch_op.add_column(sa.Column("decline_reason", sa.Text(), nullable=True))
        if "proposed_alt_time" not in apt_cols:
            batch_op.add_column(sa.Column("proposed_alt_time", sa.DateTime(timezone=True), nullable=True))
        if "agreed_share" not in apt_cols:
            batch_op.add_column(
                sa.Column("agreed_share", sa.Boolean(), nullable=False, server_default=sa.false())
            )
        if "confirmed_at" not in apt_cols:
            batch_op.add_column(sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True))

    # 3. expert_appointment_messages
    if "expert_appointment_messages" not in existing_tables:
        op.create_table(
            "expert_appointment_messages",
            sa.Column("id", sa.String(length=36), primary_key=True, nullable=False),
            sa.Column(
                "appointment_id",
                sa.String(length=36),
                sa.ForeignKey("appointments.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("sender_role", sa.String(length=20), nullable=False),
            sa.Column("content", sa.Text(), nullable=False),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        )
        op.create_index(
            "ix_expert_apt_messages_apt_created",
            "expert_appointment_messages",
            ["appointment_id", "created_at"],
            unique=False,
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if "expert_appointment_messages" in existing_tables:
        idx_names = {ix["name"] for ix in inspector.get_indexes("expert_appointment_messages") if ix.get("name")}
        if "ix_expert_apt_messages_apt_created" in idx_names:
            op.drop_index("ix_expert_apt_messages_apt_created", table_name="expert_appointment_messages")
        op.drop_table("expert_appointment_messages")

    if "appointments" in existing_tables:
        apt_cols = {c["name"] for c in inspector.get_columns("appointments")}
        apt_fks = {fk["name"] for fk in inspector.get_foreign_keys("appointments") if fk.get("name")}
        with op.batch_alter_table("appointments") as batch_op:
            if "fk_appointments_slot_id" in apt_fks:
                batch_op.drop_constraint("fk_appointments_slot_id", type_="foreignkey")
            for col in (
                "confirmed_at",
                "agreed_share",
                "proposed_alt_time",
                "decline_reason",
                "location_text",
                "price_total",
                "slot_id",
            ):
                if col in apt_cols:
                    batch_op.drop_column(col)

    if "expert_slots" in existing_tables:
        idx_names = {ix["name"] for ix in inspector.get_indexes("expert_slots") if ix.get("name")}
        if "ix_expert_slots_pro_starts_at" in idx_names:
            op.drop_index("ix_expert_slots_pro_starts_at", table_name="expert_slots")
        op.drop_table("expert_slots")

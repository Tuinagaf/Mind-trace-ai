"""Create expert_appointment_notes table for shareable summaries and encrypted private notes.

Revision ID: 0026_expert_appointment_notes
Revises: 0025_expert_apply_extended
Create Date: 2026-11-29
"""

from alembic import op
import sqlalchemy as sa


revision = "0026_expert_appointment_notes"
down_revision = "0025_expert_apply_extended"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if "expert_appointment_notes" not in existing_tables:
        op.create_table(
            "expert_appointment_notes",
            sa.Column("id", sa.String(length=36), primary_key=True, nullable=False),
            sa.Column(
                "appointment_id",
                sa.String(length=36),
                sa.ForeignKey("appointments.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column(
                "professional_id",
                sa.String(length=36),
                sa.ForeignKey("professionals.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("summary_shareable", sa.Text(), nullable=True),
            sa.Column("private_notes", sa.Text(), nullable=True),
            sa.Column("follow_up_plan", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
            sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
            sa.UniqueConstraint("appointment_id", name="uq_expert_apt_notes_appointment_id"),
        )
        op.create_index(
            "ix_expert_apt_notes_pro_created",
            "expert_appointment_notes",
            ["professional_id", "created_at"],
            unique=False,
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if "expert_appointment_notes" in existing_tables:
        idx_names = {ix["name"] for ix in inspector.get_indexes("expert_appointment_notes") if ix.get("name")}
        if "ix_expert_apt_notes_pro_created" in idx_names:
            op.drop_index("ix_expert_apt_notes_pro_created", table_name="expert_appointment_notes")
        op.drop_table("expert_appointment_notes")

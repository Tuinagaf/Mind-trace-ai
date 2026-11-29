"""Extended expert application fields on professionals and professional_verifications.

Revision ID: 0025_expert_apply_extended
Revises: 0024_expert_slots
Create Date: 2026-11-29
"""

from alembic import op
import sqlalchemy as sa


revision = "0025_expert_apply_extended"
down_revision = "0024_expert_slots"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    # 1. professionals: add specialization_text, education, workplace, introduction
    pro_cols = {c["name"] for c in inspector.get_columns("professionals")}
    with op.batch_alter_table("professionals") as batch_op:
        if "specialization_text" not in pro_cols:
            batch_op.add_column(sa.Column("specialization_text", sa.String(length=255), nullable=True))
        if "education" not in pro_cols:
            batch_op.add_column(sa.Column("education", sa.String(length=255), nullable=True))
        if "workplace" not in pro_cols:
            batch_op.add_column(sa.Column("workplace", sa.String(length=255), nullable=True))
        if "introduction" not in pro_cols:
            batch_op.add_column(sa.Column("introduction", sa.Text(), nullable=True))

    # 2. professional_verifications: add evidence_path, evidence_mime, submitted_at, cancelled_at
    #    and allow multiple historical rows per professional_id (for cancelled/rejected -> reapply)
    ver_cols = {c["name"] for c in inspector.get_columns("professional_verifications")}
    ver_uqs = inspector.get_unique_constraints("professional_verifications")
    ver_idxs = inspector.get_indexes("professional_verifications")

    uq_names_to_drop = [
        uq["name"]
        for uq in ver_uqs
        if uq.get("name") and uq.get("column_names") == ["professional_id"]
    ]
    has_unnamed_pro_uq = any(
        uq.get("name") is None and uq.get("column_names") == ["professional_id"]
        for uq in ver_uqs
    )
    uq_idx_names_to_drop = [
        ix["name"]
        for ix in ver_idxs
        if ix.get("name")
        and ix.get("unique")
        and ix.get("column_names") == ["professional_id"]
        and ix["name"] not in uq_names_to_drop
    ]
    for ix_name in uq_idx_names_to_drop:
        op.drop_index(ix_name, table_name="professional_verifications")

    naming_conv = {"uq": "uq_%(table_name)s_%(column_0_name)s"} if has_unnamed_pro_uq else None
    batch_kwargs = {"recreate": "always", "naming_convention": naming_conv} if has_unnamed_pro_uq else {}
    with op.batch_alter_table("professional_verifications", **batch_kwargs) as batch_op:
        for uq_name in uq_names_to_drop:
            batch_op.drop_constraint(uq_name, type_="unique")
        if has_unnamed_pro_uq:
            batch_op.drop_constraint("uq_professional_verifications_professional_id", type_="unique")
        if "evidence_path" not in ver_cols:
            batch_op.add_column(sa.Column("evidence_path", sa.String(length=255), nullable=True))
        if "evidence_mime" not in ver_cols:
            batch_op.add_column(sa.Column("evidence_mime", sa.String(length=20), nullable=True))
        if "submitted_at" not in ver_cols:
            batch_op.add_column(sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=True))
        if "cancelled_at" not in ver_cols:
            batch_op.add_column(sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True))

    # Refresh indexes before creating non-unique index
    refreshed_idxs = {ix["name"] for ix in sa.inspect(bind).get_indexes("professional_verifications") if ix.get("name")}
    if "ix_prof_verifications_pro_created" not in refreshed_idxs:
        op.create_index(
            "ix_prof_verifications_pro_created",
            "professional_verifications",
            ["professional_id", "created_at"],
            unique=False,
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    existing_tables = set(inspector.get_table_names())

    if "professional_verifications" in existing_tables:
        # Deduplicate keeping one row per professional_id before restoring unique constraint
        op.execute(
            sa.text(
                "DELETE FROM professional_verifications WHERE id NOT IN ("
                "SELECT MAX(id) FROM professional_verifications GROUP BY professional_id)"
            )
        )
        ver_idxs = {ix["name"] for ix in inspector.get_indexes("professional_verifications") if ix.get("name")}
        if "ix_prof_verifications_pro_created" in ver_idxs:
            op.drop_index("ix_prof_verifications_pro_created", table_name="professional_verifications")

        ver_cols = {c["name"] for c in inspector.get_columns("professional_verifications")}
        ver_uqs = {uq["name"] for uq in inspector.get_unique_constraints("professional_verifications") if uq.get("name")}
        with op.batch_alter_table("professional_verifications") as batch_op:
            for col in ("cancelled_at", "submitted_at", "evidence_mime", "evidence_path"):
                if col in ver_cols:
                    batch_op.drop_column(col)
            if "uq_professional_verifications_pro_id" not in ver_uqs:
                batch_op.create_unique_constraint(
                    "uq_professional_verifications_pro_id",
                    ["professional_id"],
                )

    if "professionals" in existing_tables:
        pro_cols = {c["name"] for c in inspector.get_columns("professionals")}
        with op.batch_alter_table("professionals") as batch_op:
            for col in ("introduction", "workplace", "education", "specialization_text"):
                if col in pro_cols:
                    batch_op.drop_column(col)

"""Phase 1 (0002): Loại bỏ DI dạng rõ (users.email, user_profiles.full_name), chỉ giữ identity_vault và email_blind_index.

Revision ID: 0002_phase1_blind_index
Revises: 0001_phase1_privacy
Create Date: 2026-11-20
"""

from typing import Sequence, Union
import uuid

from alembic import op
import sqlalchemy as sa

from app.core.encryption import compute_blind_index, decrypt_field, encrypt_field

revision: str = "0002_phase1_blind_index"
down_revision: Union[str, None] = "0001_phase1_privacy"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    user_cols = {c["name"] for c in insp.get_columns("users")}
    user_indexes = {i["name"] for i in insp.get_indexes("users")}
    profile_cols = {c["name"] for c in insp.get_columns("user_profiles")}

    # 1. Thêm cột email_blind_index nếu chưa có
    if "email_blind_index" not in user_cols:
        with op.batch_alter_table("users") as batch_op:
            batch_op.add_column(sa.Column("email_blind_index", sa.String(64), nullable=True))

    # 2. Di trú toàn bộ email & full_name hiện có sang identity_vault (mã hóa) + email_blind_index
    if "email" in user_cols:
        rows = bind.execute(sa.text("SELECT id, email FROM users")).fetchall()
        for uid, email in rows:
            if email:
                b_idx = compute_blind_index(email)
                bind.execute(
                    sa.text("UPDATE users SET email_blind_index = :b WHERE id = :id"),
                    {"b": b_idx, "id": uid},
                )
            full_name = None
            if "full_name" in profile_cols:
                prof = bind.execute(
                    sa.text("SELECT full_name FROM user_profiles WHERE user_id = :id"),
                    {"id": uid},
                ).fetchone()
                if prof:
                    full_name = prof[0]

            existing_vault = bind.execute(
                sa.text("SELECT id FROM identity_vault WHERE user_id = :id"),
                {"id": uid},
            ).fetchone()
            enc_email = encrypt_field(email.strip().lower()) if email else None
            enc_name = encrypt_field(full_name) if full_name else None
            if existing_vault:
                bind.execute(
                    sa.text(
                        "UPDATE identity_vault SET email_encrypted = COALESCE(email_encrypted, :e), "
                        "full_name_encrypted = COALESCE(full_name_encrypted, :n) WHERE user_id = :id"
                    ),
                    {"e": enc_email, "n": enc_name, "id": uid},
                )
            else:
                bind.execute(
                    sa.text(
                        "INSERT INTO identity_vault (id, user_id, full_name_encrypted, email_encrypted, key_version) "
                        "VALUES (:vid, :uid, :n, :e, 'v1')"
                    ),
                    {"vid": str(uuid.uuid4()), "uid": uid, "n": enc_name, "e": enc_email},
                )

    # 3. Đánh unique index cho email_blind_index và xóa cột users.email
    if "ix_users_email_blind_index" not in user_indexes:
        op.create_index("ix_users_email_blind_index", "users", ["email_blind_index"], unique=True)

    if "ix_users_email" in user_indexes:
        op.drop_index("ix_users_email", table_name="users")

    if "email" in user_cols:
        with op.batch_alter_table("users") as batch_op:
            batch_op.drop_column("email")

    # 4. Xóa các cột DI dạng rõ trên user_profiles
    cols_to_drop = [c for c in ("full_name", "date_of_birth", "emergency_contact") if c in profile_cols]
    if cols_to_drop:
        with op.batch_alter_table("user_profiles") as batch_op:
            for c in cols_to_drop:
                batch_op.drop_column(c)


def downgrade() -> None:
    """Khôi phục users.email và user_profiles.full_name bằng cách giải mã từ identity_vault.

    Yêu cầu FIELD_ENCRYPTION_KEY hợp lệ (xem docs/DOWNGRADE.md).
    """
    bind = op.get_bind()
    insp = sa.inspect(bind)
    user_cols = {c["name"] for c in insp.get_columns("users")}
    user_indexes = {i["name"] for i in insp.get_indexes("users")}
    profile_cols = {c["name"] for c in insp.get_columns("user_profiles")}

    if "email" not in user_cols:
        with op.batch_alter_table("users") as batch_op:
            batch_op.add_column(sa.Column("email", sa.String(255), nullable=True))

    if "full_name" not in profile_cols:
        with op.batch_alter_table("user_profiles") as batch_op:
            batch_op.add_column(sa.Column("full_name", sa.String(255), nullable=True))

    vault_rows = bind.execute(
        sa.text("SELECT user_id, email_encrypted, full_name_encrypted FROM identity_vault")
    ).fetchall()
    for uid, enc_email, enc_name in vault_rows:
        plain_email = decrypt_field(enc_email) if enc_email else f"restored_{uid}@example.com"
        plain_name = decrypt_field(enc_name) if enc_name else "Restored User"
        bind.execute(
            sa.text("UPDATE users SET email = :e WHERE id = :id"),
            {"e": plain_email, "id": uid},
        )
        bind.execute(
            sa.text("UPDATE user_profiles SET full_name = :n WHERE user_id = :id"),
            {"n": plain_name, "id": uid},
        )

    if "ix_users_email_blind_index" in user_indexes:
        op.drop_index("ix_users_email_blind_index", table_name="users")

    if "email_blind_index" in user_cols:
        with op.batch_alter_table("users") as batch_op:
            batch_op.drop_column("email_blind_index")

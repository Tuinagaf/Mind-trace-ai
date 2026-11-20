"""Phase 1 (0002): Loại bỏ DI dạng rõ (users.email, user_profiles.full_name), chỉ giữ identity_vault và email_blind_index.

Revision ID: 0002_phase1_blind_index
Revises: 0001_phase1_privacy
Create Date: 2026-11-20
"""

from typing import Sequence, Union
import os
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
            dob = None
            emergency_phone = None
            if any(c in profile_cols for c in ("full_name", "date_of_birth", "emergency_contact")):
                prof = bind.execute(
                    sa.text(
                        "SELECT "
                        + ("full_name" if "full_name" in profile_cols else "NULL")
                        + ", "
                        + ("date_of_birth" if "date_of_birth" in profile_cols else "NULL")
                        + ", "
                        + ("emergency_contact" if "emergency_contact" in profile_cols else "NULL")
                        + " FROM user_profiles WHERE user_id = :id"
                    ),
                    {"id": uid},
                ).fetchone()
                if prof:
                    full_name, dob, emergency_phone = prof[0], prof[1], prof[2]

            existing_vault = bind.execute(
                sa.text("SELECT id FROM identity_vault WHERE user_id = :id"),
                {"id": uid},
            ).fetchone()
            enc_email = encrypt_field(email.strip().lower()) if email else None
            enc_name = encrypt_field(full_name) if full_name else None
            enc_dob = encrypt_field(dob) if dob else None
            enc_phone = encrypt_field(emergency_phone) if emergency_phone else None
            if existing_vault:
                bind.execute(
                    sa.text(
                        "UPDATE identity_vault SET email_encrypted = COALESCE(email_encrypted, :e), "
                        "full_name_encrypted = COALESCE(full_name_encrypted, :n), "
                        "date_of_birth_encrypted = COALESCE(date_of_birth_encrypted, :d), "
                        "phone_encrypted = COALESCE(phone_encrypted, :p) WHERE user_id = :id"
                    ),
                    {"e": enc_email, "n": enc_name, "d": enc_dob, "p": enc_phone, "id": uid},
                )
            else:
                bind.execute(
                    sa.text(
                        "INSERT INTO identity_vault "
                        "(id, user_id, full_name_encrypted, email_encrypted, date_of_birth_encrypted, phone_encrypted, key_version) "
                        "VALUES (:vid, :uid, :n, :e, :d, :p, 'v1')"
                    ),
                    {"vid": str(uuid.uuid4()), "uid": uid, "n": enc_name, "e": enc_email, "d": enc_dob, "p": enc_phone},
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

    Chặn trên production trừ khi có ALLOW_DI_PLAINTEXT_DOWNGRADE=true (xem docs/DOWNGRADE.md).
    """
    env = os.getenv("ENV", "development").strip().lower()
    allow_prod = os.getenv("ALLOW_DI_PLAINTEXT_DOWNGRADE", "").strip().lower() == "true"
    if env == "production" and not allow_prod:
        raise RuntimeError(
            "BỊ CHẶN: Không cho phép downgrade 0002 trên ENV=production vì sẽ đưa DI dạng rõ trở lại database. "
            "Nếu xử lý sự cố khẩn cấp, hãy xem docs/DOWNGRADE.md và đặt ALLOW_DI_PLAINTEXT_DOWNGRADE=true."
        )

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
    if "date_of_birth" not in profile_cols:
        with op.batch_alter_table("user_profiles") as batch_op:
            batch_op.add_column(sa.Column("date_of_birth", sa.String(20), nullable=True))
    if "emergency_contact" not in profile_cols:
        with op.batch_alter_table("user_profiles") as batch_op:
            batch_op.add_column(sa.Column("emergency_contact", sa.String(100), nullable=True))

    vault_rows = bind.execute(
        sa.text(
            "SELECT user_id, email_encrypted, full_name_encrypted, date_of_birth_encrypted, phone_encrypted "
            "FROM identity_vault"
        )
    ).fetchall()
    for uid, enc_email, enc_name, enc_dob, enc_phone in vault_rows:
        plain_email = decrypt_field(enc_email) if enc_email else f"restored_{uid}@example.com"
        plain_name = decrypt_field(enc_name) if enc_name else "Restored User"
        plain_dob = decrypt_field(enc_dob) if enc_dob else None
        plain_phone = decrypt_field(enc_phone) if enc_phone else None
        bind.execute(
            sa.text("UPDATE users SET email = :e WHERE id = :id"),
            {"e": plain_email, "id": uid},
        )
        bind.execute(
            sa.text(
                "UPDATE user_profiles SET full_name = :n, date_of_birth = :d, emergency_contact = :p WHERE user_id = :id"
            ),
            {"n": plain_name, "d": plain_dob, "p": plain_phone, "id": uid},
        )

    if "ix_users_email_blind_index" in user_indexes:
        op.drop_index("ix_users_email_blind_index", table_name="users")

    if "email_blind_index" in user_cols:
        with op.batch_alter_table("users") as batch_op:
            batch_op.drop_column("email_blind_index")

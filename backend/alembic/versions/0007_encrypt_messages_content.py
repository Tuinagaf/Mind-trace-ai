"""Phase 1B-vi (0007): Mã hóa trường messages.content và journal_entries.content.

Revision ID: 0007_encrypt_messages_content
Revises: 0006_idempotency_keys
Create Date: 2026-11-20
"""

import os
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

from app.core.config import settings
from app.core.encryption import ENC_PREFIX, decrypt_field, encrypt_field

revision: str = "0007_encrypt_messages_content"
down_revision: Union[str, None] = "0006_idempotency_keys"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

TARGET_TABLES = ("messages", "journal_entries")


def _encrypt_table_content(bind, table_name: str) -> tuple[int, int]:
    rows = bind.execute(sa.text(f"SELECT id, content FROM {table_name}")).fetchall()
    encrypted_count = 0
    skipped_count = 0
    for row_id, content in rows:
        if content is None:
            skipped_count += 1
            continue
        if isinstance(content, str) and content.startswith(ENC_PREFIX):
            try:
                decrypt_field(content)
            except Exception as exc:
                raise RuntimeError("dòng ENC_FAIL, khóa không khớp") from exc
            skipped_count += 1
        else:
            cipher = encrypt_field(content)
            bind.execute(
                sa.text(f"UPDATE {table_name} SET content = :cipher WHERE id = :id"),
                {"cipher": cipher, "id": row_id},
            )
            encrypted_count += 1
    return encrypted_count, skipped_count


def _decrypt_table_content(bind, table_name: str) -> tuple[int, int]:
    rows = bind.execute(sa.text(f"SELECT id, content FROM {table_name}")).fetchall()
    decrypted_count = 0
    skipped_count = 0
    for row_id, content in rows:
        if isinstance(content, str) and content.startswith(ENC_PREFIX):
            try:
                plain = decrypt_field(content)
            except Exception as exc:
                raise RuntimeError("dòng ENC_FAIL, khóa không khớp") from exc
            bind.execute(
                sa.text(f"UPDATE {table_name} SET content = :plain WHERE id = :id"),
                {"plain": plain, "id": row_id},
            )
            decrypted_count += 1
        else:
            skipped_count += 1
    return decrypted_count, skipped_count


def upgrade() -> None:
    bind = op.get_bind()
    insp = sa.inspect(bind)
    existing_tables = set(insp.get_table_names())
    for tbl in TARGET_TABLES:
        if tbl not in existing_tables:
            continue
        enc_cnt, skip_cnt = _encrypt_table_content(bind, tbl)
        print(f"[0007 upgrade] {tbl}: encrypted={enc_cnt}, skipped={skip_cnt}")


def downgrade() -> None:
    env = os.getenv("ENV", settings.ENV).strip().lower()
    allow_downgrade = os.getenv("ALLOW_PLAINTEXT_MESSAGES_DOWNGRADE", "").strip().lower() == "true"
    if env == "production" and not allow_downgrade:
        raise RuntimeError(
            "Từ chối hạ phiên bản 0007 trên môi trường production vì sẽ giải mã messages.content "
            "và journal_entries.content về dạng rõ. Đặt ALLOW_PLAINTEXT_MESSAGES_DOWNGRADE=true nếu bắt buộc."
        )

    bind = op.get_bind()
    insp = sa.inspect(bind)
    existing_tables = set(insp.get_table_names())
    for tbl in TARGET_TABLES:
        if tbl not in existing_tables:
            continue
        dec_cnt, skip_cnt = _decrypt_table_content(bind, tbl)
        print(f"[0007 downgrade] {tbl}: decrypted={dec_cnt}, skipped={skip_cnt}")

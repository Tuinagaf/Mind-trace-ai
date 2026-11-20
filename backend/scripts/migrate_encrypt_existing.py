"""Script mã hóa dữ liệu cũ trên bản sao DB (Phase 1).

Thực hiện:
1. Mã hóa `journal_entries.content` chưa có tiền tố `enc:v1:`.
2. Điền `users.email_blind_index` cho mọi tài khoản chưa có blind index.
3. Tạo bản ghi `identity_vault` đã mã hóa từ `users` + `user_profiles` nếu chưa có.

Mặc định từ chối chạy trực tiếp lên `mind_trace.db` gốc để bảo vệ dữ liệu gốc.
"""

import argparse
import sys
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.core.encryption import ENC_PREFIX, compute_blind_index, encrypt_field  # noqa: E402
from app.models import JournalEntry, User  # noqa: E402
from app.repositories.identity_vault_repository import IdentityVaultRepository  # noqa: E402


def migrate_encrypt_existing(target_db_path: Path) -> None:
    if target_db_path.name == "mind_trace.db":
        raise ValueError("Từ chối chạy trực tiếp lên mind_trace.db gốc. Hãy chạy trên bản sao.")
    if not target_db_path.exists():
        raise FileNotFoundError(f"Không tìm thấy database: {target_db_path}")

    engine = create_engine(
        f"sqlite:///{target_db_path}",
        connect_args={"check_same_thread": False},
        echo=False,
    )
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    db = SessionLocal()

    try:
        # 1. Mã hóa nhật ký cũ
        journals = db.query(JournalEntry).all()
        encrypted_journals = 0
        for entry in journals:
            if entry.content and not entry.content.startswith(ENC_PREFIX):
                entry.content = encrypt_field(entry.content)
                encrypted_journals += 1

        # 2. Cập nhật email_blind_index & identity_vault cho users
        users = db.query(User).all()
        updated_blind = 0
        vaulted_users = 0
        for u in users:
            if not u.email_blind_index and u.email:
                u.email_blind_index = compute_blind_index(u.email)
                updated_blind += 1
            if not u.identity_vault:
                full_name = u.profile.full_name if u.profile else None
                IdentityVaultRepository.upsert_identity(
                    db=db,
                    user_id=u.id,
                    full_name=full_name,
                    email=u.email,
                )
                vaulted_users += 1

        db.commit()
        print(
            f"Completed migrate_encrypt_existing on {target_db_path.name}: "
            f"encrypted_journals={encrypted_journals}, updated_blind_index={updated_blind}, vaulted_users={vaulted_users}"
        )
    finally:
        db.close()
        engine.dispose()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Encrypt existing plaintext records in a DB copy.")
    parser.add_argument(
        "--db",
        type=Path,
        default=BACKEND_DIR / "mind_trace_phase1_test.db",
        help="Đường dẫn bản sao database (mặc định: backend/mind_trace_phase1_test.db)",
    )
    args = parser.parse_args()
    migrate_encrypt_existing(args.db)

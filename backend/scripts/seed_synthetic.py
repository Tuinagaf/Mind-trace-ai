"""Script sinh dữ liệu tổng hợp (synthetic) cho mục đích đo hiệu năng Phase 0.

Chỉ chạy trên bản sao database, tuyệt đối không ghi đè mind_trace.db gốc.
Không sử dụng tên, email hay số điện thoại thật.
"""

import argparse
import json
import os
import shutil
import sys
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

# Thêm thư mục backend vào PYTHONPATH khi chạy trực tiếp
BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))

from app.core.encryption import compute_blind_index, encrypt_field  # noqa: E402
from app.core.security import get_password_hash  # noqa: E402
from app.models import (  # noqa: E402
    Base,
    CommunityPost,
    EmotionCheckin,
    IdentityVault,
    JournalEntry,
    User,
    UserProfile,
    UserRoleEnum,
)


def seed_synthetic_data(target_db_path: Path, source_db_path: Path | None = None) -> None:
    if target_db_path.name == "mind_trace.db":
        raise ValueError("Từ chối ghi đè mind_trace.db gốc. Hãy chỉ định đường dẫn bản sao.")

    if source_db_path and source_db_path.exists():
        shutil.copy2(source_db_path, target_db_path)

    engine = create_engine(
        f"sqlite:///{target_db_path}",
        connect_args={"check_same_thread": False},
        echo=False,
    )
    Base.metadata.create_all(bind=engine)
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    db = SessionLocal()

    try:
        now = datetime.now(timezone.utc).replace(tzinfo=None)
        shared_hash = get_password_hash("SyntheticPass@2026")

        users = []
        profiles = []
        vaults = []
        user_ids = []

        for i in range(1, 501):
            uid = str(uuid.uuid4())
            user_ids.append(uid)
            created_at = now - timedelta(days=(i % 90))
            syn_email = f"syn_user_{i:04d}@example.com"
            users.append(
                User(
                    id=uid,
                    email_blind_index=compute_blind_index(syn_email),
                    hashed_password=shared_hash,
                    role=UserRoleEnum.USER.value,
                    is_active=True,
                    is_verified=True,
                    created_at=created_at,
                    updated_at=created_at,
                )
            )
            profiles.append(
                UserProfile(
                    id=str(uuid.uuid4()),
                    user_id=uid,
                    bio="Ho so du lieu tong hop phuc vu kiem thu hieu nang.",
                    created_at=created_at,
                    updated_at=created_at,
                )
            )
            vaults.append(
                IdentityVault(
                    id=str(uuid.uuid4()),
                    user_id=uid,
                    full_name_encrypted=encrypt_field(f"Thanh Vien Tong Hop {i:04d}"),
                    email_encrypted=encrypt_field(syn_email),
                    key_version="v1",
                    created_at=created_at,
                    updated_at=created_at,
                )
            )

        db.bulk_save_objects(users)
        db.bulk_save_objects(profiles)
        db.bulk_save_objects(vaults)
        db.commit()

        mood_labels = ["Binh yen", "Thu thai", "Binh thuong", "Hoi lo au", "Met moi"]
        checkins = []
        for idx in range(10000):
            uid = user_ids[idx % 500]
            created_at = now - timedelta(hours=idx % (60 * 24))
            checkins.append(
                EmotionCheckin(
                    id=str(uuid.uuid4()),
                    user_id=uid,
                    mood_score=(idx % 5) + 1,
                    mood_label=mood_labels[idx % len(mood_labels)],
                    energy_level=((idx + 2) % 5) + 1,
                    note=f"Ghi chu check-in tong hop #{idx + 1}",
                    tags_json=json.dumps(["tong-hop", "check-in"]),
                    created_at=created_at,
                )
            )
        db.bulk_save_objects(checkins)
        db.commit()

        journals = []
        for idx in range(5000):
            uid = user_ids[idx % 500]
            created_at = now - timedelta(hours=(idx * 2) % (90 * 24))
            journals.append(
                JournalEntry(
                    id=str(uuid.uuid4()),
                    user_id=uid,
                    title=f"Nhat ky tong hop #{idx + 1}",
                    content=f"Noi dung nhat ky tong hop thu {idx + 1} phuc vu do hieu nang truy van.",
                    mood_score=(idx % 5) + 1,
                    mood_tag=mood_labels[idx % len(mood_labels)],
                    tags_json=json.dumps(["tong-hop", "nhat-ky"]),
                    is_private=True,
                    created_at=created_at,
                    updated_at=created_at,
                )
            )
        db.bulk_save_objects(journals)
        db.commit()

        posts = []
        for idx in range(2000):
            uid = user_ids[idx % 500]
            created_at = now - timedelta(minutes=idx * 15)
            posts.append(
                CommunityPost(
                    id=str(uuid.uuid4()),
                    author_id=uid,
                    title=f"Chia se tong hop #{idx + 1}",
                    content=f"Bai viet cong dong tong hop thu {idx + 1} de kiem thu toc do tai feed.",
                    tags_json=json.dumps(["chia-se", "tong-hop"]),
                    is_anonymous=(idx % 2 == 0),
                    likes_count=idx % 25,
                    comments_count=idx % 8,
                    is_flagged=False,
                    created_at=created_at,
                    updated_at=created_at,
                )
            )
        db.bulk_save_objects(posts)
        db.commit()

        print(
            f"Seeded synthetic DB at {target_db_path}: "
            "500 users, 10000 emotion_checkins, 5000 journal_entries, 2000 community_posts."
        )
    finally:
        db.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Seed synthetic benchmark data into a copy of the DB.")
    parser.add_argument(
        "--source",
        type=Path,
        default=BACKEND_DIR / "mind_trace.db",
        help="Đường dẫn DB gốc để sao chép (mặc định: backend/mind_trace.db)",
    )
    parser.add_argument(
        "--target",
        type=Path,
        default=BACKEND_DIR / "mind_trace_synthetic.db",
        help="Đường dẫn DB bản sao đích (mặc định: backend/mind_trace_synthetic.db)",
    )
    args = parser.parse_args()
    seed_synthetic_data(target_db_path=args.target, source_db_path=args.source)

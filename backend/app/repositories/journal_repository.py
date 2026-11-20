"""Repository cho bảng `journal_entries` (mã hóa mức trường cho `content`, chỉ truy cập theo `user_id`)."""

import json
from typing import List, Optional

from sqlalchemy.orm import Session

from app.core.encryption import encrypt_field
from app.models.wellness import JournalEntry


class JournalRepository:
    @staticmethod
    def list_by_user(db: Session, user_id: str, skip: int = 0, limit: int = 50) -> List[JournalEntry]:
        return (
            db.query(JournalEntry)
            .filter(JournalEntry.user_id == user_id)
            .order_by(JournalEntry.created_at.desc())
            .offset(skip)
            .limit(limit)
            .all()
        )

    @staticmethod
    def get_by_id_and_user(db: Session, journal_id: str, user_id: str) -> Optional[JournalEntry]:
        return (
            db.query(JournalEntry)
            .filter(JournalEntry.id == journal_id, JournalEntry.user_id == user_id)
            .first()
        )

    @staticmethod
    def create(
        db: Session,
        user_id: str,
        title: str,
        content: str,
        mood_score: int,
        mood_tag: str,
        tags: List[str],
    ) -> JournalEntry:
        entry = JournalEntry(
            user_id=user_id,
            title=title,
            content=encrypt_field(content),
            mood_score=mood_score,
            mood_tag=mood_tag,
            tags_json=json.dumps(tags, ensure_ascii=False),
            is_private=True,  # RULE mục 1.5: luôn là True
        )
        db.add(entry)
        return entry

    @staticmethod
    def update(
        entry: JournalEntry,
        title: Optional[str] = None,
        content: Optional[str] = None,
        mood_score: Optional[int] = None,
        mood_tag: Optional[str] = None,
        tags: Optional[List[str]] = None,
    ) -> JournalEntry:
        if title is not None:
            entry.title = title
        if content is not None:
            entry.content = encrypt_field(content)
        if mood_score is not None:
            entry.mood_score = mood_score
        if mood_tag is not None:
            entry.mood_tag = mood_tag
        if tags is not None:
            entry.tags_json = json.dumps(tags, ensure_ascii=False)
        return entry

    @staticmethod
    def delete(db: Session, entry: JournalEntry) -> None:
        db.delete(entry)

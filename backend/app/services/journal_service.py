"""Service xử lý nhật ký riêng tư: mã hóa mức trường, kiểm tra quyền sở hữu và audit đồng bộ."""

import json
from typing import List, Optional, Tuple

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.cursor import decode_cursor, encode_cursor
from app.core.encryption import decrypt_field
from app.repositories.audit_repository import AuditRepository
from app.repositories.journal_repository import JournalRepository
from app.schemas.schemas import JournalCreate, JournalOut, JournalUpdate


def _to_journal_out(entry) -> JournalOut:
    tags = json.loads(entry.tags_json) if entry.tags_json else []
    return JournalOut(
        id=entry.id,
        title=entry.title,
        content=decrypt_field(entry.content) or "",
        mood_score=entry.mood_score,
        mood_tag=entry.mood_tag,
        tags=tags,
        is_private=entry.is_private,
        created_at=entry.created_at,
        updated_at=entry.updated_at,
    )


class JournalService:
    @staticmethod
    def list_journals(
        db: Session,
        user_id: str,
        limit: int = 20,
        cursor: Optional[str] = None,
    ) -> Tuple[List[JournalOut], Optional[str]]:
        parsed_cursor = decode_cursor(cursor) if cursor else None
        rows = JournalRepository.list_by_user(db, user_id=user_id, limit=limit, cursor=parsed_cursor)
        has_more = len(rows) > limit
        page_rows = rows[:limit]
        next_cursor = encode_cursor(page_rows[-1].created_at, page_rows[-1].id) if has_more and page_rows else None

        # Chuyển đổi sang DTO trước khi commit để tránh SQLAlchemy expire_on_commit gây N+1 SELECT
        result = [_to_journal_out(e) for e in page_rows]
        AuditRepository.record(
            db=db,
            user_id=user_id,
            action="journal_list_read",
            resource="journal_entries",
            metadata={"count": len(result)},
        )
        db.commit()
        return result, next_cursor

    @staticmethod
    def create_journal(db: Session, user_id: str, payload: JournalCreate) -> JournalOut:
        # RULE mục 1.5 & API_CONTRACT mục 6: is_private luôn phải là True
        if payload.is_private is not True:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Nhật ký luôn ở chế độ riêng tư (is_private bắt buộc là true).",
            )

        entry = JournalRepository.create(
            db=db,
            user_id=user_id,
            title=payload.title,
            content=payload.content,
            mood_score=payload.mood_score,
            mood_tag=payload.mood_tag,
            tags=payload.tags,
        )
        db.flush()
        AuditRepository.record(
            db=db,
            user_id=user_id,
            action="journal_created",
            resource="journal_entries",
            metadata={"journal_id": entry.id},
        )
        db.commit()
        db.refresh(entry)
        return _to_journal_out(entry)

    @staticmethod
    def update_journal(db: Session, user_id: str, journal_id: str, payload: JournalUpdate) -> JournalOut:
        entry = JournalRepository.get_by_id_and_user(db, journal_id=journal_id, user_id=user_id)
        if not entry:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Không tìm thấy nhật ký.",
            )

        JournalRepository.update(
            entry=entry,
            title=payload.title,
            content=payload.content,
            mood_score=payload.mood_score,
            mood_tag=payload.mood_tag,
            tags=payload.tags,
        )
        AuditRepository.record(
            db=db,
            user_id=user_id,
            action="journal_updated",
            resource="journal_entries",
            metadata={"journal_id": entry.id},
        )
        db.commit()
        db.refresh(entry)
        return _to_journal_out(entry)

    @staticmethod
    def delete_journal(db: Session, user_id: str, journal_id: str) -> dict:
        entry = JournalRepository.get_by_id_and_user(db, journal_id=journal_id, user_id=user_id)
        if not entry:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Không tìm thấy nhật ký.",
            )

        JournalRepository.delete(db, entry)
        AuditRepository.record(
            db=db,
            user_id=user_id,
            action="journal_deleted",
            resource="journal_entries",
            metadata={"journal_id": journal_id},
        )
        db.commit()
        return {"message": "Đã xóa nhật ký thành công."}

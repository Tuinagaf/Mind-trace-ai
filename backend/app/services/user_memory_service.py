"""Service quản lý bộ nhớ do người dùng kiểm soát (mã hóa mức trường, tối đa 100 mục/user)."""

from typing import List, Optional, Tuple

from sqlalchemy.orm import Session

from app.core.encryption import decrypt_field, encrypt_field
from app.core.exceptions import AppException, ErrorCode
from app.models.base import utc_now
from app.models.companion import ChatSession, UserMemory

MAX_MEMORY_ITEMS_PER_USER = 100
MAX_CONTENT_LENGTH = 500


def _validate_content(raw: str) -> str:
    cleaned = (raw or "").strip()
    if not cleaned or len(cleaned) > MAX_CONTENT_LENGTH:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Nội dung bộ nhớ bắt buộc có độ dài từ 1 đến 500 ký tự.",
        )
    return cleaned


def get_user_memory_or_404(db: Session, user_id: str, memory_id: str) -> UserMemory:
    item = (
        db.query(UserMemory)
        .filter(UserMemory.id == memory_id, UserMemory.user_id == user_id)
        .first()
    )
    if item is None:
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy mục bộ nhớ.",
        )
    return item


def list_memories(
    db: Session,
    user_id: str,
    limit: int = 50,
    offset: int = 0,
) -> Tuple[List[UserMemory], int]:
    base_q = db.query(UserMemory).filter(UserMemory.user_id == user_id)
    total = base_q.count()
    rows = (
        base_q.order_by(UserMemory.created_at.desc(), UserMemory.id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    return rows, total


def create_memory(
    db: Session,
    user_id: str,
    content: str,
    source_session_id: Optional[str] = None,
) -> UserMemory:
    cleaned = _validate_content(content)

    count = db.query(UserMemory).filter(UserMemory.user_id == user_id).count()
    if count >= MAX_MEMORY_ITEMS_PER_USER:
        raise AppException(
            status_code=409,
            code=ErrorCode.IDEMPOTENCY_CONFLICT,
            message="Đã đạt giới hạn tối đa 100 mục bộ nhớ.",
        )

    if source_session_id is not None:
        sess = (
            db.query(ChatSession)
            .filter(ChatSession.id == source_session_id, ChatSession.user_id == user_id)
            .first()
        )
        if sess is None:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy phiên trò chuyện nguồn.",
            )

    now = utc_now()
    item = UserMemory(
        user_id=user_id,
        content=encrypt_field(cleaned),
        source_session_id=source_session_id,
        created_at=now,
        updated_at=now,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    return item


def update_memory(db: Session, item: UserMemory, content: str) -> UserMemory:
    cleaned = _validate_content(content)
    item.content = encrypt_field(cleaned)
    item.updated_at = utc_now()
    db.commit()
    db.refresh(item)
    return item


def delete_memory(db: Session, item: UserMemory) -> None:
    db.delete(item)
    db.commit()


def delete_all_memories(db: Session, user_id: str) -> int:
    deleted = (
        db.query(UserMemory)
        .filter(UserMemory.user_id == user_id)
        .delete(synchronize_session=False)
    )
    db.commit()
    return int(deleted)


def get_memory_for_prompt(db: Session, user_id: str, limit: int = 20) -> List[str]:
    """Trả danh sách chuỗi bộ nhớ đã giải mã của đúng user (dùng cho bước AI sau này)."""
    rows = (
        db.query(UserMemory)
        .filter(UserMemory.user_id == user_id)
        .order_by(UserMemory.created_at.desc(), UserMemory.id.desc())
        .limit(limit)
        .all()
    )
    out: List[str] = []
    for row in rows:
        plain = decrypt_field(row.content)
        if plain:
            out.append(plain)
    return out


def serialize_memory(item: UserMemory) -> dict:
    return {
        "id": item.id,
        "content": decrypt_field(item.content) or "",
        "source_session_id": item.source_session_id,
        "created_at": item.created_at.isoformat() if item.created_at else None,
        "updated_at": item.updated_at.isoformat() if item.updated_at else None,
    }

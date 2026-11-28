"""API routes for user-controlled encrypted memory (/api/v1/chat/memory)."""

from typing import Optional

from fastapi import APIRouter, Depends, Query, Response, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.csrf import verify_web_csrf
from app.core.deps import get_current_user, get_db
from app.core.exceptions import AppException, ErrorCode
from app.core.responses import ok
from app.models.user import User
from app.services import user_memory_service

router = APIRouter(prefix="/chat/memory", tags=["User Memory"])


class UserMemoryCreateRequest(BaseModel):
    content: str
    source_session_id: Optional[str] = None


class UserMemoryUpdateRequest(BaseModel):
    content: str


@router.get("")
def list_user_memories(
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Liệt kê mục bộ nhớ của chính người dùng (đã giải mã, sắp theo created_at giảm dần)."""
    rows, total = user_memory_service.list_memories(db, current_user.id, limit=limit, offset=offset)
    return ok(
        {
            "items": [user_memory_service.serialize_memory(r) for r in rows],
            "total": total,
            "limit": limit,
            "offset": offset,
        }
    )


@router.post("", status_code=status.HTTP_201_CREATED)
def create_user_memory(
    payload: UserMemoryCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Thêm mục bộ nhớ mới (1–500 ký tự, tối đa 100 mục mỗi người dùng)."""
    item = user_memory_service.create_memory(
        db,
        user_id=current_user.id,
        content=payload.content,
        source_session_id=payload.source_session_id,
    )
    return ok(user_memory_service.serialize_memory(item))


@router.patch("/{memory_id}")
def update_user_memory(
    memory_id: str,
    payload: UserMemoryUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Sửa nội dung mục bộ nhớ thuộc về chính người dùng."""
    item = user_memory_service.get_user_memory_or_404(db, current_user.id, memory_id)
    updated = user_memory_service.update_memory(db, item, payload.content)
    return ok(user_memory_service.serialize_memory(updated))


@router.delete("/{memory_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user_memory(
    memory_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Xóa một mục bộ nhớ thuộc về chính người dùng."""
    item = user_memory_service.get_user_memory_or_404(db, current_user.id, memory_id)
    user_memory_service.delete_memory(db, item)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("", status_code=status.HTTP_204_NO_CONTENT)
def delete_all_user_memories(
    confirm: Optional[bool] = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Xóa toàn bộ bộ nhớ của chính người dùng (bắt buộc confirm=true)."""
    if confirm is not True:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Cần truyền confirm=true để xóa toàn bộ bộ nhớ.",
        )
    user_memory_service.delete_all_memories(db, current_user.id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)

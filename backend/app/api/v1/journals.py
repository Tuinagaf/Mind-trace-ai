import json
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session

from app.core.deps import get_db, get_current_user
from app.models.models import JournalEntry, User
from app.schemas.schemas import JournalCreate, JournalUpdate, JournalOut

router = APIRouter(prefix="/journals", tags=["Personal Journal"])


@router.get("", response_model=List[JournalOut])
def get_journals(
    search: Optional[str] = None,
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = db.query(JournalEntry).filter(JournalEntry.user_id == current_user.id)

    if search:
        query = query.filter(
            JournalEntry.title.ilike(f"%{search}%") | JournalEntry.content.ilike(f"%{search}%")
        )

    entries = query.order_by(JournalEntry.created_at.desc()).offset(skip).limit(limit).all()

    out = []
    for e in entries:
        tags = json.loads(e.tags_json) if e.tags_json else []
        out.append(
            JournalOut(
                id=e.id,
                title=e.title,
                content=e.content,
                mood_score=e.mood_score,
                mood_tag=e.mood_tag,
                tags=tags,
                is_private=e.is_private,
                created_at=e.created_at,
                updated_at=e.updated_at,
            )
        )
    return out


@router.post("", response_model=JournalOut, status_code=status.HTTP_201_CREATED)
def create_journal(
    entry_in: JournalCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    entry = JournalEntry(
        user_id=current_user.id,
        title=entry_in.title,
        content=entry_in.content,
        mood_score=entry_in.mood_score,
        mood_tag=entry_in.mood_tag,
        tags_json=json.dumps(entry_in.tags),
        is_private=entry_in.is_private,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)

    return JournalOut(
        id=entry.id,
        title=entry.title,
        content=entry.content,
        mood_score=entry.mood_score,
        mood_tag=entry.mood_tag,
        tags=entry_in.tags,
        is_private=entry.is_private,
        created_at=entry.created_at,
        updated_at=entry.updated_at,
    )


@router.patch("/{journal_id}", response_model=JournalOut)
def update_journal(
    journal_id: str,
    update_data: JournalUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    entry = (
        db.query(JournalEntry)
        .filter(JournalEntry.id == journal_id, JournalEntry.user_id == current_user.id)
        .first()
    )
    if not entry:
        raise HTTPException(status_code=404, detail="Không tìm thấy bài nhật ký hoặc bạn không có quyền sửa.")

    if update_data.title is not None:
        entry.title = update_data.title
    if update_data.content is not None:
        entry.content = update_data.content
    if update_data.mood_score is not None:
        entry.mood_score = update_data.mood_score
    if update_data.mood_tag is not None:
        entry.mood_tag = update_data.mood_tag
    if update_data.tags is not None:
        entry.tags_json = json.dumps(update_data.tags)

    db.commit()
    db.refresh(entry)

    tags = json.loads(entry.tags_json) if entry.tags_json else []
    return JournalOut(
        id=entry.id,
        title=entry.title,
        content=entry.content,
        mood_score=entry.mood_score,
        mood_tag=entry.mood_tag,
        tags=tags,
        is_private=entry.is_private,
        created_at=entry.created_at,
        updated_at=entry.updated_at,
    )


@router.delete("/{journal_id}", status_code=status.HTTP_200_OK)
def delete_journal(
    journal_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    entry = (
        db.query(JournalEntry)
        .filter(JournalEntry.id == journal_id, JournalEntry.user_id == current_user.id)
        .first()
    )
    if not entry:
        raise HTTPException(status_code=404, detail="Không tìm thấy bài nhật ký.")

    db.delete(entry)
    db.commit()
    return {"message": "Đã xóa bài nhật ký thành công."}


from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.deps import get_current_user, get_db
from app.core.responses import ok
from app.schemas.schemas import JournalCreate, JournalOut, JournalUpdate
from app.services.journal_service import JournalService

router = APIRouter(prefix="/journals", tags=["Personal Journal"])


@router.get("")
def get_journals(
    skip: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    data = JournalService.list_journals(db, user_id=current_user.id, skip=skip, limit=limit)
    # Placeholder next_cursor=None ở bước 1B-i; cursor thật sẽ implement ở 1B-ii
    return ok(data, meta={"next_cursor": None})


@router.post("", response_model=JournalOut, status_code=status.HTTP_201_CREATED)
def create_journal(
    journal_in: JournalCreate,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    return JournalService.create_journal(db, user_id=current_user.id, payload=journal_in)


@router.patch("/{journal_id}", response_model=JournalOut)
def update_journal(
    journal_id: str,
    journal_in: JournalUpdate,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    return JournalService.update_journal(db, user_id=current_user.id, journal_id=journal_id, payload=journal_in)


@router.delete("/{journal_id}", status_code=status.HTTP_200_OK)
def delete_journal(
    journal_id: str,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    return JournalService.delete_journal(db, user_id=current_user.id, journal_id=journal_id)

from typing import Optional

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.orm import Session

from app.core.csrf import verify_web_csrf
from app.core.deps import get_current_user, get_db
from app.core.responses import ok
from app.schemas.schemas import JournalCreate, JournalOut, JournalUpdate
from app.services.journal_service import JournalService

router = APIRouter(prefix="/journals", tags=["Personal Journal"])


@router.get("")
def get_journals(
    cursor: Optional[str] = Query(None),
    limit: int = Query(20, ge=1, le=50),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    data, next_cursor = JournalService.list_journals(db, user_id=current_user.id, limit=limit, cursor=cursor)
    return ok(data, meta={"next_cursor": next_cursor})


@router.post("", response_model=JournalOut, status_code=status.HTTP_201_CREATED)
def create_journal(
    journal_in: JournalCreate,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    return JournalService.create_journal(db, user_id=current_user.id, payload=journal_in)


@router.patch("/{journal_id}", response_model=JournalOut)
def update_journal(
    journal_id: str,
    journal_in: JournalUpdate,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    return JournalService.update_journal(db, user_id=current_user.id, journal_id=journal_id, payload=journal_in)


@router.delete("/{journal_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_journal(
    journal_id: str,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    from fastapi import Response
    JournalService.delete_journal(db, user_id=current_user.id, journal_id=journal_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)

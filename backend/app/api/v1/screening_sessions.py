"""API routes for guided screening sessions (/api/v1/chat/screening)."""

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.csrf import verify_web_csrf
from app.core.deps import get_current_user, get_db
from app.core.responses import ok
from app.models.user import User
from app.services import screening_session_service

router = APIRouter(prefix="/chat/screening", tags=["Guided Screening Sessions"])


class ScreeningAnswerRequest(BaseModel):
    item_code: str
    option_code: str


@router.post("/sessions", status_code=status.HTTP_201_CREATED)
def start_screening_session(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Tạo phiên sàng lọc mới (mode='screening') và trả câu hỏi đầu tiên kèm ≥5 lựa chọn cố định."""
    return ok(screening_session_service.start_screening_session(db, current_user.id))


@router.post("/sessions/{session_id}/answer")
def answer_screening_question(
    session_id: str,
    payload: ScreeningAnswerRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Ghi đáp án cho một mục sàng lọc và trả câu hỏi kế tiếp hoặc kết quả khi hoàn tất."""
    return ok(
        screening_session_service.submit_screening_answer(
            db=db,
            user_id=current_user.id,
            session_id=session_id,
            item_code=payload.item_code,
            option_code=payload.option_code,
        )
    )


@router.get("/sessions/{session_id}/result")
def get_screening_session_result(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Lấy kết quả phiên sàng lọc (404 nếu chưa hoàn tất hoặc không thuộc về người dùng)."""
    return ok(screening_session_service.get_screening_result(db, current_user.id, session_id))

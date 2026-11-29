"""API routes for consent-gated AI deep questions (/api/v1/chat/deep-questions)."""

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.csrf import verify_web_csrf
from app.core.deps import get_current_user, get_db
from app.core.responses import ok
from app.models.user import User
from app.services import deep_questions_service

router = APIRouter(prefix="/chat/deep-questions", tags=["AI Deep Questions"])


class DeepQuestionsStartRequest(BaseModel):
    statement: str


class DeepQuestionsAnswerRequest(BaseModel):
    option_code: str


@router.post("/start", status_code=status.HTTP_201_CREATED)
def start_deep_questions(
    payload: DeepQuestionsStartRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Khởi tạo phiên hỏi sâu AI (cần consent ai_deep_questions; lọc PII; >=5 lựa chọn; tối đa 8 vòng)."""
    return ok(deep_questions_service.start_deep_session(db, current_user.id, payload.statement))


@router.post("/{session_id}/answer")
def answer_deep_questions(
    session_id: str,
    payload: DeepQuestionsAnswerRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Ghi lựa chọn vòng hỏi sâu và trả câu hỏi tiếp theo hoặc kết luận gợi ý sàng lọc (tối đa 8 vòng)."""
    return ok(
        deep_questions_service.answer_deep_question(
            db=db,
            user_id=current_user.id,
            session_id=session_id,
            option_code=payload.option_code,
        )
    )


@router.get("/{session_id}/result")
def get_deep_questions_result(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Đọc kết luận gợi ý sàng lọc của phiên hỏi sâu đã hoàn tất."""
    return ok(deep_questions_service.get_deep_result(db, current_user.id, session_id))

"""API routes for conversation sessions (/api/v1/chat/sessions)."""

from datetime import date
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Query, Request, Response, status
from pydantic import BaseModel
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.core.csrf import verify_web_csrf
from app.core.deps import get_current_user, get_db
from app.core.exceptions import AppException, ErrorCode
from app.core.responses import ok
from app.models.companion import ChatSession, DailyMood, Message
from app.models.user import User
from app.services import chat_session_service

router = APIRouter(prefix="/chat/sessions", tags=["Chat Sessions"])
mood_router = APIRouter(prefix="/chat", tags=["Chat Mood"])


class ChatSessionCreateRequest(BaseModel):
    mode: Literal["counsel", "vent", "screening"]


class ChatSessionUpdateRequest(BaseModel):
    title: str


class ChatSessionMessageRequest(BaseModel):
    content: str


@router.post("", status_code=status.HTTP_201_CREATED)
def create_chat_session(
    payload: ChatSessionCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Tạo phiên trò chuyện mới; đóng phiên open cùng mode nếu có."""
    session = chat_session_service.create_session(db, current_user.id, payload.mode)
    return ok(chat_session_service.serialize_session(session))


@router.get("")
def list_chat_sessions(
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    mode: Optional[str] = Query(None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Liệt kê phiên trò chuyện của người dùng, tự khôi phục cuộc trò chuyện cũ và lọc sạch theo mode."""
    chat_session_service.recover_legacy_conversations_for_user(db, current_user.id)

    base_q = db.query(ChatSession).filter(ChatSession.user_id == current_user.id)
    if mode:
        norm = mode.strip().lower()
        if norm in ("counsel", "companion", "counsel,vent", "unified"):
            # Gộp cả phiên đồng hành & xả cảm xúc vào 1 luồng AI Tâm sự thống nhất
            base_q = base_q.filter(ChatSession.mode.in_(["counsel", "vent"]))
        elif norm in ("vent", "screening"):
            base_q = base_q.filter(ChatSession.mode == norm)

    total = base_q.count()
    rows = (
        base_q.order_by(ChatSession.started_at.desc(), ChatSession.id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    session_ids = [s.id for s in rows]
    msg_counts: dict[str, int] = {}
    if session_ids:
        count_rows = (
            db.query(Message.session_id, func.count(Message.id))
            .filter(Message.session_id.in_(session_ids))
            .group_by(Message.session_id)
            .all()
        )
        msg_counts = {str(sid): int(cnt) for sid, cnt in count_rows if sid}

    return ok(
        {
            "items": [
                chat_session_service.serialize_session(s, message_count=msg_counts.get(s.id, 0))
                for s in rows
            ],
            "total": total,
            "limit": limit,
            "offset": offset,
        }
    )


@router.get("/{session_id}")
def get_chat_session_detail(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Chi tiết phiên trò chuyện kèm danh sách tin nhắn đã giải mã (kể cả tin nhắn legacy)."""
    chat_session_service.recover_legacy_conversations_for_user(db, current_user.id)
    session = chat_session_service.get_user_session_or_404(db, current_user.id, session_id)
    msgs = (
        db.query(Message)
        .filter(or_(Message.session_id == session.id, Message.conversation_id == session.id))
        .order_by(Message.created_at.asc(), Message.id.asc())
        .all()
    )
    data = chat_session_service.serialize_session(session, message_count=len(msgs))
    data["messages"] = [chat_session_service.serialize_message(m) for m in msgs]
    return ok(data)


@router.patch("/{session_id}")
def rename_chat_session(
    session_id: str,
    payload: ChatSessionUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Đổi tiêu đề phiên trò chuyện (1–60 ký tự)."""
    title_clean = " ".join((payload.title or "").split())
    if not title_clean or len(title_clean) > 60:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Tiêu đề phiên phải có độ dài từ 1 đến 60 ký tự.",
        )
    session = chat_session_service.get_user_session_or_404(db, current_user.id, session_id)
    session.title = title_clean
    db.commit()
    db.refresh(session)
    return ok(chat_session_service.serialize_session(session))


@router.post("/{session_id}/close")
def close_chat_session(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Đóng phiên đang mở (open -> closed; đã closed trả 409)."""
    session = chat_session_service.get_user_session_or_404(db, current_user.id, session_id)
    closed = chat_session_service.close_session(db, session)
    return ok(chat_session_service.serialize_session(closed))


@router.post("/{session_id}/messages", status_code=status.HTTP_201_CREATED)
def post_chat_session_message(
    session_id: str,
    payload: ChatSessionMessageRequest,
    request: Request,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Gửi tin nhắn vào phiên đang mở (409 nếu đã đóng; tự sinh title nếu rỗng)."""
    content_clean = (payload.content or "").strip()
    if not content_clean or len(content_clean) > 2000:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Nội dung tin nhắn phải có độ dài từ 1 đến 2000 ký tự.",
        )
    session = chat_session_service.get_user_session_or_404(db, current_user.id, session_id)
    req_id = getattr(request.state, "request_id", None) or request.headers.get("X-Request-ID") or "unknown"
    user_msg, comp_msg, is_crisis = chat_session_service.send_session_message(
        db=db,
        session=session,
        user_id=current_user.id,
        content=content_clean,
        request_id=req_id,
    )
    emergency_contacts = None
    if is_crisis:
        from app.services.crisis_detector import CrisisDetector

        emergency_contacts = CrisisDetector.detect("").emergency_contacts
    return ok(
        {
            "session_id": session.id,
            "title": session.title,
            "user_message": chat_session_service.serialize_message(user_msg),
            "companion_message": chat_session_service.serialize_message(comp_msg),
            "is_crisis_signal": is_crisis,
            "emergency_contacts": emergency_contacts,
        }
    )


@router.delete("/{session_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_chat_session(
    session_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Người dùng tự xóa phiên và toàn bộ tin nhắn của phiên."""
    session = chat_session_service.get_user_session_or_404(db, current_user.id, session_id)
    chat_session_service.delete_session(db, session)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@mood_router.get("/mood")
def get_daily_mood_range(
    from_date: date = Query(..., alias="from"),
    to_date: date = Query(..., alias="to"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Đọc điểm cảm xúc theo ngày của chính người dùng trong khoảng tối đa 366 ngày."""
    from app.services.consent_service import ConsentService

    if from_date > to_date or (to_date - from_date).days > 366:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Khoảng thời gian không hợp lệ (tối đa 366 ngày và from <= to).",
        )

    ConsentService.ensure_personal_mood_enabled_on_use(db, current_user.id)

    rows = (
        db.query(DailyMood)
        .filter(
            DailyMood.user_id == current_user.id,
            DailyMood.day >= from_date,
            DailyMood.day <= to_date,
        )
        .order_by(DailyMood.day.asc())
        .all()
    )
    return ok(
        [
            {
                "day": row.day.isoformat(),
                "score": float(row.score),
                "label": int(row.label),
                "topics": list(row.topics or []),
                "session_count": int(row.session_count),
            }
            for row in rows
        ]
    )

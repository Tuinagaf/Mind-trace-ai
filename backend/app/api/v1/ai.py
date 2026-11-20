import json
import logging
import uuid
from fastapi import APIRouter, Depends, Request
from sqlalchemy.orm import Session
from typing import Optional

from app.core.deps import get_db, get_current_user
from app.core.exceptions import AppException, ErrorCode
from app.models.models import User, AIAnalysis, Conversation, Message
from app.schemas.schemas import (
    EmotionAnalysisRequest,
    EmotionAnalysisResponse,
    AIChatRequest,
    AIChatResponse,
)
from app.services.ai_service import AIService
from app.services.conversation_stress_service import ConversationStressService

router = APIRouter(prefix="/ai", tags=["AI Intelligence"])
logger = logging.getLogger(__name__)


@router.post("/analyze-emotion", response_model=EmotionAnalysisResponse)
def analyze_emotion(
    req: EmotionAnalysisRequest,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user),
):
    result = AIService.analyze_emotion(req.text)

    # Persist record in ai_analyses
    try:
        analysis_record = AIAnalysis(
            user_id=current_user.id if current_user else None,
            source_type="free_text",
            sentiment=result["sentiment"],
            emotions_json=json.dumps(result["emotions"]),
            topics_json=json.dumps(result["topics"]),
            stress_signals_json=json.dumps(result["stress_signals"]),
            summary=result["summary"],
            supportive_response=result["supportive_response"],
            disclaimer=result["disclaimer"],
            is_mock=result.get("is_mock", True),
        )
        db.add(analysis_record)
        db.commit()
    except Exception:
        db.rollback()

    return EmotionAnalysisResponse(**result)


@router.post("/chat", response_model=AIChatResponse)
def chat_companion(
    req: AIChatRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if req.conversation_id:
        conv = (
            db.query(Conversation)
            .filter(
                Conversation.id == req.conversation_id,
                Conversation.user_id == current_user.id,
                Conversation.legacy_shared.is_(False),
            )
            .first()
        )
        if not conv:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy hội thoại.",
            )
        conv_id = conv.id
    else:
        conv = None
        conv_id = str(uuid.uuid4())

    chat_result = AIService.chat_companion(req.message)

    try:
        if conv is None:
            conv = Conversation(
                id=conv_id,
                user_id=current_user.id,
                title="Trò chuyện đồng hành",
                legacy_shared=False,
            )
            db.add(conv)
            db.flush()

        db.add(
            Message(
                conversation_id=conv.id,
                sender_type="user",
                content=req.message,
                is_crisis_flag=chat_result["is_crisis_signal"],
            )
        )
        db.add(
            Message(
                conversation_id=conv.id,
                sender_type="companion",
                content=chat_result["reply"],
                is_crisis_flag=chat_result["is_crisis_signal"],
            )
        )
        db.commit()
        ConversationStressService.evaluate_and_record(
            db,
            user_id=current_user.id,
            conversation_id=conv.id,
        )
    except Exception as exc:
        db.rollback()
        req_id = getattr(request.state, "request_id", None) or request.headers.get("X-Request-ID") or "unknown"
        logger.error("chat_persist_failed request_id=%s exc_type=%s", req_id, type(exc).__name__)
        raise AppException(
            status_code=500,
            code=ErrorCode.INTERNAL_ERROR,
            message="Không thể lưu tin nhắn. Vui lòng thử lại sau.",
        )

    return AIChatResponse(
        reply=chat_result["reply"],
        conversation_id=conv_id,
        is_crisis_signal=chat_result["is_crisis_signal"],
        emergency_contacts=chat_result.get("emergency_contacts"),
    )

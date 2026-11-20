import json
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session
from typing import Optional

from app.core.deps import get_db, get_current_user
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
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user),
):
    chat_result = AIService.chat_companion(req.message)

    # Create or update conversation record
    conv_id = req.conversation_id or "conv_active"
    if current_user:
        try:
            conv = db.query(Conversation).filter(Conversation.id == conv_id).first()
            if not conv:
                conv = Conversation(
                    id=conv_id,
                    user_id=current_user.id,
                    title="Trò chuyện đồng hành",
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
        except Exception:
            db.rollback()

    return AIChatResponse(
        reply=chat_result["reply"],
        conversation_id=conv_id,
        is_crisis_signal=chat_result["is_crisis_signal"],
        emergency_contacts=chat_result.get("emergency_contacts"),
    )

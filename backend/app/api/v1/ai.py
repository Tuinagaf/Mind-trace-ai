from datetime import datetime, timezone
import json
import logging
import uuid
from fastapi import APIRouter, Depends, Header, Request
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from typing import Optional

from app.core.csrf import verify_web_csrf
from app.core.deps import get_db, get_current_user
from app.core.encryption import decrypt_field, encrypt_field
from app.core.exceptions import AppException, ErrorCode
from app.core.rate_limit import get_rate_limiter, hash_identifier, raise_rate_limit_exceeded
from app.core.idempotency import (
    build_idempotency_record,
    compute_request_hash,
    delete_expired_idempotency_key,
    get_active_idempotency_key,
    validate_idempotency_key,
)
from app.models.models import User, AIAnalysis, Conversation, IdempotencyKey, Message
from app.schemas.schemas import (
    EmotionAnalysisRequest,
    EmotionAnalysisResponse,
    AIChatRequest,
    AIChatResponse,
)
from app.services.ai_service import AIService
from app.services.conversation_stress_service import ConversationStressService
from app.services.privacy_gateway import PrivacyGateway

def rate_limit_ai_user(current_user: User = Depends(get_current_user)) -> None:
    key = f"rl:ai:{hash_identifier(str(current_user.id))}"
    allowed, retry_after = get_rate_limiter().check(key, limit=20, window_seconds=60)
    if not allowed:
        raise_rate_limit_exceeded(retry_after)


router = APIRouter(prefix="/ai", tags=["AI Intelligence"], dependencies=[Depends(rate_limit_ai_user)])
logger = logging.getLogger(__name__)


@router.post("/analyze-emotion", response_model=EmotionAnalysisResponse)
def analyze_emotion(
    req: EmotionAnalysisRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    req_id = getattr(request.state, "request_id", None) or request.headers.get("X-Request-ID") or "unknown"
    result = PrivacyGateway.process_emotion_analysis(
        db=db,
        user_id=current_user.id if current_user else None,
        text=req.text,
        request_id=req_id,
    )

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


@router.get("/user/results")
def get_user_ai_results(
    limit: int = 50,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Lấy lịch sử phân tích cảm xúc AI của người dùng hiện tại (không lộ PII/user_id)."""
    rows = (
        db.query(AIAnalysis)
        .filter(AIAnalysis.user_id == current_user.id)
        .order_by(AIAnalysis.created_at.desc())
        .limit(min(max(limit, 1), 100))
        .all()
    )
    items = []
    for r in rows:
        items.append(
            {
                "id": r.id,
                "source_type": r.source_type,
                "sentiment": r.sentiment,
                "emotions": json.loads(r.emotions_json) if r.emotions_json else [],
                "topics": json.loads(r.topics_json) if r.topics_json else [],
                "stress_signals": json.loads(r.stress_signals_json) if r.stress_signals_json else [],
                "summary": r.summary,
                "supportive_response": r.supportive_response,
                "disclaimer": r.disclaimer,
                "is_mock": bool(r.is_mock),
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
        )
    return {"success": True, "data": items}


CHAT_IDEMPOTENCY_ROUTE = "ai.chat"


def _replay_chat_response(
    db: Session,
    user_id: str,
    existing: IdempotencyKey,
    request: Optional[Request] = None,
) -> AIChatResponse:
    meta = json.loads(existing.response_json)
    conv_id = meta.get("conversation_id")
    msg_id = meta.get("message_id")
    companion_msg = (
        db.query(Message)
        .join(Conversation, Message.conversation_id == Conversation.id)
        .filter(
            Message.id == msg_id,
            Message.conversation_id == conv_id,
            Message.sender_type == "companion",
            Conversation.user_id == user_id,
        )
        .first()
    )
    if companion_msg is None:
        raise AppException(
            status_code=500,
            code=ErrorCode.INTERNAL_ERROR,
            message="Không tìm thấy tin nhắn cho Idempotency-Key.",
        )
    try:
        reply_text = decrypt_field(companion_msg.content) or ""
    except Exception as exc:
        req_id = (
            getattr(getattr(request, "state", None), "request_id", None)
            or (request.headers.get("X-Request-ID") if request else None)
            or "unknown"
        )
        logger.error("chat_replay_decrypt_failed request_id=%s exc_type=%s", req_id, type(exc).__name__)
        raise AppException(
            status_code=500,
            code=ErrorCode.INTERNAL_ERROR,
            message="Không thể giải mã nội dung tin nhắn.",
        )
    emergency_contacts = None
    if companion_msg.is_crisis_flag:
        from app.services.crisis_detector import CrisisDetector

        emergency_contacts = CrisisDetector.detect("").emergency_contacts
    return AIChatResponse(
        reply=reply_text,
        conversation_id=conv_id,
        is_crisis_signal=companion_msg.is_crisis_flag,
        emergency_contacts=emergency_contacts,
    )


@router.post("/chat", response_model=AIChatResponse)
def chat_companion(
    req: AIChatRequest,
    request: Request,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    idempotency_key: Optional[str] = Header(default=None, alias="Idempotency-Key"),
    _csrf: None = Depends(verify_web_csrf),
):
    validated_key = validate_idempotency_key(idempotency_key)
    now_naive = datetime.now(timezone.utc).replace(tzinfo=None)
    request_hash = compute_request_hash(req.model_dump(mode="json"))

    existing = get_active_idempotency_key(
        db, current_user.id, CHAT_IDEMPOTENCY_ROUTE, validated_key, now_naive=now_naive
    )
    if existing is not None:
        if existing.request_hash != request_hash:
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Idempotency-Key đã được sử dụng với nội dung yêu cầu khác.",
            )
        return _replay_chat_response(db, current_user.id, existing, request=request)

    if req.conversation_id:
        conv = (
            db.query(Conversation)
            .filter(
                Conversation.id == req.conversation_id,
                Conversation.user_id == current_user.id,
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

    req_id = getattr(request.state, "request_id", None) or request.headers.get("X-Request-ID") or "unknown"
    gateway_res = PrivacyGateway.process_chat(
        db=db,
        user_id=current_user.id,
        message=req.message,
        request_id=req_id,
    )

    try:
        if conv is None:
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
                content=encrypt_field(req.message),
                is_crisis_flag=gateway_res.is_crisis_signal,
            )
        )
        companion_msg = Message(
            conversation_id=conv.id,
            sender_type="companion",
            content=encrypt_field(gateway_res.reply),
            is_crisis_flag=gateway_res.is_crisis_signal,
        )
        db.add(companion_msg)
        db.flush()

        delete_expired_idempotency_key(
            db, current_user.id, CHAT_IDEMPOTENCY_ROUTE, validated_key, now_naive
        )
        db.add(
            build_idempotency_record(
                user_id=current_user.id,
                route=CHAT_IDEMPOTENCY_ROUTE,
                key=validated_key,
                request_hash=request_hash,
                metadata={
                    "conversation_id": conv.id,
                    "message_id": companion_msg.id,
                    "status_code": 200,
                },
                now_naive=now_naive,
            )
        )
        db.commit()
    except IntegrityError:
        db.rollback()
        existing = get_active_idempotency_key(
            db, current_user.id, CHAT_IDEMPOTENCY_ROUTE, validated_key, now_naive=now_naive
        )
        if existing is not None and existing.request_hash == request_hash:
            return _replay_chat_response(db, current_user.id, existing, request=request)
        raise AppException(
            status_code=409,
            code=ErrorCode.IDEMPOTENCY_CONFLICT,
            message="Idempotency-Key đã được sử dụng với nội dung yêu cầu khác.",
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

    ConversationStressService.evaluate_and_record(
        db,
        user_id=current_user.id,
        conversation_id=conv.id,
    )

    return AIChatResponse(
        reply=gateway_res.reply,
        conversation_id=conv_id,
        is_crisis_signal=gateway_res.is_crisis_signal,
        emergency_contacts=gateway_res.emergency_contacts,
    )


@router.post("/deep-questions")
def generate_deep_questions(
    payload: dict,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Sinh câu hỏi gợi mở sâu (chỉ chạy khi người dùng đã bật đồng ý ai_deep_questions)."""
    from app.core.responses import ok
    from app.services.consent_service import ConsentService

    if not ConsentService.is_granted(db, current_user.id, "ai_deep_questions"):
        raise AppException(
            status_code=403,
            code=ErrorCode.AUTH_FORBIDDEN,
            message="Bạn cần bật đồng ý 'Câu hỏi gợi mở sâu từ AI' trong Cài đặt quyền riêng tư để sử dụng tính năng này.",
        )

    context_text = str((payload or {}).get("context") or "").strip()
    if not context_text or len(context_text) > 2000:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Nội dung ngữ cảnh phải có độ dài từ 1 đến 2000 ký tự.",
        )

    questions = [
        "Điều gì trong tình huống này đang khiến bạn tốn nhiều năng lượng tinh thần nhất?",
        "Nếu có thể thay đổi một yếu tố nhỏ trong tuần này để nhẹ lòng hơn, bạn muốn thử điều gì?",
        "Ai hoặc thói quen nào từng giúp bạn cảm thấy vững tâm hơn trong những lúc tương tự?",
    ]
    return ok(
        {
            "questions": questions,
            "disclaimer": "Mô phỏng hỗ trợ, không phải chẩn đoán y khoa.",
        }
    )


@router.get("/proactive-greeting")
def get_proactive_greeting(
    local_hour: Optional[int] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Trả lời chào chủ động theo tâm trạng từ người bạn AI cùng trạng thái bật/tắt & độ sẵn sàng lộ trình."""
    from app.core.responses import ok
    from app.services.proactive_checkin_service import build_proactive_greeting_for_user

    return ok(build_proactive_greeting_for_user(db, current_user.id, local_hour=local_hour))


@router.post("/proactive-checkin/trigger")
def trigger_proactive_checkin_preview(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Cho phép kiểm thử nhanh 1 lời hỏi thăm chủ động khi người dùng đã bật quyền `ai_proactive_checkin`."""
    from app.core.responses import ok
    from app.services.proactive_checkin_service import send_proactive_checkin_if_due

    result = send_proactive_checkin_if_due(db, current_user.id, force=True)
    if result.get("sent"):
        db.commit()
    return ok(result)

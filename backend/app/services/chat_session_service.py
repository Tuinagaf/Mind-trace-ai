"""Service quản lý phiên trò chuyện (`chat_sessions`: open/closed, không tự xóa)."""

import inspect
import logging
from typing import Tuple

from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.core.encryption import decrypt_field, encrypt_field
from app.core.exceptions import AppException, ErrorCode
from app.core.redaction import redact, scan
from app.models.base import generate_uuid, utc_now
from app.models.companion import ChatSession, Conversation, Message, SessionInsight, UserMemory
from app.models.user import IdentityVault
from app.repositories.ai_audit_repository import AIAuditRepository
from app.services import ai_provider
from app.services.context_builder import build_context
from app.services.crisis_detector import CrisisDetector
from app.services.crisis_service import CrisisService
from app.services.mood_service import compute_daily_mood, to_utc_date
from app.services.privacy_gateway import (
    CRISIS_FIXED_REPLY_VI,
    NO_CONSENT_FIXED_REPLY_VI,
    RESIDUAL_PII_SAFE_REPLY_VI,
    PrivacyGateway,
    _has_ai_sharing_consent,
)
from app.services.session_analysis_service import analyze_session

logger = logging.getLogger(__name__)

VALID_MODES: frozenset[str] = frozenset({"counsel", "screening"})


def enqueue_session_analysis(session_id: str) -> None:
    """Kích hoạt đồng bộ phân tích phiên và tính lại daily_mood sau khi đóng phiên."""
    logger.info("enqueue_session_analysis session_id=%s", session_id)
    analysis_db = SessionLocal()
    try:
        analyze_session(analysis_db, session_id)
    finally:
        analysis_db.close()


def auto_title_from_message(text: str) -> str:
    """Sinh tiêu đề tối đa 60 ký tự từ câu đầu đã làm sạch khoảng trắng."""
    cleaned = " ".join((text or "").split())
    return cleaned[:60]


def get_user_session_or_404(db: Session, user_id: str, session_id: str) -> ChatSession:
    session = (
        db.query(ChatSession)
        .filter(ChatSession.id == session_id, ChatSession.user_id == user_id)
        .first()
    )
    if not session:
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy phiên trò chuyện.",
        )
    return session


def create_session(db: Session, user_id: str, mode: str) -> ChatSession:
    """Tạo phiên mới; tự động đóng phiên open cùng mode (nếu có) trong cùng transaction."""
    if mode not in VALID_MODES:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Chế độ phiên không hợp lệ.",
        )

    now = utc_now()
    open_existing = (
        db.query(ChatSession)
        .filter(
            ChatSession.user_id == user_id,
            ChatSession.mode == mode,
            ChatSession.status == "open",
        )
        .all()
    )
    auto_closed_with_messages: list[str] = []
    for old in open_existing:
        old.status = "closed"
        old.closed_at = now
        has_msg = (
            db.query(Message.id)
            .filter(Message.session_id == old.id, Message.sender_type == "user")
            .first()
            is not None
        )
        if has_msg:
            auto_closed_with_messages.append(old.id)
    db.flush()

    sid = generate_uuid()
    session = ChatSession(
        id=sid,
        user_id=user_id,
        title="",
        mode=mode,
        status="open",
        started_at=now,
        closed_at=None,
    )
    conv = Conversation(
        id=sid,
        user_id=user_id,
        title="Phiên trò chuyện",
    )
    db.add(session)
    db.add(conv)
    db.commit()
    db.refresh(session)
    for closed_sid in auto_closed_with_messages:
        try:
            enqueue_session_analysis(closed_sid)
        except Exception:
            logger.warning("auto_close_session_analysis_failed session_id=%s", closed_sid)
    return session


def close_session(db: Session, session: ChatSession) -> ChatSession:
    """Đóng phiên đang mở và kích hoạt hook phân tích đúng một lần."""
    if session.status == "closed":
        raise AppException(
            status_code=409,
            code=ErrorCode.IDEMPOTENCY_CONFLICT,
            message="Phiên trò chuyện đã đóng trước đó.",
        )
    session.status = "closed"
    session.closed_at = utc_now()
    db.commit()
    db.refresh(session)
    enqueue_session_analysis(session.id)
    return session


def send_session_message(
    db: Session,
    session: ChatSession,
    user_id: str,
    content: str,
    request_id: str,
) -> Tuple[Message, Message, bool]:
    """Gửi tin nhắn vào phiên đang mở; tự sinh tiêu đề nếu rỗng; mã hóa nội dung lưu DB."""
    if session.status != "open":
        raise AppException(
            status_code=409,
            code=ErrorCode.IDEMPOTENCY_CONFLICT,
            message="Phiên trò chuyện đã đóng. Vui lòng tạo phiên mới để tiếp tục.",
        )

    if not (session.title or "").strip():
        session.title = auto_title_from_message(content)

    if session.mode == "counsel":
        # (1) Cổng consent ai_sharing: không gọi AI nếu người dùng chưa bật quyền
        if not _has_ai_sharing_consent(db, user_id):
            is_crisis = False
            reply_text = NO_CONSENT_FIXED_REPLY_VI
            try:
                AIAuditRepository.record_audit(
                    db,
                    request_id=request_id,
                    user_id=user_id,
                    task_type="chat",
                    provider="none",
                    status="blocked_no_consent",
                )
            except Exception:
                logger.warning("counsel_audit_record_failed session_id=%s", session.id)
        else:
            # (2) Kiểm khủng hoảng cục bộ: ngắt mạch trả phản hồi an toàn cố định, KHÔNG gọi Gemini
            crisis_svc_hit, crisis_contacts = CrisisService.detect_crisis_signal(content)
            crisis_det = CrisisDetector.detect(content)
            is_crisis = bool(crisis_svc_hit or crisis_det.is_crisis)
            if is_crisis:
                contacts = crisis_contacts or crisis_det.emergency_contacts or {}
                phone = contacts.get("phone") or contacts.get("hotline") or "115"
                emergency = contacts.get("emergency_phone") or "115"
                reply_text = (
                    f"{CRISIS_FIXED_REPLY_VI} "
                    f"Đường dây hỗ trợ: {phone} (Cấp cứu: {emergency})."
                )
                try:
                    AIAuditRepository.record_audit(
                        db,
                        request_id=request_id,
                        user_id=user_id,
                        task_type="chat",
                        provider="none",
                        status="crisis_local",
                    )
                except Exception:
                    logger.warning("counsel_audit_record_failed session_id=%s", session.id)
            else:
                ctx = build_context(
                    db=db,
                    user_id=user_id,
                    session_id=session.id,
                    query_text=content,
                )
                vault = db.query(IdentityVault).filter(IdentityVault.user_id == user_id).first()
                known_names: list[str] = []
                if vault and vault.full_name_encrypted:
                    try:
                        plain_name = decrypt_field(vault.full_name_encrypted)
                        if plain_name and plain_name.strip():
                            known_names = [plain_name.strip()]
                    except Exception:
                        known_names = []
                detected_types = list(scan(content, known_names=known_names))
                redacted_content = redact(content, known_names=known_names)
                redacted_background = redact(ctx.get("background_text", ctx["text"]), known_names=known_names)
                redacted_turns = [
                    {
                        "role": "user" if t["sender_type"] == "user" else "model",
                        "text": redact(t["content"], known_names=known_names),
                    }
                    for t in (ctx.get("turns") or [])
                ]

                residual = list(scan(redacted_content, known_names=known_names))
                for item_type in scan(redacted_background, known_names=known_names):
                    if item_type not in residual:
                        residual.append(item_type)
                for turn in redacted_turns:
                    for item_type in scan(turn["text"], known_names=known_names):
                        if item_type not in residual:
                            residual.append(item_type)

                if residual:
                    reply_text = RESIDUAL_PII_SAFE_REPLY_VI
                    try:
                        AIAuditRepository.record_audit(
                            db,
                            request_id=request_id,
                            user_id=user_id,
                            task_type="chat",
                            provider="none",
                            status="blocked_residual_pii",
                            detected_types=residual,
                            sent_fields=["message"],
                        )
                    except Exception:
                        logger.warning("counsel_audit_record_failed session_id=%s", session.id)
                else:
                    provider = ai_provider.get_ai_provider()
                    provider_name = "mock" if isinstance(provider, ai_provider.MockProvider) else "gemini"
                    sig = inspect.signature(provider.generate)
                    if "history" in sig.parameters:
                        raw_reply = provider.generate(
                            system_prompt=ai_provider.COUNSEL_SYSTEM_PROMPT,
                            context=redacted_background,
                            user_message=redacted_content,
                            history=redacted_turns,
                        )
                    else:
                        redacted_context = redact(ctx["text"], known_names=known_names)
                        raw_reply = provider.generate(
                            system_prompt=ai_provider.COUNSEL_SYSTEM_PROMPT,
                            context=redacted_context,
                            user_message=redacted_content,
                        )
                    reply_text = redact(raw_reply, known_names=known_names)
                    try:
                        AIAuditRepository.record_audit(
                            db,
                            request_id=request_id,
                            user_id=user_id,
                            task_type="chat",
                            provider=provider_name,
                            status="ok",
                            detected_types=detected_types or None,
                            sent_fields=["message"],
                        )
                    except Exception:
                        logger.warning("counsel_audit_record_failed session_id=%s", session.id)
    else:
        gateway_res = PrivacyGateway.process_chat(
            db=db,
            user_id=user_id,
            message=content,
            request_id=request_id,
        )
        is_crisis = bool(gateway_res.is_crisis_signal)
        reply_text = gateway_res.reply

    conv = db.query(Conversation).filter(Conversation.id == session.id).first()
    if conv is None:
        conv = Conversation(id=session.id, user_id=user_id, title=session.title or "Phiên trò chuyện")
        db.add(conv)
        db.flush()

    user_msg = Message(
        conversation_id=conv.id,
        session_id=session.id,
        sender_type="user",
        content=encrypt_field(content),
        is_crisis_flag=is_crisis,
    )
    companion_msg = Message(
        conversation_id=conv.id,
        session_id=session.id,
        sender_type="companion",
        content=encrypt_field(reply_text),
        is_crisis_flag=is_crisis,
    )
    db.add(user_msg)
    db.add(companion_msg)
    db.commit()
    db.refresh(session)
    db.refresh(user_msg)
    db.refresh(companion_msg)
    return user_msg, companion_msg, bool(is_crisis)


def delete_session(db: Session, session: ChatSession) -> None:
    """Xóa phiên, tin nhắn, insight của phiên và tính lại daily_mood cho ngày đó."""
    user_id = session.user_id
    closed_day = to_utc_date(session.closed_at) if session.closed_at is not None else None
    conv = db.query(Conversation).filter(Conversation.id == session.id).first()
    db.query(UserMemory).filter(UserMemory.source_session_id == session.id).update(
        {"source_session_id": None}, synchronize_session=False
    )
    db.query(SessionInsight).filter(SessionInsight.session_id == session.id).delete(synchronize_session=False)
    db.query(Message).filter(Message.session_id == session.id).delete(synchronize_session=False)
    db.delete(session)
    if conv is not None:
        db.delete(conv)
    db.flush()
    if closed_day is not None:
        compute_daily_mood(db, user_id, closed_day)
    db.commit()


def serialize_session(session: ChatSession) -> dict:
    return {
        "id": session.id,
        "title": session.title or "",
        "mode": session.mode,
        "status": session.status,
        "started_at": session.started_at.isoformat() if session.started_at else None,
        "closed_at": session.closed_at.isoformat() if session.closed_at else None,
    }


def serialize_message(msg: Message) -> dict:
    return {
        "id": msg.id,
        "sender_type": msg.sender_type,
        "content": decrypt_field(msg.content) or "",
        "is_crisis_flag": bool(msg.is_crisis_flag),
        "created_at": msg.created_at.isoformat() if msg.created_at else None,
    }

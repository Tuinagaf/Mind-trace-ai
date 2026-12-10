"""Service quản lý phiên trò chuyện (`chat_sessions`: open/closed, không tự xóa)."""

import inspect
import json
import logging
from typing import Any, Dict, List, Tuple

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

WELLNESS_SHARE_MARKER = "\n\n__WELLNESS_SHARE__:"

_STRESS_TRIGGER_KEYWORDS: tuple[str, ...] = (
    "căng thẳng",
    "stress",
    "áp lực",
    "lo âu",
    "lo lắng",
    "mất ngủ",
    "khó ngủ",
    "kiệt sức",
    "quá tải",
    "mệt mỏi",
    "rất mệt",
    "buồn",
    "bất an",
    "hồi hộp",
    "cô đơn",
    "trống rỗng",
    "deadline",
    "thi cử",
    "chán nản",
    "bế tắc",
    "cang thang",
    "ap luc",
    "lo au",
    "mat ngu",
    "met moi",
)


def _detect_stress_and_suggest_exercises(
    db: Session,
    content: str,
    daily_moods: List[Dict[str, Any]],
) -> Tuple[bool, List[Dict[str, Any]], List[str]]:
    """Phát hiện tín hiệu căng thẳng/mệt mỏi và chọn 1-2 bài tập Lộ trình chăm sóc phù hợp."""
    from app.services.deep_questions_service import detect_topics_from_text
    from app.services.wellness_library import recommend_exercises_for_topics

    lower = (content or "").lower()
    text_stressed = any(kw in lower for kw in _STRESS_TRIGGER_KEYWORDS)
    recent_low_mood = bool(daily_moods and int(daily_moods[0].get("label", 3)) <= 2)
    topics = detect_topics_from_text(content)

    if not text_stressed and not recent_low_mood:
        return False, [], topics

    seed_topics = list(topics)
    if not seed_topics:
        seed_topics = ["anxiety"]
    raw_ex = recommend_exercises_for_topics(db, topics=seed_topics, limit=2)
    cards = [
        {
            "id": ex["id"],
            "title": ex["title"],
            "category": ex["category"],
            "duration_minutes": ex["duration_minutes"],
            "short_description": ex["short_description"],
            "video_url": ex.get("video_url"),
            "guide_steps": ex.get("guide_steps") or [],
            "target_audiences": ex.get("target_audiences") or [],
        }
        for ex in raw_ex
    ]
    return True, cards, topics


def _build_empathetic_local_reply(
    topics: List[str],
    suggested_exercises: List[Dict[str, Any]],
) -> str:
    """Phản hồi đồng cảm bám sát chủ đề khi Gemini tạm hết hạn mức (không dùng 1 câu rập khuôn)."""
    topic_lead = {
        "work": "Mình nghe thấy áp lực công việc đang đè nặng lên bạn khá nhiều lúc này.",
        "study": "Mình hiểu cảm giác căng thẳng khi phải xoay xở với bài vở và kỳ vọng học tập.",
        "sleep": "Nằm trằn trọc không ngủ được thật sự rất bào mòn sức lực cả cơ thể lẫn tâm trí.",
        "romance": "Những xáo trộn trong chuyện tình cảm luôn chạm rất sâu và khiến lòng mình chênh vênh.",
        "family": "Những áp lực từ chuyện gia đình thường khiến mình vừa thương vừa thấy khó thở.",
        "loneliness": "Cảm giác cô đơn, trống trải khi không biết chia sẻ cùng ai thật sự không hề dễ chịu chút nào.",
        "finance": "Nỗi lo về tài chính luôn âm ỉ khiến đầu óc rất khó thật sự thả lỏng.",
    }
    first_topic = topics[0] if topics else ""
    lead = topic_lead.get(
        first_topic,
        "Cảm ơn bạn đã tin tưởng mở lòng với mình — mình đang ở đây lắng nghe bạn thật trọn vẹn.",
    )
    if suggested_exercises:
        ex_title = suggested_exercises[0]["title"]
        ex_mins = suggested_exercises[0]["duration_minutes"]
        return (
            f"{lead} Bạn không cần phải giải quyết mọi thứ ngay lúc này đâu. "
            f"Nếu bạn thấy căng hoặc mệt, mình có chia sẻ kèm bài tập nhẹ '{ex_title}' ({ex_mins} phút) ngay bên dưới — "
            "bạn có thể thử tập chậm rãi hoặc kể thêm cho mình nghe điều gì đang làm bạn bận tâm nhất nhé."
        )
    return (
        f"{lead} Bạn cứ thong thả kể thêm chi tiết điều khiến bạn bận lòng nhất lúc này nhé, "
        "mình luôn ở đây lắng nghe bạn."
    )


def _split_wellness_share(raw_content: str) -> Tuple[str, List[Dict[str, Any]]]:
    if not raw_content or WELLNESS_SHARE_MARKER not in raw_content:
        return raw_content or "", []
    text_part, json_part = raw_content.split(WELLNESS_SHARE_MARKER, 1)
    try:
        parsed = json.loads(json_part.strip())
        if isinstance(parsed, list):
            return text_part.strip(), parsed
    except Exception:
        pass
    return text_part.strip(), []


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
                    is_stressed, suggested_exercises, detected_topics = _detect_stress_and_suggest_exercises(
                        db, content, ctx.get("daily_moods") or []
                    )
                    bg_with_exercises = redacted_background
                    if is_stressed and suggested_exercises:
                        ex_lines = [
                            f"- {ex['title']} ({ex['duration_minutes']} phút): {ex['short_description']}"
                            for ex in suggested_exercises
                        ]
                        ex_block = "[Bài tập Lộ trình chăm sóc có thể gợi ý khi người dùng căng thẳng]\n" + "\n".join(
                            ex_lines
                        )
                        bg_with_exercises = (
                            f"{redacted_background}\n\n{ex_block}" if redacted_background else ex_block
                        )

                    provider = ai_provider.get_ai_provider()
                    provider_name = "mock" if isinstance(provider, ai_provider.MockProvider) else "gemini"
                    sig = inspect.signature(provider.generate)
                    if "history" in sig.parameters:
                        raw_reply = provider.generate(
                            system_prompt=ai_provider.COUNSEL_SYSTEM_PROMPT,
                            context=bg_with_exercises,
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
                    if ai_provider.is_safe_fallback_reply(raw_reply):
                        raw_reply = _build_empathetic_local_reply(detected_topics, suggested_exercises)
                    reply_text = redact(raw_reply, known_names=known_names)
                    if is_stressed and suggested_exercises:
                        reply_text = f"{reply_text}{WELLNESS_SHARE_MARKER}{json.dumps(suggested_exercises, ensure_ascii=False)}"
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
    try:
        from app.services.stress_topic_service import StressTopicService

        StressTopicService.record_text_signals(
            db,
            user_id=user_id,
            text=content,
            source_type="companion_chat",
            commit=False,
        )
    except Exception:
        logger.warning("stress_topic_record_failed session_id=%s", session.id)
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
    raw = decrypt_field(msg.content) or ""
    clean_text, suggested_exercises = _split_wellness_share(raw)
    out = {
        "id": msg.id,
        "sender_type": msg.sender_type,
        "content": clean_text,
        "is_crisis_flag": bool(msg.is_crisis_flag),
        "created_at": msg.created_at.isoformat() if msg.created_at else None,
    }
    if suggested_exercises:
        out["suggested_exercises"] = suggested_exercises
    return out

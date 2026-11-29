"""Service hỏi sâu bằng AI (có gate consent ai_deep_questions, lọc PII, chặn từ cấm, >=5 lựa chọn, tối đa 8 vòng)."""

from __future__ import annotations

import json
import logging
import re
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.core.exceptions import AppException, ErrorCode
from app.models.base import utc_now
from app.models.companion import (
    ChatSession,
    ScreeningAnswer,
    ScreeningSessionResult,
    SessionInsight,
)
from app.repositories.identity_vault_repository import IdentityVaultRepository
from app.services import ai_provider, chat_session_service, screening_session_service
from app.services.consent_service import ConsentService

logger = logging.getLogger(__name__)

MAX_DEEP_ROUNDS = 8
MIN_OPTIONS_COUNT = 5

SCREENING_DISCLAIMER_VI = "Mô phỏng sàng lọc, không phải chẩn đoán"
ELEVATED_SUGGESTION_MESSAGE = (
    "Một số mục đang cao hơn bình thường. Đây là gợi ý sàng lọc, không phải chẩn đoán. "
    "Bạn nên trao đổi với chuyên gia."
)
MODERATE_SUGGESTION_MESSAGE = (
    "Một số dấu hiệu áp lực đang ở mức cần chú ý. Đây là gợi ý sàng lọc, không phải chẩn đoán. "
    "Bạn nên dành thời gian nghỉ ngơi hoặc trao đổi thêm với người tin cậy."
)
LOW_SUGGESTION_MESSAGE = (
    "Các mục ghi nhận hiện đang ở mức ổn định. Đây là gợi ý sàng lọc, không phải chẩn đoán. "
    "Hãy tiếp tục duy trì thói quen chăm sóc bản thân."
)

DEEP_QUESTIONS_SYSTEM_PROMPT = (
    "Bạn là trợ lý đặt câu hỏi làm rõ cảm xúc bằng tiếng Việt. "
    "QUY TẮC BẮT BUỘC: KHÔNG chẩn đoán, KHÔNG gọi tên bệnh lý tâm thần, KHÔNG kê đơn hay tư vấn dùng thuốc. "
    "Chỉ trả về duy nhất JSON hợp lệ có cấu trúc: "
    '{"question_vi": "...", "options": [{"option_code": "...", "label_vi": "...", "score": 0}]} '
    "với ít nhất 5 lựa chọn (score từ 0 đến 3)."
)

FORBIDDEN_TERMS: tuple[str, ...] = (
    "trầm cảm",
    "rối loạn lo âu",
    "rối loạn lưỡng cực",
    "tâm thần phân liệt",
    "chẩn đoán",
    "kê đơn",
    "uống thuốc",
    "bệnh lý",
    "bệnh tâm thần",
    "depression",
    "bipolar",
    "schizophrenia",
    "diagnosis",
    "disorder",
    "ptsd",
    "ocd",
    "adhd",
)

_STANDARD_FIVE_OPTIONS: List[Dict[str, Any]] = [
    {"option_code": "never", "label_vi": "Không hề", "score": 0},
    {"option_code": "rarely", "label_vi": "Hiếm khi (1–2 ngày)", "score": 1},
    {"option_code": "sometimes", "label_vi": "Thỉnh thoảng (vài ngày)", "score": 2},
    {"option_code": "often", "label_vi": "Thường xuyên (hơn nửa số ngày)", "score": 3},
    {"option_code": "almost_daily", "label_vi": "Gần như mỗi ngày", "score": 3},
]

_OPTION_SCORES: Dict[str, int] = {
    "never": 0,
    "rarely": 1,
    "sometimes": 2,
    "often": 3,
    "almost_daily": 3,
}

_FALLBACK_QUESTIONS: List[str] = [
    "Trong 2 tuần gần đây, cảm giác nặng lòng hoặc khó thư giãn xuất hiện với tần suất như thế nào?",
    "Giấc ngủ của bạn (khó vào giấc, tỉnh giữa đêm hoặc ngủ không sâu) có bị ảnh hưởng gần đây không?",
    "Bạn có thấy khó tập trung vào công việc, học tập hoặc sinh hoạt hằng ngày không?",
    "Mức năng lượng cơ thể của bạn trong ngày có thường xuyên cảm thấy cạn kiệt không?",
    "Những áp lực gần đây có khiến bạn giảm hứng thú với các hoạt động mình từng yêu thích không?",
    "Bạn có thường cảm thấy bồn chồn, lo lắng kéo dài về các việc sắp tới không?",
    "Khi gặp chuyện căng thẳng, bạn có cảm thấy khó chia sẻ cùng người xung quanh không?",
    "Cảm giác quá tải gần đây có ảnh hưởng đến nhịp sinh hoạt ăn uống hoặc nghỉ ngơi của bạn không?",
]

_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")
_PHONE_RE = re.compile(r"(?:\+?84|0)(?:[\s.\-]?\d){8,10}")
_ADDRESS_RE = re.compile(
    r"(?:số\s+\d+\s+đường\s+[^,.;\n]{1,40}|đường\s+[^,.;\n]{1,40}|"
    r"(?:phường|xã|quận|huyện|thành\s+phố|tp\.?|tỉnh)\s+[^,.;\n]{1,35})",
    flags=re.IGNORECASE,
)
_NAME_INTRO_RE = re.compile(
    r"(?:tên\s+(?:tôi|mình|em|anh|chị)\s+là|tôi\s+là|mình\s+là)\s+[^,.;\n]{2,40}",
    flags=re.IGNORECASE,
)


def scrub_pii(text: str, *, known_name: Optional[str] = None) -> str:
    """Loại email, số điện thoại, địa chỉ, tên trước khi gửi cho AI provider."""
    cleaned = text or ""
    if known_name and known_name.strip():
        cleaned = re.sub(re.escape(known_name.strip()), "[đã ẩn]", cleaned, flags=re.IGNORECASE)
    cleaned = _EMAIL_RE.sub("[đã ẩn]", cleaned)
    cleaned = _PHONE_RE.sub("[đã ẩn]", cleaned)
    cleaned = _ADDRESS_RE.sub("[đã ẩn]", cleaned)
    cleaned = _NAME_INTRO_RE.sub("[đã ẩn]", cleaned)
    return " ".join(cleaned.split())


def contains_forbidden_term(text: str) -> bool:
    lower = (text or "").lower()
    return any(term in lower for term in FORBIDDEN_TERMS)


def validate_question_payload(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Kiểm tra đầu ra câu hỏi từ AI: bắt buộc >= 5 lựa chọn và không chứa từ cấm."""
    if not isinstance(payload, dict):
        raise ValueError("Payload câu hỏi không hợp lệ.")
    q_text = str(payload.get("question_vi") or "").strip()
    if not q_text or contains_forbidden_term(q_text):
        raise ValueError("Câu hỏi rỗng hoặc vi phạm danh sách từ cấm.")

    raw_opts = payload.get("options")
    if not isinstance(raw_opts, list) or len(raw_opts) < MIN_OPTIONS_COUNT:
        raise ValueError(f"Cần tối thiểu {MIN_OPTIONS_COUNT} lựa chọn.")

    cleaned_opts: List[Dict[str, Any]] = []
    seen_codes = set()
    for idx, opt in enumerate(raw_opts):
        if not isinstance(opt, dict):
            raise ValueError("Lựa chọn không hợp lệ.")
        code = str(opt.get("option_code") or f"opt_{idx + 1}").strip()[:40]
        label = str(opt.get("label_vi") or "").strip()
        if not code or not label or code in seen_codes or contains_forbidden_term(label):
            raise ValueError("Lựa chọn thiếu nội dung, trùng mã hoặc chứa từ cấm.")
        seen_codes.add(code)
        raw_score = opt.get("score", min(idx, 3))
        try:
            score_val = max(0, min(3, int(raw_score)))
        except (TypeError, ValueError):
            score_val = 1
        cleaned_opts.append({"option_code": code, "label_vi": label, "score": score_val})

    return {"question_vi": q_text, "options": cleaned_opts}


def _fallback_question(round_index: int) -> Dict[str, Any]:
    q_text = _FALLBACK_QUESTIONS[round_index % len(_FALLBACK_QUESTIONS)]
    return {
        "item_code": f"dq_{round_index + 1}",
        "question_vi": q_text,
        "options": list(_STANDARD_FIVE_OPTIONS),
    }


def _generate_safe_question(round_index: int, scrubbed_context: str, scrubbed_message: str) -> Dict[str, Any]:
    provider = ai_provider.get_ai_provider()
    try:
        raw_output = provider.generate(
            system_prompt=DEEP_QUESTIONS_SYSTEM_PROMPT,
            context=scrubbed_context,
            user_message=scrubbed_message,
        )
    except Exception as exc:
        logger.warning("deep_questions_provider_error exc_type=%s", type(exc).__name__)
        return _fallback_question(round_index)

    try:
        parsed = json.loads(raw_output)
        validated = validate_question_payload(parsed)
        return {
            "item_code": f"dq_{round_index + 1}",
            "question_vi": validated["question_vi"],
            "options": validated["options"],
        }
    except Exception:
        return _fallback_question(round_index)


def _require_deep_consent(db: Session, user_id: str) -> None:
    if not ConsentService.is_granted(db, user_id, "ai_deep_questions"):
        raise AppException(
            status_code=403,
            code=ErrorCode.AUTH_FORBIDDEN,
            message="Bạn cần bật đồng ý 'Câu hỏi gợi mở sâu từ AI' trong Cài đặt quyền riêng tư để sử dụng tính năng này.",
        )


def _message_for_level(level_code: str) -> str:
    if level_code == "elevated":
        return ELEVATED_SUGGESTION_MESSAGE
    if level_code == "moderate":
        return MODERATE_SUGGESTION_MESSAGE
    return LOW_SUGGESTION_MESSAGE


def _serialize_deep_result(db: Session, result: ScreeningSessionResult) -> Dict[str, Any]:
    items_map = dict(result.items_json or {})
    payload: Dict[str, Any] = {
        "session_id": result.session_id,
        "level_code": result.level_code,
        "referral_recommended": bool(result.referral_recommended),
        "message": _message_for_level(result.level_code),
        "disclaimer": SCREENING_DISCLAIMER_VI,
        "rounds_completed": len(items_map),
        "created_at": result.created_at.isoformat() if result.created_at else None,
    }
    if result.level_code == "elevated":
        payload["suggested_professionals"] = (
            screening_session_service._get_verified_professional_suggestions(db)
        )
    return payload


def start_deep_session(db: Session, user_id: str, statement: str) -> Dict[str, Any]:
    _require_deep_consent(db, user_id)

    raw_statement = (statement or "").strip()
    if not raw_statement or len(raw_statement) > 2000:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Nội dung chia sẻ phải có độ dài từ 1 đến 2000 ký tự.",
        )

    identity = IdentityVaultRepository.get_decrypted_identity(db, user_id) or {}
    known_name = identity.get("full_name")
    scrubbed_statement = scrub_pii(raw_statement, known_name=known_name)

    session = chat_session_service.create_session(db, user_id=user_id, mode="screening")
    session.title = scrubbed_statement[:60]
    db.commit()
    db.refresh(session)

    question = _generate_safe_question(0, "", scrubbed_statement)
    return {
        "session_id": session.id,
        "round": 1,
        "max_rounds": MAX_DEEP_ROUNDS,
        "disclaimer": SCREENING_DISCLAIMER_VI,
        "question": question,
    }


def answer_deep_question(
    db: Session,
    user_id: str,
    session_id: str,
    option_code: str,
) -> Dict[str, Any]:
    _require_deep_consent(db, user_id)

    clean_opt = (option_code or "").strip()[:40]
    if not clean_opt:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Vui lòng chọn một đáp án hợp lệ.",
        )

    session = (
        db.query(ChatSession)
        .filter(
            ChatSession.id == session_id,
            ChatSession.user_id == user_id,
            ChatSession.mode == "screening",
        )
        .first()
    )
    if session is None:
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy phiên hỏi sâu.",
        )
    if session.status != "open":
        raise AppException(
            status_code=409,
            code=ErrorCode.IDEMPOTENCY_CONFLICT,
            message="Phiên hỏi sâu đã kết thúc.",
        )

    existing_answers = (
        db.query(ScreeningAnswer)
        .filter(ScreeningAnswer.session_id == session.id)
        .order_by(ScreeningAnswer.created_at.asc())
        .all()
    )
    round_num = len(existing_answers) + 1
    if round_num > MAX_DEEP_ROUNDS:
        raise AppException(
            status_code=409,
            code=ErrorCode.IDEMPOTENCY_CONFLICT,
            message="Phiên hỏi sâu đã đạt tối đa 8 vòng.",
        )

    score = _OPTION_SCORES.get(clean_opt, 1)
    now = utc_now()
    db.add(
        ScreeningAnswer(
            session_id=session.id,
            item_code=f"dq_{round_num}",
            option_code=clean_opt,
            score=score,
            created_at=now,
        )
    )
    db.flush()

    all_answers = (
        db.query(ScreeningAnswer)
        .filter(ScreeningAnswer.session_id == session.id)
        .order_by(ScreeningAnswer.created_at.asc())
        .all()
    )
    answered_count = len(all_answers)

    if answered_count >= MAX_DEEP_ROUNDS:
        total_score = sum(int(a.score) for a in all_answers)
        items_map = {a.item_code: int(a.score) for a in all_answers}
        if total_score >= 12:
            level_code = "elevated"
            mood_label = 2
            sentiment_score = -0.5
        elif total_score >= 6:
            level_code = "moderate"
            mood_label = 3
            sentiment_score = -0.1
        else:
            level_code = "low"
            mood_label = 4
            sentiment_score = 0.4

        result = ScreeningSessionResult(
            session_id=session.id,
            total_score=total_score,
            level_code=level_code,
            referral_recommended=(level_code == "elevated"),
            items_json=items_map,
            scale_note=None,
            created_at=now,
        )
        db.add(result)

        insight = (
            db.query(SessionInsight)
            .filter(SessionInsight.session_id == session.id)
            .first()
        )
        if insight is None:
            db.add(
                SessionInsight(
                    session_id=session.id,
                    user_id=user_id,
                    score=sentiment_score,
                    label=mood_label,
                    topics=["deep_questions"],
                    summary=_message_for_level(level_code),
                    created_at=now,
                )
            )

        session.status = "closed"
        session.closed_at = now
        db.commit()
        db.refresh(result)
        return {
            "completed": True,
            "session_id": session.id,
            "round": answered_count,
            "max_rounds": MAX_DEEP_ROUNDS,
            "result": _serialize_deep_result(db, result),
        }

    db.commit()

    chosen_summary = ", ".join(f"{a.item_code}={a.option_code}" for a in all_answers)
    scrubbed_ctx = scrub_pii(f"Chủ đề: {session.title or ''}. Đã chọn: {chosen_summary}")
    next_q = _generate_safe_question(answered_count, scrubbed_ctx, f"Lựa chọn gần nhất: {clean_opt}")
    return {
        "completed": False,
        "session_id": session.id,
        "round": answered_count + 1,
        "max_rounds": MAX_DEEP_ROUNDS,
        "disclaimer": SCREENING_DISCLAIMER_VI,
        "question": next_q,
    }


def get_deep_result(db: Session, user_id: str, session_id: str) -> Dict[str, Any]:
    _require_deep_consent(db, user_id)
    session = (
        db.query(ChatSession)
        .filter(
            ChatSession.id == session_id,
            ChatSession.user_id == user_id,
            ChatSession.mode == "screening",
        )
        .first()
    )
    if session is None:
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy phiên hỏi sâu.",
        )
    result = (
        db.query(ScreeningSessionResult)
        .filter(ScreeningSessionResult.session_id == session.id)
        .first()
    )
    if result is None:
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Phiên hỏi sâu chưa hoàn tất.",
        )
    return _serialize_deep_result(db, result)

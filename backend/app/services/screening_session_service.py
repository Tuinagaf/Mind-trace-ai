"""Service cho phiên sàng lọc hướng dẫn (không chẩn đoán, không tự ghi user_memory/notifications)."""

from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.core.encryption import decrypt_field
from app.core.exceptions import AppException, ErrorCode
from app.core.screening_flow import (
    ELEVATED_MESSAGE,
    MAX_SCREENING_ROUNDS,
    MIN_ITEMS_TO_COMPLETE,
    SCREENING_ITEMS,
    SCREENING_SCALE_CODE,
    UNVERIFIED_SCALE_NOTE,
    default_level_for_score,
    get_item_option,
)
from app.models.base import utc_now
from app.models.companion import ChatSession, ScreeningAnswer, ScreeningSessionResult
from app.models.professional import Professional
from app.models.screening_scale import ScreeningScale
from app.models.user import User
from app.services import chat_session_service

_ALLOWED_LEVELS = frozenset({"low", "moderate", "elevated"})


def _get_screening_session_or_404(db: Session, user_id: str, session_id: str) -> ChatSession:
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
            message="Không tìm thấy phiên sàng lọc.",
        )
    return session


def _resolve_level_and_note(db: Session, total_score: int) -> Tuple[str, Optional[str]]:
    """Tra ngưỡng từ screening_scales (status='published') nếu có; ngược lại dùng mặc định."""
    latest_ver = (
        db.query(func.max(ScreeningScale.version))
        .filter(
            ScreeningScale.scale_code == SCREENING_SCALE_CODE,
            ScreeningScale.status == "published",
        )
        .scalar()
    )
    if latest_ver:
        matched = (
            db.query(ScreeningScale)
            .filter(
                ScreeningScale.scale_code == SCREENING_SCALE_CODE,
                ScreeningScale.status == "published",
                ScreeningScale.version == latest_ver,
                ScreeningScale.min_score <= total_score,
                ScreeningScale.max_score >= total_score,
            )
            .first()
        )
        if matched is not None:
            raw_label = (matched.level_label or "").strip().lower()
            level_code = raw_label if raw_label in _ALLOWED_LEVELS else default_level_for_score(total_score)
            return level_code, None

    return default_level_for_score(total_score), UNVERIFIED_SCALE_NOTE


def _get_verified_professional_suggestions(db: Session, limit: int = 5) -> List[Dict[str, Any]]:
    pros = (
        db.query(Professional)
        .options(joinedload(Professional.user).joinedload(User.identity_vault))
        .filter(Professional.is_verified.is_(True))
        .order_by(Professional.created_at.desc())
        .limit(limit)
        .all()
    )
    out: List[Dict[str, Any]] = []
    for p in pros:
        display_name = "Chuyên gia"
        if p.user and p.user.identity_vault and p.user.identity_vault.full_name_encrypted:
            display_name = decrypt_field(p.user.identity_vault.full_name_encrypted) or "Chuyên gia"
        out.append(
            {
                "id": p.id,
                "display_name": display_name,
                "title": p.title,
            }
        )
    return out


def serialize_result(db: Session, result: ScreeningSessionResult) -> Dict[str, Any]:
    payload: Dict[str, Any] = {
        "session_id": result.session_id,
        "total_score": int(result.total_score),
        "level_code": result.level_code,
        "referral_recommended": bool(result.referral_recommended),
        "items": dict(result.items_json or {}),
        "scale_note": result.scale_note,
        "created_at": result.created_at.isoformat() if result.created_at else None,
    }
    if result.level_code == "elevated":
        payload["message"] = ELEVATED_MESSAGE
        payload["suggested_professionals"] = _get_verified_professional_suggestions(db)
    return payload


def start_screening_session(db: Session, user_id: str) -> Dict[str, Any]:
    session = chat_session_service.create_session(db, user_id=user_id, mode="screening")
    return {
        "session": chat_session_service.serialize_session(session),
        "max_rounds": MAX_SCREENING_ROUNDS,
        "min_items": MIN_ITEMS_TO_COMPLETE,
        "question": SCREENING_ITEMS[0],
    }


def submit_screening_answer(
    db: Session,
    user_id: str,
    session_id: str,
    item_code: str,
    option_code: str,
) -> Dict[str, Any]:
    session = _get_screening_session_or_404(db, user_id, session_id)
    if session.status != "open":
        raise AppException(
            status_code=409,
            code=ErrorCode.IDEMPOTENCY_CONFLICT,
            message="Phiên sàng lọc đã đóng.",
        )

    opt = get_item_option(item_code, option_code)
    if opt is None:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Mã mục hoặc mã lựa chọn không hợp lệ.",
        )

    now = utc_now()
    existing_ans = (
        db.query(ScreeningAnswer)
        .filter(
            ScreeningAnswer.session_id == session.id,
            ScreeningAnswer.item_code == item_code,
        )
        .first()
    )
    if existing_ans is None:
        db.add(
            ScreeningAnswer(
                session_id=session.id,
                item_code=item_code,
                option_code=option_code,
                score=int(opt["score"]),
                created_at=now,
            )
        )
    else:
        existing_ans.option_code = option_code
        existing_ans.score = int(opt["score"])
        existing_ans.created_at = now
    db.flush()

    answers = (
        db.query(ScreeningAnswer)
        .filter(ScreeningAnswer.session_id == session.id)
        .all()
    )
    answered_codes = {a.item_code for a in answers}
    answered_count = len(answered_codes)

    if answered_count >= MIN_ITEMS_TO_COMPLETE or answered_count >= MAX_SCREENING_ROUNDS:
        total_score = sum(int(a.score) for a in answers)
        items_map = {a.item_code: int(a.score) for a in answers}
        level_code, scale_note = _resolve_level_and_note(db, total_score)
        referral_recommended = level_code == "elevated"

        result = (
            db.query(ScreeningSessionResult)
            .filter(ScreeningSessionResult.session_id == session.id)
            .first()
        )
        if result is None:
            result = ScreeningSessionResult(
                session_id=session.id,
                total_score=total_score,
                level_code=level_code,
                referral_recommended=referral_recommended,
                items_json=items_map,
                scale_note=scale_note,
                created_at=now,
            )
            db.add(result)
        else:
            result.total_score = total_score
            result.level_code = level_code
            result.referral_recommended = referral_recommended
            result.items_json = items_map
            result.scale_note = scale_note
        db.flush()

        closed_session = chat_session_service.close_session(db, session)
        db.refresh(result)
        return {
            "completed": True,
            "session": chat_session_service.serialize_session(closed_session),
            "answered_count": answered_count,
            "result": serialize_result(db, result),
        }

    db.commit()
    next_q = next((item for item in SCREENING_ITEMS if item["item_code"] not in answered_codes), None)
    return {
        "completed": False,
        "session": chat_session_service.serialize_session(session),
        "answered_count": answered_count,
        "max_rounds": MAX_SCREENING_ROUNDS,
        "next_question": next_q,
    }


def get_screening_result(db: Session, user_id: str, session_id: str) -> Dict[str, Any]:
    session = _get_screening_session_or_404(db, user_id, session_id)
    result = (
        db.query(ScreeningSessionResult)
        .filter(ScreeningSessionResult.session_id == session.id)
        .first()
    )
    if result is None:
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Chưa có kết quả cho phiên sàng lọc này.",
        )
    return serialize_result(db, result)

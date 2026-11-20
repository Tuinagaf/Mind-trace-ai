import hashlib
import logging
from typing import Optional, Sequence
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.encryption import decrypt_field
from app.models.models import ConversationStressSignal, Message
from app.repositories.consent_repository import ConsentRepository
from app.services.crisis_service import CrisisService
from app.services.stress_scorer import MockStressScorer, StressScorer

logger = logging.getLogger(__name__)

MIN_MESSAGES_PER_PHASE = 3
MIN_CONFIDENCE_THRESHOLD = 0.5


def _hash_messages(messages: Sequence[str]) -> str:
    joined = "\n".join(messages).encode("utf-8")
    return hashlib.sha256(joined).hexdigest()


class ConversationStressService:
    @staticmethod
    def evaluate_and_record(
        db: Session,
        *,
        user_id: str,
        conversation_id: str,
        scorer: Optional[StressScorer] = None,
        enabled_override: Optional[bool] = None,
    ) -> Optional[ConversationStressSignal]:
        enabled = settings.AI_STRESS_SCORING_ENABLED if enabled_override is None else enabled_override
        if not enabled:
            return None

        # 1. Kiểm tra consent ai_sharing trước
        consent = ConsentRepository.get_map_for_user(db, user_id).get("ai_sharing")
        if not consent or not consent.accepted:
            logger.info(
                "conversation_stress_skipped conversation_id=%s reason=missing_consent",
                conversation_id,
            )
            return None

        # Lấy toàn bộ tin nhắn của user trong hội thoại theo thứ tự thời gian
        user_msgs = (
            db.query(Message.content, Message.is_crisis_flag)
            .filter(
                Message.conversation_id == conversation_id,
                Message.sender_type == "user",
            )
            .order_by(Message.created_at.asc(), Message.id.asc())
            .all()
        )
        try:
            contents = [decrypt_field(m[0]) or "" for m in user_msgs]
        except Exception as exc:
            logger.error(
                "conversation_stress_decrypt_failed conversation_id=%s exc_type=%s",
                conversation_id,
                type(exc).__name__,
            )
            return None
        if len(contents) < MIN_MESSAGES_PER_PHASE:
            logger.info(
                "conversation_stress_skipped conversation_id=%s reason=insufficient_messages count=%d",
                conversation_id,
                len(contents),
            )
            return None

        # 2. Kiểm tra khủng hoảng trước
        has_crisis = any(bool(m[1]) for m in user_msgs) or any(
            CrisisService.detect_crisis_signal(txt)[0] for txt in contents
        )

        # Xác định phase:
        # - Khi mới đủ 3 tin đầu -> ghi "before"
        # - Khi có >= 6 tin (3 tin đầu + 3 tin cuối) -> ghi "after" nếu chưa có "after"
        existing_phases = {
            row[0]
            for row in db.query(ConversationStressSignal.phase)
            .filter(
                ConversationStressSignal.user_id == user_id,
                ConversationStressSignal.conversation_id == conversation_id,
            )
            .all()
        }

        if "before" not in existing_phases:
            phase = "before"
            slice_msgs = contents[:MIN_MESSAGES_PER_PHASE]
        elif len(contents) >= MIN_MESSAGES_PER_PHASE * 2 and "after" not in existing_phases:
            phase = "after"
            slice_msgs = contents[-MIN_MESSAGES_PER_PHASE:]
        else:
            return None

        input_hash = _hash_messages(slice_msgs)

        if has_crisis:
            record = ConversationStressSignal(
                user_id=user_id,
                conversation_id=conversation_id,
                phase=phase,
                score_1_5=None,
                confidence=1.0,
                label="crisis_suppressed",
                model_version="crisis-guard-v1",
                prompt_version="p1b3-v1",
                input_hash=input_hash,
                is_crisis_flagged=True,
            )
            db.add(record)
            db.commit()
            db.refresh(record)
            logger.info(
                "conversation_stress_recorded conversation_id=%s phase=%s is_crisis=true has_score=false",
                conversation_id,
                phase,
            )
            return record

        active_scorer = scorer or MockStressScorer()
        scored = active_scorer.score_messages(slice_msgs, phase=phase)
        final_score = scored.score_1_5 if scored.confidence >= MIN_CONFIDENCE_THRESHOLD else None

        record = ConversationStressSignal(
            user_id=user_id,
            conversation_id=conversation_id,
            phase=phase,
            score_1_5=final_score,
            confidence=scored.confidence,
            label=scored.label,
            model_version=scored.model_version,
            prompt_version=scored.prompt_version,
            input_hash=input_hash,
            is_crisis_flagged=False,
        )
        db.add(record)
        db.commit()
        db.refresh(record)
        logger.info(
            "conversation_stress_recorded conversation_id=%s phase=%s is_crisis=false has_score=%s",
            conversation_id,
            phase,
            "true" if final_score is not None else "false",
        )
        return record

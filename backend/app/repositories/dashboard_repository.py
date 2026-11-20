from datetime import datetime
from typing import List, Optional, Tuple
from sqlalchemy.orm import Session

from app.models.models import ConversationStressSignal, EmotionCheckin, ScreeningResult


class DashboardRepository:
    @staticmethod
    def get_checkins_since(
        db: Session, user_id: str, since_utc: datetime
    ) -> List[Tuple[int, Optional[int], str, datetime]]:
        return (
            db.query(
                EmotionCheckin.mood_score,
                EmotionCheckin.stress_level,
                EmotionCheckin.mood_label,
                EmotionCheckin.created_at,
            )
            .filter(
                EmotionCheckin.user_id == user_id,
                EmotionCheckin.created_at >= since_utc,
            )
            .all()
        )

    @staticmethod
    def get_last_screening(db: Session, user_id: str) -> Optional[ScreeningResult]:
        return (
            db.query(ScreeningResult)
            .filter(ScreeningResult.user_id == user_id)
            .order_by(ScreeningResult.created_at.desc())
            .first()
        )

    @staticmethod
    def get_conversation_stress_signals_since(
        db: Session, user_id: str, since_utc: datetime
    ) -> List[Tuple[str, str, Optional[int], bool, datetime]]:
        return (
            db.query(
                ConversationStressSignal.conversation_id,
                ConversationStressSignal.phase,
                ConversationStressSignal.score_1_5,
                ConversationStressSignal.is_crisis_flagged,
                ConversationStressSignal.created_at,
            )
            .filter(
                ConversationStressSignal.user_id == user_id,
                ConversationStressSignal.created_at >= since_utc,
            )
            .all()
        )

    @staticmethod
    def create_checkin(
        db: Session,
        *,
        user_id: str,
        mood_score: int,
        mood_label: str,
        energy_level: int,
        stress_level: Optional[int],
        note: Optional[str],
        tz_name: Optional[str] = None,
        local_day: Optional[str] = None,
        tz_source: str = "unknown",
        created_at: Optional[datetime] = None,
    ) -> EmotionCheckin:
        checkin = EmotionCheckin(
            user_id=user_id,
            mood_score=mood_score,
            mood_label=mood_label,
            energy_level=energy_level,
            stress_level=stress_level,
            note=note,
            tz_name=tz_name,
            local_day=local_day,
            tz_source=tz_source,
            **({"created_at": created_at} if created_at is not None else {}),
        )
        db.add(checkin)
        db.commit()
        db.refresh(checkin)
        return checkin

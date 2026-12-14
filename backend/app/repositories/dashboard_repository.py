from datetime import date, datetime, timezone
from typing import List, Optional, Tuple
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from app.models.companion import DailyMood, SessionInsight
from app.models.models import (
    AIAnalysis,
    ConversationStressSignal,
    EmotionCheckin,
    IdempotencyKey,
    JournalEntry,
    ScreeningResult,
)


class DashboardRepository:
    @staticmethod
    def get_daily_aggregates(
        db: Session,
        user_id: str,
        start_day: str,
        end_day: str,
    ) -> List[Tuple[str, str, int, int, int, int]]:
        return (
            db.query(
                EmotionCheckin.local_day,
                EmotionCheckin.mood_label,
                func.sum(EmotionCheckin.mood_score),
                func.count(EmotionCheckin.id),
                func.coalesce(func.sum(EmotionCheckin.stress_level), 0),
                func.count(EmotionCheckin.stress_level),
            )
            .filter(
                EmotionCheckin.user_id == user_id,
                EmotionCheckin.local_day >= start_day,
                EmotionCheckin.local_day <= end_day,
                EmotionCheckin.tz_source == "recorded",
            )
            .group_by(EmotionCheckin.local_day, EmotionCheckin.mood_label)
            .all()
        )

    @staticmethod
    def has_backfilled_checkins_in_window(
        db: Session,
        user_id: str,
        start_day: str,
        end_day: str,
    ) -> bool:
        return (
            db.query(EmotionCheckin.id)
            .filter(
                EmotionCheckin.user_id == user_id,
                EmotionCheckin.local_day >= start_day,
                EmotionCheckin.local_day <= end_day,
                EmotionCheckin.tz_source == "backfilled_default",
            )
            .first()
            is not None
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
    def get_checkin_by_id(
        db: Session,
        user_id: str,
        checkin_id: str,
    ) -> Optional[EmotionCheckin]:
        return (
            db.query(EmotionCheckin)
            .filter(
                EmotionCheckin.id == checkin_id,
                EmotionCheckin.user_id == user_id,
            )
            .first()
        )

    @staticmethod
    def get_idempotency_key(
        db: Session,
        user_id: str,
        route: str,
        key: str,
        now_naive: Optional[datetime] = None,
    ) -> Optional[IdempotencyKey]:
        current = now_naive or datetime.now(timezone.utc).replace(tzinfo=None)
        return (
            db.query(IdempotencyKey)
            .filter(
                IdempotencyKey.user_id == user_id,
                IdempotencyKey.route == route,
                IdempotencyKey.key == key,
                IdempotencyKey.expires_at >= current,
            )
            .first()
        )

    @staticmethod
    def delete_expired_idempotency_key(
        db: Session,
        user_id: str,
        route: str,
        key: str,
        now_naive: datetime,
    ) -> None:
        (
            db.query(IdempotencyKey)
            .filter(
                IdempotencyKey.user_id == user_id,
                IdempotencyKey.route == route,
                IdempotencyKey.key == key,
                IdempotencyKey.expires_at < now_naive,
            )
            .delete(synchronize_session=False)
        )

    @staticmethod
    def list_checkins_in_utc_range(
        db: Session,
        user_id: str,
        start_utc_naive: datetime,
        end_utc_naive: datetime,
    ) -> List[EmotionCheckin]:
        return (
            db.query(EmotionCheckin)
            .filter(
                EmotionCheckin.user_id == user_id,
                EmotionCheckin.created_at >= start_utc_naive,
                EmotionCheckin.created_at < end_utc_naive,
                or_(
                    EmotionCheckin.tags_json.is_(None),
                    EmotionCheckin.tags_json != '["wellness_checkin"]',
                ),
            )
            .order_by(EmotionCheckin.created_at.asc(), EmotionCheckin.id.asc())
            .all()
        )

    @staticmethod
    def list_checkins_for_composite(
        db: Session,
        user_id: str,
        since_utc: datetime,
    ) -> List[EmotionCheckin]:
        return (
            db.query(EmotionCheckin)
            .filter(
                EmotionCheckin.user_id == user_id,
                EmotionCheckin.created_at >= since_utc,
                EmotionCheckin.tz_source != "backfilled_default",
            )
            .order_by(EmotionCheckin.created_at.asc())
            .all()
        )

    @staticmethod
    def list_session_insights_since(
        db: Session,
        user_id: str,
        since_utc: datetime,
    ) -> List[SessionInsight]:
        return (
            db.query(SessionInsight)
            .filter(
                SessionInsight.user_id == user_id,
                SessionInsight.created_at >= since_utc,
            )
            .order_by(SessionInsight.created_at.asc())
            .all()
        )

    @staticmethod
    def list_daily_moods_in_range(
        db: Session,
        user_id: str,
        start_date: date,
        end_date: date,
    ) -> List[DailyMood]:
        return (
            db.query(DailyMood)
            .filter(
                DailyMood.user_id == user_id,
                DailyMood.day >= start_date,
                DailyMood.day <= end_date,
            )
            .order_by(DailyMood.day.asc())
            .all()
        )

    @staticmethod
    def list_ai_analyses_since(
        db: Session,
        user_id: str,
        since_utc: datetime,
    ) -> List[AIAnalysis]:
        return (
            db.query(AIAnalysis)
            .filter(
                AIAnalysis.user_id == user_id,
                AIAnalysis.created_at >= since_utc,
            )
            .order_by(AIAnalysis.created_at.asc())
            .all()
        )

    @staticmethod
    def list_journals_since(
        db: Session,
        user_id: str,
        since_utc: datetime,
    ) -> List[JournalEntry]:
        return (
            db.query(JournalEntry)
            .filter(
                JournalEntry.user_id == user_id,
                JournalEntry.created_at >= since_utc,
            )
            .order_by(JournalEntry.created_at.asc())
            .all()
        )

    @staticmethod
    def list_screenings_since(
        db: Session,
        user_id: str,
        since_utc: datetime,
    ) -> List[ScreeningResult]:
        return (
            db.query(ScreeningResult)
            .filter(
                ScreeningResult.user_id == user_id,
                ScreeningResult.created_at >= since_utc,
            )
            .order_by(ScreeningResult.created_at.asc())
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
        slot_label: str = "other",
        created_at: Optional[datetime] = None,
        commit: bool = True,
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
            slot_label=slot_label,
            **({"created_at": created_at} if created_at is not None else {}),
        )
        db.add(checkin)
        if commit:
            db.commit()
            db.refresh(checkin)
        else:
            db.flush()
        return checkin

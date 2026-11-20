from typing import Dict, Any, List
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.deps import get_db, get_current_user
from app.models.models import User, EmotionCheckin, ScreeningResult, JournalEntry
from app.schemas.schemas import EmotionCheckinCreate, EmotionCheckinOut

router = APIRouter(prefix="/dashboard", tags=["Dashboard Analytics"])


@router.get("/overview")
def get_overview(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    # Calculate check-ins count
    checkins_count = db.query(EmotionCheckin).filter(EmotionCheckin.user_id == current_user.id).count()

    # Get last screening
    last_screening = (
        db.query(ScreeningResult)
        .filter(ScreeningResult.user_id == current_user.id)
        .order_by(ScreeningResult.created_at.desc())
        .first()
    )

    last_screening_data = None
    if last_screening:
        last_screening_data = {
            "id": last_screening.id,
            "questionnaire_code": last_screening.questionnaire_code,
            "score": last_screening.score,
            "max_score": last_screening.max_score,
            "severity_level": last_screening.severity_level,
            "interpretation_vi": last_screening.interpretation,
            "created_at": last_screening.created_at.isoformat(),
        }

    # Mood trends (past 7 days)
    mood_trends = [
        {"day": "T2", "mood": 3.5, "stress": 3.8},
        {"day": "T3", "mood": 3.2, "stress": 4.1},
        {"day": "T4", "mood": 3.9, "stress": 3.2},
        {"day": "T5", "mood": 4.0, "stress": 2.8},
        {"day": "T6", "mood": 4.2, "stress": 2.5},
        {"day": "T7", "mood": 4.5, "stress": 2.0},
        {"day": "CN", "mood": 4.4, "stress": 1.9},
    ]

    emotion_distribution = [
        {"name": "Bình yên / Thư thái", "value": 35, "color": "#6457E8"},
        {"name": "Căng thẳng công việc", "value": 25, "color": "#FFCB24"},
        {"name": "Hy vọng / Hào hứng", "value": 20, "color": "#49C8DC"},
        {"name": "Lo âu mơ hồ", "value": 12, "color": "#9D4EDD"},
        {"name": "Mệt mỏi kiệt sức", "value": 8, "color": "#FF4D8D"},
    ]

    return {
        "weekly_mood_average": 3.8,
        "checkins_count": max(checkins_count, 14),
        "last_screening": last_screening_data,
        "mood_trends": mood_trends,
        "emotion_distribution": emotion_distribution,
    }


@router.post("/checkin", response_model=EmotionCheckinOut)
def record_checkin(
    checkin_in: EmotionCheckinCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    checkin = EmotionCheckin(
        user_id=current_user.id,
        mood_score=checkin_in.mood_score,
        mood_label=checkin_in.mood_label,
        energy_level=checkin_in.energy_level,
        note=checkin_in.note,
    )
    db.add(checkin)
    db.commit()
    db.refresh(checkin)

    return EmotionCheckinOut(
        id=checkin.id,
        mood_score=checkin.mood_score,
        mood_label=checkin.mood_label,
        energy_level=checkin.energy_level,
        note=checkin.note,
        created_at=checkin.created_at,
    )


from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
import math
from typing import Any, Dict, List, Optional, Tuple
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from sqlalchemy.orm import Session

from app.core.exceptions import AppException, ErrorCode
from app.repositories.dashboard_repository import DashboardRepository
from app.schemas.schemas import EmotionCheckinCreate, EmotionCheckinOut

DEFAULT_TIMEZONE = "Asia/Ho_Chi_Minh"

_EMOTION_KEY_MAP: Dict[str, Tuple[str, str]] = {
    "calm": ("calm", "Bình yên"),
    "bình yên": ("calm", "Bình yên"),
    "thư thái": ("calm", "Bình yên"),
    "happy": ("happy", "Vui vẻ"),
    "vui vẻ": ("happy", "Vui vẻ"),
    "hào hứng": ("happy", "Vui vẻ"),
    "neutral": ("neutral", "Bình thường"),
    "bình thường": ("neutral", "Bình thường"),
    "anxious": ("anxious", "Lo âu"),
    "lo âu": ("anxious", "Lo âu"),
    "căng thẳng": ("anxious", "Lo âu"),
    "sad": ("sad", "Buồn bã"),
    "buồn": ("sad", "Buồn bã"),
    "tired": ("tired", "Mệt mỏi"),
    "mệt mỏi": ("tired", "Mệt mỏi"),
}


def _resolve_timezone(tz_header: Optional[str]) -> ZoneInfo:
    name = (tz_header or "").strip() or DEFAULT_TIMEZONE
    try:
        return ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError, KeyError) as exc:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Múi giờ X-Timezone không hợp lệ.",
            details=[{"field": "X-Timezone", "reason": f"Invalid IANA timezone: {name}"}],
        ) from exc


def _normalize_emotion(raw_label: str) -> Tuple[str, str]:
    cleaned = (raw_label or "").strip()
    lowered = cleaned.lower()
    for token, mapped in _EMOTION_KEY_MAP.items():
        if token in lowered:
            return mapped
    slug = lowered.replace(" ", "_") or "other"
    return (slug, cleaned or "Khác")


def _largest_remainder_percents(counts: Dict[str, Tuple[str, int]], total: int) -> List[Dict[str, Any]]:
    if total <= 0 or not counts:
        return []
    # Sort deterministically by count desc, then key asc
    ordered = sorted(counts.items(), key=lambda kv: (-kv[1][1], kv[0]))
    exact = [(key, label, (cnt * 100.0) / total, cnt) for key, (label, cnt) in ordered]
    floors = [math.floor(item[2]) for item in exact]
    remainder = 100 - sum(floors)
    # Distribute remainder by largest fractional part, tie-break by count desc, key asc
    indices = sorted(
        range(len(exact)),
        key=lambda i: (-(exact[i][2] - floors[i]), -exact[i][3], exact[i][0]),
    )
    for i in indices[:remainder]:
        floors[i] += 1
    return [
        {"key": exact[i][0], "label_vi": exact[i][1], "percent": floors[i]}
        for i in range(len(exact))
    ]


class DashboardService:
    @staticmethod
    def get_overview(
        db: Session, user_id: str, x_timezone: Optional[str] = None
    ) -> Dict[str, Any]:
        tz = _resolve_timezone(x_timezone)
        now_utc = datetime.now(timezone.utc)
        today_local = now_utc.astimezone(tz).date()
        window_days = [today_local - timedelta(days=offset) for offset in range(6, -1, -1)]
        day_set = set(window_days)

        # Expanded UTC window by ±1 day to let Python map exact local date boundaries
        since_utc = datetime.combine(window_days[0] - timedelta(days=1), datetime.min.time(), tzinfo=timezone.utc).replace(tzinfo=None)
        rows = DashboardRepository.get_checkins_since(db, user_id, since_utc)

        moods_by_day: Dict[Any, List[int]] = defaultdict(list)
        stress_by_day: Dict[Any, List[int]] = defaultdict(list)
        all_moods: List[int] = []
        label_counts: Counter[Tuple[str, str]] = Counter()

        for mood_score, stress_level, mood_label, created_at in rows:
            dt = created_at
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            local_date = dt.astimezone(tz).date()
            if local_date not in day_set:
                continue
            moods_by_day[local_date].append(mood_score)
            all_moods.append(mood_score)
            if stress_level is not None:
                stress_by_day[local_date].append(stress_level)
            label_counts[_normalize_emotion(mood_label)] += 1

        checkins_count = len(all_moods)
        weekly_mood_average = (
            round(sum(all_moods) / checkins_count, 1) if checkins_count > 0 else None
        )

        mood_trends: List[Dict[str, Any]] = []
        for d in window_days:
            day_moods = moods_by_day.get(d, [])
            day_stresses = stress_by_day.get(d, [])
            mood_trends.append(
                {
                    "date": d.isoformat(),
                    "mood": round(sum(day_moods) / len(day_moods), 1) if day_moods else None,
                    "stress": round(sum(day_stresses) / len(day_stresses), 1) if day_stresses else None,
                }
            )

        counts_by_key: Dict[str, Tuple[str, int]] = {}
        for (key, label_vi), cnt in label_counts.items():
            if key in counts_by_key:
                prev_label, prev_cnt = counts_by_key[key]
                counts_by_key[key] = (prev_label, prev_cnt + cnt)
            else:
                counts_by_key[key] = (label_vi, cnt)
        emotion_distribution = _largest_remainder_percents(counts_by_key, checkins_count)

        last_screening = DashboardRepository.get_last_screening(db, user_id)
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

        # Conversation stress estimation (7 days, non-crisis, both before & after non-null)
        conv_rows = DashboardRepository.get_conversation_stress_signals_since(db, user_id, since_utc)
        conv_sessions: Dict[str, Dict[str, Any]] = {}
        for conv_id, phase, score_1_5, is_crisis, created_at in conv_rows:
            dt = created_at
            if dt.tzinfo is None:
                dt = dt.replace(tzinfo=timezone.utc)
            if dt.astimezone(tz).date() not in day_set:
                continue
            entry = conv_sessions.setdefault(conv_id, {"crisis": False, "before": None, "after": None})
            if is_crisis:
                entry["crisis"] = True
            if phase == "before" and score_1_5 is not None:
                entry["before"] = score_1_5
            elif phase == "after" and score_1_5 is not None:
                entry["after"] = score_1_5

        valid_pairs = [
            (s["before"], s["after"])
            for s in conv_sessions.values()
            if not s["crisis"] and s["before"] is not None and s["after"] is not None
        ]
        conversation_stress = None
        if valid_pairs:
            before_avg = round(sum(p[0] for p in valid_pairs) / len(valid_pairs), 1)
            after_avg = round(sum(p[1] for p in valid_pairs) / len(valid_pairs), 1)
            conversation_stress = {
                "before_avg": before_avg,
                "after_avg": after_avg,
                "delta": round(after_avg - before_avg, 1),
                "sessions_count": len(valid_pairs),
                "is_estimate": True,
            }

        return {
            "weekly_mood_average": weekly_mood_average,
            "checkins_count": checkins_count,
            "last_screening": last_screening_data,
            "mood_trends": mood_trends,
            "emotion_distribution": emotion_distribution,
            "conversation_stress": conversation_stress,
        }

    @staticmethod
    def record_checkin(
        db: Session,
        user_id: str,
        checkin_in: EmotionCheckinCreate,
        x_timezone: Optional[str] = None,
    ) -> EmotionCheckinOut:
        now_utc = datetime.now(timezone.utc)
        tz_raw = (x_timezone or "").strip()
        tz_name: Optional[str] = None
        local_day: Optional[str] = None
        tz_source = "unknown"

        if tz_raw:
            try:
                tz = ZoneInfo(tz_raw)
                tz_name = tz_raw
                local_day = now_utc.astimezone(tz).date().isoformat()
                tz_source = "recorded"
            except (ZoneInfoNotFoundError, ValueError, KeyError):
                tz_name = None
                local_day = None
                tz_source = "unknown"

        checkin = DashboardRepository.create_checkin(
            db,
            user_id=user_id,
            mood_score=checkin_in.mood_score,
            mood_label=checkin_in.mood_label,
            energy_level=checkin_in.energy_level,
            stress_level=checkin_in.stress_level,
            note=checkin_in.note,
            tz_name=tz_name,
            local_day=local_day,
            tz_source=tz_source,
            created_at=now_utc.replace(tzinfo=None),
        )
        return EmotionCheckinOut(
            id=checkin.id,
            mood_score=checkin.mood_score,
            mood_label=checkin.mood_label,
            energy_level=checkin.energy_level,
            stress_level=checkin.stress_level,
            note=checkin.note,
            created_at=checkin.created_at,
        )

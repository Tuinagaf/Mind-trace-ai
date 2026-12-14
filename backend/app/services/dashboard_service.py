from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
import math
from typing import Any, Dict, List, Optional, Tuple
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.exceptions import AppException, ErrorCode
from app.models.models import IdempotencyKey
from app.repositories.dashboard_repository import DashboardRepository
from app.schemas.schemas import EmotionCheckinCreate, EmotionCheckinOut

DEFAULT_TIMEZONE = "Asia/Ho_Chi_Minh"
VN_TZ = ZoneInfo(DEFAULT_TIMEZONE)
CHECKIN_IDEMPOTENCY_ROUTE = "POST:/api/v1/dashboard/checkin"
IDEMPOTENCY_TTL_HOURS = 24
CHECKIN_DAILY_LIMIT = 2
CHECKIN_MIN_GAP_HOURS = 8


def _now_utc() -> datetime:
    return datetime.now(timezone.utc)


def _slot_label_for_vn(dt_utc: datetime) -> str:
    vn_dt = dt_utc.astimezone(VN_TZ)
    if vn_dt.hour < 12:
        return "morning"
    if vn_dt.hour >= 17:
        return "evening"
    return "other"


def _vn_day_utc_bounds(now_utc: datetime) -> Tuple[datetime, datetime, datetime]:
    vn_dt = now_utc.astimezone(VN_TZ)
    vn_day_start = datetime(vn_dt.year, vn_dt.month, vn_dt.day, 0, 0, 0, tzinfo=VN_TZ)
    vn_next_day_start = vn_day_start + timedelta(days=1)
    start_utc_naive = vn_day_start.astimezone(timezone.utc).replace(tzinfo=None)
    end_utc_naive = vn_next_day_start.astimezone(timezone.utc).replace(tzinfo=None)
    return start_utc_naive, end_utc_naive, vn_next_day_start


def _as_utc_aware(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _build_checkin_out(checkin: Any) -> EmotionCheckinOut:
    return EmotionCheckinOut(
        id=checkin.id,
        mood_score=checkin.mood_score,
        mood_label=checkin.mood_label,
        energy_level=checkin.energy_level,
        stress_level=checkin.stress_level,
        slot_label=getattr(checkin, "slot_label", None) or "other",
        note=checkin.note,
        created_at=checkin.created_at,
    )


def _replay_idempotency_record(
    db: Session, user_id: str, existing: IdempotencyKey
) -> EmotionCheckinOut:
    meta = json.loads(existing.response_json)
    checkin_id = meta.get("checkin_id")
    checkin = (
        DashboardRepository.get_checkin_by_id(db, user_id, checkin_id)
        if checkin_id
        else None
    )
    if checkin is None:
        raise AppException(
            status_code=500,
            code=ErrorCode.INTERNAL_ERROR,
            message="Không tìm thấy bản ghi check-in cho Idempotency-Key.",
        )
    return _build_checkin_out(checkin)


def _compute_checkin_request_hash(checkin_in: EmotionCheckinCreate) -> str:
    canonical = json.dumps(
        checkin_in.model_dump(mode="json"),
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
    )
    secret = (settings.CURSOR_SIGNING_KEY or settings.SECRET_KEY).encode("utf-8")
    return hmac.new(secret, canonical.encode("utf-8"), hashlib.sha256).hexdigest()

_EMOTION_KEY_MAP: Dict[str, Tuple[str, str]] = {
    "calm": ("calm", "Bình yên"),
    "bình yên": ("calm", "Bình yên"),
    "bình an": ("calm", "Bình yên"),
    "thư thái": ("calm", "Bình yên"),
    "tốt": ("calm", "Bình yên"),
    "ổn định": ("calm", "Bình yên"),
    "happy": ("happy", "Vui vẻ"),
    "vui vẻ": ("happy", "Vui vẻ"),
    "vui": ("happy", "Vui vẻ"),
    "tuyệt vời": ("happy", "Vui vẻ"),
    "hào hứng": ("happy", "Vui vẻ"),
    "hạnh phúc": ("happy", "Vui vẻ"),
    "phấn khởi": ("happy", "Vui vẻ"),
    "hy vọng": ("happy", "Vui vẻ"),
    "positive": ("happy", "Vui vẻ"),
    "neutral": ("neutral", "Bình thường"),
    "bình thường": ("neutral", "Bình thường"),
    "ổn": ("neutral", "Bình thường"),
    "trầm lắng": ("neutral", "Bình thường"),
    "mixed": ("neutral", "Bình thường"),
    "anxious": ("anxious", "Lo âu"),
    "lo âu": ("anxious", "Lo âu"),
    "lo lắng": ("anxious", "Lo âu"),
    "căng thẳng": ("anxious", "Lo âu"),
    "áp lực": ("anxious", "Lo âu"),
    "stress": ("anxious", "Lo âu"),
    "tức giận": ("anxious", "Lo âu"),
    "sad": ("sad", "Buồn bã"),
    "buồn": ("sad", "Buồn bã"),
    "rất tệ": ("sad", "Buồn bã"),
    "cô đơn": ("sad", "Buồn bã"),
    "negative": ("sad", "Buồn bã"),
    "tired": ("tired", "Mệt mỏi"),
    "mệt": ("tired", "Mệt mỏi"),
    "mệt mỏi": ("tired", "Mệt mỏi"),
    "kiệt sức": ("tired", "Mệt mỏi"),
}

_COMPOSITE_SOURCE_META: Dict[str, Tuple[str, float]] = {
    "checkin": ("Điểm danh cảm xúc", 0.35),
    "ai_chat": ("Trò chuyện AI", 0.20),
    "ai_analysis": ("Phân tích cảm xúc AI", 0.15),
    "journal": ("Nhật ký cảm xúc", 0.15),
    "screening": ("Bài test tâm lý", 0.15),
}


def _clamp_1_5(val: float) -> float:
    return round(max(1.0, min(5.0, float(val))), 2)


def _score_to_emotion_bucket(mood_1_5: float, stress_1_5: Optional[float] = None) -> Tuple[str, str]:
    if stress_1_5 is not None and stress_1_5 >= 3.8:
        return ("anxious", "Lo âu")
    if mood_1_5 >= 4.3:
        return ("happy", "Vui vẻ")
    if mood_1_5 >= 3.5:
        return ("calm", "Bình yên")
    if mood_1_5 >= 2.6:
        return ("neutral", "Bình thường")
    if mood_1_5 >= 1.8:
        return ("tired", "Mệt mỏi")
    return ("sad", "Buồn bã")


def _largest_remainder_weighted_percents(
    weights: Dict[str, Tuple[str, float]],
) -> List[Dict[str, Any]]:
    total = sum(w for _, w in weights.values() if w > 0)
    if total <= 0:
        return []
    ordered = sorted(
        [(k, lbl, w) for k, (lbl, w) in weights.items() if w > 0],
        key=lambda item: (-item[2], item[0]),
    )
    exact = [(k, lbl, (w * 100.0) / total, w) for k, lbl, w in ordered]
    floors = [math.floor(item[2]) for item in exact]
    remainder = 100 - sum(floors)
    indices = sorted(
        range(len(exact)),
        key=lambda i: (-(exact[i][2] - floors[i]), -exact[i][3], exact[i][0]),
    )
    for i in indices[:remainder]:
        floors[i] += 1
    return [
        {"key": exact[i][0], "label_vi": exact[i][1], "percent": floors[i]}
        for i in range(len(exact))
        if floors[i] > 0
    ]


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
    def _build_composite_analytics(
        db: Session,
        user_id: str,
        tz: ZoneInfo,
        window_days: List[Any],
        since_utc: datetime,
        conv_rows: List[Tuple[str, str, Optional[int], bool, datetime]],
        last_screening: Optional[Any],
    ) -> Dict[str, Any]:
        """Tổng hợp chỉ số cảm xúc & căng thẳng realtime từ 5 nguồn dữ liệu:
        1. Check-in cảm xúc (EmotionCheckin)
        2. Trò chuyện AI (SessionInsight + DailyMood + ConversationStressSignal)
        3. Phân tích cảm xúc AI (AIAnalysis)
        4. Nhật ký cảm xúc (JournalEntry)
        5. Bài test tâm lý (ScreeningResult)

        Khi đủ dữ liệu (>=3 nguồn) -> tính chính xác theo trọng số realtime.
        Khi thiếu nguồn -> tự tái chuẩn hóa trọng số & ước chừng chỉ số còn thiếu để vẫn vẽ biểu đồ mượt mà.
        """
        day_str_set = {d.isoformat() for d in window_days}

        # Per-day, per-source buckets: day -> source -> {"moods": [...], "stresses": [...], "direct_stress": bool}
        day_sources: Dict[str, Dict[str, Dict[str, Any]]] = defaultdict(dict)
        emotion_weights: Dict[str, Tuple[str, float]] = {}
        active_sources: set[str] = set()
        direct_stress_present = False
        data_points_count = 0

        def _add_emotion_weight(key: str, label_vi: str, weight: float) -> None:
            if weight <= 0:
                return
            if key in emotion_weights:
                prev_lbl, prev_w = emotion_weights[key]
                emotion_weights[key] = (prev_lbl, prev_w + weight)
            else:
                emotion_weights[key] = (label_vi, weight)

        def _push_signal(
            d_str: str,
            src: str,
            mood: Optional[float] = None,
            stress: Optional[float] = None,
            is_direct_stress: bool = False,
        ) -> None:
            nonlocal direct_stress_present, data_points_count
            if d_str not in day_str_set:
                return
            bucket = day_sources[d_str].setdefault(
                src, {"moods": [], "stresses": [], "estimated": False}
            )
            if mood is not None:
                bucket["moods"].append(_clamp_1_5(mood))
            if stress is not None:
                bucket["stresses"].append(_clamp_1_5(stress))
                if not is_direct_stress:
                    bucket["estimated"] = True
                else:
                    direct_stress_present = True
            active_sources.add(src)
            data_points_count += 1

        # 1. EmotionCheckin (both recorded and unknown-tz check-ins bucketed by user tz)
        checkins = DashboardRepository.list_checkins_for_composite(db, user_id, since_utc)
        for ck in checkins:
            if ck.local_day and ck.local_day in day_str_set:
                d_str = ck.local_day
            elif ck.created_at is not None:
                d_str = _as_utc_aware(ck.created_at).astimezone(tz).date().isoformat()
            else:
                continue
            if d_str not in day_str_set:
                continue
            m_val = float(ck.mood_score)
            if ck.stress_level is not None:
                s_val = float(ck.stress_level)
                is_direct = True
            else:
                # Estimate stress from mood & energy when user skipped optional stress field
                e_val = float(ck.energy_level if ck.energy_level is not None else ck.mood_score)
                s_val = _clamp_1_5(6.0 - (0.65 * m_val + 0.35 * e_val))
                is_direct = False
            _push_signal(d_str, "checkin", mood=m_val, stress=s_val, is_direct_stress=is_direct)
            e_key, e_lbl = _normalize_emotion(ck.mood_label)
            _add_emotion_weight(e_key, e_lbl, 1.0)

        # 2. AI Chat (SessionInsight + DailyMood + ConversationStressSignal)
        insights = DashboardRepository.list_session_insights_since(db, user_id, since_utc)
        insight_days_seen: set[str] = set()
        for ins in insights:
            if ins.created_at is None:
                continue
            d_str = _as_utc_aware(ins.created_at).astimezone(tz).date().isoformat()
            if d_str not in day_str_set:
                continue
            insight_days_seen.add(d_str)
            m_val = float(ins.label) if ins.label is not None else _clamp_1_5((float(ins.score) + 1.0) * 2.0 + 1.0)
            est_stress = _clamp_1_5(6.0 - m_val)
            _push_signal(d_str, "ai_chat", mood=m_val, stress=est_stress, is_direct_stress=False)
            ek, el = _score_to_emotion_bucket(m_val, est_stress)
            _add_emotion_weight(ek, el, 0.85)

        daily_moods = DashboardRepository.list_daily_moods_in_range(
            db, user_id, window_days[0], window_days[-1]
        )
        for dm in daily_moods:
            d_str = dm.day.isoformat()
            if d_str in insight_days_seen or d_str not in day_str_set:
                continue
            m_val = float(dm.label) if dm.label is not None else _clamp_1_5((float(dm.score) + 1.0) * 2.0 + 1.0)
            est_stress = _clamp_1_5(6.0 - m_val)
            _push_signal(d_str, "ai_chat", mood=m_val, stress=est_stress, is_direct_stress=False)
            ek, el = _score_to_emotion_bucket(m_val, est_stress)
            _add_emotion_weight(ek, el, 0.85)

        # Also pull direct ConversationStressSignal scores (non-crisis)
        for _cid, _phase, score_1_5, is_crisis, created_at in conv_rows:
            if is_crisis or score_1_5 is None or created_at is None:
                continue
            d_str = _as_utc_aware(created_at).astimezone(tz).date().isoformat()
            if d_str not in day_str_set:
                continue
            s_val = float(score_1_5)
            est_mood = _clamp_1_5(6.0 - s_val)
            _push_signal(d_str, "ai_chat", mood=est_mood, stress=s_val, is_direct_stress=True)
            ek, el = _score_to_emotion_bucket(est_mood, s_val)
            _add_emotion_weight(ek, el, 0.6)

        # 3. AI Emotion Analysis (AIAnalysis)
        analyses = DashboardRepository.list_ai_analyses_since(db, user_id, since_utc)
        sentiment_mood_map = {
            "positive": 4.3,
            "neutral": 3.0,
            "mixed": 2.7,
            "negative": 1.8,
        }
        for an in analyses:
            if an.created_at is None:
                continue
            d_str = _as_utc_aware(an.created_at).astimezone(tz).date().isoformat()
            if d_str not in day_str_set:
                continue
            sent = (an.sentiment or "neutral").strip().lower()
            m_val = sentiment_mood_map.get(sent, 3.0)
            stress_signals_cnt = 0
            try:
                parsed_sig = json.loads(an.stress_signals_json or "[]")
                if isinstance(parsed_sig, list):
                    stress_signals_cnt = len(parsed_sig)
            except Exception:
                stress_signals_cnt = 0
            if stress_signals_cnt >= 3:
                s_val = 4.5
            elif stress_signals_cnt == 2:
                s_val = 3.8
            elif stress_signals_cnt == 1:
                s_val = 3.0
            else:
                s_val = _clamp_1_5(6.0 - m_val)
            _push_signal(d_str, "ai_analysis", mood=m_val, stress=s_val, is_direct_stress=False)
            added_any_emotion = False
            try:
                parsed_ems = json.loads(an.emotions_json or "[]")
                if isinstance(parsed_ems, list):
                    for em in parsed_ems[:3]:
                        if isinstance(em, dict) and em.get("name"):
                            conf = float(em.get("confidence") or 0.5)
                            ek, el = _normalize_emotion(str(em["name"]))
                            _add_emotion_weight(ek, el, max(0.25, min(1.0, conf)) * 0.8)
                            added_any_emotion = True
            except Exception:
                pass
            if not added_any_emotion:
                ek, el = _score_to_emotion_bucket(m_val, s_val)
                _add_emotion_weight(ek, el, 0.75)

        # 4. Journal Entries (JournalEntry)
        journals = DashboardRepository.list_journals_since(db, user_id, since_utc)
        for j in journals:
            if j.created_at is None:
                continue
            d_str = _as_utc_aware(j.created_at).astimezone(tz).date().isoformat()
            if d_str not in day_str_set:
                continue
            m_val = _clamp_1_5(float(j.mood_score if j.mood_score is not None else 3))
            s_val = _clamp_1_5(6.0 - m_val)
            _push_signal(d_str, "journal", mood=m_val, stress=s_val, is_direct_stress=False)
            if j.mood_tag:
                ek, el = _normalize_emotion(j.mood_tag)
            else:
                ek, el = _score_to_emotion_bucket(m_val, s_val)
            _add_emotion_weight(ek, el, 0.8)

        # 5. Psychological Screenings (ScreeningResult)
        screenings = DashboardRepository.list_screenings_since(db, user_id, since_utc)
        for sc in screenings:
            if sc.created_at is None:
                continue
            d_str = _as_utc_aware(sc.created_at).astimezone(tz).date().isoformat()
            if d_str not in day_str_set:
                continue
            ratio = (float(sc.score) / float(sc.max_score)) if (sc.max_score and sc.max_score > 0) else 0.5
            ratio = max(0.0, min(1.0, ratio))
            s_val = _clamp_1_5(1.0 + 4.0 * ratio)
            m_val = _clamp_1_5(5.0 - 4.0 * ratio)
            _push_signal(d_str, "screening", mood=m_val, stress=s_val, is_direct_stress=True)
            ek, el = _score_to_emotion_bucket(m_val, s_val)
            _add_emotion_weight(ek, el, 0.9)

        # If no screening inside window, but user has a recent screening (<=14d), use as soft baseline on latest day when needed
        if not screenings and last_screening is not None and last_screening.created_at is not None:
            sc_age_days = (_now_utc() - _as_utc_aware(last_screening.created_at)).total_seconds() / 86400.0
            if sc_age_days <= 14.0:
                ratio = (
                    float(last_screening.score) / float(last_screening.max_score)
                    if (last_screening.max_score and last_screening.max_score > 0)
                    else 0.5
                )
                ratio = max(0.0, min(1.0, ratio))
                s_val = _clamp_1_5(1.0 + 4.0 * ratio)
                m_val = _clamp_1_5(5.0 - 4.0 * ratio)
                today_str = window_days[-1].isoformat()
                _push_signal(today_str, "screening", mood=m_val, stress=s_val, is_direct_stress=False)
                ek, el = _score_to_emotion_bucket(m_val, s_val)
                _add_emotion_weight(ek, el, 0.65)

        # Build per-day composite trends (renormalizing weights across available sources on each day)
        composite_trends: List[Dict[str, Any]] = []
        all_moods: List[float] = []
        all_stresses: List[float] = []

        for d in window_days:
            d_str = d.isoformat()
            src_map = day_sources.get(d_str)
            if not src_map:
                composite_trends.append(
                    {
                        "date": d_str,
                        "mood": None,
                        "stress": None,
                        "wellbeing": None,
                        "sources_count": 0,
                        "sources_used": [],
                        "is_estimated": False,
                    }
                )
                continue

            mood_num = 0.0
            mood_den = 0.0
            stress_num = 0.0
            stress_den = 0.0
            day_estimated = len(src_map) < 2

            for src_key, vals in src_map.items():
                w = _COMPOSITE_SOURCE_META.get(src_key, ("Khác", 0.15))[1]
                if vals["moods"]:
                    mood_num += (sum(vals["moods"]) / len(vals["moods"])) * w
                    mood_den += w
                if vals["stresses"]:
                    stress_num += (sum(vals["stresses"]) / len(vals["stresses"])) * w
                    stress_den += w
                if vals.get("estimated"):
                    day_estimated = True

            day_mood = round(mood_num / mood_den, 1) if mood_den > 0 else None
            day_stress = round(stress_num / stress_den, 1) if stress_den > 0 else None
            wellbeing = None
            if day_mood is not None and day_stress is not None:
                wellbeing = int(round(((day_mood / 5.0) * 0.6 + ((6.0 - day_stress) / 5.0) * 0.4) * 100))
            elif day_mood is not None:
                wellbeing = int(round((day_mood / 5.0) * 100))

            if day_mood is not None:
                all_moods.append(day_mood)
            if day_stress is not None:
                all_stresses.append(day_stress)

            composite_trends.append(
                {
                    "date": d_str,
                    "mood": day_mood,
                    "stress": day_stress,
                    "wellbeing": wellbeing,
                    "sources_count": len(src_map),
                    "sources_used": sorted(src_map.keys()),
                    "is_estimated": day_estimated,
                }
            )

        # Consecutive active-day streak (counting backward from latest day, allowing today to be in-progress)
        streak_days = 0
        for idx in range(len(composite_trends) - 1, -1, -1):
            if composite_trends[idx]["sources_count"] > 0:
                streak_days += 1
            elif idx == len(composite_trends) - 1:
                continue
            else:
                break

        avg_mood = round(sum(all_moods) / len(all_moods), 1) if all_moods else None
        avg_stress = round(sum(all_stresses) / len(all_stresses), 1) if all_stresses else None
        wellbeing_index: Optional[int] = None
        if avg_mood is not None:
            stress_part = ((6.0 - avg_stress) / 5.0) if avg_stress is not None else (avg_mood / 5.0)
            active_ratio = min(1.0, len(all_moods) / max(1.0, min(7.0, float(len(window_days)))))
            wellbeing_index = max(
                0,
                min(
                    100,
                    int(round(((avg_mood / 5.0) * 0.55 + stress_part * 0.30 + active_ratio * 0.15) * 100)),
                ),
            )

        ordered_sources = [k for k in _COMPOSITE_SOURCE_META.keys() if k in active_sources]
        active_labels = [_COMPOSITE_SOURCE_META[k][0] for k in ordered_sources]
        missing_labels = [_COMPOSITE_SOURCE_META[k][0] for k in _COMPOSITE_SOURCE_META.keys() if k not in active_sources]
        is_estimated = len(ordered_sources) < 3 or not direct_stress_present

        if len(ordered_sources) == 0:
            mode_label_vi = "Chưa có dữ liệu"
            estimation_note_vi = "Hãy check-in tâm trạng, trò chuyện cùng AI, viết nhật ký hoặc làm bài test tâm lý để biểu đồ tự động cập nhật realtime."
        elif not is_estimated:
            mode_label_vi = f"Tính chính xác đa nguồn ({len(ordered_sources)}/5 nguồn)"
            estimation_note_vi = f"Tổng hợp realtime từ: {', '.join(active_labels)}."
        else:
            mode_label_vi = f"Ước chừng từ {len(ordered_sources)}/5 nguồn dữ liệu"
            extra_hint = (
                f" Bổ sung thêm {', '.join(missing_labels[:2])} để biểu đồ chính xác hơn."
                if missing_labels
                else ""
            )
            estimation_note_vi = f"Đang ước chừng realtime từ: {', '.join(active_labels)}.{extra_hint}"

        composite_emotion_distribution = _largest_remainder_weighted_percents(emotion_weights)

        return {
            "composite_trends": composite_trends,
            "composite_emotion_distribution": composite_emotion_distribution,
            "streak_days": streak_days,
            "composite_summary": {
                "avg_mood": avg_mood,
                "avg_stress": avg_stress,
                "wellbeing_index": wellbeing_index,
                "sources_available": ordered_sources,
                "active_source_labels": active_labels,
                "missing_source_labels": missing_labels,
                "sources_count": len(ordered_sources),
                "total_sources": len(_COMPOSITE_SOURCE_META),
                "data_points_count": data_points_count,
                "is_estimated": is_estimated,
                "mode_label_vi": mode_label_vi,
                "estimation_note_vi": estimation_note_vi,
            },
        }

    @staticmethod
    def get_overview(
        db: Session,
        user_id: str,
        x_timezone: Optional[str] = None,
        days: int = 7,
        include_composite: bool = False,
    ) -> Dict[str, Any]:
        tz = _resolve_timezone(x_timezone)
        window_len = 30 if int(days or 7) >= 30 else 7
        now_utc = _now_utc()
        today_local = now_utc.astimezone(tz).date()
        window_days = [
            today_local - timedelta(days=offset) for offset in range(window_len - 1, -1, -1)
        ]
        start_day = window_days[0].isoformat()
        end_day = window_days[-1].isoformat()
        since_utc = datetime.combine(
            window_days[0] - timedelta(days=1), datetime.min.time(), tzinfo=timezone.utc
        ).replace(tzinfo=None)

        agg_rows = DashboardRepository.get_daily_aggregates(db, user_id, start_day, end_day)
        timezone_data_incomplete = DashboardRepository.has_backfilled_checkins_in_window(
            db, user_id, start_day, end_day
        )

        mood_sum_by_day: Dict[str, int] = defaultdict(int)
        mood_cnt_by_day: Dict[str, int] = defaultdict(int)
        stress_sum_by_day: Dict[str, int] = defaultdict(int)
        stress_cnt_by_day: Dict[str, int] = defaultdict(int)
        total_mood_sum = 0
        checkins_count = 0
        label_counts: Counter[Tuple[str, str]] = Counter()

        for local_day_str, mood_label, m_sum, m_cnt, s_sum, s_cnt in agg_rows:
            if not local_day_str:
                continue
            m_sum_i = int(m_sum or 0)
            m_cnt_i = int(m_cnt or 0)
            s_sum_i = int(s_sum or 0)
            s_cnt_i = int(s_cnt or 0)
            mood_sum_by_day[local_day_str] += m_sum_i
            mood_cnt_by_day[local_day_str] += m_cnt_i
            stress_sum_by_day[local_day_str] += s_sum_i
            stress_cnt_by_day[local_day_str] += s_cnt_i
            total_mood_sum += m_sum_i
            checkins_count += m_cnt_i
            label_counts[_normalize_emotion(mood_label)] += m_cnt_i

        weekly_mood_average = (
            round(total_mood_sum / checkins_count, 1) if checkins_count > 0 else None
        )

        mood_trends: List[Dict[str, Any]] = []
        for d in window_days:
            d_str = d.isoformat()
            m_cnt = mood_cnt_by_day.get(d_str, 0)
            s_cnt = stress_cnt_by_day.get(d_str, 0)
            mood_trends.append(
                {
                    "date": d_str,
                    "mood": round(mood_sum_by_day[d_str] / m_cnt, 1) if m_cnt > 0 else None,
                    "stress": round(stress_sum_by_day[d_str] / s_cnt, 1) if s_cnt > 0 else None,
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
        day_set = set(window_days)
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

        payload: Dict[str, Any] = {
            "weekly_mood_average": weekly_mood_average,
            "checkins_count": checkins_count,
            "last_screening": last_screening_data,
            "mood_trends": mood_trends,
            "emotion_distribution": emotion_distribution,
            "conversation_stress": conversation_stress,
            "timezone_data_incomplete": timezone_data_incomplete,
        }

        if include_composite:
            composite = DashboardService._build_composite_analytics(
                db=db,
                user_id=user_id,
                tz=tz,
                window_days=window_days,
                since_utc=since_utc,
                conv_rows=conv_rows,
                last_screening=last_screening,
            )
            payload["days"] = window_len
            payload["streak_days"] = composite["streak_days"]
            payload["composite_trends"] = composite["composite_trends"]
            payload["composite_emotion_distribution"] = composite["composite_emotion_distribution"]
            payload["composite_summary"] = composite["composite_summary"]

        return payload

    @staticmethod
    def get_today_checkins(db: Session, user_id: str) -> dict:
        now_utc = _now_utc()
        start_utc_naive, end_utc_naive, vn_next_day_start = _vn_day_utc_bounds(now_utc)
        today_rows = DashboardRepository.list_checkins_in_utc_range(
            db, user_id, start_utc_naive, end_utc_naive
        )

        items = [_build_checkin_out(row).model_dump() for row in today_rows]
        if len(today_rows) == 0:
            can_checkin = True
            next_allowed_at: Optional[str] = None
        elif len(today_rows) == 1:
            first_utc = _as_utc_aware(today_rows[0].created_at)
            next_utc = first_utc + timedelta(hours=CHECKIN_MIN_GAP_HOURS)
            if now_utc >= next_utc:
                can_checkin = True
                next_allowed_at = None
            else:
                can_checkin = False
                next_allowed_at = next_utc.astimezone(VN_TZ).isoformat()
        else:
            can_checkin = False
            next_allowed_at = vn_next_day_start.isoformat()

        vn_now_hour = now_utc.astimezone(VN_TZ).hour

        def _slot4_for_hour(hour: int) -> str:
            if 5 <= hour < 12:
                return "morning"
            if 12 <= hour < 14:
                return "noon"
            if 14 <= hour < 18:
                return "afternoon"
            return "evening"

        current_slot4 = _slot4_for_hour(vn_now_hour)
        completed_slots4 = {
            _slot4_for_hour(_as_utc_aware(r.created_at).astimezone(VN_TZ).hour)
            for r in today_rows
            if getattr(r, "created_at", None) is not None
        }
        slot_defs = (
            {"key": "morning", "label": "Sáng", "range": "05:00 - 11:59"},
            {"key": "noon", "label": "Trưa", "range": "12:00 - 13:59"},
            {"key": "afternoon", "label": "Chiều", "range": "14:00 - 17:59"},
            {"key": "evening", "label": "Tối", "range": "18:00 - 23:59"},
        )
        slots = [
            {
                "key": s["key"],
                "label": s["label"],
                "range": s["range"],
                "completed": s["key"] in completed_slots4,
                "is_current": s["key"] == current_slot4,
            }
            for s in slot_defs
        ]

        return {
            "checkins_today": items,
            "next_allowed_at": next_allowed_at,
            "can_checkin": can_checkin,
            "used_today": len(today_rows),
            "max_per_day": CHECKIN_DAILY_LIMIT,
            "slots": slots,
        }

    @staticmethod
    def record_checkin(
        db: Session,
        user_id: str,
        checkin_in: EmotionCheckinCreate,
        x_timezone: Optional[str] = None,
        idempotency_key: Optional[str] = None,
    ) -> EmotionCheckinOut:
        now_utc = _now_utc()
        now_naive = now_utc.replace(tzinfo=None)
        request_hash = _compute_checkin_request_hash(checkin_in)
        if idempotency_key:
            existing = DashboardRepository.get_idempotency_key(
                db, user_id, CHECKIN_IDEMPOTENCY_ROUTE, idempotency_key, now_naive=now_naive
            )
            if existing is not None:
                if existing.request_hash != request_hash:
                    raise AppException(
                        status_code=409,
                        code=ErrorCode.IDEMPOTENCY_CONFLICT,
                        message="Idempotency-Key đã được sử dụng với nội dung yêu cầu khác.",
                    )
                return _replay_idempotency_record(db, user_id, existing)

        # Kiểm giới hạn 2 lần/ngày theo Asia/Ho_Chi_Minh và cách lần trước >= 8 giờ
        start_utc_naive, end_utc_naive, _vn_next = _vn_day_utc_bounds(now_utc)
        today_rows = DashboardRepository.list_checkins_in_utc_range(
            db, user_id, start_utc_naive, end_utc_naive
        )
        if len(today_rows) >= CHECKIN_DAILY_LIMIT:
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Bạn đã ghi nhận đủ 2 lần check-in trong hôm nay. Hẹn gặp bạn vào ngày mai.",
            )
        if len(today_rows) == 1:
            first_utc = _as_utc_aware(today_rows[0].created_at)
            next_utc = first_utc + timedelta(hours=CHECKIN_MIN_GAP_HOURS)
            if now_utc < next_utc:
                next_vn = next_utc.astimezone(VN_TZ)
                raise AppException(
                    status_code=409,
                    code=ErrorCode.IDEMPOTENCY_CONFLICT,
                    message=f"Lần check-in tiếp theo cách lần trước ít nhất 8 giờ (sau {next_vn.strftime('%H:%M')}).",
                )

        slot_label = _slot_label_for_vn(now_utc)

        tz_raw = (x_timezone or "").strip()
        tz_name: Optional[str] = None
        local_day: Optional[str] = None
        tz_source = "unknown"

        if tz_raw:
            try:
                tz = ZoneInfo(tz_raw)
                key = tz.key or tz_raw
                # macOS/some tzdata builds keep Asia/Saigon as a distinct key instead of symlinking
                tz_name = {"Asia/Saigon": "Asia/Ho_Chi_Minh"}.get(key, key)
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
            slot_label=slot_label,
            created_at=now_naive,
            commit=(idempotency_key is None),
        )
        try:
            from app.services.stress_topic_service import StressTopicService

            ck_text = (checkin_in.note or "").strip()
            if not ck_text and (
                (checkin_in.stress_level is not None and int(checkin_in.stress_level) >= 4)
                or (checkin_in.mood_score is not None and int(checkin_in.mood_score) <= 2)
            ):
                ck_text = f"{checkin_in.mood_label or ''} căng thẳng áp lực".strip()
            if ck_text:
                StressTopicService.record_text_signals(
                    db,
                    user_id=user_id,
                    text=ck_text,
                    source_type="checkin",
                    base_stress_1_5=checkin_in.stress_level,
                    commit=(idempotency_key is None),
                )
        except Exception:
            pass
        out = _build_checkin_out(checkin)
        if idempotency_key:
            DashboardRepository.delete_expired_idempotency_key(
                db, user_id, CHECKIN_IDEMPOTENCY_ROUTE, idempotency_key, now_naive
            )
            record = IdempotencyKey(
                user_id=user_id,
                route=CHECKIN_IDEMPOTENCY_ROUTE,
                key=idempotency_key,
                request_hash=request_hash,
                response_json=json.dumps({"checkin_id": checkin.id, "status_code": 201}),
                status_code=201,
                created_at=now_naive,
                expires_at=now_naive + timedelta(hours=IDEMPOTENCY_TTL_HOURS),
            )
            db.add(record)
            try:
                db.commit()
            except IntegrityError:
                db.rollback()
                existing = DashboardRepository.get_idempotency_key(
                    db, user_id, CHECKIN_IDEMPOTENCY_ROUTE, idempotency_key
                )
                if existing is not None and existing.request_hash == request_hash:
                    return _replay_idempotency_record(db, user_id, existing)
                raise AppException(
                    status_code=409,
                    code=ErrorCode.IDEMPOTENCY_CONFLICT,
                    message="Idempotency-Key đã được sử dụng với nội dung yêu cầu khác.",
                )
        return out

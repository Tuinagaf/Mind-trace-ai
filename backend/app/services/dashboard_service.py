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
        start_day = window_days[0].isoformat()
        end_day = window_days[-1].isoformat()
        since_utc = datetime.combine(window_days[0] - timedelta(days=1), datetime.min.time(), tzinfo=timezone.utc).replace(tzinfo=None)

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

        return {
            "weekly_mood_average": weekly_mood_average,
            "checkins_count": checkins_count,
            "last_screening": last_screening_data,
            "mood_trends": mood_trends,
            "emotion_distribution": emotion_distribution,
            "conversation_stress": conversation_stress,
            "timezone_data_incomplete": timezone_data_incomplete,
        }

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

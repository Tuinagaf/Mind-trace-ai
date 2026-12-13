"""Multi-signal Aggregator & Unified Decision Engine for Adaptive Wellness Plan (Đợt 2).

Reads 4 independent, user-isolated sources and gracefully degrades if any source is missing:
1. daily_mood (7-day trend) — baseline emotional trend
2. EmotionCheckin (today's check-ins, up to 2/day) — real-time energy & mood
3. ScreeningResult (latest PHQ-4 / DASS-21 / PHQ-9 / GAD-7) — structured baseline (consent-gated)
4. WellnessActivityFeedback (14-day history) — real execution rate & learned category preferences

Priority hierarchy (single winning decision):
1. Elevated screening (with consent) -> reduce_and_suggest_expert (NEVER increase intensity)
2. Declining daily_mood OR low energy today -> lower_intensity (recovery-first)
3. Sustained low completion rate (< 50%) -> reduce_activity_count (never increase load)
4. All stable + consistent high completion (>= 80%, >= 4 completed) -> gentle_step_up
5. Default -> keep_current

Strict non-diagnostic boundary: adjusts daily wellness activities only, never diagnoses or prescribes.
"""

from __future__ import annotations

from collections import Counter
from datetime import date, datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo

from sqlalchemy import and_, desc, or_, select
from sqlalchemy.orm import Session

from app.models.clinical import ScreeningResult
from app.models.companion import DailyMood
from app.models.wellness import EmotionCheckin, WellnessActivityFeedback
from app.services.consent_service import ConsentService
from app.services.wellness_library import ACTIVITY_BY_ID
from app.services.wellness_safety import NON_DIAGNOSTIC_DISCLAIMER_VI

try:
    VN_TZ = ZoneInfo("Asia/Ho_Chi_Minh")
except Exception:
    VN_TZ = timezone(timedelta(hours=7))

ELEVATED_SCREENING_LEVELS = frozenset(
    {"moderate", "moderately_severe", "severe", "extremely_severe", "high", "crisis"}
)

# Explicit, contract-documented thresholds (see docs/API_CONTRACT.md Section 22)
DAILY_MOOD_WINDOW_DAYS = 7
FEEDBACK_WINDOW_DAYS = 14
DAILY_MOOD_LOW_THRESHOLD = 2.2
DAILY_MOOD_DECLINE_DELTA = -0.5
TODAY_ENERGY_LOW_THRESHOLD = 2.2
LOW_COMPLETION_MIN_FEEDBACK = 3
LOW_COMPLETION_RATE = 0.50
STEP_UP_MIN_COMPLETED = 4
STEP_UP_MIN_RATE = 0.80
PREFERRED_MIN_COMPLETED = 2
PREFERRED_MIN_RATE = 0.60
AVOID_MIN_SKIPPED = 2
AVOID_MIN_RATE = 0.60


def _today_vn_str() -> str:
    return datetime.now(timezone.utc).astimezone(VN_TZ).strftime("%Y-%m-%d")


def _infer_activity_category(activity_id: str) -> str:
    act = ACTIVITY_BY_ID.get(activity_id)
    if act is not None:
        return act.category
    lower = (activity_id or "").lower()
    if lower.startswith("breath"):
        return "breathing"
    if lower.startswith(("walk", "stretch", "move", "gentle_move")):
        return "movement"
    if lower.startswith("ground"):
        return "grounding"
    if lower.startswith(("reflect", "journal", "gratitude")):
        return "reflection"
    if lower.startswith(("rest", "sleep", "social")):
        return "rest_social"
    return "general"


def aggregate_wellness_signals(db: Session, user_id: str) -> Dict[str, Any]:
    """Collect and summarize all 4 wellness signals for a user without failing if any is absent."""
    now_vn = datetime.now(timezone.utc).astimezone(VN_TZ)
    today_date = now_vn.date()
    today_str = now_vn.strftime("%Y-%m-%d")
    today_start_utc = datetime(
        now_vn.year, now_vn.month, now_vn.day, 0, 0, 0, tzinfo=VN_TZ
    ).astimezone(timezone.utc)
    cutoff_7d_date = today_date - timedelta(days=6)
    cutoff_14d_dt = datetime.now(timezone.utc) - timedelta(days=14)

    # 1. Daily mood (7-day trend)
    mood_rows: List[DailyMood] = list(
        db.execute(
            select(DailyMood)
            .where(DailyMood.user_id == user_id, DailyMood.day >= cutoff_7d_date)
            .order_by(DailyMood.day.asc())
        )
        .scalars()
        .all()
    )
    if mood_rows:
        # DailyMood.score nằm trong [-1.0, +1.0]; DailyMood.label mới là thang hiển thị 1..5.
        scores = [
            float(r.label) if r.label is not None else round(max(1.0, min(5.0, (float(r.score) + 1.0) * 2.0 + 1.0)), 2)
            for r in mood_rows
        ]
        avg_mood = round(sum(scores) / len(scores), 2)
        consecutive_low = 0
        for sc in reversed(scores):
            if sc <= 2.2:
                consecutive_low += 1
            else:
                break
        if len(scores) >= 3:
            mid = len(scores) // 2
            first_half = sum(scores[:mid]) / max(1, mid)
            second_half = sum(scores[mid:]) / max(1, len(scores) - mid)
            delta = round(second_half - first_half, 2)
        else:
            delta = 0.0

        if delta <= -0.5 or consecutive_low >= 2:
            mood_trend = "declining" if delta <= -0.5 else "low"
        elif avg_mood <= 2.2:
            mood_trend = "low"
        elif delta >= 0.4:
            mood_trend = "improving"
        else:
            mood_trend = "stable"

        daily_mood_sig: Dict[str, Any] = {
            "status": mood_trend,
            "days_count": len(mood_rows),
            "avg_score": avg_mood,
            "delta": delta,
            "consecutive_low_days": consecutive_low,
        }
    else:
        daily_mood_sig = {
            "status": "missing",
            "days_count": 0,
            "avg_score": None,
            "delta": 0.0,
            "consecutive_low_days": 0,
        }

    # 2. Today's EmotionCheckin (up to 2/day; hỗ trợ cả check-in thiếu header X-Timezone nên local_day IS NULL)
    today_checkins: List[EmotionCheckin] = list(
        db.execute(
            select(EmotionCheckin)
            .where(
                EmotionCheckin.user_id == user_id,
                or_(
                    EmotionCheckin.local_day == today_str,
                    and_(
                        EmotionCheckin.local_day.is_(None),
                        EmotionCheckin.created_at >= today_start_utc,
                    ),
                ),
            )
            .order_by(desc(EmotionCheckin.created_at))
        )
        .scalars()
        .all()
    )
    if today_checkins:
        energies = [int(c.energy_level) for c in today_checkins if c.energy_level is not None]
        moods_today = [int(c.mood_score) for c in today_checkins if c.mood_score is not None]
        avg_energy = round(sum(energies) / len(energies), 2) if energies else None
        avg_today_mood = round(sum(moods_today) / len(moods_today), 2) if moods_today else None
        latest_energy = energies[0] if energies else None
        low_energy_today = (
            (avg_energy is not None and avg_energy <= 2.2)
            or (latest_energy is not None and latest_energy <= 2)
            or (avg_today_mood is not None and avg_today_mood <= 2.0)
        )
        checkin_status = "low" if low_energy_today else ("good" if (avg_energy or 3) >= 3.5 else "moderate")
        today_checkin_sig: Dict[str, Any] = {
            "status": checkin_status,
            "count": len(today_checkins),
            "avg_energy": avg_energy,
            "avg_mood": avg_today_mood,
            "low_energy_today": low_energy_today,
        }
    else:
        today_checkin_sig = {
            "status": "missing",
            "count": 0,
            "avg_energy": None,
            "avg_mood": None,
            "low_energy_today": False,
        }

    # 3. Latest ScreeningResult (consent-gated via personal_mood_view)
    consent_granted = ConsentService.is_granted(db, user_id, "personal_mood_view")
    if not consent_granted:
        screening_sig: Dict[str, Any] = {
            "status": "consent_skipped",
            "elevated": False,
            "questionnaire_code": None,
            "severity_level": None,
            "is_crisis_signal": False,
        }
    else:
        latest_screening: Optional[ScreeningResult] = db.execute(
            select(ScreeningResult)
            .where(ScreeningResult.user_id == user_id)
            .order_by(desc(ScreeningResult.created_at))
            .limit(1)
        ).scalar_one_or_none()
        if latest_screening is not None:
            sev = (latest_screening.severity_level or "").strip().lower()
            elevated = bool(latest_screening.is_crisis_signal) or sev in ELEVATED_SCREENING_LEVELS
            screening_sig = {
                "status": "elevated" if elevated else "normal",
                "elevated": elevated,
                "questionnaire_code": latest_screening.questionnaire_code,
                "severity_level": sev or "unknown",
                "is_crisis_signal": bool(latest_screening.is_crisis_signal),
            }
        else:
            screening_sig = {
                "status": "missing",
                "elevated": False,
                "questionnaire_code": None,
                "severity_level": None,
                "is_crisis_signal": False,
            }

    # 4. WellnessActivityFeedback (14-day execution & category preference learning)
    feedback_rows: List[WellnessActivityFeedback] = list(
        db.execute(
            select(WellnessActivityFeedback)
            .where(
                WellnessActivityFeedback.user_id == user_id,
                WellnessActivityFeedback.created_at >= cutoff_14d_dt,
            )
            .order_by(desc(WellnessActivityFeedback.created_at))
        )
        .scalars()
        .all()
    )
    if feedback_rows:
        completed_counts: Counter[str] = Counter()
        skipped_counts: Counter[str] = Counter()
        completed_total = 0
        skipped_total = 0
        for fb in feedback_rows:
            cat = _infer_activity_category(fb.activity_id)
            if fb.outcome == "completed":
                completed_total += 1
                completed_counts[cat] += 1
            elif fb.outcome in ("skipped", "paused") or fb.fit_rating == "too_hard":
                skipped_total += 1
                skipped_counts[cat] += 1

        total_fb = len(feedback_rows)
        completion_rate = round(completed_total / total_fb, 2) if total_fb > 0 else 0.0

        preferred_categories: List[str] = []
        for cat, comp_cnt in completed_counts.most_common():
            cat_total = comp_cnt + skipped_counts.get(cat, 0)
            cat_rate = (comp_cnt / cat_total) if cat_total > 0 else 0.0
            if comp_cnt >= PREFERRED_MIN_COMPLETED and cat_rate >= PREFERRED_MIN_RATE:
                preferred_categories.append(cat)
            if len(preferred_categories) >= 3:
                break

        avoid_categories: List[str] = []
        for cat, skip_cnt in skipped_counts.most_common():
            cat_total = skip_cnt + completed_counts.get(cat, 0)
            cat_skip_rate = (skip_cnt / cat_total) if cat_total > 0 else 0.0
            if skip_cnt >= AVOID_MIN_SKIPPED and cat_skip_rate >= AVOID_MIN_RATE:
                avoid_categories.append(cat)
            if len(avoid_categories) >= 3:
                break

        fb_status = (
            "low_completion"
            if total_fb >= LOW_COMPLETION_MIN_FEEDBACK and completion_rate < LOW_COMPLETION_RATE
            else (
                "high_completion"
                if completed_total >= STEP_UP_MIN_COMPLETED and completion_rate >= STEP_UP_MIN_RATE
                else "moderate"
            )
        )
        feedback_sig: Dict[str, Any] = {
            "status": fb_status,
            "total_feedback": total_fb,
            "completed_count": completed_total,
            "skipped_count": skipped_total,
            "completion_rate": completion_rate,
            "preferred_categories": preferred_categories,
            "avoid_categories": avoid_categories,
        }
    else:
        feedback_sig = {
            "status": "missing",
            "total_feedback": 0,
            "completed_count": 0,
            "skipped_count": 0,
            "completion_rate": None,
            "preferred_categories": [],
            "avoid_categories": [],
        }

    return {
        "daily_mood": daily_mood_sig,
        "today_checkin": today_checkin_sig,
        "screening": screening_sig,
        "feedback": feedback_sig,
    }


def _build_signals_used(signals: Dict[str, Any]) -> List[Dict[str, str]]:
    used: List[Dict[str, str]] = []

    dm = signals["daily_mood"]
    if dm["status"] != "missing":
        used.append(
            {
                "source": "daily_mood",
                "label_vi": "Cảm xúc 7 ngày",
                "status": dm["status"],
                "summary_vi": f"Trung bình {dm['avg_score']}/5 qua {dm['days_count']} ngày ({dm['status']}).",
            }
        )

    tc = signals["today_checkin"]
    if tc["status"] != "missing":
        used.append(
            {
                "source": "today_checkin",
                "label_vi": "Năng lượng hôm nay",
                "status": tc["status"],
                "summary_vi": f"Năng lượng TB {tc['avg_energy']}/5 ({tc['count']} lần check-in hôm nay).",
            }
        )

    sc = signals["screening"]
    if sc["status"] in ("elevated", "normal"):
        used.append(
            {
                "source": "screening",
                "label_vi": "Sàng lọc gần nhất",
                "status": sc["status"],
                "summary_vi": f"{sc['questionnaire_code']} — mức {sc['severity_level']}.",
            }
        )

    fb = signals["feedback"]
    if fb["status"] != "missing":
        pct = int(round((fb["completion_rate"] or 0.0) * 100))
        used.append(
            {
                "source": "feedback",
                "label_vi": "Thực hiện lộ trình",
                "status": fb["status"],
                "summary_vi": f"Hoàn thành {fb['completed_count']}/{fb['total_feedback']} hoạt động ({pct}%).",
            }
        )

    return used


def decide_plan_adjustment(signals: Dict[str, Any]) -> Dict[str, Any]:
    """Single priority-based decision function consuming aggregated signals."""
    dm = signals["daily_mood"]
    tc = signals["today_checkin"]
    sc = signals["screening"]
    fb = signals["feedback"]

    signals_used = _build_signals_used(signals)
    preferred_categories: List[str] = list(fb.get("preferred_categories") or [])
    avoid_categories: List[str] = list(fb.get("avoid_categories") or [])

    # Priority 1: Elevated screening ALWAYS wins — never increase load, suggest expert
    if sc.get("elevated"):
        code = sc.get("questionnaire_code") or "sàng lọc"
        return {
            "decision": "reduce_and_suggest_expert",
            "recommended_pace": "ultra_gentle",
            "recommend_low_energy": True,
            "recommend_expert": True,
            "preferred_categories": preferred_categories,
            "avoid_categories": avoid_categories,
            "reason_vi": (
                f"Kết quả {code} gần nhất ở ngưỡng cần quan tâm — hệ thống giữ nhịp rất nhẹ nhàng, "
                "không tăng tải và gợi ý bạn kết nối chuyên gia tâm lý để được đồng hành."
            ),
            "signals_used": signals_used,
            "non_diagnostic_notice_vi": NON_DIAGNOSTIC_DISCLAIMER_VI,
        }

    # Priority 2: Declining daily_mood OR low energy today -> lower intensity & prioritize recovery
    mood_down = dm["status"] in ("declining", "low")
    energy_low = bool(tc.get("low_energy_today"))
    if mood_down or energy_low:
        reasons: List[str] = []
        if energy_low:
            reasons.append("năng lượng hôm nay thấp")
        if mood_down:
            reasons.append("xu hướng cảm xúc 7 ngày giảm")
        joined = " và ".join(reasons)
        return {
            "decision": "lower_intensity",
            "recommended_pace": "ultra_gentle" if (mood_down and energy_low) else "gentle",
            "recommend_low_energy": True,
            "recommend_expert": False,
            "preferred_categories": preferred_categories,
            "avoid_categories": avoid_categories,
            "reason_vi": (
                f"Ghi nhận {joined} — ưu tiên hạ cường độ và chọn các hoạt động phục hồi nhẹ nhàng."
            ),
            "signals_used": signals_used,
            "non_diagnostic_notice_vi": NON_DIAGNOSTIC_DISCLAIMER_VI,
        }

    # Priority 3: Sustained low completion rate -> reduce activity count, favor completed categories
    if fb["status"] == "low_completion":
        return {
            "decision": "reduce_activity_count",
            "recommended_pace": "gentle",
            "recommend_low_energy": False,
            "recommend_expert": False,
            "preferred_categories": preferred_categories,
            "avoid_categories": avoid_categories,
            "reason_vi": (
                "Tỷ lệ hoàn thành hoạt động gần đây còn thấp — giảm bớt số hoạt động mỗi ngày "
                "và ưu tiên các nhóm hoạt động bạn thường hoàn thành tốt."
            ),
            "signals_used": signals_used,
            "non_diagnostic_notice_vi": NON_DIAGNOSTIC_DISCLAIMER_VI,
        }

    # Priority 4: All stable + consistent high completion -> gentle optional step-up
    if fb["status"] == "high_completion":
        return {
            "decision": "gentle_step_up",
            "recommended_pace": "moderate",
            "recommend_low_energy": False,
            "recommend_expert": False,
            "preferred_categories": preferred_categories,
            "avoid_categories": avoid_categories,
            "reason_vi": (
                "Nhịp cảm xúc và năng lượng ổn định kèm tỷ lệ hoàn thành đều — "
                "bạn có thể giữ nhịp hiện tại hoặc thử tăng nhẹ thời lượng ở nhóm hoạt động yêu thích."
            ),
            "signals_used": signals_used,
            "non_diagnostic_notice_vi": NON_DIAGNOSTIC_DISCLAIMER_VI,
        }

    # Default: Keep current pace
    return {
        "decision": "keep_current",
        "recommended_pace": "gentle",
        "recommend_low_energy": False,
        "recommend_expert": False,
        "preferred_categories": preferred_categories,
        "avoid_categories": avoid_categories,
        "reason_vi": "Các tín hiệu hiện tại ổn định hoặc đang thu thập thêm — tiếp tục duy trì lộ trình vừa sức.",
        "signals_used": signals_used,
        "non_diagnostic_notice_vi": NON_DIAGNOSTIC_DISCLAIMER_VI,
    }

"""Multi-Horizon Adaptive Wellness Roadmap Engine (Đợt 2).

Builds a personalized wellness roadmap across 3 time horizons:
- Day: Morning (Sáng) / Midday (Trưa - Chiều) / Evening (Tối), mixing guided exercises
  and gentle everyday lifestyle micro-activities outside formal lessons.
- Week: 7-day rolling schedule (Mon -> Sun) anchored to the user's current energy & themes.
- Month: 4-week progressive rhythm adapted to overall wellbeing score & active stressors.

Also evaluates data readiness (0..100) across 5 user-owned sources so the AI Companion
knows when enough context exists to assemble a roadmap vs. when to gently guide the user
to complete missing check-ins, screenings, journals, or deep AI analysis.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Sequence
from zoneinfo import ZoneInfo

from sqlalchemy import desc, func, select
from sqlalchemy.orm import Session

from app.models.clinical import ScreeningResult
from app.models.companion import ChatSession, DailyMood, Message, SessionInsight
from app.models.wellness import (
    EmotionCheckin,
    JournalEntry,
    WellnessActivityFeedback,
    WellnessDailyPlan,
    WellnessPlan,
)
from app.services.wellness_library import list_library_dicts
from app.services.wellness_signals import aggregate_wellness_signals, decide_plan_adjustment

try:
    VN_TZ = ZoneInfo("Asia/Ho_Chi_Minh")
except Exception:
    VN_TZ = timezone(timedelta(hours=7))

MIN_ROADMAP_READINESS_SCORE = 40

# Hoạt động đời thường ngoài bài học (xen kẽ với bài tập hướng dẫn trong Sáng / Trưa / Tối)
LIFESTYLE_MICRO_ACTIVITIES: Dict[str, List[Dict[str, Any]]] = {
    "morning": [
        {
            "id": "life_morning_sunlight",
            "title": "Đón ánh sáng tự nhiên 10 phút đầu ngày",
            "kind": "lifestyle",
            "slot": "morning",
            "category": "lifestyle_rhythm",
            "duration_minutes": 10,
            "effort_level": "low",
            "short_description": "Bước ra ban công hoặc gần cửa sổ đón ánh sáng trời trước khi mở tin nhắn công việc giúp đồng bộ nhịp sinh học và giảm uể oải.",
            "guide_steps": [
                "Uống 1 ly nước lọc ấm ngay sau khi rời giường.",
                "Mở rèm hoặc bước ra ban công 5–10 phút, nhìn xa ra khoảng không có cây xanh.",
                "Để điện thoại ở chế độ im lặng trong 15 phút đầu ngày.",
            ],
            "needs_tags": ["sleep_rest", "daily_rhythm", "calm_mind"],
        },
        {
            "id": "life_morning_warm_water",
            "title": "Nghi thức ly nước ấm & 1 mục tiêu vừa sức",
            "kind": "lifestyle",
            "slot": "morning",
            "category": "lifestyle_rhythm",
            "duration_minutes": 5,
            "effort_level": "low",
            "short_description": "Nhấp chậm ly nước ấm/trà nhạt và chọn duy nhất 1 việc quan trọng nhất trong sáng nay để tránh cảm giác quá tải ngay khi mở mắt.",
            "guide_steps": [
                "Cầm ly nước bằng hai tay, cảm nhận hơi ấm và uống từng ngụm nhỏ.",
                "Viết ra đúng 1 đầu việc ưu tiên cho buổi sáng, gác các việc phụ lại sau.",
            ],
            "needs_tags": ["daily_rhythm", "calm_mind", "emotional_clarity"],
        },
    ],
    "midday": [
        {
            "id": "life_midday_screen_break",
            "title": "Rời màn hình 10 phút & vươn vai nhìn xa",
            "kind": "lifestyle",
            "slot": "midday",
            "category": "lifestyle_rhythm",
            "duration_minutes": 10,
            "effort_level": "low",
            "short_description": "Đứng dậy khỏi bàn làm việc, nhìn ra điểm cách 6m để hạ mỏi mắt và nhả căng cơ vai gáy tích tụ suốt buổi sáng.",
            "guide_steps": [
                "Đặt điện thoại úp xuống bàn trong 10 phút.",
                "Xoay chậm hai bờ vai 5 vòng ra sau, vươn tay cao hít thở đều.",
                "Đi lại quanh hành lang hoặc rót thêm một cốc nước mát.",
            ],
            "needs_tags": ["calm_mind", "daily_rhythm"],
        },
        {
            "id": "life_midday_slow_lunch",
            "title": "Ăn trưa chậm & chợp mắt 15 phút không lướt tin",
            "kind": "lifestyle",
            "slot": "midday",
            "category": "lifestyle_rhythm",
            "duration_minutes": 15,
            "effort_level": "low",
            "short_description": "Nạp năng lượng trọn vẹn giữa ngày không kèm tin tức giật gân giúp não bộ phục hồi băng thông cho buổi chiều.",
            "guide_steps": [
                "Ăn chậm 10 phút đầu mà không cầm điện thoại.",
                "Nhắm mắt nghỉ trưa 10–15 phút (trước 14h30) để không ảnh hưởng giấc ngủ đêm.",
            ],
            "needs_tags": ["sleep_rest", "daily_rhythm", "emotional_clarity"],
        },
    ],
    "evening": [
        {
            "id": "life_evening_digital_sunset",
            "title": "Hoàng hôn số: Hạ ánh sáng & tắt thông báo 45 phút trước ngủ",
            "kind": "lifestyle",
            "slot": "evening",
            "category": "lifestyle_rhythm",
            "duration_minutes": 15,
            "effort_level": "low",
            "short_description": "Chuyển sang đèn vàng ấm, để sạc điện thoại xa giường và đọc vài trang sách hoặc nghe nhạc không lời dịu nhẹ.",
            "guide_steps": [
                "Tắt thông báo công việc/mạng xã hội từ sau 21h30.",
                "Bật đèn vàng dịu và chuẩn bị sẵn đồ cho ngày mai trong 3 phút để đầu óc yên tâm nghỉ.",
            ],
            "needs_tags": ["sleep_rest", "calm_mind"],
        },
        {
            "id": "life_evening_gentle_check",
            "title": "Ghi 1 điều nhẹ lòng & kết nối ngắn với người thân",
            "kind": "lifestyle",
            "slot": "evening",
            "category": "lifestyle_rhythm",
            "duration_minutes": 5,
            "effort_level": "low",
            "short_description": "Nhắn một câu ấm áp cho người bạn tin cậy hoặc ghi lại 1 điều nhỏ bạn đã cố gắng hôm nay để khép lại ngày nhẹ nhàng.",
            "guide_steps": [
                "Nghĩ lại 1 khoảnh khắc dù nhỏ giúp bạn thấy dễ chịu hôm nay.",
                "Gửi một lời hỏi thăm ngắn hoặc viết 2 dòng vào Nhật ký riêng tư.",
            ],
            "needs_tags": ["social_connection", "emotional_clarity", "calm_mind"],
        },
    ],
}

DAY_OF_WEEK_LABELS = [
    "Thứ 2",
    "Thứ 3",
    "Thứ 4",
    "Thứ 5",
    "Thứ 6",
    "Thứ 7",
    "Chủ nhật",
]

SLOT_META = {
    "morning": {
        "key": "morning",
        "label_vi": "Buổi sáng",
        "window_vi": "05:00 – 11:00",
        "theme_vi": "Khởi động êm ái & đồng bộ nhịp sinh học",
    },
    "midday": {
        "key": "midday",
        "label_vi": "Buổi trưa – chiều",
        "window_vi": "11:00 – 17:30",
        "theme_vi": "Xả áp lực giữa ngày & nạp lại tập trung",
    },
    "evening": {
        "key": "evening",
        "label_vi": "Buổi tối",
        "window_vi": "17:30 – 23:59",
        "theme_vi": "Hạ nhiệt hệ thần kinh & chuẩn bị giấc ngủ sâu",
    },
}


def _now_vn() -> datetime:
    return datetime.now(timezone.utc).astimezone(VN_TZ)


def _infer_slot_for_exercise(ex: Dict[str, Any]) -> str:
    slots = [str(s).lower() for s in (ex.get("time_slots") or [])]
    cat = str(ex.get("category") or "").lower()
    if "morning" in slots or cat in ("movement", "energy"):
        return "morning"
    if "evening" in slots or "night" in slots or cat in ("sleep", "reflection", "journaling", "rest_social"):
        return "evening"
    if "midday" in slots or "afternoon" in slots or cat in ("grounding", "breathing", "cbt", "mindfulness"):
        return "midday"
    return "midday"


def evaluate_roadmap_readiness(db: Session, user_id: str) -> Dict[str, Any]:
    """Chấm điểm mức độ đầy đủ dữ liệu (0..100) để tạo lộ trình cá nhân hóa chính xác."""
    now_utc = datetime.now(timezone.utc)
    cutoff_14d = now_utc - timedelta(days=14)
    cutoff_30d = now_utc - timedelta(days=30)

    checkin_count = int(
        db.execute(
            select(func.count(EmotionCheckin.id)).where(
                EmotionCheckin.user_id == user_id,
                EmotionCheckin.created_at >= cutoff_14d,
            )
        ).scalar()
        or 0
    )
    daily_mood_count = int(
        db.execute(
            select(func.count(DailyMood.day)).where(
                DailyMood.user_id == user_id,
                DailyMood.day >= (now_utc.date() - timedelta(days=14)),
            )
        ).scalar()
        or 0
    )
    screening_count = int(
        db.execute(
            select(func.count(ScreeningResult.id)).where(
                ScreeningResult.user_id == user_id,
                ScreeningResult.created_at >= cutoff_30d,
            )
        ).scalar()
        or 0
    )
    chat_msg_count = int(
        db.execute(
            select(func.count(Message.id))
            .join(ChatSession, ChatSession.id == Message.session_id)
            .where(
                ChatSession.user_id == user_id,
                Message.sender_type == "user",
                Message.created_at >= cutoff_14d,
            )
        ).scalar()
        or 0
    )
    journal_count = int(
        db.execute(
            select(func.count(JournalEntry.id)).where(
                JournalEntry.user_id == user_id,
                JournalEntry.created_at >= cutoff_14d,
            )
        ).scalar()
        or 0
    )
    feedback_count = int(
        db.execute(
            select(func.count(WellnessActivityFeedback.id)).where(
                WellnessActivityFeedback.user_id == user_id,
                WellnessActivityFeedback.created_at >= cutoff_14d,
            )
        ).scalar()
        or 0
    )

    score = 0
    completed_sources: List[str] = []
    if checkin_count > 0 or daily_mood_count > 0:
        score += 25
        completed_sources.append("checkin")
    if screening_count > 0:
        score += 25
        completed_sources.append("screening")
    if chat_msg_count >= 2:
        score += 20
        completed_sources.append("companion_chat")
    elif chat_msg_count == 1:
        score += 10
    if journal_count > 0:
        score += 15
        completed_sources.append("journal")
    if feedback_count > 0:
        score += 15
        completed_sources.append("wellness_feedback")

    score = min(100, score)
    is_ready = score >= MIN_ROADMAP_READINESS_SCORE

    missing_steps: List[Dict[str, Any]] = []
    if checkin_count == 0 and daily_mood_count == 0:
        missing_steps.append(
            {
                "id": "action_checkin",
                "action_type": "checkin",
                "title": "Điểm danh cảm xúc & năng lượng (30 giây)",
                "subtitle": "Giúp lộ trình hiểu đúng mức năng lượng Sáng / Trưa / Tối của bạn (+25 điểm dữ liệu)",
                "cta_label": "Điểm danh ngay",
                "web_route": "/dashboard",
                "mobile_route": "/(user)",
                "points": 25,
            }
        )
    if screening_count == 0:
        missing_steps.append(
            {
                "id": "action_screening",
                "action_type": "screening",
                "title": "Làm bài sàng lọc nhanh PHQ-4 / DASS-21",
                "subtitle": "Đo mức nền căng thẳng, lo âu trong 1–3 phút để tránh xếp bài tập quá sức (+25 điểm dữ liệu)",
                "cta_label": "Làm sàng lọc",
                "web_route": "/screening",
                "mobile_route": "/features/screening",
                "points": 25,
            }
        )
    if chat_msg_count < 2:
        missing_steps.append(
            {
                "id": "action_ai_analysis",
                "action_type": "ai_analysis",
                "title": "Phân tích cảm xúc chuyên sâu cùng AI",
                "subtitle": "Trả lời 3 câu hỏi mở để AI nắm rõ nguyên nhân áp lực và lên lịch sát thực tế (+20 điểm dữ liệu)",
                "cta_label": "Phân tích sâu",
                "web_route": "/ai-analysis",
                "mobile_route": "/features/ai-analysis",
                "points": 20,
            }
        )
    if journal_count == 0:
        missing_steps.append(
            {
                "id": "action_journal",
                "action_type": "journal",
                "title": "Viết 3 dòng Nhật ký cảm xúc riêng tư",
                "subtitle": "Giải tỏa suy nghĩ và bổ sung tín hiệu ngữ cảnh hoàn toàn bảo mật (+15 điểm dữ liệu)",
                "cta_label": "Viết nhật ký",
                "web_route": "/journal",
                "mobile_route": "/features/journal",
                "points": 15,
            }
        )

    summary_vi = (
        f"Đã đủ dữ liệu nền ({score}/100 điểm từ {len(completed_sources)} nguồn) để cá nhân hóa lộ trình Sáng · Trưa · Tối cho bạn."
        if is_ready
        else f"Hiện mới có {score}/{MIN_ROADMAP_READINESS_SCORE} điểm dữ liệu tối thiểu. Bạn chỉ cần bổ sung thêm 1–2 bước nhẹ bên dưới để AI thiết kế lộ trình chuẩn xác nhất."
    )

    return {
        "score": score,
        "min_required_score": MIN_ROADMAP_READINESS_SCORE,
        "is_ready": is_ready,
        "completed_sources": completed_sources,
        "counts": {
            "checkins_14d": checkin_count,
            "daily_moods_14d": daily_mood_count,
            "screenings_30d": screening_count,
            "chat_messages_14d": chat_msg_count,
            "journals_14d": journal_count,
            "feedback_14d": feedback_count,
        },
        "missing_steps": missing_steps,
        "summary_vi": summary_vi,
    }


def compute_overall_wellbeing_score(signals: Dict[str, Any], decision: Dict[str, Any]) -> Dict[str, Any]:
    """Tính điểm tổng thể sức khỏe tinh thần (0..100) và mức nhịp độ khuyến nghị."""
    score = 68.0
    dm = signals.get("daily_mood") or {}
    tc = signals.get("today_checkin") or {}
    sc = signals.get("screening") or {}
    fb = signals.get("feedback") or {}

    if dm.get("avg_score") is not None:
        # 1..5 -> -24..+16
        score += (float(dm["avg_score"]) - 3.0) * 10.0
    if tc.get("avg_energy") is not None:
        score += (float(tc["avg_energy"]) - 3.0) * 6.0
    if tc.get("avg_mood") is not None:
        score += (float(tc["avg_mood"]) - 3.0) * 6.0
    if sc.get("elevated"):
        score -= 18.0
    elif sc.get("status") == "normal":
        score += 5.0
    if fb.get("completion_rate") is not None:
        score += (float(fb["completion_rate"]) - 0.5) * 12.0

    final_score = int(round(max(15.0, min(98.0, score))))
    dec_code = decision.get("decision") or "keep_current"

    if dec_code in ("reduce_and_suggest_expert", "lower_intensity") or final_score < 48:
        band = "gentle_recovery"
        band_label_vi = "Ưu tiên Phục hồi Nhẹ nhàng"
        guidance_vi = "Hạ tải cường độ, tập trung nghỉ ngơi thân-tâm và các bước 3–5 phút dễ hoàn thành."
    elif dec_code == "gentle_step_up" or final_score >= 75:
        band = "growth_momentum"
        band_label_vi = "Đà Cân bằng & Nâng bước Nhẹ"
        guidance_vi = "Nhịp cảm xúc đang ổn định — duy trì thói quen Sáng · Trưa · Tối và mở rộng kỹ năng sâu hơn."
    else:
        band = "balanced_care"
        band_label_vi = "Chăm sóc Điều độ Hằng ngày"
        guidance_vi = "Xen kẽ đều giữa bài tập thư giãn ngắn và hoạt động đời thường để giữ nhịp năng lượng bền."

    return {
        "score": final_score,
        "band": band,
        "band_label_vi": band_label_vi,
        "guidance_vi": guidance_vi,
    }


def _pick_lifestyle_for_slot(slot: str, focus_areas: Sequence[str], day_offset: int = 0) -> Dict[str, Any]:
    pool = LIFESTYLE_MICRO_ACTIVITIES.get(slot) or LIFESTYLE_MICRO_ACTIVITIES["midday"]
    scored = sorted(
        pool,
        key=lambda item: (
            -len(set(item.get("needs_tags") or []) & set(focus_areas or [])),
            item["id"],
        ),
    )
    chosen = dict(scored[day_offset % len(scored)])
    chosen.setdefault("status", "pending")
    chosen["description_vi"] = chosen.get("short_description", "")
    return chosen


def build_multi_horizon_roadmap(
    db: Session,
    user_id: str,
    *,
    plan: WellnessPlan,
    daily: WellnessDailyPlan,
    serialized_daily_activities: List[Dict[str, Any]],
    signals: Optional[Dict[str, Any]] = None,
    decision: Optional[Dict[str, Any]] = None,
    local_hour: Optional[int] = None,
) -> Dict[str, Any]:
    """Xây dựng Lộ trình đa khung thời gian (Sáng/Trưa/Tối • Ngày/Tuần/Tháng) đầy đủ."""
    if signals is None:
        signals = aggregate_wellness_signals(db, user_id)
    if decision is None:
        decision = decide_plan_adjustment(signals)

    readiness = evaluate_roadmap_readiness(db, user_id)
    overall = compute_overall_wellbeing_score(signals, decision)
    focus_areas = list((plan.needs_profile_json or {}).get("focus_areas") or ["calm_mind", "daily_rhythm"])

    now_vn = _now_vn()
    eff_hour = int(local_hour) if local_hour is not None else now_vn.hour
    active_slot = "morning" if eff_hour < 11 else ("midday" if eff_hour < 18 else "evening")

    # Đọc phản hồi hoàn thành hôm nay (kể cả cho lifestyle items)
    today_start_utc = datetime(now_vn.year, now_vn.month, now_vn.day, 0, 0, 0, tzinfo=VN_TZ).astimezone(
        timezone.utc
    )
    today_completed_ids = set(
        db.execute(
            select(WellnessActivityFeedback.activity_id).where(
                WellnessActivityFeedback.user_id == user_id,
                WellnessActivityFeedback.outcome == "completed",
                WellnessActivityFeedback.created_at >= today_start_utc,
            )
        )
        .scalars()
        .all()
    )

    # Phân bổ các bài tập trong daily_plan vào 3 buổi Sáng / Trưa / Tối
    library_all = list_library_dicts(db)
    slot_buckets: Dict[str, List[Dict[str, Any]]] = {"morning": [], "midday": [], "evening": []}

    used_ex_ids: set[str] = set()
    for act in serialized_daily_activities:
        item = dict(act)
        item["kind"] = item.get("kind") or ("lifestyle" if str(item.get("id", "")).startswith("life_") else "exercise")
        target_slot = item.get("slot") or _infer_slot_for_exercise(item)
        if target_slot not in slot_buckets:
            target_slot = "midday"
        if item.get("id") in today_completed_ids:
            item["status"] = "completed"
        item["slot"] = target_slot
        slot_buckets[target_slot].append(item)
        if item.get("id"):
            used_ex_ids.add(str(item["id"]))

    # Đảm bảo mỗi buổi (Sáng, Trưa, Tối) đều có tối thiểu 1 hoạt động đời thường + tối thiểu 1 bài tập hướng dẫn (trừ ngày low_energy_rest chỉ giữ nhẹ)
    is_low_energy = daily.status == "low_energy_rest" or overall["band"] == "gentle_recovery"

    def _pick_slot_exercise(slot_name: str) -> Optional[Dict[str, Any]]:
        preferred_cats = {
            "morning": ("breathing", "movement", "mindfulness"),
            "midday": ("grounding", "breathing", "cbt", "mindfulness"),
            "evening": ("sleep", "relaxation", "journaling", "reflection", "rest_social"),
        }.get(slot_name, ("breathing",))
        candidates = [
            ex
            for ex in library_all
            if ex.get("id") not in used_ex_ids
            and (
                not is_low_energy
                or str(ex.get("energy_required") or ex.get("effort_level") or "low") == "low"
            )
        ]
        if not candidates:
            candidates = [ex for ex in library_all if ex.get("id") not in used_ex_ids]
        if not candidates:
            return None
        candidates.sort(
            key=lambda ex: (
                0 if str(ex.get("category") or "") in preferred_cats else 1,
                -len(set(ex.get("needs_tags") or []) & set(focus_areas)),
                int(ex.get("duration_minutes") or 5),
            )
        )
        chosen = dict(candidates[0])
        chosen["kind"] = "exercise"
        chosen["slot"] = slot_name
        chosen["status"] = "completed" if chosen.get("id") in today_completed_ids else "pending"
        chosen["description_vi"] = chosen.get("short_description") or ""
        used_ex_ids.add(str(chosen["id"]))
        return chosen

    for slot_key in ("morning", "midday", "evening"):
        has_exercise = any(it.get("kind") == "exercise" for it in slot_buckets[slot_key])
        has_lifestyle = any(it.get("kind") == "lifestyle" for it in slot_buckets[slot_key])
        if not has_exercise:
            picked = _pick_slot_exercise(slot_key)
            if picked is not None:
                slot_buckets[slot_key].append(picked)
        if not has_lifestyle:
            life = _pick_lifestyle_for_slot(slot_key, focus_areas, day_offset=now_vn.weekday())
            if life["id"] in today_completed_ids:
                life["status"] = "completed"
            # Đặt hoạt động đời thường xen kẽ tự nhiên cùng bài tập
            slot_buckets[slot_key].append(life)

    day_slots = []
    total_today_items = 0
    completed_today_items = 0
    for slot_key in ("morning", "midday", "evening"):
        items = slot_buckets[slot_key]
        done_cnt = sum(1 for it in items if it.get("status") == "completed")
        total_today_items += len(items)
        completed_today_items += done_cnt
        day_slots.append(
            {
                **SLOT_META[slot_key],
                "is_current": slot_key == active_slot,
                "completed_count": done_cnt,
                "total_count": len(items),
                "items": items,
            }
        )

    # Lộ trình 7 ngày trong tuần (Thứ 2 -> Chủ nhật)
    monday_vn = now_vn.date() - timedelta(days=now_vn.weekday())
    week_days: List[Dict[str, Any]] = []
    week_focuses = [
        "Thiết lập nhịp sáng êm & giảm căng đầu tuần",
        "Tập trung nhẹ nhàng & ngắt màn hình giữa buổi",
        "Gọi tên cảm xúc & nạp lại năng lượng giữa tuần",
        "Luyện kỹ năng ứng phó căng thẳng thực tế",
        "Xả tải cuối tuần làm việc & thư giãn cơ thể",
        "Kết nối xã hội an toàn & phục hồi giác quan",
        "Nhìn lại tuần qua & chuẩn bị nhịp mới thật nhẹ",
    ]
    for offset in range(7):
        d = monday_vn + timedelta(days=offset)
        is_today = d == now_vn.date()
        is_past = d < now_vn.date()
        m_life = _pick_lifestyle_for_slot("morning", focus_areas, day_offset=offset)
        md_life = _pick_lifestyle_for_slot("midday", focus_areas, day_offset=offset)
        e_life = _pick_lifestyle_for_slot("evening", focus_areas, day_offset=offset)
        week_days.append(
            {
                "day_index": offset,
                "day_label_vi": DAY_OF_WEEK_LABELS[offset],
                "local_day": d.isoformat(),
                "is_today": is_today,
                "is_past": is_past,
                "focus_vi": week_focuses[offset],
                "morning_hint": m_life["title"],
                "midday_hint": md_life["title"],
                "evening_hint": e_life["title"],
                "planned_count": total_today_items if is_today else (4 if is_low_energy else 6),
                "completed_count": completed_today_items if is_today else 0,
            }
        )

    # Lộ trình 4 tuần trong tháng dựa theo điểm tổng thể & nhu cầu nền
    monthly_weeks = [
        {
            "week_number": 1,
            "title_vi": "Tuần 1 • Ổn định nhịp sinh học Sáng – Trưa – Tối",
            "goal_vi": (
                "Ưu tiên ngủ đủ, uống nước ấm đầu ngày và hoàn thành tối thiểu 1 bước nhỏ mỗi buổi."
                if overall["band"] == "gentle_recovery"
                else "Duy trì nhịp Sáng đón sáng – Trưa rời màn hình – Tối hạ đèn để ổn định nền năng lượng."
            ),
            "rhythm_vi": "2–3 hoạt động nhẹ/ngày (5–10 phút)",
            "is_current": True,
        },
        {
            "week_number": 2,
            "title_vi": "Tuần 2 • Nhận diện sớm nguồn căng thẳng & hạ nhiệt kịp thời",
            "goal_vi": "Kết hợp điểm danh cảm xúc, viết ngắn 2–3 lần/tuần và thử bài tập thở/tiếp đất khi thấy áp lực tăng.",
            "rhythm_vi": "3–4 hoạt động xen kẽ/ngày (10–15 phút)",
            "is_current": False,
        },
        {
            "week_number": 3,
            "title_vi": "Tuần 3 • Củng cố kỹ năng phù hợp nhất với bản thân",
            "goal_vi": "Giữ lại những bài tập có tỷ lệ phù hợp cao nhất, mở rộng kết nối an toàn và ranh giới nghỉ ngơi.",
            "rhythm_vi": "3–5 hoạt động linh hoạt theo năng lượng",
            "is_current": False,
        },
        {
            "week_number": 4,
            "title_vi": "Tuần 4 • Tổng kết tháng & điều chỉnh lộ trình tiếp theo",
            "goal_vi": "Làm lại bài sàng lọc ngắn hoặc trao đổi cùng AI / Chuyên gia để nhìn rõ bước tiến thực tế của bạn.",
            "rhythm_vi": "Đánh giá nhẹ nhàng & làm mới mục tiêu tháng tới",
            "is_current": False,
        },
    ]

    return {
        "overall": overall,
        "readiness": readiness,
        "active_slot": active_slot,
        "day": {
            "local_day": daily.local_day,
            "completed_count": completed_today_items,
            "total_count": total_today_items,
            "slots": day_slots,
        },
        "week": {
            "week_start": monday_vn.isoformat(),
            "days": week_days,
        },
        "month": {
            "month_label_vi": f"Tháng {now_vn.month}/{now_vn.year}",
            "weeks": monthly_weeks,
        },
    }

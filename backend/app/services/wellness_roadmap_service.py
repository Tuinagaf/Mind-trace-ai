"""Multi-Horizon Adaptive Wellness Roadmap Engine (Đợt 2 & 2B).

Builds a personalized wellness roadmap across 3 time horizons:
- Day: Morning (Sáng) / Midday (Trưa - Chiều) / Evening (Tối), mixing guided exercises
  and gentle everyday lifestyle micro-activities outside formal lessons — each with a
  visual cover illustration (`image_url`) and clean separation from extra recommendations.
- Week: 7-day rolling schedule (Mon -> Sun) anchored to the user's current energy & themes.
- Month: 4-week progressive rhythm adapted to overall wellbeing score & active stressors.

Also provides:
- Data readiness evaluation (0..100, min 40) across 5 user-owned sources.
- Prompt-based AI roadmap customization (`customize_roadmap_by_prompt`) that lets users
  adjust their Sáng / Trưa / Tối plan using natural Vietnamese instructions.
- Two weekly auto-recalibration thresholds (`WEEKLY_DROP_DELTA = -10`, `WEEKLY_RISE_DELTA = +10`)
  comparing current overall emotional score against the score at roadmap creation.
"""

from __future__ import annotations

import copy
import json
import logging
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Sequence
from zoneinfo import ZoneInfo

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.encryption import decrypt_field
from app.core.redaction import redact, scan
from app.models.base import generate_uuid
from app.models.clinical import ScreeningResult
from app.models.companion import ChatSession, DailyMood, Message
from app.models.user import IdentityVault
from app.models.wellness import (
    EmotionCheckin,
    JournalEntry,
    WellnessActivityFeedback,
    WellnessDailyPlan,
    WellnessPlan,
    WellnessPlanVersion,
)
from app.services import ai_provider
from app.services.privacy_gateway import _has_ai_sharing_consent
from app.services.wellness_library import (
    TIME_PERIOD_CONFIG,
    list_library_dicts,
)
from app.services.wellness_signals import aggregate_wellness_signals, decide_plan_adjustment

logger = logging.getLogger(__name__)

try:
    VN_TZ = ZoneInfo("Asia/Ho_Chi_Minh")
except Exception:
    VN_TZ = timezone(timedelta(hours=7))

MIN_ROADMAP_READINESS_SCORE = 40

# 2 mốc tự động điều chỉnh lộ trình hàng tuần theo điểm cảm xúc tổng thể (0..100)
WEEKLY_EVAL_INTERVAL_DAYS = 7
WEEKLY_DROP_DELTA = -10  # Mốc 1 (Thấp hơn lúc tạo lịch >= 10 điểm hoặc tụt < 45) -> Hạ tải phục hồi
WEEKLY_RISE_DELTA = 10   # Mốc 2 (Cao hơn lúc tạo lịch >= 10 điểm hoặc đạt >= 78 & +5) -> Nâng nhịp phát triển

# Ảnh minh họa thẩm mỹ (Unsplash calm photography, ổn định) cho từng hoạt động đời thường & danh mục
LIFESTYLE_IMAGE_URLS: Dict[str, str] = {
    "life_morning_sunlight": "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=640&q=80",
    "life_morning_warm_water": "https://images.unsplash.com/photo-1544787219-7f47ccb76574?auto=format&fit=crop&w=640&q=80",
    "life_midday_screen_break": "https://images.unsplash.com/photo-1441974231531-c6227db76b6e?auto=format&fit=crop&w=640&q=80",
    "life_midday_slow_lunch": "https://images.unsplash.com/photo-1490645935967-10de6ba17061?auto=format&fit=crop&w=640&q=80",
    "life_evening_digital_sunset": "https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=640&q=80",
    "life_evening_gentle_check": "https://images.unsplash.com/photo-1517842645767-c639042777db?auto=format&fit=crop&w=640&q=80",
}

CATEGORY_IMAGE_URLS: Dict[str, str] = {
    "breathing": "https://images.unsplash.com/photo-1506126613408-eca07ce68773?auto=format&fit=crop&w=640&q=80",
    "grounding": "https://images.unsplash.com/photo-1470071459604-3b5ec3a7fe05?auto=format&fit=crop&w=640&q=80",
    "sleep_hygiene": "https://images.unsplash.com/photo-1511295742362-92c96b1cf484?auto=format&fit=crop&w=640&q=80",
    "gentle_movement": "https://images.unsplash.com/photo-1518611012118-696072aa579a?auto=format&fit=crop&w=640&q=80",
    "focus_study": "https://images.unsplash.com/photo-1434030216411-0b793f4b4173?auto=format&fit=crop&w=640&q=80",
    "reflection": "https://images.unsplash.com/photo-1455390582262-044cdead277a?auto=format&fit=crop&w=640&q=80",
    "rest_social": "https://images.unsplash.com/photo-1529156069898-49953e39b3ac?auto=format&fit=crop&w=640&q=80",
    "lifestyle_rhythm": "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee?auto=format&fit=crop&w=640&q=80",
}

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
            "image_url": LIFESTYLE_IMAGE_URLS["life_morning_sunlight"],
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
            "image_url": LIFESTYLE_IMAGE_URLS["life_morning_warm_water"],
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
            "image_url": LIFESTYLE_IMAGE_URLS["life_midday_screen_break"],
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
            "image_url": LIFESTYLE_IMAGE_URLS["life_midday_slow_lunch"],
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
            "image_url": LIFESTYLE_IMAGE_URLS["life_evening_digital_sunset"],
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
            "image_url": LIFESTYLE_IMAGE_URLS["life_evening_gentle_check"],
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


def _extract_youtube_id(url: Any) -> Optional[str]:
    if not url or not isinstance(url, str):
        return None
    m = re.search(
        r"(?:youtube\.com/(?:watch\?v=|embed/|shorts/)|youtu\.be/)([A-Za-z0-9_-]{11})",
        url.strip(),
    )
    return m.group(1) if m else None


def resolve_activity_image_url(item: Dict[str, Any]) -> str:
    """Trả về ảnh minh họa chuẩn cho bài tập hoặc hoạt động đời thường."""
    existing = (item.get("image_url") or "").strip()
    if existing:
        return existing
    item_id = str(item.get("id") or "")
    if item_id in LIFESTYLE_IMAGE_URLS:
        return LIFESTYLE_IMAGE_URLS[item_id]
    yt_url = item.get("video_url") or item.get("youtube_url")
    yt_id = _extract_youtube_id(yt_url)
    if yt_id:
        return f"https://img.youtube.com/vi/{yt_id}/hqdefault.jpg"
    cat = str(item.get("category") or "").lower()
    return CATEGORY_IMAGE_URLS.get(cat, CATEGORY_IMAGE_URLS["breathing"])


def infer_best_slot_for_exercise(ex: Dict[str, Any]) -> str:
    """Phân loại thông minh 1 bài tập vào đúng buổi Sáng / Trưa – Chiều / Tối."""
    explicit_slot = str(ex.get("slot") or "").lower()
    if explicit_slot in ("morning", "midday", "evening"):
        return explicit_slot

    ex_id = str(ex.get("id") or "")
    if ex_id:
        if ex_id in (TIME_PERIOD_CONFIG["morning"].get("preferred_ids") or []):
            return "morning"
        if ex_id in (TIME_PERIOD_CONFIG["night"].get("preferred_ids") or []) or ex_id in (
            TIME_PERIOD_CONFIG["evening"].get("preferred_ids") or []
        ):
            return "evening"
        if ex_id in (TIME_PERIOD_CONFIG["midday"].get("preferred_ids") or []) or ex_id in (
            TIME_PERIOD_CONFIG["afternoon"].get("preferred_ids") or []
        ):
            return "midday"

    slots = [str(s).lower() for s in (ex.get("time_slots") or [])]
    if "morning" in slots:
        return "morning"
    if "evening" in slots or "night" in slots:
        return "evening"
    if "midday" in slots or "afternoon" in slots:
        return "midday"

    text = f"{ex.get('title') or ''} {ex.get('short_description') or ''} {ex.get('description_vi') or ''}".lower()
    if any(k in text for k in ("ngủ", "giấc ngủ", "trước ngủ", "ban đêm", "cuối ngày", "khép lại ngày", "tự trắc ẩn", "biết ơn")):
        return "evening"
    if any(k in text for k in ("buổi sáng", "ánh sáng", "đầu ngày", "khởi động", "đi bộ", "thức dậy", "năng lượng sáng")):
        return "morning"
    if any(k in text for k in ("giữa ngày", "bàn làm việc", "mỏi mắt", "cổ vai", "pomodoro", "thi cử", "tiếp đất", "tập trung")):
        return "midday"

    cat = str(ex.get("category") or "").lower()
    if cat in ("sleep_hygiene", "sleep", "reflection", "journaling", "rest_social"):
        return "evening"
    if cat in ("gentle_movement", "movement", "energy"):
        return "morning"
    return "midday"


def _infer_slot_for_exercise(ex: Dict[str, Any]) -> str:
    return infer_best_slot_for_exercise(ex)


def _all_lifestyle_items() -> List[Dict[str, Any]]:
    out: List[Dict[str, Any]] = []
    for slot_key in ("morning", "midday", "evening"):
        for item in LIFESTYLE_MICRO_ACTIVITIES.get(slot_key, []):
            out.append(dict(item))
    return out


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
    chosen["source"] = chosen.get("source") or "lifestyle"
    chosen["description_vi"] = chosen.get("short_description", "")
    chosen["image_url"] = resolve_activity_image_url(chosen)
    return chosen


def _parse_iso_utc(raw: Any) -> Optional[datetime]:
    if not raw:
        return None
    if isinstance(raw, datetime):
        return raw if raw.tzinfo else raw.replace(tzinfo=timezone.utc)
    try:
        dt = datetime.fromisoformat(str(raw).replace("Z", "+00:00"))
        return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    except Exception:
        return None


def _build_slot_balanced_activities(
    db: Session,
    *,
    pace: str,
    focus_areas: Sequence[str],
    exclude_ids: Sequence[str] = (),
) -> List[Dict[str, Any]]:
    """Chọn nhanh 3 bài tập chuẩn (1 Sáng, 1 Trưa, 1 Tối) phù hợp với nhịp độ mới."""
    library = list_library_dicts(db)
    excluded = set(exclude_ids)
    used: set[str] = set()
    chosen_list: List[Dict[str, Any]] = []

    for slot_key in ("morning", "midday", "evening"):
        cands = [ex for ex in library if ex.get("id") not in used and ex.get("id") not in excluded]
        if pace == "ultra_gentle":
            low_cands = [
                ex
                for ex in cands
                if str(ex.get("energy_required") or "low") == "low"
                and int(ex.get("duration_minutes") or 5) <= 6
            ]
            if low_cands:
                cands = low_cands
        elif pace == "moderate":
            rich_cands = [ex for ex in cands if int(ex.get("duration_minutes") or 5) >= 4]
            if rich_cands:
                cands = rich_cands

        if not cands:
            cands = [ex for ex in library if ex.get("id") not in used]
        if not cands:
            continue

        cands.sort(
            key=lambda ex: (
                0 if infer_best_slot_for_exercise(ex) == slot_key else 1,
                -len(set(ex.get("needs_tags") or []) & set(focus_areas or [])),
                int(ex.get("duration_minutes") or 5) if pace == "ultra_gentle" else -int(ex.get("duration_minutes") or 5),
            )
        )
        pick = dict(cands[0])
        pick["kind"] = "exercise"
        pick["slot"] = slot_key
        pick["source"] = "ai_roadmap"
        pick["status"] = "pending"
        pick["description_vi"] = pick.get("short_description") or ""
        pick["image_url"] = resolve_activity_image_url(pick)
        used.add(str(pick["id"]))
        chosen_list.append(pick)
    return chosen_list


def evaluate_weekly_roadmap_thresholds(
    db: Session,
    user_id: str,
    *,
    plan: WellnessPlan,
    daily: WellnessDailyPlan,
    overall_score: int,
    now_utc: Optional[datetime] = None,
    force_check: bool = False,
) -> Dict[str, Any]:
    """Đánh giá 2 mốc AI tự sửa lộ trình hàng tuần so với điểm lúc tạo lộ trình.

    - Mốc 1 (Thấp hơn lúc tạo lịch): `delta <= -10` hoặc `(overall_score < 45 và delta < 0)`
      -> AI tự động hạ tải sang nhịp `ultra_gentle` (phục hồi nhẹ nhàng).
    - Mốc 2 (Cao hơn lúc tạo lịch): `delta >= +10` hoặc `(overall_score >= 78 và delta >= 5)`
      -> AI tự động nâng cấp sang nhịp `moderate` (duy trì & phát triển bền vững).
    """
    now = now_utc or datetime.now(timezone.utc)
    np = copy.deepcopy(plan.needs_profile_json or {})

    baseline_score = np.get("roadmap_baseline_score")
    baseline_dt = _parse_iso_utc(np.get("roadmap_baseline_at"))

    dirty = False
    if baseline_score is None or baseline_dt is None:
        baseline_score = int(overall_score)
        baseline_dt = plan.created_at or now
        if baseline_dt.tzinfo is None:
            baseline_dt = baseline_dt.replace(tzinfo=timezone.utc)
        np["roadmap_baseline_score"] = baseline_score
        np["roadmap_baseline_at"] = baseline_dt.isoformat()
        dirty = True

    baseline_score = int(baseline_score)
    delta = int(overall_score) - baseline_score
    days_elapsed = max(0.0, (now - baseline_dt).total_seconds() / 86400.0)
    is_due = force_check or days_elapsed >= WEEKLY_EVAL_INTERVAL_DAYS

    drop_target = max(20, baseline_score + WEEKLY_DROP_DELTA)
    rise_target = min(95, baseline_score + WEEKLY_RISE_DELTA)

    triggered_direction: Optional[str] = None
    last_adjust = np.get("last_weekly_auto_adjust")

    if is_due:
        is_drop_hit = delta <= WEEKLY_DROP_DELTA or (overall_score < 45 and delta < 0)
        is_rise_hit = delta >= WEEKLY_RISE_DELTA or (overall_score >= 78 and delta >= 5)
        focus_areas = list(np.get("focus_areas") or ["calm_mind", "daily_rhythm"])

        if is_drop_hit:
            triggered_direction = "drop"
            new_pace = "ultra_gentle"
            new_acts = _build_slot_balanced_activities(db, pace=new_pace, focus_areas=["calm_mind", "sleep_rest"])
            summary_vi = (
                f"Điểm cảm xúc tuần này ({overall_score}/100) giảm {abs(delta)} điểm so với mốc lúc tạo lịch "
                f"({baseline_score}/100, chạm mốc ≤ {drop_target}). AI đã tự động hạ tải lộ trình sang chế độ "
                "Phục hồi nhẹ nhàng với các bài thở ngắn 2–5 phút để bạn giảm áp lực."
            )
            db.add(
                WellnessPlanVersion(
                    id=generate_uuid(),
                    plan_id=plan.id,
                    user_id=user_id,
                    version_number=plan.current_version,
                    change_source="weekly_auto_drop",
                    summary_vi=summary_vi,
                    snapshot_json={
                        "baseline_score": baseline_score,
                        "current_score": overall_score,
                        "delta": delta,
                        "daily_activities": copy.deepcopy(daily.activities_json or []),
                    },
                    created_at=now,
                )
            )
            plan.current_version += 1
            np["preferred_pace"] = new_pace
            np["daily_time_minutes"] = 10
            np["roadmap_baseline_score"] = int(overall_score)
            np["roadmap_baseline_at"] = now.isoformat()
            last_adjust = {
                "triggered_at": now.isoformat(),
                "direction": "drop",
                "previous_score": baseline_score,
                "current_score": int(overall_score),
                "delta": delta,
                "new_pace": new_pace,
                "threshold_label_vi": f"Mốc thấp (giảm ≥ {abs(WEEKLY_DROP_DELTA)} điểm hoặc < 45)",
                "summary_vi": summary_vi,
            }
            np["last_weekly_auto_adjust"] = last_adjust
            daily.activities_json = new_acts
            daily.status = "active"
            daily.available_minutes = 10
            daily.updated_at = now
            plan.last_weekly_review_at = now
            dirty = True
        elif is_rise_hit:
            triggered_direction = "rise"
            new_pace = "moderate"
            new_acts = _build_slot_balanced_activities(db, pace=new_pace, focus_areas=focus_areas)
            summary_vi = (
                f"Chúc mừng! Điểm cảm xúc tuần này ({overall_score}/100) tăng +{delta} điểm so với mốc lúc tạo lịch "
                f"({baseline_score}/100, vượt mốc ≥ {rise_target}). AI đã tự động nâng cấp lộ trình sang chế độ "
                "Duy trì & Phát triển bền vững với các bài tập sâu hơn."
            )
            db.add(
                WellnessPlanVersion(
                    id=generate_uuid(),
                    plan_id=plan.id,
                    user_id=user_id,
                    version_number=plan.current_version,
                    change_source="weekly_auto_rise",
                    summary_vi=summary_vi,
                    snapshot_json={
                        "baseline_score": baseline_score,
                        "current_score": overall_score,
                        "delta": delta,
                        "daily_activities": copy.deepcopy(daily.activities_json or []),
                    },
                    created_at=now,
                )
            )
            plan.current_version += 1
            np["preferred_pace"] = new_pace
            np["daily_time_minutes"] = max(15, int(np.get("daily_time_minutes") or 15))
            np["roadmap_baseline_score"] = int(overall_score)
            np["roadmap_baseline_at"] = now.isoformat()
            last_adjust = {
                "triggered_at": now.isoformat(),
                "direction": "rise",
                "previous_score": baseline_score,
                "current_score": int(overall_score),
                "delta": delta,
                "new_pace": new_pace,
                "threshold_label_vi": f"Mốc cao (tăng ≥ +{WEEKLY_RISE_DELTA} điểm hoặc ≥ 78)",
                "summary_vi": summary_vi,
            }
            np["last_weekly_auto_adjust"] = last_adjust
            daily.activities_json = new_acts
            daily.status = "active"
            daily.available_minutes = np["daily_time_minutes"]
            daily.updated_at = now
            plan.last_weekly_review_at = now
            dirty = True
        else:
            np["last_weekly_checked_at"] = now.isoformat()
            dirty = True

    if dirty:
        plan.needs_profile_json = np
        plan.updated_at = now
        try:
            db.commit()
        except Exception:
            db.rollback()

    eff_baseline = int(np.get("roadmap_baseline_score") or baseline_score)
    eff_baseline_dt = _parse_iso_utc(np.get("roadmap_baseline_at")) or now
    next_check_dt = eff_baseline_dt + timedelta(days=WEEKLY_EVAL_INTERVAL_DAYS)
    eff_delta = int(overall_score) - eff_baseline
    eff_drop_target = max(20, eff_baseline + WEEKLY_DROP_DELTA)
    eff_rise_target = min(95, eff_baseline + WEEKLY_RISE_DELTA)

    status_code = (
        "auto_adjusted_drop"
        if triggered_direction == "drop"
        else ("auto_adjusted_rise" if triggered_direction == "rise" else "stable")
    )

    return {
        "baseline_score": eff_baseline,
        "current_score": int(overall_score),
        "delta": eff_delta,
        "baseline_at": eff_baseline_dt.isoformat(),
        "next_check_at": next_check_dt.isoformat(),
        "interval_days": WEEKLY_EVAL_INTERVAL_DAYS,
        "drop_threshold_delta": WEEKLY_DROP_DELTA,
        "rise_threshold_delta": WEEKLY_RISE_DELTA,
        "drop_target_score": eff_drop_target,
        "rise_target_score": eff_rise_target,
        "status": status_code,
        "last_adjustment": last_adjust,
        "rule_summary_vi": (
            f"Mỗi {WEEKLY_EVAL_INTERVAL_DAYS} ngày, AI đối chiếu điểm tổng thể với mốc lúc tạo lịch ({eff_baseline}/100): "
            f"≤ {eff_drop_target} điểm tự hạ tải phục hồi nhẹ nhàng; "
            f"≥ {eff_rise_target} điểm tự nâng cấp lên lộ trình phát triển bền vững."
        ),
    }


def _extract_json_block(raw: str) -> Optional[Dict[str, Any]]:
    if not raw:
        return None
    cleaned = raw.strip()
    m = re.search(r"\{[\s\S]*\}", cleaned)
    if not m:
        return None
    try:
        parsed = json.loads(m.group(0))
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        return None


def customize_roadmap_by_prompt(
    db: Session,
    user_id: str,
    *,
    plan: WellnessPlan,
    daily: WellnessDailyPlan,
    prompt: str,
) -> Dict[str, Any]:
    """Cho phép người dùng sửa lộ trình Sáng / Trưa / Tối bằng câu lệnh tự nhiên (Prompt AI)."""
    clean_prompt = " ".join((prompt or "").split())
    if not clean_prompt:
        raise ValueError("Vui lòng nhập yêu cầu chỉnh sửa lộ trình của bạn.")

    now = datetime.now(timezone.utc)
    library = list_library_dicts(db)
    by_id: Dict[str, Dict[str, Any]] = {str(ex["id"]): ex for ex in library if ex.get("id")}
    lifestyle_by_id: Dict[str, Dict[str, Any]] = {it["id"]: it for it in _all_lifestyle_items()}

    lower = clean_prompt.lower()
    # Nhận diện khung buổi & mục tiêu từ prompt
    mentions_morning = any(k in lower for k in ("sáng", "sang", "đầu ngày", "thức dậy"))
    mentions_midday = any(k in lower for k in ("trưa", "trua", "chiều", "chieu", "giữa ngày", "họp", "công ty", "làm việc"))
    mentions_evening = any(k in lower for k in ("tối", "toi", "đêm", "dem", "ngủ", "ngu", "cuối ngày"))
    target_slots = []
    if mentions_morning:
        target_slots.append("morning")
    if mentions_midday:
        target_slots.append("midday")
    if mentions_evening:
        target_slots.append("evening")
    if not target_slots:
        target_slots = ["morning", "midday", "evening"]

    wants_short = any(k in lower for k in ("ngắn", "ngan", "bận", "ban", "nhanh", "bớt", "bot", "giảm", "giam", "ít", "3 phút", "2 phút", "5 phút", "nhẹ", "nhe"))
    wants_sleep = any(k in lower for k in ("ngủ", "ngu", "mất ngủ", "mat ngu", "khó ngủ", "thư giãn sâu"))
    wants_breath = any(k in lower for k in ("thở", "tho", "lo âu", "lo au", "hồi hộp", "bình tĩnh", "stress", "căng thẳng"))
    wants_focus = any(k in lower for k in ("tập trung", "tap trung", "học", "hoc", "thi", "pomodoro", "deadline", "công việc"))
    wants_move = any(k in lower for k in ("đi bộ", "di bo", "giãn cơ", "gian co", "yoga", "vận động", "năng lượng", "mỏi cổ", "vai gáy"))
    wants_reflect = any(k in lower for k in ("nhật ký", "nhat ky", "viết", "viet", "biết ơn", "tự trắc ẩn", "suy ngẫm"))
    wants_social = any(k in lower for k in ("bạn bè", "gia đình", "kết nối", "trò chuyện", "cô đơn"))

    preferred_cats: List[str] = []
    focus_areas: List[str] = list((plan.needs_profile_json or {}).get("focus_areas") or ["calm_mind", "daily_rhythm"])
    if wants_sleep:
        preferred_cats.append("sleep_hygiene")
        if "sleep_rest" not in focus_areas:
            focus_areas.insert(0, "sleep_rest")
    if wants_breath:
        preferred_cats.extend(["breathing", "grounding"])
        if "calm_mind" not in focus_areas:
            focus_areas.insert(0, "calm_mind")
    if wants_focus:
        preferred_cats.append("focus_study")
        if "daily_rhythm" not in focus_areas:
            focus_areas.insert(0, "daily_rhythm")
    if wants_move:
        preferred_cats.append("gentle_movement")
    if wants_reflect:
        preferred_cats.append("reflection")
        if "emotional_clarity" not in focus_areas:
            focus_areas.insert(0, "emotional_clarity")
    if wants_social:
        preferred_cats.append("rest_social")
        if "social_connection" not in focus_areas:
            focus_areas.insert(0, "social_connection")

    # Thử gọi Gemini (nếu bật & có consent + không lọt PII) để chọn chính xác từ danh mục an toàn
    ai_slot_ids: Dict[str, List[str]] = {}
    ai_explanation: Optional[str] = None
    ai_pace: Optional[str] = None
    provider = ai_provider.get_ai_provider()
    if not isinstance(provider, ai_provider.MockProvider) and _has_ai_sharing_consent(db, user_id):
        try:
            vault = db.query(IdentityVault).filter(IdentityVault.user_id == user_id).first()
            known_names: list[str] = []
            if vault and vault.full_name_encrypted:
                plain_name = decrypt_field(vault.full_name_encrypted)
                if plain_name and plain_name.strip():
                    known_names = [plain_name.strip()]
            redacted_prompt = redact(clean_prompt, known_names=known_names)
            if not scan(redacted_prompt, known_names=known_names):
                catalog_lines = [
                    f"- {ex['id']} | {ex['title']} | cat={ex['category']} | {ex['duration_minutes']}p | slot={infer_best_slot_for_exercise(ex)}"
                    for ex in library[:36]
                ]
                life_lines = [
                    f"- {it['id']} | {it['title']} | lifestyle | {it['duration_minutes']}p | slot={it['slot']}"
                    for it in _all_lifestyle_items()
                ]
                sys_prompt = (
                    "Bạn là trợ lý thiết kế lộ trình chăm sóc tinh thần (phi chẩn đoán). "
                    "Dựa vào yêu cầu chỉnh sửa lộ trình của người dùng, hãy chọn các ID phù hợp NHẤT từ danh mục cho sẵn "
                    "để xếp vào 3 buổi morning, midday, evening (mỗi buổi 1–2 mục, tổng 3–5 mục). "
                    "CHỈ trả về JSON hợp lệ theo dạng: "
                    '{"morning":["id"],"midday":["id"],"evening":["id"],"preferred_pace":"ultra_gentle|gentle|moderate","explanation_vi":"Giải thích ngắn gọn 1-2 câu tiếng Việt ấm áp"}. '
                    "Tuyệt đối chỉ dùng ID có trong danh mục."
                )
                ctx_text = "[Danh mục bài tập]\n" + "\n".join(catalog_lines) + "\n\n[Hoạt động đời thường]\n" + "\n".join(life_lines)
                raw = provider.generate(
                    system_prompt=sys_prompt,
                    context=ctx_text,
                    user_message=redacted_prompt,
                )
                parsed = _extract_json_block(raw)
                if parsed:
                    for sk in ("morning", "midday", "evening"):
                        raw_ids = parsed.get(sk)
                        if isinstance(raw_ids, list):
                            valid = [
                                str(x)
                                for x in raw_ids
                                if str(x) in by_id or str(x) in lifestyle_by_id
                            ][:2]
                            if valid:
                                ai_slot_ids[sk] = valid
                    if isinstance(parsed.get("explanation_vi"), str) and parsed["explanation_vi"].strip():
                        ai_explanation = parsed["explanation_vi"].strip()[:320]
                    if parsed.get("preferred_pace") in ("ultra_gentle", "gentle", "moderate"):
                        ai_pace = str(parsed["preferred_pace"])
        except Exception as exc:
            logger.warning("customize_roadmap_gemini_fallback err=%s", exc)

    # Giữ lại các buổi KHÔNG bị nhắc tới nếu có sẵn, và cập nhật chính xác các buổi người dùng muốn sửa
    current_by_slot: Dict[str, List[Dict[str, Any]]] = {"morning": [], "midday": [], "evening": []}
    for act in (daily.activities_json or []):
        sl = infer_best_slot_for_exercise(act)
        if sl in current_by_slot:
            current_by_slot[sl].append(dict(act))

    selected_items: List[Dict[str, Any]] = []
    used_ids: set[str] = set()

    if ai_slot_ids:
        for sk in ("morning", "midday", "evening"):
            slot_ids = ai_slot_ids.get(sk) or []
            if not slot_ids and sk not in target_slots and current_by_slot[sk]:
                for prev_it in current_by_slot[sk][:2]:
                    pid = str(prev_it.get("id") or "")
                    if pid and pid not in used_ids:
                        prev_it["slot"] = sk
                        prev_it["image_url"] = resolve_activity_image_url(prev_it)
                        selected_items.append(prev_it)
                        used_ids.add(pid)
                continue
            for cid in slot_ids:
                if cid in used_ids:
                    continue
                if cid in by_id:
                    item = dict(by_id[cid])
                    item["kind"] = "exercise"
                elif cid in lifestyle_by_id:
                    item = dict(lifestyle_by_id[cid])
                    item["kind"] = "lifestyle"
                else:
                    continue
                item["slot"] = sk
                item["source"] = "ai_prompt"
                item["status"] = "pending"
                item["description_vi"] = item.get("short_description") or ""
                item["image_url"] = resolve_activity_image_url(item)
                selected_items.append(item)
                used_ids.add(cid)

    # Fallback thông minh đảm bảo đủ 3 buổi & phản ánh đúng yêu cầu trong prompt
    for sk in ("morning", "midday", "evening"):
        already_in_slot = [it for it in selected_items if it.get("slot") == sk]
        if already_in_slot:
            continue
        if sk not in target_slots and current_by_slot[sk]:
            for prev_it in current_by_slot[sk][:2]:
                pid = str(prev_it.get("id") or "")
                if pid and pid not in used_ids:
                    prev_it["slot"] = sk
                    prev_it["image_url"] = resolve_activity_image_url(prev_it)
                    selected_items.append(prev_it)
                    used_ids.add(pid)
            continue

        cands = [ex for ex in library if str(ex.get("id")) not in used_ids]
        if wants_short:
            short_cands = [ex for ex in cands if int(ex.get("duration_minutes") or 5) <= 5]
            if short_cands:
                cands = short_cands
        if not cands:
            continue

        def _score_candidate(ex: Dict[str, Any]) -> tuple:
            cat = str(ex.get("category") or "")
            ex_slot = infer_best_slot_for_exercise(ex)
            # Ưu tiên đúng buổi Sáng / Trưa / Tối trước để bài ngủ luôn về Tối, bài tỉnh táo về Sáng/Trưa
            slot_hit = 0 if ex_slot == sk else 1
            cat_hit = 0 if (preferred_cats and cat in preferred_cats) else (1 if not preferred_cats else 2)
            dur = int(ex.get("duration_minutes") or 5)
            dur_key = dur if wants_short else abs(dur - 8)
            return (slot_hit, cat_hit, dur_key)

        cands.sort(key=_score_candidate)
        pick = dict(cands[0])
        pick["kind"] = "exercise"
        pick["slot"] = sk
        pick["source"] = "ai_prompt"
        pick["status"] = "pending"
        pick["description_vi"] = pick.get("short_description") or ""
        pick["image_url"] = resolve_activity_image_url(pick)
        selected_items.append(pick)
        used_ids.add(str(pick["id"]))

    # Lưu version snapshot & cập nhật baseline tuần mới
    signals = aggregate_wellness_signals(db, user_id)
    decision = decide_plan_adjustment(signals)
    overall = compute_overall_wellbeing_score(signals, decision)

    resolved_pace = ai_pace or ("ultra_gentle" if wants_short else (plan.needs_profile_json or {}).get("preferred_pace") or "gentle")
    if resolved_pace not in ("ultra_gentle", "gentle", "moderate"):
        resolved_pace = "gentle"

    slot_labels = {"morning": "Buổi sáng", "midday": "Buổi trưa – chiều", "evening": "Buổi tối"}
    slot_names_vi = ", ".join(slot_labels[s] for s in target_slots)
    explanation_vi = ai_explanation or (
        f"AI đã tùy chỉnh lại {slot_names_vi} theo yêu cầu của bạn "
        f"(\"{clean_prompt[:90]}\") với các bài tập và hoạt động phù hợp nhất."
    )

    db.add(
        WellnessPlanVersion(
            id=generate_uuid(),
            plan_id=plan.id,
            user_id=user_id,
            version_number=plan.current_version,
            change_source="ai_prompt_customize",
            summary_vi=f"Chỉnh lộ trình bằng prompt AI: {clean_prompt[:120]}",
            snapshot_json={
                "prompt": clean_prompt[:300],
                "previous_activities": copy.deepcopy(daily.activities_json or []),
            },
            created_at=now,
        )
    )

    np = copy.deepcopy(plan.needs_profile_json or {})
    np["focus_areas"] = focus_areas[:4]
    np["preferred_pace"] = resolved_pace
    np["roadmap_baseline_score"] = int(overall["score"])
    np["roadmap_baseline_at"] = now.isoformat()
    np["last_prompt_customization"] = {
        "prompt": clean_prompt[:300],
        "explanation_vi": explanation_vi,
        "updated_at": now.isoformat(),
    }

    plan.current_version += 1
    plan.status = "active"
    plan.needs_profile_json = np
    plan.updated_at = now

    daily.status = "active"
    daily.activities_json = selected_items
    daily.updated_at = now
    db.commit()

    applied_slots = {
        sk: [it["title"] for it in selected_items if it.get("slot") == sk]
        for sk in ("morning", "midday", "evening")
    }
    return {
        "message_vi": "Đã cập nhật lộ trình Sáng · Trưa · Tối theo yêu cầu của bạn!",
        "explanation_vi": explanation_vi,
        "applied_slots": applied_slots,
        "selected_count": len(selected_items),
    }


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

    # Kiểm tra & tự động áp dụng 2 mốc điều chỉnh hàng tuần (thấp hơn / cao hơn mốc tạo lịch)
    weekly_calibration = evaluate_weekly_roadmap_thresholds(
        db,
        user_id,
        plan=plan,
        daily=daily,
        overall_score=int(overall["score"]),
    )
    # Nếu tuần vừa tự động sửa daily.activities_json -> đồng bộ lại danh sách hoạt động
    if weekly_calibration["status"] in ("auto_adjusted_drop", "auto_adjusted_rise"):
        serialized_daily_activities = list(daily.activities_json or [])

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

    # Phân bổ các bài tập trong daily_plan vào 3 buổi Sáng / Trưa / Tối kèm ảnh minh họa
    library_all = list_library_dicts(db)
    library_by_id = {str(ex.get("id")): ex for ex in library_all if ex.get("id")}
    slot_buckets: Dict[str, List[Dict[str, Any]]] = {"morning": [], "midday": [], "evening": []}

    used_ex_ids: set[str] = set()
    for act in serialized_daily_activities:
        raw_id = str(act.get("id") or "")
        lib_ref = library_by_id.get(raw_id) or {}
        item = {**lib_ref, **dict(act)}
        item["kind"] = item.get("kind") or ("lifestyle" if raw_id.startswith("life_") else "exercise")
        target_slot = infer_best_slot_for_exercise(item)
        if target_slot not in slot_buckets:
            target_slot = "midday"
        if raw_id in today_completed_ids:
            item["status"] = "completed"
        item["slot"] = target_slot
        item["source"] = item.get("source") or ("lifestyle" if item["kind"] == "lifestyle" else "ai_roadmap")
        item["description_vi"] = item.get("description_vi") or item.get("short_description") or ""
        item["image_url"] = resolve_activity_image_url(item)
        slot_buckets[target_slot].append(item)
        if raw_id:
            used_ex_ids.add(raw_id)

    # Đảm bảo mỗi buổi (Sáng, Trưa, Tối) đều có tối thiểu 1 bài tập hướng dẫn + 1 hoạt động đời thường
    is_low_energy = daily.status == "low_energy_rest" or overall["band"] == "gentle_recovery"

    def _pick_slot_exercise(slot_name: str) -> Optional[Dict[str, Any]]:
        candidates = [
            ex
            for ex in library_all
            if str(ex.get("id")) not in used_ex_ids
            and (
                not is_low_energy
                or str(ex.get("energy_required") or ex.get("effort_level") or "low") == "low"
            )
        ]
        if not candidates:
            candidates = [ex for ex in library_all if str(ex.get("id")) not in used_ex_ids]
        if not candidates:
            return None
        candidates.sort(
            key=lambda ex: (
                0 if infer_best_slot_for_exercise(ex) == slot_name else 1,
                -len(set(ex.get("needs_tags") or []) & set(focus_areas)),
                int(ex.get("duration_minutes") or 5),
            )
        )
        chosen = dict(candidates[0])
        chosen["kind"] = "exercise"
        chosen["slot"] = slot_name
        chosen["source"] = "ai_roadmap"
        chosen["status"] = "completed" if chosen.get("id") in today_completed_ids else "pending"
        chosen["description_vi"] = chosen.get("short_description") or ""
        chosen["image_url"] = resolve_activity_image_url(chosen)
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

    # Tách riêng "Bài tập gợi ý thêm (ngoài lộ trình AI)" — không trùng với 3 buổi Sáng/Trưa/Tối
    outside_candidates = [ex for ex in library_all if str(ex.get("id")) not in used_ex_ids]
    outside_candidates.sort(
        key=lambda ex: (
            0 if infer_best_slot_for_exercise(ex) == active_slot else 1,
            -len(set(ex.get("needs_tags") or []) & set(focus_areas)),
            int(ex.get("duration_minutes") or 5),
        )
    )
    suggested_outside_roadmap: List[Dict[str, Any]] = []
    for ex in outside_candidates[:6]:
        rec = dict(ex)
        rec_slot = infer_best_slot_for_exercise(rec)
        rec["recommended_slot"] = rec_slot
        rec["recommended_slot_label_vi"] = SLOT_META[rec_slot]["label_vi"]
        rec["image_url"] = resolve_activity_image_url(rec)
        rec["description_vi"] = rec.get("short_description") or ""
        suggested_outside_roadmap.append(rec)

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

    last_prompt_cust = (plan.needs_profile_json or {}).get("last_prompt_customization")

    return {
        "overall": overall,
        "readiness": readiness,
        "weekly_calibration": weekly_calibration,
        "last_prompt_customization": last_prompt_cust,
        "active_slot": active_slot,
        "day": {
            "local_day": daily.local_day,
            "completed_count": completed_today_items,
            "total_count": total_today_items,
            "slots": day_slots,
        },
        "suggested_outside_roadmap": suggested_outside_roadmap,
        "week": {
            "week_start": monday_vn.isoformat(),
            "days": week_days,
        },
        "month": {
            "month_label_vi": f"Tháng {now_vn.month}/{now_vn.year}",
            "weeks": monthly_weeks,
        },
    }

"""Proactive AI Friend Check-in Service (Đợt 2).

Sends warm, non-diagnostic friend-like check-ins based on the user's recent mood/stress
trend and inactivity window, while strictly respecting:
1. Explicit opt-in consent (`ai_proactive_checkin`).
2. Polite Vietnamese waking hours (08:00–21:00 VN time) unless manually triggered.
3. Strict 24-hour anti-spam cooldown per user.
4. Zero PII or sensitive clinical numbers inside push/notification payloads (uses fixed templates).
"""

from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional
from zoneinfo import ZoneInfo

from sqlalchemy import desc, select
from sqlalchemy.orm import Session

from app.models.companion import ChatSession, DailyMood, Message
from app.models.privacy import ConsentSetting
from app.models.system import Notification
from app.models.wellness import EmotionCheckin
from app.services.consent_service import ConsentService
from app.services.notification_service import create_notification_from_template
from app.services.push_sender import send_push_to_user
from app.services.wellness_roadmap_service import evaluate_roadmap_readiness
from app.services.wellness_signals import aggregate_wellness_signals

logger = logging.getLogger(__name__)

try:
    VN_TZ = ZoneInfo("Asia/Ho_Chi_Minh")
except Exception:
    VN_TZ = timezone(timedelta(hours=7))

PROACTIVE_CONSENT_KEY = "ai_proactive_checkin"
PROACTIVE_COOLDOWN_HOURS = 24
INACTIVITY_TRIGGER_HOURS = 48
QUIET_HOURS_START = 21  # 21:00 -> 07:59 VN time: never disturb
QUIET_HOURS_END = 8

_PROACTIVE_TITLES = frozenset(
    {
        "Người bạn AI gửi lời hỏi thăm",
        "Lâu rồi không thấy bạn ghé thăm",
        "Chúc bạn một ngày thật nhẹ nhàng",
    }
)


def _utc_now(now: Optional[datetime] = None) -> datetime:
    if now is None:
        return datetime.now(timezone.utc)
    return now.replace(tzinfo=timezone.utc) if now.tzinfo is None else now.astimezone(timezone.utc)


def _to_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)


def _last_user_activity_at(db: Session, user_id: str) -> Optional[datetime]:
    last_checkin = db.execute(
        select(EmotionCheckin.created_at)
        .where(EmotionCheckin.user_id == user_id)
        .order_by(desc(EmotionCheckin.created_at))
        .limit(1)
    ).scalar_one_or_none()

    last_msg = db.execute(
        select(Message.created_at)
        .join(ChatSession, ChatSession.id == Message.session_id)
        .where(ChatSession.user_id == user_id, Message.sender_type == "user")
        .order_by(desc(Message.created_at))
        .limit(1)
    ).scalar_one_or_none()

    candidates = [dt for dt in (_to_utc(last_checkin), _to_utc(last_msg)) if dt is not None]
    return max(candidates) if candidates else None


def _select_proactive_context(
    db: Session,
    user_id: str,
    *,
    now: Optional[datetime] = None,
    local_hour: Optional[int] = None,
) -> Dict[str, Any]:
    current = _utc_now(now)
    now_vn = current.astimezone(VN_TZ)
    hour = int(local_hour) if local_hour is not None else now_vn.hour
    time_greet = "Chào buổi sáng" if hour < 11 else ("Chào buổi chiều" if hour < 18 else "Chào buổi tối")

    signals = aggregate_wellness_signals(db, user_id)
    dm = signals.get("daily_mood") or {}
    tc = signals.get("today_checkin") or {}
    last_act = _last_user_activity_at(db, user_id)
    inactive_hours = (
        (current - last_act).total_seconds() / 3600.0 if last_act is not None else None
    )

    is_low_mood = (
        dm.get("status") in ("low", "declining")
        or bool(tc.get("low_energy_today"))
        or (dm.get("avg_score") is not None and float(dm["avg_score"]) <= 2.6)
    )
    is_inactive = inactive_hours is not None and inactive_hours >= INACTIVITY_TRIGGER_HOURS
    is_positive = (
        not is_low_mood
        and dm.get("avg_score") is not None
        and float(dm["avg_score"]) >= 3.6
    )

    if is_low_mood:
        return {
            "tone": "gentle_care",
            "template_key": "ai_friend_checkin_gentle",
            "should_notify": True,
            "greeting_vi": (
                f"{time_greet}! Mấy hôm nay mình thấy năng lượng của bạn có vẻ hơi trùng xuống một chút. "
                "Hôm nay lòng bạn đã đỡ nặng hơn chưa? Không cần phải cố tỏ ra ổn đâu — rảnh thì kể mình nghe vài câu nhé."
            ),
            "suggested_prompts": [
                "Hôm nay mình vẫn còn hơi mệt và áp lực",
                "Mình muốn tâm sự nhẹ một chút về chuyện hôm nay",
                "Giúp mình xếp một lộ trình thật nhẹ cho hôm nay",
            ],
        }

    if is_inactive:
        return {
            "tone": "miss_you",
            "template_key": "ai_friend_checkin_miss_you",
            "should_notify": True,
            "greeting_vi": (
                f"{time_greet}! Lâu rồi không thấy bạn ghé trò chuyện. "
                "Mấy ngày qua công việc và nhịp sống của bạn thế nào? Chỉ cần một lời chào ngắn hoặc tâm sự chuyện vặt trong ngày cũng được nhé!"
            ),
            "suggested_prompts": [
                "Mấy ngày nay mình hơi bận rộn nên quên ghé vào",
                "Hôm nay có chuyện này làm mình hơi suy nghĩ...",
                "Gợi ý giúp mình vài hoạt động thư giãn hôm nay",
            ],
        }

    if is_positive:
        return {
            "tone": "positive_companion",
            "template_key": "ai_friend_checkin_positive",
            "should_notify": True,
            "greeting_vi": (
                f"{time_greet}! Thấy nhịp cảm xúc gần đây của bạn khá ổn định và tích cực đấy. "
                "Hôm nay có khoảnh khắc nhỏ nào khiến bạn mỉm cười không? Kể cho mình nghe với nhé!"
            ),
            "suggested_prompts": [
                "Hôm nay có một chuyện nhỏ làm mình thấy khá vui",
                "Cập nhật lộ trình Sáng · Trưa · Tối để giữ nhịp tốt này",
                "Có bài viết kiến thức nào hay cho hôm nay không?",
            ],
        }

    return {
        "tone": "friendly_idle",
        "template_key": "ai_friend_checkin_gentle",
        "should_notify": False,
        "greeting_vi": (
            f"{time_greet}! Mình luôn ở đây như một người bạn lắng nghe. "
            "Hôm nay trong đầu bạn đang có chuyện gì nổi bật nhất — công việc, học tập, giấc ngủ hay chuyện đời thường — cứ kể thoải mái nhé."
        ),
        "suggested_prompts": [
            "Hôm nay mình hơi căng thẳng chuyện công việc/học tập",
            "Dạo này mình khó ngủ, có ai trên cộng đồng cũng vậy không?",
            "Sắp xếp giúp mình lộ trình Sáng · Trưa · Tối hôm nay",
        ],
    }


def build_proactive_greeting_for_user(
    db: Session,
    user_id: str,
    *,
    local_hour: Optional[int] = None,
) -> Dict[str, Any]:
    """Trả lời chào chủ động theo tâm trạng + trạng thái bật/tắt khi mở phòng AI Tâm sự."""
    enabled = ConsentService.is_granted(db, user_id, PROACTIVE_CONSENT_KEY)
    ctx = _select_proactive_context(db, user_id, local_hour=local_hour)
    readiness = evaluate_roadmap_readiness(db, user_id)
    return {
        "enabled": enabled,
        "consent_key": PROACTIVE_CONSENT_KEY,
        "tone": ctx["tone"],
        "greeting_vi": ctx["greeting_vi"],
        "suggested_prompts": ctx["suggested_prompts"],
        "readiness": readiness,
    }


def send_proactive_checkin_if_due(
    db: Session,
    user_id: str,
    *,
    now: Optional[datetime] = None,
    force: bool = False,
) -> Dict[str, Any]:
    """Gửi 1 thông báo hỏi thăm chủ động từ người bạn AI nếu đủ điều kiện opt-in, giờ hợp lệ và hết cooldown."""
    current = _utc_now(now)
    if not ConsentService.is_granted(db, user_id, PROACTIVE_CONSENT_KEY):
        return {"sent": False, "reason": "opt_out"}

    vn_hour = current.astimezone(VN_TZ).hour
    if not force and (vn_hour < QUIET_HOURS_END or vn_hour >= QUIET_HOURS_START):
        return {"sent": False, "reason": "quiet_hours"}

    cooldown_cutoff = current - timedelta(hours=PROACTIVE_COOLDOWN_HOURS)
    recent_notif = (
        db.query(Notification.id)
        .filter(
            Notification.user_id == user_id,
            Notification.notification_type == "ai_checkin",
            Notification.created_at >= cooldown_cutoff,
        )
        .first()
    )
    if not force and recent_notif is not None:
        return {"sent": False, "reason": "cooldown"}

    ctx = _select_proactive_context(db, user_id, now=current)
    if not force and not ctx["should_notify"]:
        return {"sent": False, "reason": "not_due"}

    notif = create_notification_from_template(
        db,
        user_id=user_id,
        template_key=ctx["template_key"],
    )
    send_push_to_user(
        db,
        user_id,
        title=notif.title,
        body=notif.message,
        route="/(user)/companion",
    )
    return {
        "sent": True,
        "tone": ctx["tone"],
        "template_key": ctx["template_key"],
        "notification_id": notif.id,
        "title": notif.title,
        "message": notif.message,
    }


def run_proactive_checkin_sweep(
    db: Session,
    *,
    now: Optional[datetime] = None,
) -> int:
    """Quét toàn bộ người dùng đã bật `ai_proactive_checkin` để gửi hỏi thăm lịch sự khi phù hợp."""
    current = _utc_now(now)
    vn_hour = current.astimezone(VN_TZ).hour
    if vn_hour < QUIET_HOURS_END or vn_hour >= QUIET_HOURS_START:
        return 0

    opted_in_user_ids = list(
        db.execute(
            select(ConsentSetting.user_id).where(
                ConsentSetting.key == PROACTIVE_CONSENT_KEY,
                ConsentSetting.granted.is_(True),
            )
        )
        .scalars()
        .all()
    )
    sent_count = 0
    for uid in opted_in_user_ids:
        try:
            res = send_proactive_checkin_if_due(db, uid, now=current, force=False)
            if res.get("sent"):
                sent_count += 1
        except Exception as exc:
            logger.warning("proactive_checkin_user_failed user_id=%s err=%s", uid, exc)
    if sent_count > 0:
        db.commit()
    return sent_count

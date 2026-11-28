"""Single source of truth for daily mood computation from closed session_insights."""

from collections import Counter
from datetime import date, datetime, timezone
from typing import Optional

from sqlalchemy.orm import Session

from app.core.topics import TOPIC_CODES
from app.models.companion import ChatSession, DailyMood, SessionInsight


def score_to_label(score: float) -> int:
    """Ánh xạ cố định điểm [-1.0, +1.0] sang nhãn hiển thị 1–5."""
    if score < -0.6:
        return 1
    if score < -0.2:
        return 2
    if score <= 0.2:
        return 3
    if score <= 0.6:
        return 4
    return 5


def to_utc_date(dt: datetime) -> date:
    """Chuyển datetime (naive hoặc aware) sang ngày UTC nhất quán trên SQLite & PostgreSQL."""
    if dt.tzinfo is None:
        return dt.date()
    return dt.astimezone(timezone.utc).date()


def compute_daily_mood(db: Session, user_id: str, day: date) -> Optional[DailyMood]:
    """Tính lại toàn bộ daily_mood của (user_id, day) từ session_insights của các phiên closed.

    - Chỉ tính phiên có status = 'closed' và closed_at rơi vào ngày `day` (UTC).
    - Nếu không còn insight nào cho ngày đó: xóa dòng daily_mood (không giữ số cũ).
    - Không gọi db.commit(); caller chịu trách nhiệm commit trong cùng transaction.
    """
    rows = (
        db.query(SessionInsight, ChatSession.closed_at)
        .join(ChatSession, SessionInsight.session_id == ChatSession.id)
        .filter(
            SessionInsight.user_id == user_id,
            ChatSession.user_id == user_id,
            ChatSession.status == "closed",
            ChatSession.closed_at.isnot(None),
        )
        .all()
    )

    day_insights = [ins for ins, closed_at in rows if closed_at is not None and to_utc_date(closed_at) == day]

    existing = (
        db.query(DailyMood)
        .filter(DailyMood.user_id == user_id, DailyMood.day == day)
        .first()
    )

    if not day_insights:
        if existing is not None:
            db.delete(existing)
            db.flush()
        return None

    session_count = len(day_insights)
    avg_score = round(sum(float(ins.score) for ins in day_insights) / session_count, 4)
    label = score_to_label(avg_score)

    topic_counter: Counter[str] = Counter()
    for ins in day_insights:
        for t in (ins.topics or []):
            if t in TOPIC_CODES:
                topic_counter[t] += 1
    top_topics = [code for code, _ in sorted(topic_counter.items(), key=lambda kv: (-kv[1], kv[0]))[:3]]

    if existing is None:
        existing = DailyMood(
            user_id=user_id,
            day=day,
            score=avg_score,
            label=label,
            session_count=session_count,
            topics=top_topics,
        )
        db.add(existing)
    else:
        existing.score = avg_score
        existing.label = label
        existing.session_count = session_count
        existing.topics = top_topics

    db.flush()
    return existing

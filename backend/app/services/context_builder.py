"""Context builder with deterministic token budget (chars / 2) and priority trimming."""

import math
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.encryption import decrypt_field
from app.models.companion import ChatSession, DailyMood, Message, SessionInsight
from app.services.user_memory_service import get_memory_for_prompt

# Ước lượng token cố định: 1 token ≈ 2 ký tự (tiếng Việt UTF-8).
CHARS_PER_TOKEN = 2
DEFAULT_TOKEN_BUDGET = 3000
MAX_MEMORY_ITEMS = 20
INSIGHTS_WINDOW_DAYS = 7


def estimate_tokens(text: str) -> int:
    if not text:
        return 0
    return math.ceil(len(text) / CHARS_PER_TOKEN)


def _render_context(
    daily_moods: List[Dict[str, Any]],
    memories: List[str],
    summaries: List[str],
    turns: List[Dict[str, str]],
    omitted_turns: int,
) -> str:
    sections: List[str] = []

    if daily_moods:
        mood_lines = [
            f"- {m['day']}: mức {m['label']}/5 (điểm {m['score']}, {m['session_count']} phiên)"
            for m in daily_moods
        ]
        sections.append("[Điểm cảm xúc gần đây]\n" + "\n".join(mood_lines))

    if memories:
        mem_lines = [f"- {m}" for m in memories]
        sections.append("[Ghi nhớ của người dùng]\n" + "\n".join(mem_lines))

    if summaries:
        sum_lines = [f"- {s}" for s in summaries]
        sections.append("[Tóm tắt các phiên gần đây]\n" + "\n".join(sum_lines))

    if turns or omitted_turns > 0:
        turn_lines: List[str] = []
        if omitted_turns > 0:
            turn_lines.append(f"(đã lược bớt {omitted_turns} lượt cũ)")
        for t in turns:
            role_label = "Người dùng" if t["sender_type"] == "user" else "Trợ lý"
            turn_lines.append(f"{role_label}: {t['content']}")
        sections.append("[Hội thoại phiên hiện tại]\n" + "\n".join(turn_lines))

    return "\n\n".join(sections)


def build_context(
    db: Session,
    user_id: str,
    session_id: str,
    token_budget: Optional[int] = None,
) -> Dict[str, Any]:
    """Xây dựng gói ngữ cảnh trong giới hạn token_budget chỉ từ dữ liệu của đúng user_id.

    Thứ tự cắt khi vượt ngân sách:
      1) Lượt thô cũ nhất của phiên hiện tại (luôn giữ tối thiểu 2 lượt cuối nếu có) -> thêm dòng 'đã lược bớt N lượt cũ'.
      2) Mục bộ nhớ cũ nhất (luôn giữ mục mới nhất memories[0]).
      3) Tóm tắt phiên cũ nhất.
    Điểm cảm xúc (daily_moods) và mục bộ nhớ mới nhất LUÔN được giữ.
    """
    budget = token_budget if token_budget is not None else settings.CHAT_CONTEXT_TOKEN_BUDGET
    now = datetime.now(timezone.utc)
    cutoff_dt = now - timedelta(days=INSIGHTS_WINDOW_DAYS)
    cutoff_day = cutoff_dt.date()

    # (a) Tối đa 20 mục user_memory (mới nhất trước, đã giải mã)
    memories: List[str] = list(get_memory_for_prompt(db, user_id=user_id, limit=MAX_MEMORY_ITEMS))

    # (b) Tóm tắt session_insights gần nhất, tối đa 7 ngày
    insight_rows = (
        db.query(SessionInsight)
        .filter(
            SessionInsight.user_id == user_id,
            SessionInsight.created_at >= cutoff_dt,
        )
        .order_by(SessionInsight.created_at.desc(), SessionInsight.id.desc())
        .limit(10)
        .all()
    )
    summaries: List[str] = [row.summary for row in insight_rows if row.summary]

    # (c) Điểm cảm xúc các ngày gần nhất từ daily_mood (tối đa 7 ngày)
    mood_rows = (
        db.query(DailyMood)
        .filter(
            DailyMood.user_id == user_id,
            DailyMood.day >= cutoff_day,
        )
        .order_by(DailyMood.day.desc())
        .limit(INSIGHTS_WINDOW_DAYS)
        .all()
    )
    daily_moods: List[Dict[str, Any]] = [
        {
            "day": m.day.isoformat(),
            "score": float(m.score),
            "label": int(m.label),
            "session_count": int(m.session_count),
            "topics": list(m.topics or []),
        }
        for m in mood_rows
    ]

    # (d) Lượt hội thoại của phiên hiện tại (chỉ khi phiên thuộc đúng user_id)
    turns: List[Dict[str, str]] = []
    sess = (
        db.query(ChatSession)
        .filter(ChatSession.id == session_id, ChatSession.user_id == user_id)
        .first()
    )
    if sess is not None:
        msg_rows = (
            db.query(Message)
            .filter(Message.session_id == sess.id)
            .order_by(Message.created_at.asc(), Message.id.asc())
            .all()
        )
        for m in msg_rows:
            plain = decrypt_field(m.content) or ""
            turns.append({"sender_type": m.sender_type, "content": plain})

    omitted_turns = 0
    min_keep_turns = min(2, len(turns))

    rendered = _render_context(daily_moods, memories, summaries, turns, omitted_turns)

    # Bước cắt 1: lược bỏ lượt cũ nhất của phiên hiện tại trước
    while estimate_tokens(rendered) > budget and len(turns) > min_keep_turns:
        turns.pop(0)
        omitted_turns += 1
        rendered = _render_context(daily_moods, memories, summaries, turns, omitted_turns)

    # Bước cắt 2: lược bỏ mục bộ nhớ cũ nhất (luôn giữ mục mới nhất memories[0])
    while estimate_tokens(rendered) > budget and len(memories) > 1:
        memories.pop()
        rendered = _render_context(daily_moods, memories, summaries, turns, omitted_turns)

    # Bước cắt 3: lược bỏ tóm tắt cũ nhất
    while estimate_tokens(rendered) > budget and len(summaries) > 0:
        summaries.pop()
        rendered = _render_context(daily_moods, memories, summaries, turns, omitted_turns)

    return {
        "daily_moods": daily_moods,
        "memories": memories,
        "summaries": summaries,
        "turns": turns,
        "omitted_turns": omitted_turns,
        "estimated_tokens": estimate_tokens(rendered),
        "token_budget": budget,
        "text": rendered,
    }

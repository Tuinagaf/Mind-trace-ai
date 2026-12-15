"""Context builder with deterministic token budget (chars / 2) and priority trimming."""

import math
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.encryption import decrypt_field
from app.models.companion import ChatSession, DailyMood, Message, SessionInsight
from app.services.community_rag import retrieve_safe_community_posts
from app.services.knowledge_rag import retrieve_relevant_knowledge
from app.services.user_memory_service import get_memory_for_prompt

# Ước lượng token cố định: 1 token ≈ 2 ký tự (tiếng Việt UTF-8).
CHARS_PER_TOKEN = 2
DEFAULT_TOKEN_BUDGET = 3000
MAX_MEMORY_ITEMS = 20
MAX_KNOWLEDGE_ITEMS = 3
INSIGHTS_WINDOW_DAYS = 7


def estimate_tokens(text: str) -> int:
    if not text:
        return 0
    return math.ceil(len(text) / CHARS_PER_TOKEN)


def _render_background(
    daily_moods: List[Dict[str, Any]],
    memories: List[str],
    summaries: List[str],
    knowledge_snippets: Optional[List[Dict[str, Any]]] = None,
    community_snippets: Optional[List[Dict[str, Any]]] = None,
) -> str:
    sections: List[str] = []

    if daily_moods:
        def _fmt_mood_day(raw_day: Any) -> str:
            s = str(raw_day or "").strip()
            # Format YYYY-MM-DD as "Ngày DD/MM" so PII _DOB_RE never mangles system dates into [DOB]
            if len(s) >= 10 and s[4] == "-" and s[7] == "-":
                return f"Ngày {s[8:10]}/{s[5:7]}"
            return s or "Gần đây"

        mood_lines = [
            f"- {_fmt_mood_day(m['day'])}: mức {m['label']}/5 (điểm {m['score']}, {m['session_count']} phiên)"
            for m in daily_moods
        ]
        sections.append("[Điểm cảm xúc gần đây]\n" + "\n".join(mood_lines))

    if memories:
        mem_lines = [f"- {m}" for m in memories]
        sections.append("[Ghi nhớ của người dùng]\n" + "\n".join(mem_lines))

    if knowledge_snippets:
        kb_lines = [
            f"- [{kb['title']}]: {kb['excerpt']}"
            for kb in knowledge_snippets
            if kb.get("title") and kb.get("excerpt")
        ]
        if kb_lines:
            sections.append("[Kiến thức tham khảo đã kiểm duyệt]\n" + "\n".join(kb_lines))

    if community_snippets:
        expert_lines = [
            f"- [{cm['title']}]: {cm['excerpt']}"
            for cm in community_snippets
            if cm.get("ref_type") == "expert_knowledge" and cm.get("title")
        ]
        peer_lines = [
            f"- [{cm['title']}]: {cm['excerpt']}"
            for cm in community_snippets
            if cm.get("ref_type") != "expert_knowledge" and cm.get("title")
        ]
        if expert_lines:
            sections.append("[Bài kiến thức chuyên gia trên cộng đồng đã duyệt]\n" + "\n".join(expert_lines))
        if peer_lines:
            sections.append("[Chia sẻ cộng đồng an toàn đã kiểm duyệt]\n" + "\n".join(peer_lines))

    if summaries:
        sum_lines = [f"- {s}" for s in summaries]
        sections.append("[Tóm tắt các phiên gần đây]\n" + "\n".join(sum_lines))

    return "\n\n".join(sections)


def _render_context(
    daily_moods: List[Dict[str, Any]],
    memories: List[str],
    summaries: List[str],
    turns: List[Dict[str, str]],
    omitted_turns: int,
    knowledge_snippets: Optional[List[Dict[str, Any]]] = None,
    community_snippets: Optional[List[Dict[str, Any]]] = None,
) -> str:
    sections: List[str] = []
    bg = _render_background(daily_moods, memories, summaries, knowledge_snippets, community_snippets)
    if bg:
        sections.append(bg)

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
    query_text: Optional[str] = None,
    max_knowledge_items: int = MAX_KNOWLEDGE_ITEMS,
) -> Dict[str, Any]:
    """Xây dựng gói ngữ cảnh trong giới hạn token_budget chỉ từ dữ liệu của đúng user_id
    kèm đoạn trích kiến thức đã xuất bản (Knowledge Base RAG).

    Thứ tự cắt khi vượt ngân sách:
      1) Lượt thô cũ nhất của phiên hiện tại (luôn giữ tối thiểu 2 lượt cuối nếu có) -> thêm dòng 'đã lược bớt N lượt cũ'.
      2) Mục bộ nhớ cũ nhất (luôn giữ mục mới nhất memories[0]).
      3) Đoạn kiến thức tham khảo ít liên quan nhất.
      4) Tóm tắt phiên cũ nhất.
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
            if "\n\n__WELLNESS_SHARE__:" in plain:
                plain = plain.split("\n\n__WELLNESS_SHARE__:", 1)[0].rstrip()
            if "\n\n__COMPANION_META__:" in plain:
                plain = plain.split("\n\n__COMPANION_META__:", 1)[0].rstrip()
            turns.append({"sender_type": m.sender_type, "content": plain})

    # (e) Truy xuất Kho Kiến thức đã xuất bản (RAG từ bảng knowledge_articles)
    inferred_topics: List[str] = []
    for m in daily_moods:
        for tp in m.get("topics") or []:
            if tp not in inferred_topics:
                inferred_topics.append(tp)
    for row in insight_rows[:3]:
        for tp in (row.topics or []):
            if tp not in inferred_topics:
                inferred_topics.append(tp)

    effective_query = (query_text or "").strip()
    if not effective_query and turns:
        last_user_turns = [t["content"] for t in turns if t["sender_type"] == "user" and t["content"]]
        if last_user_turns:
            effective_query = last_user_turns[-1]

    knowledge_snippets: List[Dict[str, Any]] = retrieve_relevant_knowledge(
        db,
        query_text=effective_query or None,
        topic_codes=inferred_topics,
        limit=max_knowledge_items,
    )
    community_snippets: List[Dict[str, Any]] = retrieve_safe_community_posts(
        db,
        query_text=effective_query or None,
        topic_codes=inferred_topics,
        limit=2,
    )

    omitted_turns = 0
    min_keep_turns = min(2, len(turns))

    rendered = _render_context(
        daily_moods, memories, summaries, turns, omitted_turns, knowledge_snippets, community_snippets
    )

    # Bước cắt 1: lược bỏ lượt cũ nhất của phiên hiện tại trước
    while estimate_tokens(rendered) > budget and len(turns) > min_keep_turns:
        turns.pop(0)
        omitted_turns += 1
        rendered = _render_context(
            daily_moods, memories, summaries, turns, omitted_turns, knowledge_snippets, community_snippets
        )

    # Bước cắt 2: lược bỏ mục bộ nhớ cũ nhất (luôn giữ mục mới nhất memories[0])
    while estimate_tokens(rendered) > budget and len(memories) > 1:
        memories.pop()
        rendered = _render_context(
            daily_moods, memories, summaries, turns, omitted_turns, knowledge_snippets, community_snippets
        )

    # Bước cắt 3: lược bỏ chia sẻ cộng đồng / kiến thức ít liên quan nhất
    while estimate_tokens(rendered) > budget and len(community_snippets) > 0:
        community_snippets.pop()
        rendered = _render_context(
            daily_moods, memories, summaries, turns, omitted_turns, knowledge_snippets, community_snippets
        )
    while estimate_tokens(rendered) > budget and len(knowledge_snippets) > 0:
        knowledge_snippets.pop()
        rendered = _render_context(
            daily_moods, memories, summaries, turns, omitted_turns, knowledge_snippets, community_snippets
        )

    # Bước cắt 4: lược bỏ tóm tắt cũ nhất
    while estimate_tokens(rendered) > budget and len(summaries) > 0:
        summaries.pop()
        rendered = _render_context(
            daily_moods, memories, summaries, turns, omitted_turns, knowledge_snippets, community_snippets
        )

    background_text = _render_background(
        daily_moods, memories, summaries, knowledge_snippets, community_snippets
    )
    if omitted_turns > 0:
        note = f"(đã lược bớt {omitted_turns} lượt hội thoại cũ hơn trong phiên này)"
        background_text = f"{background_text}\n\n{note}" if background_text else note

    return {
        "daily_moods": daily_moods,
        "memories": memories,
        "summaries": summaries,
        "knowledge_snippets": knowledge_snippets,
        "community_snippets": community_snippets,
        "turns": turns,
        "omitted_turns": omitted_turns,
        "estimated_tokens": estimate_tokens(rendered),
        "token_budget": budget,
        "background_text": background_text,
        "text": rendered,
    }

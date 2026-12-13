"""Deterministic mock session analyzer (no external AI call, no raw message text in insight)."""

from typing import Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.core.encryption import decrypt_field
from app.core.topics import TOPIC_CODES
from app.models.base import utc_now
from app.models.companion import ChatSession, Message, SessionInsight
from app.services.mood_service import compute_daily_mood, score_to_label, to_utc_date

# Bộ từ khóa tiếng Việt cố định để chấm điểm deterministic trong [-1.0, +1.0].
POSITIVE_KEYWORDS: Tuple[str, ...] = (
    "vui",
    "hạnh phúc",
    "tuyệt vời",
    "bình yên",
    "biết ơn",
    "tích cực",
    "thoải mái",
    "nhẹ nhõm",
    "lạc quan",
    "hài lòng",
    "yêu đời",
    "tốt đẹp",
    "khỏe",
    "ổn hơn",
    "suôn sẻ",
    "an tâm",
    "tự tin",
    "thư giãn",
    "phấn chấn",
)

NEGATIVE_KEYWORDS: Tuple[str, ...] = (
    "buồn",
    "lo âu",
    "căng thẳng",
    "mệt mỏi",
    "tuyệt vọng",
    "áp lực",
    "chán nản",
    "cô đơn",
    "khó ngủ",
    "mất ngủ",
    "đau khổ",
    "khủng hoảng",
    "lo lắng",
    "kiệt sức",
    "hồi hộp",
    "bất an",
    "quá tải",
    "trống rỗng",
    "bế tắc",
)

TOPIC_KEYWORDS: Dict[str, Tuple[str, ...]] = {
    "sleep": ("ngủ", "mất ngủ", "khó ngủ", "giấc ngủ", "thức khuya"),
    "work": ("công việc", "sếp", "đồng nghiệp", "deadline", "văn phòng", "làm việc"),
    "study": ("học tập", "thi cử", "bài tập", "trường học", "đại học", "điểm số"),
    "family": ("gia đình", "bố mẹ", "cha mẹ", "anh chị", "con cái", "nhà cửa"),
    "romance": ("tình yêu", "người yêu", "hẹn hò", "chia tay", "vợ chồng", "tình cảm"),
    "finance": ("tài chính", "tiền bạc", "nợ", "thu nhập", "chi tiêu", "lương"),
    "physical_health": ("sức khỏe", "đau đầu", "mệt", "bệnh", "ăn uống", "thể chất"),
    "loneliness": ("cô đơn", "một mình", "lạc lõng", "không ai hiểu", "trống rỗng"),
}

_LABEL_SUMMARY_TEMPLATE: Dict[int, str] = {
    1: "Phiên ghi nhận trạng thái cảm xúc rất nặng nề.",
    2: "Phiên ghi nhận nhiều tín hiệu căng thẳng hoặc chùng xuống.",
    3: "Phiên ghi nhận trạng thái cảm xúc tương đối trung tính.",
    4: "Phiên ghi nhận xu hướng cảm xúc khá tích cực và ổn định.",
    5: "Phiên ghi nhận trạng thái cảm xúc rất tích cực và nhẹ nhõm.",
}


def _score_and_topics_from_texts(texts: List[str]) -> Tuple[float, int, List[str], str]:
    combined = " ".join(texts).lower()

    pos_hits = sum(combined.count(kw) for kw in POSITIVE_KEYWORDS)
    neg_hits = sum(combined.count(kw) for kw in NEGATIVE_KEYWORDS)
    total_hits = pos_hits + neg_hits
    if total_hits == 0:
        score = 0.0
    else:
        raw = (pos_hits - neg_hits) / total_hits
        score = round(max(-1.0, min(1.0, raw)), 4)

    label = score_to_label(score)

    topic_hits: List[Tuple[int, str]] = []
    for code, kws in TOPIC_KEYWORDS.items():
        if code not in TOPIC_CODES:
            continue
        hits = sum(combined.count(kw) for kw in kws)
        if hits > 0:
            topic_hits.append((hits, code))
    topic_hits.sort(key=lambda item: (-item[0], item[1]))
    topics = [code for _, code in topic_hits[:3]]

    base_summary = _LABEL_SUMMARY_TEMPLATE[label]
    if topics:
        summary = f"{base_summary} Chủ đề chính: {', '.join(topics)}."
    else:
        summary = f"{base_summary} Chưa xác định chủ đề nổi bật."
    summary = summary[:300]
    return score, label, topics, summary


def analyze_session(db: Session, session_id: str) -> Optional[SessionInsight]:
    """Phân tích phiên đã đóng (idempotent), lưu session_insights và cập nhật daily_mood."""
    session = db.query(ChatSession).filter(ChatSession.id == session_id).first()
    if session is None or session.status != "closed":
        return None
    if session.mode != "counsel":
        return None

    existing = (
        db.query(SessionInsight)
        .filter(SessionInsight.session_id == session.id)
        .first()
    )
    if existing is not None:
        return existing

    msgs = (
        db.query(Message)
        .filter(Message.session_id == session.id, Message.sender_type == "user")
        .order_by(Message.created_at.asc(), Message.id.asc())
        .all()
    )
    decrypted_texts: List[str] = []
    for m in msgs:
        plain = decrypt_field(m.content)
        if plain and plain.strip():
            decrypted_texts.append(plain.strip())

    if not decrypted_texts:
        return None

    score, label, topics, summary = _score_and_topics_from_texts(decrypted_texts)
    now = utc_now()
    if session.closed_at is None:
        session.closed_at = now

    insight = SessionInsight(
        session_id=session.id,
        user_id=session.user_id,
        score=score,
        label=label,
        topics=topics,
        summary=summary,
        created_at=now,
    )
    db.add(insight)
    db.flush()

    compute_daily_mood(db, session.user_id, to_utc_date(session.closed_at))
    db.commit()
    db.refresh(insight)
    return insight

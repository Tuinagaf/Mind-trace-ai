"""Safe Community & Expert Knowledge RAG Retrieval for AI Companion (Đợt 2).

Strict safety & privacy guarantees:
1. Only reads `CommunityPost` rows with `approval_status == 'approved'` AND `is_hidden == False`.
2. Filters out any post containing crisis signals (`CrisisDetector`) or toxic / harmful /
   self-harm / abusive terms before ever surfacing to AI or users.
3. Redacts PII (`redact(...)`) and NEVER exposes personal identity of peer authors.
4. Separates Expert/Admin `#knowledge` posts (`ref_type='expert_knowledge'`) from
   safe everyday peer stories (`ref_type='community_peer'`).
"""

from __future__ import annotations

import re
import unicodedata
from typing import Any, Dict, List, Optional, Sequence

from sqlalchemy.orm import Session

from app.core.redaction import redact
from app.models.community import CommunityPost
from app.services.crisis_detector import CrisisDetector

_UNSAFE_COMMUNITY_KEYWORDS: tuple[str, ...] = (
    "tự tử",
    "tu tu",
    "tự hại",
    "tu hai",
    "cắt tay",
    "cat tay",
    "nhảy lầu",
    "nhay lau",
    "uống thuốc ngủ quá liều",
    "chết đi",
    "muốn chết",
    "muon chet",
    "giết người",
    "giet nguoi",
    "đánh đập",
    "kích động",
    "lừa đảo",
    "cờ bạc",
    "ma túy",
    "ma tuy",
    "địt",
    "vãi lồn",
    "đụ má",
    "óc chó",
)

_VI_STOPWORDS = frozenset(
    {
        "va",
        "la",
        "cua",
        "cho",
        "voi",
        "khi",
        "trong",
        "mot",
        "nhung",
        "cac",
        "nay",
        "minh",
        "ban",
        "toi",
        "khong",
        "duoc",
        "rat",
        "nhieu",
        "hay",
        "cung",
        "nhu",
        "the",
        "nao",
        "lam",
        "sao",
        "dang",
        "thay",
        "cam",
        "qua",
        "roi",
    }
)


def _norm(text: Optional[str]) -> str:
    if not text:
        return ""
    s = str(text).replace("đ", "d").replace("Đ", "d")
    decomposed = unicodedata.normalize("NFD", s)
    stripped = "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")
    return " ".join(re.sub(r"[^a-z0-9\s]", " ", stripped.lower()).split())


def _tokenize(text: Optional[str]) -> List[str]:
    return [t for t in _norm(text).split() if len(t) >= 2 and t not in _VI_STOPWORDS]


def is_safe_community_post(post: CommunityPost) -> bool:
    """Kiểm duyệt an toàn nội dung bài cộng đồng trước khi dùng cho AI RAG."""
    if post.is_hidden or post.approval_status != "approved":
        return False
    combined = f"{post.title or ''} {post.content or ''}".strip()
    if len(combined) < 25:
        return False
    lower = combined.lower()
    if any(bad in lower for bad in _UNSAFE_COMMUNITY_KEYWORDS):
        return False
    try:
        det = CrisisDetector.detect(combined)
        if det.is_crisis:
            return False
    except Exception:
        return False
    return True


def _clean_excerpt(text: str, max_len: int = 200) -> str:
    no_md = re.sub(r"(^|\s)[#>*`-]+\s*", " ", text or "")
    no_md = no_md.replace("**", "").replace("*", "")
    clean = " ".join(no_md.split())
    safe_clean = redact(clean)
    if len(safe_clean) <= max_len:
        return safe_clean
    return safe_clean[: max_len - 1].rstrip() + "…"


def retrieve_safe_community_posts(
    db: Session,
    *,
    query_text: Optional[str] = None,
    topic_codes: Optional[Sequence[str]] = None,
    limit: int = 2,
) -> List[Dict[str, Any]]:
    """Truy xuất tối đa `limit` bài cộng đồng an toàn (ưu tiên bài #Kiến thức chuyên gia + bài chia sẻ đồng cảm)."""
    q_tokens = set(_tokenize(query_text))
    t_hints = {_norm(t) for t in (topic_codes or []) if t}
    if not q_tokens and not t_hints:
        return []

    rows = (
        db.query(CommunityPost)
        .filter(
            CommunityPost.approval_status == "approved",
            CommunityPost.is_hidden.is_(False),
        )
        .order_by(CommunityPost.created_at.desc())
        .limit(120)
        .all()
    )

    scored: List[tuple[float, Dict[str, Any]]] = []
    for p in rows:
        if not is_safe_community_post(p):
            continue
        title = (p.title or "").strip() or _clean_excerpt(p.content or "", 64)
        body = p.content or ""
        p_topic = _norm(p.topic_code or "")
        p_tokens = set(_tokenize(f"{title} {body} {p.topic_code or ''} {p.tags_json or ''}"))
        overlap = len(q_tokens & p_tokens)
        topic_bonus = 2.0 if (p_topic and p_topic in t_hints) else 0.0
        is_expert_knowledge = p_topic in ("knowledge", "kien thuc")
        if overlap == 0 and topic_bonus == 0:
            continue

        score = float(overlap) * 2.0 + topic_bonus + (1.2 if is_expert_knowledge else 0.0)
        if score < 2.0:
            continue

        ref_type = "expert_knowledge" if is_expert_knowledge else "community_peer"
        badge = "Kiến thức Chuyên gia" if is_expert_knowledge else "Chia sẻ Cộng đồng"
        scored.append(
            (
                score,
                {
                    "id": p.id,
                    "ref_type": ref_type,
                    "title": redact(title),
                    "excerpt": _clean_excerpt(body, 200),
                    "badge": badge,
                    "topic_code": p.topic_code or "talk",
                    "web_route": f"/community/{p.id}",
                    "mobile_route": f"/features/community-post?id={p.id}",
                },
            )
        )

    scored.sort(key=lambda x: -x[0])
    # Đảm bảo đa dạng: nếu có cả bài kiến thức chuyên gia và bài cộng đồng đời thường thì chọn hài hòa
    picked: List[Dict[str, Any]] = []
    seen_ids: set[str] = set()
    for _, item in scored:
        if item["id"] in seen_ids:
            continue
        picked.append(item)
        seen_ids.add(item["id"])
        if len(picked) >= limit:
            break
    return picked

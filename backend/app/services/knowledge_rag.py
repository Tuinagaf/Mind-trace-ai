"""Truy xuất Kho Kiến thức đã xuất bản (Knowledge Base RAG) cho trợ lý AI.

Đặc điểm:
- Chỉ đọc các bài viết `knowledge_articles` có `status == "published"` (tuyệt đối không dùng bản nháp).
- Chuẩn hóa tiếng Việt không dấu + tách unigram/bigram + loại từ dừng để tìm kiếm ổn định
  trên cả SQLite và PostgreSQL mà không cần cài thêm extension ngoài.
- Hỗ trợ mở rộng truy vấn từ `topic_codes` (daily_mood / session_insights) và tách đoạn (chunk)
  để chọn đoạn liên quan nhất, tôn trọng ngân sách token của `context_builder`.
"""

from __future__ import annotations

import math
import re
import unicodedata
from collections import Counter
from typing import Any, Dict, List, Optional, Sequence, Set, Tuple

from sqlalchemy.orm import Session

from app.models.knowledge import KnowledgeArticle

DEFAULT_MAX_SNIPPETS = 3
DEFAULT_MAX_EXCERPT_CHARS = 420

_WORD_RE = re.compile(r"[a-z0-9]+")

_VI_STOPWORDS: frozenset[str] = frozenset(
    {
        "va",
        "cua",
        "la",
        "cho",
        "trong",
        "voi",
        "nhung",
        "cac",
        "mot",
        "nhieu",
        "rat",
        "nay",
        "khi",
        "den",
        "tu",
        "de",
        "duoc",
        "khong",
        "co",
        "da",
        "dang",
        "se",
        "thi",
        "ma",
        "hay",
        "hoac",
        "nhu",
        "ve",
        "toi",
        "minh",
        "ban",
        "anh",
        "chi",
        "em",
        "ho",
        "ta",
        "bi",
        "bi",
        "ra",
        "vao",
        "len",
        "xuong",
        "lai",
        "hon",
        "nhat",
        "qua",
        "cung",
        "van",
        "chi",
        "boi",
        "vi",
        "nen",
        "neu",
        "luc",
        "nay",
        "hom",
        "gio",
        "ngay",
        "thay",
        "cam",
    }
)

_TOPIC_QUERY_EXPANSION: Dict[str, str] = {
    "sleep": "giấc ngủ mất ngủ khó ngủ vệ sinh giấc ngủ thức khuya ngủ ngon",
    "work": "công việc áp lực deadline kiệt sức burnout căng thẳng nghề nghiệp",
    "study": "học tập thi cử áp lực điểm số tập trung sinh viên",
    "family": "gia đình bố mẹ cha mẹ mâu thuẫn giao tiếp thấu hiểu",
    "romance": "tình yêu tình cảm chia tay gắn bó mối quan hệ",
    "finance": "tài chính tiền bạc lo âu thu nhập chi tiêu",
    "physical_health": "sức khỏe thể chất mệt mỏi thư giãn thở sâu vận động",
    "loneliness": "cô đơn một mình kết nối xã hội chia sẻ lắng nghe",
}


def normalize_vi_text(text: str) -> str:
    """Chuyển văn bản tiếng Việt sang chữ thường không dấu để đối chiếu từ khóa ổn định."""
    if not text:
        return ""
    lowered = text.lower().replace("đ", "d")
    decomposed = unicodedata.normalize("NFKD", lowered)
    stripped = "".join(ch for ch in decomposed if not unicodedata.combining(ch))
    return stripped


def extract_terms(text: str) -> Tuple[List[str], List[str]]:
    """Trả về (unigrams, bigrams) đã lọc stopword và từ ngắn 1 ký tự."""
    norm = normalize_vi_text(text)
    raw_tokens = [tok for tok in _WORD_RE.findall(norm) if len(tok) >= 2]
    unigrams = [tok for tok in raw_tokens if tok not in _VI_STOPWORDS]
    bigrams: List[str] = []
    for i in range(len(raw_tokens) - 1):
        a, b = raw_tokens[i], raw_tokens[i + 1]
        if a not in _VI_STOPWORDS or b not in _VI_STOPWORDS:
            bigrams.append(f"{a} {b}")
    return unigrams, bigrams


def _split_chunks(body: str, max_chars: int = DEFAULT_MAX_EXCERPT_CHARS) -> List[str]:
    """Tách bài viết thành các đoạn ngữ nghĩa theo dòng trống hoặc câu."""
    cleaned = (body or "").strip()
    if not cleaned:
        return []
    paragraphs = [p.strip() for p in re.split(r"\n\s*\n+", cleaned) if p.strip()]
    if not paragraphs:
        paragraphs = [cleaned]

    chunks: List[str] = []
    for para in paragraphs:
        compact = " ".join(para.split())
        if len(compact) <= max_chars:
            chunks.append(compact)
        else:
            # Cắt theo câu để tránh đứt giữa chữ
            sentences = re.split(r"(?<=[.!?])\s+", compact)
            buf = ""
            for sent in sentences:
                if not sent:
                    continue
                if len(buf) + len(sent) + 1 <= max_chars:
                    buf = f"{buf} {sent}".strip()
                else:
                    if buf:
                        chunks.append(buf)
                    buf = sent[:max_chars]
            if buf:
                chunks.append(buf)
    return chunks or [cleaned[:max_chars]]


def _score_text(
    text: str,
    query_uni: Set[str],
    query_bi: Set[str],
    idf_uni: Dict[str, float],
) -> float:
    if not text or (not query_uni and not query_bi):
        return 0.0
    uni, bi = extract_terms(text)
    if not uni and not bi:
        return 0.0

    uni_counts = Counter(uni)
    bi_counts = Counter(bi)

    score = 0.0
    for term in query_uni:
        tf = uni_counts.get(term, 0)
        if tf > 0:
            score += (1.0 + math.log(tf)) * idf_uni.get(term, 1.0)
    for phrase in query_bi:
        tf = bi_counts.get(phrase, 0)
        if tf > 0:
            score += (1.0 + math.log(tf)) * 2.2
    return score


def retrieve_relevant_knowledge(
    db: Session,
    *,
    query_text: Optional[str] = None,
    topic_codes: Optional[Sequence[str]] = None,
    limit: int = DEFAULT_MAX_SNIPPETS,
    max_excerpt_chars: int = DEFAULT_MAX_EXCERPT_CHARS,
) -> List[Dict[str, Any]]:
    """Truy xuất tối đa `limit` bài viết đã xuất bản liên quan nhất tới truy vấn/chủ đề."""
    if limit <= 0:
        return []

    query_parts: List[str] = []
    if query_text and query_text.strip():
        query_parts.append(query_text.strip())
    for code in topic_codes or []:
        expanded = _TOPIC_QUERY_EXPANSION.get(str(code).strip().lower())
        if expanded:
            query_parts.append(expanded)

    combined_query = " ".join(query_parts).strip()
    if not combined_query:
        return []

    q_uni_list, q_bi_list = extract_terms(combined_query)
    query_uni = set(q_uni_list)
    query_bi = set(q_bi_list)
    if not query_uni and not query_bi:
        return []

    articles = (
        db.query(KnowledgeArticle)
        .filter(KnowledgeArticle.status == "published")
        .order_by(KnowledgeArticle.published_at.desc(), KnowledgeArticle.created_at.desc())
        .all()
    )
    if not articles:
        return []

    # Tính IDF đơn giản trên tập bài viết đã xuất bản để ưu tiên từ khóa đặc trưng
    doc_freq: Counter[str] = Counter()
    for art in articles:
        doc_uni, _ = extract_terms(f"{art.title or ''} {art.body or ''}")
        for term in set(doc_uni):
            doc_freq[term] += 1

    total_docs = len(articles)
    idf_uni = {
        term: math.log((total_docs + 1.0) / (doc_freq.get(term, 0) + 1.0)) + 1.0
        for term in query_uni
    }

    scored_items: List[Tuple[float, str, Dict[str, Any]]] = []
    for art in articles:
        title_text = (art.title or "").strip()
        slug_text = (art.slug or "").replace("-", " ").replace("_", " ")
        body_text = (art.body or "").strip()

        title_score = _score_text(f"{title_text} {slug_text}", query_uni, query_bi, idf_uni)
        chunks = _split_chunks(body_text, max_chars=max_excerpt_chars)
        best_chunk = chunks[0] if chunks else ""
        best_chunk_score = 0.0
        for ch in chunks:
            ch_score = _score_text(ch, query_uni, query_bi, idf_uni)
            if ch_score > best_chunk_score:
                best_chunk_score = ch_score
                best_chunk = ch

        total_score = round(title_score * 3.0 + best_chunk_score, 4)
        if total_score <= 0.0:
            continue

        scored_items.append(
            (
                total_score,
                art.id,
                {
                    "id": art.id,
                    "slug": art.slug,
                    "title": title_text,
                    "excerpt": best_chunk[:max_excerpt_chars],
                    "score": total_score,
                },
            )
        )

    scored_items.sort(key=lambda item: (-item[0], item[1]))
    return [item[2] for item in scored_items[:limit]]

"""Public read-only knowledge base routes (A5): only published articles."""

from typing import Optional

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.deps import get_db
from app.core.exceptions import AppException, ErrorCode
from app.core.responses import ok
from app.models.knowledge import KnowledgeArticle
from app.services.knowledge_rag import normalize_vi_text
from app.services.knowledge_seed import serialize_knowledge_article

router = APIRouter(prefix="/knowledge", tags=["Knowledge Base"])


@router.get("")
def list_published_knowledge(
    limit: int = Query(60, ge=1, le=100),
    offset: int = Query(0, ge=0),
    origin: Optional[str] = Query(None, description="vietnam | international | platform"),
    category: Optional[str] = Query(None),
    q: Optional[str] = Query(None, max_length=120),
    db: Session = Depends(get_db),
):
    """Chỉ trả các bài kiến thức có status = published; hỗ trợ lọc theo nguồn (VN/Quốc tế), chủ đề và từ khóa."""
    rows = (
        db.query(KnowledgeArticle)
        .filter(KnowledgeArticle.status == "published")
        .order_by(KnowledgeArticle.published_at.desc(), KnowledgeArticle.created_at.desc())
        .all()
    )

    serialized = [serialize_knowledge_article(row) for row in rows]

    origin_clean = (origin or "").strip().lower()
    if origin_clean in {"vietnam", "international", "platform"}:
        serialized = [it for it in serialized if it.get("origin") == origin_clean]

    category_clean = normalize_vi_text(category or "").strip()
    if category_clean:
        serialized = [
            it
            for it in serialized
            if normalize_vi_text(str(it.get("category") or "")) == category_clean
        ]

    q_clean = normalize_vi_text(q or "").strip()
    if q_clean:
        serialized = [
            it
            for it in serialized
            if q_clean
            in normalize_vi_text(
                f"{it.get('title', '')} {it.get('summary', '')} {it.get('source_name', '')} "
                f"{it.get('category', '')} {it.get('body', '')}"
            )
        ]

    return ok(serialized[offset : offset + limit])


@router.get("/{article_ref}")
def get_published_knowledge_detail(
    article_ref: str,
    db: Session = Depends(get_db),
):
    """Lấy chi tiết một bài kiến thức đã xuất bản theo id hoặc slug."""
    row = (
        db.query(KnowledgeArticle)
        .filter(
            KnowledgeArticle.status == "published",
            (KnowledgeArticle.id == article_ref) | (KnowledgeArticle.slug == article_ref),
        )
        .first()
    )
    if not row:
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy bài viết kiến thức.",
        )
    return ok(serialize_knowledge_article(row))

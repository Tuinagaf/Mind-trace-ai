"""Public read-only knowledge base route (A5): only published articles."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.deps import get_db
from app.core.responses import ok
from app.models.knowledge import KnowledgeArticle

router = APIRouter(prefix="/knowledge", tags=["Knowledge Base"])


@router.get("")
def list_published_knowledge(
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
):
    """Chỉ trả các bài kiến thức có status = published; không lộ bài draft."""
    rows = (
        db.query(KnowledgeArticle)
        .filter(KnowledgeArticle.status == "published")
        .order_by(KnowledgeArticle.published_at.desc(), KnowledgeArticle.created_at.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    items = [
        {
            "id": row.id,
            "slug": row.slug,
            "title": row.title,
            "body": row.body,
            "published_at": row.published_at.isoformat() if row.published_at else None,
        }
        for row in rows
    ]
    return ok(items)

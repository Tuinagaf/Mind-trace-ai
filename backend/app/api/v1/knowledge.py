from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.deps import get_db
from app.core.responses import ok
from app.models.knowledge import KnowledgeArticle

router = APIRouter(prefix="/knowledge", tags=["Knowledge Base"])


def _serialize_article(article: KnowledgeArticle) -> dict:
    return {
        "id": article.id,
        "slug": article.slug,
        "title": article.title,
        "summary": article.summary,
        "body": article.body,
        "updated_at": article.updated_at.isoformat() if article.updated_at else None,
    }


@router.get("")
def list_knowledge_articles(db: Session = Depends(get_db)):
    articles = (
        db.query(KnowledgeArticle)
        .filter(KnowledgeArticle.published.is_(True))
        .order_by(KnowledgeArticle.updated_at.desc())
        .all()
    )
    return ok([_serialize_article(a) for a in articles])


@router.get("/{slug}")
def get_knowledge_article(slug: str, db: Session = Depends(get_db)):
    article = (
        db.query(KnowledgeArticle)
        .filter(
            KnowledgeArticle.slug == slug,
            KnowledgeArticle.published.is_(True),
        )
        .first()
    )
    if not article:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy bài viết.",
        )
    return ok(_serialize_article(article))

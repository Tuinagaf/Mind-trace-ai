"""Idempotent placeholder seed for knowledge_articles (10 draft demo placeholders, never published)."""

import sys
from pathlib import Path

from sqlalchemy.orm import Session

_BACKEND_DIR = str(Path(__file__).resolve().parent.parent)
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)

from app.core.database import SessionLocal
from app.models.knowledge import KnowledgeArticle

PLACEHOLDER_BODY = "Nội dung mẫu để kiểm thử giao diện, không phải kiến thức y khoa."


def seed_placeholder_knowledge(db: Session) -> int:
    """Create 10 draft placeholder articles (`demo-placeholder-01`..`10`). Idempotent."""
    created = 0
    for idx in range(1, 11):
        slug = f"demo-placeholder-{idx:02d}"
        exists = db.query(KnowledgeArticle.id).filter(KnowledgeArticle.slug == slug).first()
        if exists:
            continue
        db.add(
            KnowledgeArticle(
                slug=slug,
                title=f"[DEMO – CHƯA DUYỆT] Bài kiểm thử giao diện {idx:02d}",
                body=PLACEHOLDER_BODY,
                status="draft",
                reviewed_by=None,
                published_at=None,
            )
        )
        created += 1
    db.commit()
    return created


if __name__ == "__main__":
    session = SessionLocal()
    try:
        n = seed_placeholder_knowledge(session)
        print(f"Seeded {n} draft placeholder knowledge articles.")
    finally:
        session.close()

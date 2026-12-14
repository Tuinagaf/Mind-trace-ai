"""Kho 50 bài viết Kiến thức Sức khỏe Tinh thần chuyên sâu (25 Việt Nam + 25 Quốc tế).

Mục tiêu kép:
1. Làm nguồn tri thức chuẩn xác, giàu chiều sâu cho hệ thống Knowledge RAG (`knowledge_rag.py`)
   giúp Trợ lý AI phản hồi có căn cứ khoa học, tuyệt đối không chẩn đoán hay kê đơn.
2. Hiển thị trực tiếp trong tab "Tài liệu & Kiến thức" tại Cộng đồng (Web & Mobile) và trang
   Thư viện Kiến thức với ảnh minh họa chuyên nghiệp và 100% URL nguồn tham khảo còn sống.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Tuple

from sqlalchemy.orm import Session

from app.models.knowledge import KnowledgeArticle
from app.services.knowledge_seed_intl import INTL_KNOWLEDGE_ARTICLES
from app.services.knowledge_seed_vn import (
    COVER_SKILLS,
    COVER_STRESS,
    VN_KNOWLEDGE_ARTICLES,
)

KNOWLEDGE_ARTICLES_SEED: List[Dict[str, Any]] = [
    *VN_KNOWLEDGE_ARTICLES,
    *INTL_KNOWLEDGE_ARTICLES,
]

_SEED_BY_SLUG: Dict[str, Dict[str, Any]] = {
    item["slug"]: item for item in KNOWLEDGE_ARTICLES_SEED
}


def _estimate_reading_minutes(body: str) -> int:
    words = len((body or "").split())
    return max(3, min(18, round(words / 150) or 4))


def infer_knowledge_meta(slug: str, title: str, body: str) -> Dict[str, Any]:
    """Trả về metadata chuẩn hóa (origin, source_name, source_url, cover_image_url, category, reading_minutes, summary)."""
    seeded = _SEED_BY_SLUG.get(slug)
    if seeded:
        return {
            "origin": seeded["origin"],
            "source_name": seeded["source_name"],
            "source_url": seeded.get("source_url"),
            "cover_image_url": seeded.get("cover_image_url") or COVER_STRESS,
            "category": seeded["category"],
            "reading_minutes": seeded["reading_minutes"],
            "summary": seeded["summary"],
        }

    slug_low = (slug or "").lower()
    if slug_low.startswith("vn-"):
        origin = "vietnam"
    elif slug_low.startswith("intl-"):
        origin = "international"
    else:
        origin = "platform"

    lines = [
        ln.lstrip("#> -").strip()
        for ln in (body or "").splitlines()
        if ln.strip()
    ]
    source_name = "Thư viện Kiến thức Mind Trace"
    if lines and lines[0].lower().startswith("nguồn"):
        source_name = lines[0].split(":", 1)[-1].strip().rstrip(".") or source_name

    summary_candidates = [
        ln
        for ln in lines
        if not ln.lower().startswith("nguồn") and not ln.startswith("1.")
    ]
    raw_summary = summary_candidates[0] if summary_candidates else (title or "")
    summary = raw_summary[:180] + ("…" if len(raw_summary) > 180 else "")

    return {
        "origin": origin,
        "source_name": source_name,
        "source_url": None,
        "cover_image_url": COVER_SKILLS,
        "category": "Kiến thức tâm lý",
        "reading_minutes": _estimate_reading_minutes(body),
        "summary": summary,
    }


def serialize_knowledge_article(row: KnowledgeArticle) -> Dict[str, Any]:
    """Serialize KnowledgeArticle giữ tương thích ngược hoàn toàn + bổ sung metadata & ảnh bìa."""
    meta = infer_knowledge_meta(row.slug, row.title, row.body)
    return {
        "id": row.id,
        "slug": row.slug,
        "title": row.title,
        "body": row.body,
        "published_at": row.published_at.isoformat() if row.published_at else None,
        **meta,
    }


def seed_default_knowledge_articles(db: Session) -> Tuple[int, int]:
    """Idempotent seed/update 50 bài kiến thức chuyên sâu (25 VN + 25 Quốc tế) ở trạng thái published."""
    existing_rows = {
        row.slug: row
        for row in db.query(KnowledgeArticle).filter(
            KnowledgeArticle.slug.in_(list(_SEED_BY_SLUG.keys()))
        ).all()
    }

    now = datetime.now(timezone.utc)
    created = 0
    updated = 0

    for idx, item in enumerate(KNOWLEDGE_ARTICLES_SEED):
        slug = item["slug"]
        pub_time = now - timedelta(minutes=idx * 5)
        existing = existing_rows.get(slug)
        if existing is None:
            db.add(
                KnowledgeArticle(
                    slug=slug,
                    title=item["title"],
                    body=item["body"],
                    status="published",
                    published_at=pub_time,
                )
            )
            created += 1
        else:
            changed = False
            if existing.title != item["title"]:
                existing.title = item["title"]
                changed = True
            if existing.body != item["body"]:
                existing.body = item["body"]
                changed = True
            if existing.status != "published":
                existing.status = "published"
                existing.published_at = existing.published_at or pub_time
                changed = True
            if changed:
                updated += 1

    if created or updated:
        db.commit()
    return created, updated

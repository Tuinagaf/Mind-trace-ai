import json
import uuid
from fastapi.testclient import TestClient

from app.core.database import SessionLocal
from app.core.exceptions import ErrorCode
from app.main import app


def test_knowledge_list_returns_only_published_without_auth():
    from app.models.knowledge import KnowledgeArticle

    db = SessionLocal()
    uid = uuid.uuid4().hex[:8]
    pub_slug = f"pub-{uid}"
    draft_slug = f"draft-{uid}"
    try:
        db.add_all([
            KnowledgeArticle(
                slug=pub_slug,
                title=f"Published {uid}",
                summary="Tom tat da duyet",
                body="Noi dung da duyet",
                published=True,
            ),
            KnowledgeArticle(
                slug=draft_slug,
                title=f"Draft {uid}",
                summary="Tom tat nhap",
                body="CHỜ CHỦ REPO DUYỆT NỘI DUNG",
                published=False,
            ),
        ])
        db.commit()

        with TestClient(app) as client:
            res = client.get("/api/v1/knowledge")
            assert res.status_code == 200
            body = res.json()
            assert body["success"] is True
            slugs = [item["slug"] for item in body["data"]]
            assert pub_slug in slugs
            assert draft_slug not in slugs
            serialized = json.dumps(body["data"])
            assert "updated_by" not in serialized
            assert '"draft"' not in serialized
    finally:
        db.query(KnowledgeArticle).filter(
            KnowledgeArticle.slug.in_([pub_slug, draft_slug])
        ).delete(synchronize_session=False)
        db.commit()
        db.close()


def test_knowledge_detail_404_for_missing_or_unpublished():
    from app.models.knowledge import KnowledgeArticle

    db = SessionLocal()
    uid = uuid.uuid4().hex[:8]
    draft_slug = f"draft-detail-{uid}"
    try:
        db.add(
            KnowledgeArticle(
                slug=draft_slug,
                title=f"Draft {uid}",
                summary="Tom tat",
                body="CHỜ CHỦ REPO DUYỆT NỘI DUNG",
                published=False,
            )
        )
        db.commit()

        with TestClient(app) as client:
            res_missing = client.get(f"/api/v1/knowledge/khong-ton-tai-{uid}")
            assert res_missing.status_code == 404
            assert res_missing.json()["success"] is False
            assert res_missing.json()["error"]["code"] == ErrorCode.RESOURCE_NOT_FOUND

            res_draft = client.get(f"/api/v1/knowledge/{draft_slug}")
            assert res_draft.status_code == 404
            assert res_draft.json()["success"] is False
            assert res_draft.json()["error"]["code"] == ErrorCode.RESOURCE_NOT_FOUND
    finally:
        db.query(KnowledgeArticle).filter(
            KnowledgeArticle.slug == draft_slug
        ).delete(synchronize_session=False)
        db.commit()
        db.close()

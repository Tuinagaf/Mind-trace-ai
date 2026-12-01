"""TDD tests for Bước 3: Admin Knowledge CRUD/list & Full 21-item DASS-21."""

import uuid

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.main import app
from app.repositories.user_repository import UserRepository
from app.services.role_service import grant_role

Base.metadata.create_all(bind=engine)
client = TestClient(app)


def _register_and_login(prefix: str, password: str = "StrongPass123!"):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    reg = client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": password, "full_name": "Step3 Tester"},
    )
    assert reg.status_code == 201
    res = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
        headers={"X-Client-Platform": "ios"},
    )
    assert res.status_code == 200
    payload = res.json()
    token = payload.get("access_token") or payload.get("data", {}).get("access_token")
    client.cookies.clear()
    db = SessionLocal()
    try:
        user = UserRepository.find_by_email(db, email)
        assert user is not None
        user_id = user.id
    finally:
        db.close()
    return user_id, email, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def _grant(user_id: str, role: str):
    db = SessionLocal()
    try:
        grant_role(db, user_id=user_id, role=role, actor=user_id)
    finally:
        db.close()


def test_admin_knowledge_create_list_and_publish_flow():
    user_id, _email, headers = _register_and_login("adm_kb")
    _grant(user_id, "ops_admin")

    slug = f"bai-viet-tam-ly-{uuid.uuid4().hex[:6]}"
    create_res = client.post(
        "/api/v1/admin/knowledge",
        json={
            "slug": slug,
            "title": "Cách thực hành hít thở 4-7-8 giúp dịu lo âu",
            "body": "Kỹ thuật thở 4-7-8 giúp làm chậm nhịp tim và kích hoạt hệ thần kinh phó giao cảm.",
        },
        headers=headers,
    )
    assert create_res.status_code == 201
    created = create_res.json()["data"]
    assert created["slug"] == slug
    assert created["status"] == "draft"

    # Draft must be visible in admin list, NOT yet in public /knowledge
    admin_list = client.get("/api/v1/admin/knowledge", headers=headers)
    assert admin_list.status_code == 200
    slugs = [item["slug"] for item in admin_list.json()["data"]]
    assert slug in slugs

    pub_before = client.get("/api/v1/knowledge")
    assert pub_before.status_code == 200
    assert slug not in [item["slug"] for item in pub_before.json()["data"]]

    # Publish via existing endpoint
    publish_res = client.post(f"/api/v1/admin/knowledge/{slug}/publish", headers=headers)
    assert publish_res.status_code == 200
    assert publish_res.json()["data"]["status"] == "published"

    # Now visible in public /knowledge
    pub_after = client.get("/api/v1/knowledge")
    assert pub_after.status_code == 200
    assert slug in [item["slug"] for item in pub_after.json()["data"]]

    # Audit log should record knowledge_create and knowledge_publish
    audit_res = client.get("/api/v1/admin/audit-logs?limit=20", headers=headers)
    assert audit_res.status_code == 200
    actions = [row["action"] for row in audit_res.json()["data"]]
    assert "knowledge_create" in actions
    assert "knowledge_publish" in actions


def test_admin_knowledge_forbidden_for_regular_user():
    _uid, _email, headers = _register_and_login("regular_kb")
    res = client.get("/api/v1/admin/knowledge", headers=headers)
    assert res.status_code == 403


def test_registry_includes_full_21_item_dass21_scale():
    res = client.get("/api/v1/questionnaires/registry/scales")
    assert res.status_code == 200
    body = res.json()["data"]
    assert "DASS-21" in body["scales"]
    dass21 = body["scales"]["DASS-21"]
    assert len(dass21["questions"]) == 21
    subscales = {q["subscale"] for q in dass21["questions"]}
    assert subscales == {"depression", "anxiety", "stress"}


def test_submit_full_21_item_dass21_scoring_and_validation():
    _uid, _email, headers = _register_and_login("dass21_user")

    # Missing items -> 422
    bad_res = client.post(
        "/api/v1/questionnaires/dass21/submit",
        json={"answers": {"DASS_01": 1}},
        headers=headers,
    )
    assert bad_res.status_code == 422

    # All zeros -> normal across all 3 subscales
    all_zero = {f"DASS_{i:02d}": 0 for i in range(1, 22)}
    res_zero = client.post(
        "/api/v1/questionnaires/dass21/submit",
        json={"answers": all_zero},
        headers=headers,
    )
    assert res_zero.status_code == 200
    d0 = res_zero.json()["data"]
    assert d0["questionnaire_code"] == "DASS-21"
    assert d0["score"] == 0
    assert d0["max_score"] == 126
    assert d0["severity_level"] == "normal"
    assert d0["subscales"]["depression"]["score"] == 0
    assert d0["subscales"]["anxiety"]["score"] == 0
    assert d0["subscales"]["stress"]["score"] == 0

    # Mixed scores: Depression raw 10 -> 20 (moderate), Anxiety raw 6 -> 12 (moderate), Stress raw 14 -> 28 (severe)
    answers = {f"DASS_{i:02d}": 0 for i in range(1, 22)}
    for k in ("DASS_03", "DASS_05", "DASS_10", "DASS_13", "DASS_16"):
        answers[k] = 2  # raw 10 -> doubled 20 (moderate: 14-20)
    for k in ("DASS_02", "DASS_04", "DASS_07"):
        answers[k] = 2  # raw 6 -> doubled 12 (moderate: 10-14)
    for k in ("DASS_01", "DASS_06", "DASS_08", "DASS_11", "DASS_12", "DASS_14", "DASS_18"):
        answers[k] = 2  # raw 14 -> doubled 28 (severe: 26-33)

    res_mixed = client.post(
        "/api/v1/questionnaires/dass21/submit",
        json={"answers": answers},
        headers=headers,
    )
    assert res_mixed.status_code == 200
    dm = res_mixed.json()["data"]
    assert dm["subscales"]["depression"]["score"] == 20
    assert dm["subscales"]["depression"]["severity_level"] == "moderate"
    assert dm["subscales"]["anxiety"]["score"] == 12
    assert dm["subscales"]["anxiety"]["severity_level"] == "moderate"
    assert dm["subscales"]["stress"]["score"] == 28
    assert dm["subscales"]["stress"]["severity_level"] == "severe"
    assert dm["score"] == 60
    assert dm["severity_level"] == "severe"
    assert dm["disclaimer_vi"]

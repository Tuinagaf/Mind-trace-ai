import uuid
from fastapi.testclient import TestClient

from app.main import app


def test_delete_journal_returns_204_empty_body_and_404_for_other_user():
    c1 = TestClient(app)
    c2 = TestClient(app)
    e1 = f"jdel1_{uuid.uuid4().hex[:8]}@example.com"
    e2 = f"jdel2_{uuid.uuid4().hex[:8]}@example.com"
    r1 = c1.post(
        "/api/v1/auth/register",
        json={"email": e1, "password": "Password123!", "full_name": "Owner"},
    )
    assert r1.status_code in (200, 201)
    l1 = c1.post("/api/v1/auth/login", json={"email": e1, "password": "Password123!"})
    owner_token = l1.json()["data"]["access_token"]
    owner_csrf = l1.cookies.get("csrf_token", "")

    r2 = c2.post(
        "/api/v1/auth/register",
        json={"email": e2, "password": "Password123!", "full_name": "Other"},
    )
    assert r2.status_code in (200, 201)
    l2 = c2.post("/api/v1/auth/login", json={"email": e2, "password": "Password123!"})
    other_token = l2.json()["data"]["access_token"]
    other_csrf = l2.cookies.get("csrf_token", "")

    created = c1.post(
        "/api/v1/journals/",
        json={
            "title": "To delete",
            "content": "Body",
            "mood_tag": "Thư thái",
            "energy_level": 3,
            "tags": ["test"],
            "is_private": True,
        },
        headers={"Authorization": f"Bearer {owner_token}", "X-CSRF-Token": owner_csrf},
    )
    assert created.status_code in (200, 201)
    journal_id = created.json()["data"]["id"]

    r_other = c2.delete(
        f"/api/v1/journals/{journal_id}",
        headers={"Authorization": f"Bearer {other_token}", "X-CSRF-Token": other_csrf},
    )
    assert r_other.status_code == 404

    r_owner = c1.delete(
        f"/api/v1/journals/{journal_id}",
        headers={"Authorization": f"Bearer {owner_token}", "X-CSRF-Token": owner_csrf},
    )
    assert r_owner.status_code == 204
    assert r_owner.content == b""

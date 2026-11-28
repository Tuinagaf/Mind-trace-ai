"""Tests for CSRF enforcement on all web write endpoints (Phase 1C-a)."""

import uuid

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
import pytest

from app.core.database import Base
from app.core.deps import get_db
from app.core.exceptions import ErrorCode
from app.main import app
from app.models.models import CommunityPost, EmotionCheckin, JournalEntry, Message


@pytest.fixture()
def csrf_client(tmp_path):
    db_file = tmp_path / "csrf_writes.db"
    engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False, "timeout": 30},
    )

    @event.listens_for(engine, "connect")
    def _set_wal(dbapi_conn, _record):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA journal_mode=WAL;")
        cur.execute("PRAGMA busy_timeout=5000;")
        cur.close()

    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    client = TestClient(app)

    reg_res = client.post(
        "/api/v1/auth/register",
        json={"email": "csrfuser@example.com", "password": "CsrfPass@2026", "full_name": "CSRF User"},
    )
    assert reg_res.status_code == 201

    login_res = client.post(
        "/api/v1/auth/login",
        headers={"X-Client-Platform": "web"},
        json={"email": "csrfuser@example.com", "password": "CsrfPass@2026"},
    )
    assert login_res.status_code == 200
    access_token = login_res.json()["data"]["access_token"]
    csrf_val = client.cookies.get("csrf_token")
    assert csrf_val

    db = TestingSessionLocal()
    yield client, db, access_token, csrf_val

    db.close()
    app.dependency_overrides.clear()
    Base.metadata.drop_all(bind=engine)
    engine.dispose()


def _journal_payload(title: str = "Nhật ký CSRF") -> dict:
    return {
        "title": title,
        "content": "Nội dung kiểm thử CSRF",
        "mood_score": 4,
        "mood_tag": "Thư thái",
        "tags": ["csrf"],
        "is_private": True,
    }


def test_web_post_journal_without_csrf_returns_403(csrf_client):
    client, db, access_token, _csrf_val = csrf_client
    before = db.query(JournalEntry).count()

    res = client.post(
        "/api/v1/journals",
        headers={"Authorization": f"Bearer {access_token}", "X-Client-Platform": "web"},
        json=_journal_payload(),
    )
    assert res.status_code == 403
    assert res.json()["error"]["code"] == ErrorCode.AUTH_FORBIDDEN
    assert db.query(JournalEntry).count() == before


def test_web_post_journal_with_wrong_csrf_returns_403(csrf_client):
    client, db, access_token, csrf_val = csrf_client
    before = db.query(JournalEntry).count()

    res = client.post(
        "/api/v1/journals",
        headers={
            "Authorization": f"Bearer {access_token}",
            "X-Client-Platform": "web",
            "X-CSRF-Token": f"wrong-{csrf_val}",
        },
        json=_journal_payload(),
    )
    assert res.status_code == 403
    assert res.json()["error"]["code"] == ErrorCode.AUTH_FORBIDDEN
    assert db.query(JournalEntry).count() == before


def test_web_post_journal_with_valid_csrf_returns_201(csrf_client):
    client, db, access_token, csrf_val = csrf_client
    before = db.query(JournalEntry).count()

    res = client.post(
        "/api/v1/journals",
        headers={
            "Authorization": f"Bearer {access_token}",
            "X-Client-Platform": "web",
            "X-CSRF-Token": csrf_val,
        },
        json=_journal_payload(),
    )
    assert res.status_code == 201
    assert db.query(JournalEntry).count() == before + 1


def test_web_csrf_check_only_by_session_cookie_csrf_token(csrf_client):
    client, db, access_token, csrf_val = csrf_client
    client.cookies.clear()
    client.cookies.set("csrf_token", csrf_val)
    before = db.query(JournalEntry).count()

    res = client.post(
        "/api/v1/journals",
        headers={"Authorization": f"Bearer {access_token}", "X-Client-Platform": "web"},
        json=_journal_payload(),
    )
    assert res.status_code == 403
    assert res.json()["error"]["code"] == ErrorCode.AUTH_FORBIDDEN
    assert db.query(JournalEntry).count() == before


def test_web_csrf_check_by_session_hint_only(csrf_client):
    client, db, access_token, _csrf_val = csrf_client
    client.cookies.clear()
    client.cookies.set("session_hint", "1")
    before = db.query(JournalEntry).count()

    res = client.post(
        "/api/v1/journals",
        headers={"Authorization": f"Bearer {access_token}", "X-Client-Platform": "web"},
        json=_journal_payload(),
    )
    assert res.status_code == 403
    assert res.json()["error"]["code"] == ErrorCode.AUTH_FORBIDDEN
    assert db.query(JournalEntry).count() == before


def test_mobile_post_journal_without_csrf_allowed(csrf_client):
    client, db, access_token, _csrf_val = csrf_client
    client.cookies.clear()
    before = db.query(JournalEntry).count()

    res = client.post(
        "/api/v1/journals",
        headers={"Authorization": f"Bearer {access_token}", "X-Client-Platform": "ios"},
        json=_journal_payload("Mobile Journal"),
    )
    assert res.status_code == 201
    assert db.query(JournalEntry).count() == before + 1


def test_login_without_csrf_allowed(csrf_client):
    client, _db, _access_token, _csrf_val = csrf_client
    res = client.post(
        "/api/v1/auth/login",
        headers={"X-Client-Platform": "web"},
        json={"email": "csrfuser@example.com", "password": "CsrfPass@2026"},
    )
    assert res.status_code == 200


def test_register_without_csrf_allowed(csrf_client):
    client, _db, _access_token, _csrf_val = csrf_client
    res = client.post(
        "/api/v1/auth/register",
        headers={"X-Client-Platform": "web"},
        json={"email": "csrfuser2@example.com", "password": "CsrfPass@2026", "full_name": "CSRF User 2"},
    )
    assert res.status_code == 201


def test_patch_journal_requires_csrf(csrf_client):
    client, db, access_token, csrf_val = csrf_client
    create_res = client.post(
        "/api/v1/journals",
        headers={
            "Authorization": f"Bearer {access_token}",
            "X-Client-Platform": "web",
            "X-CSRF-Token": csrf_val,
        },
        json=_journal_payload("Original Title"),
    )
    assert create_res.status_code == 201
    jid = create_res.json()["data"]["id"]

    patch_res = client.patch(
        f"/api/v1/journals/{jid}",
        headers={"Authorization": f"Bearer {access_token}", "X-Client-Platform": "web"},
        json={"title": "Mutated Title"},
    )
    assert patch_res.status_code == 403
    assert patch_res.json()["error"]["code"] == ErrorCode.AUTH_FORBIDDEN
    db.expire_all()
    row = db.query(JournalEntry).filter(JournalEntry.id == jid).first()
    assert row is not None and row.title == "Original Title"


def test_delete_journal_requires_csrf(csrf_client):
    client, db, access_token, csrf_val = csrf_client
    create_res = client.post(
        "/api/v1/journals",
        headers={
            "Authorization": f"Bearer {access_token}",
            "X-Client-Platform": "web",
            "X-CSRF-Token": csrf_val,
        },
        json=_journal_payload("Keep Me"),
    )
    assert create_res.status_code == 201
    jid = create_res.json()["data"]["id"]
    before = db.query(JournalEntry).count()

    del_res = client.delete(
        f"/api/v1/journals/{jid}",
        headers={"Authorization": f"Bearer {access_token}", "X-Client-Platform": "web"},
    )
    assert del_res.status_code == 403
    assert del_res.json()["error"]["code"] == ErrorCode.AUTH_FORBIDDEN
    assert db.query(JournalEntry).count() == before


def test_community_post_requires_csrf(csrf_client):
    client, db, access_token, _csrf_val = csrf_client
    before = db.query(CommunityPost).count()

    res = client.post(
        "/api/v1/community/posts",
        headers={"Authorization": f"Bearer {access_token}", "X-Client-Platform": "web"},
        json={"title": "Community CSRF", "topic_code": "talk", "content": "Body", "is_anonymous": True},
    )
    assert res.status_code == 403
    assert res.json()["error"]["code"] == ErrorCode.AUTH_FORBIDDEN
    assert db.query(CommunityPost).count() == before


def test_chat_requires_csrf(csrf_client):
    client, db, access_token, _csrf_val = csrf_client
    before = db.query(Message).count()

    res = client.post(
        "/api/v1/ai/chat",
        headers={
            "Authorization": f"Bearer {access_token}",
            "X-Client-Platform": "web",
            "Idempotency-Key": str(uuid.uuid4()),
        },
        json={"message": "Kiểm tra CSRF chat"},
    )
    assert res.status_code == 403
    assert res.json()["error"]["code"] == ErrorCode.AUTH_FORBIDDEN
    assert db.query(Message).count() == before


def test_dashboard_checkin_requires_csrf(csrf_client):
    client, db, access_token, _csrf_val = csrf_client
    before = db.query(EmotionCheckin).count()

    res = client.post(
        "/api/v1/dashboard/checkin",
        headers={
            "Authorization": f"Bearer {access_token}",
            "X-Client-Platform": "web",
            "Idempotency-Key": str(uuid.uuid4()),
        },
        json={"mood_score": 4, "mood_label": "tốt", "energy_level": 4},
    )
    assert res.status_code == 403
    assert res.json()["error"]["code"] == ErrorCode.AUTH_FORBIDDEN
    assert db.query(EmotionCheckin).count() == before


def test_unauthenticated_write_returns_401_before_csrf(csrf_client):
    client, _db, _access_token, csrf_val = csrf_client
    res = client.post(
        "/api/v1/journals",
        headers={"X-Client-Platform": "web", "X-CSRF-Token": f"wrong-{csrf_val}"},
        json=_journal_payload(),
    )
    assert res.status_code == 401
    assert res.json()["error"]["code"] == ErrorCode.AUTH_UNAUTHORIZED


def test_csrf_error_does_not_leak_session_state(csrf_client):
    client, _db, access_token, csrf_val = csrf_client
    res = client.post(
        "/api/v1/journals",
        headers={
            "Authorization": f"Bearer {access_token}",
            "X-Client-Platform": "web",
            "X-CSRF-Token": f"wrong-{csrf_val}",
        },
        json=_journal_payload(),
    )
    assert res.status_code == 403
    body_text = res.text
    assert "csrfuser@example.com" not in body_text
    assert access_token not in body_text
    assert csrf_val not in body_text
    err = res.json()["error"]
    assert err["code"] == ErrorCode.AUTH_FORBIDDEN
    assert isinstance(err["message"], str) and len(err["message"]) > 0

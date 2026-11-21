"""Tests for Phase 1C-a strict CSRF enforcement on web write requests (6B)."""

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.database import Base
from app.core.deps import get_db
from app.core.encryption import compute_blind_index
from app.core.security import get_password_hash
from app.main import app as fastapi_app
import app.models  # noqa: F401
from app.models import JournalEntry, User


def _setup_client(tmp_path):
    db_path = tmp_path / "csrf_strict.db"
    engine = create_engine(f"sqlite:///{db_path}", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    fastapi_app.dependency_overrides[get_db] = override_get_db

    db = TestingSession()
    user = User(
        email_blind_index=compute_blind_index("strictcsrf@example.com"),
        hashed_password=get_password_hash("Pass1234!"),
        is_active=True,
        is_verified=True,
    )
    db.add(user)
    db.commit()
    db.close()

    client = TestClient(fastapi_app)
    return client, TestingSession


def _login_web(client: TestClient) -> tuple[str, str]:
    res = client.post(
        "/api/v1/auth/login",
        headers={"X-Client-Platform": "web"},
        json={"email": "strictcsrf@example.com", "password": "Pass1234!"},
    )
    assert res.status_code == 200
    token = res.json()["data"]["access_token"]
    csrf = client.cookies.get("csrf_token") or ""
    return token, csrf


def _journal_payload(title: str = "Strict CSRF Test"):
    return {
        "title": title,
        "content": "Content for strict CSRF test",
        "mood_score": 4,
        "mood_tag": "Thư thái",
        "tags": ["csrf"],
        "is_private": True,
    }


def test_web_bearer_without_cookie_write_returns_403(tmp_path):
    client, Session = _setup_client(tmp_path)
    try:
        token, _ = _login_web(client)
        client.cookies.clear()
        res = client.post(
            "/api/v1/journals",
            headers={"Authorization": f"Bearer {token}", "X-Client-Platform": "web"},
            json=_journal_payload("No Cookie Web"),
        )
        assert res.status_code == 403
        assert res.json()["error"]["code"] == "AUTH_FORBIDDEN"
        db = Session()
        assert db.query(JournalEntry).count() == 0
        db.close()
    finally:
        fastapi_app.dependency_overrides.clear()


def test_web_bearer_without_cookie_with_csrf_header_returns_403(tmp_path):
    client, Session = _setup_client(tmp_path)
    try:
        token, csrf = _login_web(client)
        client.cookies.clear()
        res = client.post(
            "/api/v1/journals",
            headers={
                "Authorization": f"Bearer {token}",
                "X-Client-Platform": "web",
                "X-CSRF-Token": csrf,
            },
            json=_journal_payload("Header Without Cookie"),
        )
        assert res.status_code == 403
        assert res.json()["error"]["code"] == "AUTH_FORBIDDEN"
        db = Session()
        assert db.query(JournalEntry).count() == 0
        db.close()
    finally:
        fastapi_app.dependency_overrides.clear()


def test_web_with_session_cookie_and_valid_csrf_returns_201(tmp_path):
    client, Session = _setup_client(tmp_path)
    try:
        token, csrf = _login_web(client)
        res = client.post(
            "/api/v1/journals",
            headers={
                "Authorization": f"Bearer {token}",
                "X-Client-Platform": "web",
                "X-CSRF-Token": csrf,
            },
            json=_journal_payload("Valid Web"),
        )
        assert res.status_code == 201
        db = Session()
        assert db.query(JournalEntry).count() == 1
        db.close()
    finally:
        fastapi_app.dependency_overrides.clear()


def test_mobile_ios_bearer_without_cookie_returns_201(tmp_path):
    client, _ = _setup_client(tmp_path)
    try:
        token, _ = _login_web(client)
        client.cookies.clear()
        res = client.post(
            "/api/v1/journals",
            headers={"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"},
            json=_journal_payload("iOS No Cookie"),
        )
        assert res.status_code == 201
    finally:
        fastapi_app.dependency_overrides.clear()


def test_mobile_android_bearer_without_cookie_returns_201(tmp_path):
    client, _ = _setup_client(tmp_path)
    try:
        token, _ = _login_web(client)
        client.cookies.clear()
        res = client.post(
            "/api/v1/journals",
            headers={"Authorization": f"Bearer {token}", "X-Client-Platform": "android"},
            json=_journal_payload("Android No Cookie"),
        )
        assert res.status_code == 201
    finally:
        fastapi_app.dependency_overrides.clear()


def test_platform_header_case_insensitive(tmp_path):
    client, _ = _setup_client(tmp_path)
    try:
        token, _ = _login_web(client)
        client.cookies.clear()
        for plat in ("Web", "WEB", " web "):
            res = client.post(
                "/api/v1/journals",
                headers={"Authorization": f"Bearer {token}", "X-Client-Platform": plat},
                json=_journal_payload(f"Plat {plat}"),
            )
            assert res.status_code == 403
    finally:
        fastapi_app.dependency_overrides.clear()


def test_unknown_platform_treated_as_web(tmp_path):
    client, _ = _setup_client(tmp_path)
    try:
        token, _ = _login_web(client)
        client.cookies.clear()
        res_missing = client.post(
            "/api/v1/journals",
            headers={"Authorization": f"Bearer {token}"},
            json=_journal_payload("Missing Platform"),
        )
        assert res_missing.status_code == 403

        res_weird = client.post(
            "/api/v1/journals",
            headers={"Authorization": f"Bearer {token}", "X-Client-Platform": "desktop-unknown"},
            json=_journal_payload("Weird Platform"),
        )
        assert res_weird.status_code == 403
    finally:
        fastapi_app.dependency_overrides.clear()


def test_auth_before_csrf_order_preserved(tmp_path):
    client, _ = _setup_client(tmp_path)
    try:
        res = client.post(
            "/api/v1/journals",
            headers={"X-Client-Platform": "web"},
            json=_journal_payload("Unauthenticated"),
        )
        assert res.status_code == 401
    finally:
        fastapi_app.dependency_overrides.clear()

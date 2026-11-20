"""Bộ kiểm thử Phase 1B-ii — Cursor Pagination (HMAC-SHA256, keyset, limit<=50, user isolation)."""

from datetime import datetime, timezone
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.core.cursor import decode_cursor, encode_cursor
from app.core.database import Base
from app.core.deps import get_db
from app.core.encryption import ENC_PREFIX, compute_blind_index, encrypt_field
from app.core.exceptions import ErrorCode
from app.core.security import create_access_token, get_password_hash
from app.main import app
from app.models import JournalEntry, User, UserProfile
from app.repositories.identity_vault_repository import IdentityVaultRepository


@pytest.fixture()
def cursor_client():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    db = TestingSessionLocal()

    def _make_user(email: str, name: str):
        u = User(
            email_blind_index=compute_blind_index(email),
            hashed_password=get_password_hash("SyntheticStrongPass@2026"),
            role="USER",
            is_active=True,
            is_verified=True,
        )
        db.add(u)
        db.flush()
        db.add(UserProfile(user_id=u.id))
        IdentityVaultRepository.upsert_identity(db=db, user_id=u.id, full_name=name, email=email)
        return u

    user_a = _make_user("cursor_a@example.com", "User A")
    user_b = _make_user("cursor_b@example.com", "User B")
    db.commit()
    db.refresh(user_a)
    db.refresh(user_b)

    def _override_get_db():
        try:
            yield db
        finally:
            pass

    app.dependency_overrides[get_db] = _override_get_db
    client = TestClient(app, raise_server_exceptions=False)
    tok_a = create_access_token(subject=user_a.id, role=user_a.role)
    tok_b = create_access_token(subject=user_b.id, role=user_b.role)
    try:
        yield client, db, user_a, tok_a, user_b, tok_b
    finally:
        app.dependency_overrides.clear()
        db.close()
        engine.dispose()


def test_cursor_roundtrip():
    now = datetime(2026, 11, 20, 8, 30, 0, tzinfo=timezone.utc)
    item_id = "01934b12-aaaa-7000-8000-000000000001"
    token = encode_cursor(now, item_id)
    decoded_dt, decoded_id = decode_cursor(token)
    assert decoded_dt == now
    assert decoded_id == item_id


def test_cursor_tampered_returns_400(cursor_client):
    client, _db, _ua, tok_a, _ub, _tb = cursor_client
    valid = encode_cursor(datetime.now(timezone.utc), str(uuid.uuid4()))
    # Sửa 1 ký tự cuối của chữ ký
    tampered = valid[:-1] + ("A" if valid[-1] != "A" else "B")
    res = client.get(
        f"/api/v1/journals?cursor={tampered}",
        headers={"Authorization": f"Bearer {tok_a}"},
    )
    assert res.status_code == 400
    body = res.json()
    assert body["success"] is False
    assert body["error"]["code"] == ErrorCode.BAD_REQUEST


def test_cursor_signed_with_other_key_returns_400(cursor_client, monkeypatch):
    client, _db, _ua, tok_a, _ub, _tb = cursor_client
    monkeypatch.setattr(settings, "CURSOR_SIGNING_KEY", "other-signing-key-123")
    other_cursor = encode_cursor(datetime.now(timezone.utc), str(uuid.uuid4()))
    monkeypatch.undo()

    res = client.get(
        f"/api/v1/journals?cursor={other_cursor}",
        headers={"Authorization": f"Bearer {tok_a}"},
    )
    assert res.status_code == 400
    assert res.json()["error"]["code"] == ErrorCode.BAD_REQUEST


def test_pagination_no_duplicate_no_skip(cursor_client):
    client, db, user_a, tok_a, _ub, _tb = cursor_client
    same_ts = datetime(2026, 11, 20, 10, 0, 0)
    expected_ids = set()
    for idx in range(45):
        jid = f"00000000-0000-4000-8000-{idx:012d}"
        expected_ids.add(jid)
        db.add(
            JournalEntry(
                id=jid,
                user_id=user_a.id,
                title=f"Entry {idx}",
                content=encrypt_field(f"Content {idx}"),
                mood_score=4,
                mood_tag="Bình yên",
                is_private=True,
                created_at=same_ts,
                updated_at=same_ts,
            )
        )
    db.commit()

    collected_ids = []
    cursor = None
    pages = 0
    while True:
        url = "/api/v1/journals?limit=20" + (f"&cursor={cursor}" if cursor else "")
        res = client.get(url, headers={"Authorization": f"Bearer {tok_a}"})
        assert res.status_code == 200
        body = res.json()
        collected_ids.extend(item["id"] for item in body["data"])
        pages += 1
        cursor = body["meta"]["next_cursor"]
        if cursor is None:
            break

    assert pages == 3  # 20 + 20 + 5
    assert len(collected_ids) == 45
    assert len(set(collected_ids)) == 45
    assert set(collected_ids) == expected_ids


def test_pagination_end_returns_null_cursor(cursor_client):
    client, db, user_a, tok_a, _ub, _tb = cursor_client
    db.add(
        JournalEntry(
            id=str(uuid.uuid4()),
            user_id=user_a.id,
            title="Only 1",
            content=encrypt_field("Only 1"),
            is_private=True,
        )
    )
    db.commit()

    res = client.get("/api/v1/journals?limit=20", headers={"Authorization": f"Bearer {tok_a}"})
    assert res.status_code == 200
    body = res.json()
    assert len(body["data"]) == 1
    assert body["meta"]["next_cursor"] is None


def test_limit_over_50_returns_422(cursor_client):
    client, _db, _ua, tok_a, _ub, _tb = cursor_client
    res = client.get("/api/v1/journals?limit=51", headers={"Authorization": f"Bearer {tok_a}"})
    assert res.status_code == 422
    assert res.json()["error"]["code"] == ErrorCode.VALIDATION_ERROR


def test_cursor_isolation_between_users(cursor_client):
    client, db, user_a, tok_a, user_b, tok_b = cursor_client
    now = datetime(2026, 11, 20, 10, 0, 0)
    for idx in range(3):
        db.add(
            JournalEntry(
                id=f"aaaaaaaa-0000-4000-8000-{idx:012d}",
                user_id=user_a.id,
                title=f"A-{idx}",
                content=encrypt_field(f"Secret A-{idx}"),
                is_private=True,
                created_at=now,
                updated_at=now,
            )
        )
    db.add(
        JournalEntry(
            id="bbbbbbbb-0000-4000-8000-000000000001",
            user_id=user_b.id,
            title="B-0",
            content=encrypt_field("Secret B-0"),
            is_private=True,
            created_at=now,
            updated_at=now,
        )
    )
    db.commit()

    r_a = client.get("/api/v1/journals?limit=1", headers={"Authorization": f"Bearer {tok_a}"})
    cursor_a = r_a.json()["meta"]["next_cursor"]
    assert cursor_a is not None

    # Dùng cursor của A với token của B -> tuyệt đối không trả dữ liệu của A
    r_b = client.get(f"/api/v1/journals?limit=20&cursor={cursor_a}", headers={"Authorization": f"Bearer {tok_b}"})
    assert r_b.status_code == 200
    ids_b = {item["id"] for item in r_b.json()["data"]}
    assert all(not i.startswith("aaaaaaaa") for i in ids_b)


def test_journal_content_still_encrypted_in_list(cursor_client):
    client, db, user_a, tok_a, _ub, _tb = cursor_client
    plain = "Nội dung nhật ký riêng tư cần mã hóa."
    jid = str(uuid.uuid4())
    db.add(
        JournalEntry(
            id=jid,
            user_id=user_a.id,
            title="Encrypted check",
            content=encrypt_field(plain),
            is_private=True,
        )
    )
    db.commit()

    raw = db.query(JournalEntry).filter(JournalEntry.id == jid).first()
    assert raw.content.startswith(ENC_PREFIX)

    res = client.get("/api/v1/journals?limit=20", headers={"Authorization": f"Bearer {tok_a}"})
    assert res.status_code == 200
    assert res.json()["data"][0]["content"] == plain


def test_appointments_pagination_no_duplicate_no_skip(cursor_client):
    from app.models import Appointment, Professional

    client, db, user_a, tok_a, user_b, _tb = cursor_client
    pro = Professional(
        id=str(uuid.uuid4()),
        user_id=user_b.id,
        title="ThS Tâm lý",
        bio="Bio",
        hourly_rate="500k",
        specializations_json='["Lo âu"]',
        is_verified=True,
    )
    db.add(pro)
    db.flush()

    same_ts = datetime(2026, 11, 20, 10, 0, 0)
    expected_ids = set()
    for idx in range(25):
        aid = f"11111111-0000-4000-8000-{idx:012d}"
        expected_ids.add(aid)
        db.add(
            Appointment(
                id=aid,
                user_id=user_a.id,
                professional_id=pro.id,
                scheduled_time="2026-11-25 09:00",
                format="online_video",
                status="confirmed",
                created_at=same_ts,
            )
        )
    db.commit()

    collected = []
    cursor = None
    while True:
        url = "/api/v1/professionals/user/appointments?limit=10" + (f"&cursor={cursor}" if cursor else "")
        r = client.get(url, headers={"Authorization": f"Bearer {tok_a}"})
        assert r.status_code == 200
        body = r.json()
        collected.extend(item["id"] for item in body["data"])
        cursor = body["meta"]["next_cursor"]
        if cursor is None:
            break

    assert len(collected) == 25
    assert len(set(collected)) == 25
    assert set(collected) == expected_ids


def test_appointments_invalid_cursor_returns_400(cursor_client):
    client, _db, _ua, tok_a, _ub, _tb = cursor_client
    r = client.get(
        "/api/v1/professionals/user/appointments?cursor=tampered.cursor",
        headers={"Authorization": f"Bearer {tok_a}"},
    )
    assert r.status_code == 400
    assert r.json()["error"]["code"] == ErrorCode.BAD_REQUEST

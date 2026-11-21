"""Bộ kiểm thử Phase 1 — Backend Privacy Foundation.

Kiểm tra:
1. Không còn fallback demo_user (trả 401 khi thiếu token).
2. Mã hóa mức trường cho identity_vault và journal_entries.content.
3. Nhật ký từ chối is_private=False (422) và ghi audit_log đồng bộ không chứa nội dung.
4. Consent endpoints GET/PUT /api/v1/me/consents (từ chối sửa service).
5. Bảng analytics_user_snapshots không có cột định danh trực tiếp (DI).
"""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.core.deps import get_db
from app.core.encryption import ENC_PREFIX, compute_blind_index, decrypt_field, encrypt_field, pseudonymize_user_id
from app.core.security import create_access_token, get_password_hash
from app.main import app
from app.models import AnalyticsUserSnapshot, AuditLog, IdentityVault, JournalEntry, User, UserProfile
from app.repositories.identity_vault_repository import IdentityVaultRepository


@pytest.fixture()
def test_db_session():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    db = TestingSessionLocal()
    try:
        yield db
    finally:
        db.close()
        engine.dispose()


@pytest.fixture()
def test_client_and_user(test_db_session):
    user = User(
        email_blind_index=compute_blind_index("syn_phase1@example.com"),
        hashed_password=get_password_hash("SyntheticStrongPass@2026"),
        role="USER",
        is_active=True,
        is_verified=True,
    )
    test_db_session.add(user)
    test_db_session.flush()
    test_db_session.add(UserProfile(user_id=user.id))
    IdentityVaultRepository.upsert_identity(
        db=test_db_session,
        user_id=user.id,
        full_name="Thanh Vien Tong Hop P1",
        email="syn_phase1@example.com",
    )
    test_db_session.commit()
    test_db_session.refresh(user)

    def _override_get_db():
        try:
            yield test_db_session
        finally:
            pass

    app.dependency_overrides[get_db] = _override_get_db
    client = TestClient(app)
    client.cookies.set("csrf_token", "test-csrf")
    client.headers.update({"X-CSRF-Token": "test-csrf"})
    token = create_access_token(subject=user.id, role=user.role)
    try:
        yield client, user, token, test_db_session
    finally:
        app.dependency_overrides.clear()


def test_no_demo_user_fallback_returns_401(test_client_and_user):
    client, _user, _token, _db = test_client_and_user
    for path in ["/api/v1/auth/me", "/api/v1/journals", "/api/v1/me/consents"]:
        res = client.get(path)
        assert res.status_code == 401, f"Expected 401 on {path}, got {res.status_code}"


def test_field_level_encryption_and_identity_vault(test_db_session):
    user = User(
        email_blind_index=compute_blind_index("vault_test@example.com"),
        hashed_password=get_password_hash("SyntheticStrongPass@2026"),
        role="USER",
    )
    test_db_session.add(user)
    test_db_session.flush()

    secret_name = "Thanh Vien Tong Hop Vault"
    secret_phone = "0900000000"
    secret_cccd = "000000000001"

    vault = IdentityVaultRepository.upsert_identity(
        db=test_db_session,
        user_id=user.id,
        full_name=secret_name,
        email="vault_test@example.com",
        phone=secret_phone,
        national_id=secret_cccd,
    )
    test_db_session.commit()

    # Dữ liệu lưu trong DB phải đã mã hóa, không chứa văn bản thuần
    raw_vault = test_db_session.query(IdentityVault).filter(IdentityVault.user_id == user.id).first()
    assert raw_vault.full_name_encrypted.startswith(ENC_PREFIX)
    assert secret_name not in raw_vault.full_name_encrypted
    assert secret_phone not in raw_vault.phone_encrypted
    assert secret_cccd not in raw_vault.national_id_encrypted

    decrypted = IdentityVaultRepository.get_decrypted_identity(test_db_session, user.id)
    assert decrypted["full_name"] == secret_name
    assert decrypted["phone"] == secret_phone
    assert decrypted["national_id"] == secret_cccd

    # Kiểm tra helper encrypt/decrypt cơ bản
    ct = encrypt_field("nội dung nhạy cảm")
    assert ct.startswith(ENC_PREFIX)
    assert "nội dung" not in ct
    assert decrypt_field(ct) == "nội dung nhạy cảm"


def test_journal_encryption_privacy_and_sync_audit(test_client_and_user):
    client, user, token, db = test_client_and_user
    headers = {"Authorization": f"Bearer {token}"}

    # 1. Từ chối is_private=False (RULE mục 1.5)
    bad_res = client.post(
        "/api/v1/journals",
        headers=headers,
        json={
            "title": "Nhat ky cong khai",
            "content": "Khong duoc phep",
            "is_private": False,
        },
    )
    assert bad_res.status_code == 422

    # 2. Tạo nhật ký hợp lệ -> lưu mã hóa trong DB, trả văn bản gốc cho chủ sở hữu
    secret_text = "Hom nay toi cam thay lo lang ve ap luc hoc tap."
    res = client.post(
        "/api/v1/journals",
        headers=headers,
        json={
            "title": "Buoi toi yen tinh",
            "content": secret_text,
            "mood_score": 4,
            "mood_tag": "Binh yen",
            "tags": ["tho-sau"],
            "is_private": True,
        },
    )
    assert res.status_code == 201
    body = res.json()["data"]
    assert body["content"] == secret_text
    assert body["is_private"] is True

    raw_entry = db.query(JournalEntry).filter(JournalEntry.id == body["id"]).first()
    assert raw_entry.content.startswith(ENC_PREFIX)
    assert secret_text not in raw_entry.content

    # 3. Kiểm tra audit log đồng bộ đã được ghi và không chứa nội dung nhật ký
    logs = db.query(AuditLog).filter(AuditLog.user_id == user.id, AuditLog.action == "journal_created").all()
    assert len(logs) == 1
    assert secret_text not in (logs[0].details_json or "")


def test_consent_endpoints(test_client_and_user):
    client, user, token, db = test_client_and_user
    headers = {"Authorization": f"Bearer {token}"}

    # Đọc mặc định
    r_get = client.get("/api/v1/me/consents", headers=headers)
    assert r_get.status_code == 200
    data = r_get.json()["data"]
    assert data["service"]["accepted"] is True
    assert data["analytics"]["accepted"] is False
    assert data["ai_sharing"]["accepted"] is False

    # Cập nhật analytics & ai_sharing
    r_put = client.put(
        "/api/v1/me/consents",
        headers=headers,
        json={
            "analytics": {"accepted": True},
            "ai_sharing": {"accepted": True},
        },
    )
    assert r_put.status_code == 200
    updated = r_put.json()["data"]
    assert updated["analytics"]["accepted"] is True
    assert updated["ai_sharing"]["accepted"] is True

    # Không cho phép gửi trường `service` (extra="forbid" -> 422)
    r_bad = client.put(
        "/api/v1/me/consents",
        headers=headers,
        json={"service": {"accepted": False}},
    )
    assert r_bad.status_code == 422

    # Kiểm tra audit log đã ghi
    audit = db.query(AuditLog).filter(AuditLog.user_id == user.id, AuditLog.action == "consent_updated").first()
    assert audit is not None


def test_analytics_schema_has_no_direct_identifiers():
    cols = set(AnalyticsUserSnapshot.__table__.columns.keys())
    forbidden_di_cols = {"user_id", "email", "full_name", "phone", "national_id", "date_of_birth", "address"}
    assert cols.isdisjoint(forbidden_di_cols), f"Analytics table must not contain DI columns: {cols & forbidden_di_cols}"

    sub1 = pseudonymize_user_id("user-abc-123")
    sub2 = pseudonymize_user_id("user-abc-123")
    sub3 = pseudonymize_user_id("user-xyz-999")
    assert len(sub1) == 64
    assert sub1 == sub2
    assert sub1 != sub3
    assert "user-abc-123" not in sub1


def test_login_success_correct_password(test_client_and_user):
    client, _user, _token, _db = test_client_and_user
    res = client.post(
        "/api/v1/auth/login",
        json={"email": "syn_phase1@example.com", "password": "SyntheticStrongPass@2026"},
    )
    assert res.status_code == 200
    body = res.json()["data"]
    assert "access_token" in body
    assert body["user"]["email"] == "syn_phase1@example.com"


def test_login_fails_wrong_password(test_client_and_user):
    client, _user, _token, _db = test_client_and_user
    res = client.post(
        "/api/v1/auth/login",
        json={"email": "syn_phase1@example.com", "password": "WrongPassword!123"},
    )
    assert res.status_code == 401


def test_login_case_insensitive_email_via_blind_index(test_client_and_user):
    client, _user, _token, db = test_client_and_user
    reg_res = client.post(
        "/api/v1/auth/register",
        json={
            "email": "MixedCase.User@Example.com",
            "password": "SyntheticStrongPass@2026",
            "full_name": "Thanh Vien Blind Index",
        },
    )
    assert reg_res.status_code == 201

    created_user = db.query(User).filter(User.email_blind_index == compute_blind_index("mixedcase.user@example.com")).first()
    assert created_user is not None
    assert created_user.email_blind_index is not None
    assert len(created_user.email_blind_index) == 64

    # Đăng nhập bằng chữ thường hoàn toàn
    res_lower = client.post(
        "/api/v1/auth/login",
        json={"email": "mixedcase.user@example.com", "password": "SyntheticStrongPass@2026"},
    )
    assert res_lower.status_code == 200

    # Đăng nhập bằng chữ hoa/thường lẫn lộn
    res_upper = client.post(
        "/api/v1/auth/login",
        json={"email": "MIXEDCASE.USER@EXAMPLE.COM", "password": "SyntheticStrongPass@2026"},
    )
    assert res_upper.status_code == 200
    assert res_upper.json()["data"]["user"]["id"] == created_user.id


def test_blind_index_key_separation_and_whitespace_normalization(test_client_and_user, monkeypatch):
    from app.core.config import settings
    from app.repositories.user_repository import UserRepository

    client, _user, _token, db = test_client_and_user

    # Đăng ký với khoảng trắng đầu/cuối và chữ hoa/thường
    reg_res = client.post(
        "/api/v1/auth/register",
        json={
            "email": "  Space.Case@Example.com  ",
            "password": "SyntheticStrongPass@2026",
            "full_name": "Thanh Vien Space Case",
        },
    )
    assert reg_res.status_code == 201

    # Đăng nhập với khoảng trắng và chữ thường -> thành công
    ok_res = client.post(
        "/api/v1/auth/login",
        json={"email": "  space.case@example.com ", "password": "SyntheticStrongPass@2026"},
    )
    assert ok_res.status_code == 200

    # Đổi BLIND_INDEX_KEY -> tra cứu đăng nhập thất bại (401)
    monkeypatch.setattr(settings, "BLIND_INDEX_KEY", "different-blind-index-key-for-test")
    fail_res = client.post(
        "/api/v1/auth/login",
        json={"email": "space.case@example.com", "password": "SyntheticStrongPass@2026"},
    )
    assert fail_res.status_code == 401

    # Khôi phục BLIND_INDEX_KEY, đổi FIELD_ENCRYPTION_KEY -> tra cứu user bằng blind index vẫn tìm thấy
    monkeypatch.undo()
    from cryptography.fernet import Fernet
    monkeypatch.setattr(settings, "FIELD_ENCRYPTION_KEY", Fernet.generate_key().decode())
    found = UserRepository.find_by_email(db, "SPACE.CASE@EXAMPLE.COM")
    assert found is not None


def test_register_duplicate_email_returns_409_no_second_record(test_client_and_user):
    client, _user, _token, db = test_client_and_user
    r1 = client.post(
        "/api/v1/auth/register",
        json={
            "email": "dup.user@example.com",
            "password": "SyntheticStrongPass@2026",
            "full_name": "Thanh Vien Dup",
        },
    )
    assert r1.status_code == 201

    r2 = client.post(
        "/api/v1/auth/register",
        json={
            "email": "DUP.USER@EXAMPLE.COM",
            "password": "SyntheticStrongPass@2026",
            "full_name": "Thanh Vien Dup 2",
        },
    )
    assert r2.status_code == 409
    count = db.query(User).filter(User.email_blind_index == compute_blind_index("dup.user@example.com")).count()
    assert count == 1


def test_decrypt_with_wrong_key_raises_error(monkeypatch):
    from cryptography.fernet import Fernet
    from app.core.config import settings

    monkeypatch.setattr(settings, "FIELD_ENCRYPTION_KEY", Fernet.generate_key().decode())
    ciphertext = encrypt_field("Du lieu bi mat can bao ve")
    assert ciphertext.startswith(ENC_PREFIX)

    monkeypatch.setattr(settings, "FIELD_ENCRYPTION_KEY", Fernet.generate_key().decode())
    with pytest.raises(ValueError, match="Không thể giải mã"):
        decrypt_field(ciphertext)


def test_no_plaintext_di_columns_in_schema():
    from app.models.user import UserProfile

    user_cols = set(User.__table__.columns.keys())
    profile_cols = set(UserProfile.__table__.columns.keys())
    assert "email" not in user_cols
    assert "email_blind_index" in user_cols
    assert {"full_name", "date_of_birth", "emergency_contact"}.isdisjoint(profile_cols)


def test_journal_roundtrip_read_after_encrypt(test_client_and_user):
    client, _user, token, db = test_client_and_user
    headers = {"Authorization": f"Bearer {token}"}
    original_content = "Buổi sáng yên tĩnh, mình hít thở sâu và cảm thấy nhẹ nhõm hơn."

    create_res = client.post(
        "/api/v1/journals",
        headers=headers,
        json={
            "title": "Ghi chép buổi sáng",
            "content": original_content,
            "mood_score": 5,
            "mood_tag": "Bình yên",
            "tags": ["thở-sâu"],
            "is_private": True,
        },
    )
    assert create_res.status_code == 201
    jid = create_res.json()["data"]["id"]

    raw = db.query(JournalEntry).filter(JournalEntry.id == jid).first()
    assert raw.content.startswith(ENC_PREFIX)

    list_res = client.get("/api/v1/journals", headers=headers)
    assert list_res.status_code == 200
    items = [item for item in list_res.json()["data"] if item["id"] == jid]
    assert len(items) == 1
    assert items[0]["content"] == original_content

"""TDD tests for PATCH /api/v1/me/profile and POST /api/v1/auth/change-password."""

import uuid
from datetime import date, timedelta

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.core.rate_limit import get_rate_limiter
from app.core.security import create_access_token, get_password_hash
from app.main import app
from app.models.system import Notification
from app.models.user import RefreshToken, User
from app.repositories.identity_vault_repository import IdentityVaultRepository
from app.repositories.user_repository import UserRepository
from app.services.auth_service import AuthService

Base.metadata.create_all(bind=engine)
client = TestClient(app)


def _reset_rl():
    rl = get_rate_limiter()
    if hasattr(rl, "_buckets"):
        rl._buckets.clear()


def _create_user_with_password(prefix: str, password: str = "OldPass123"):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    db = SessionLocal()
    try:
        user = UserRepository.create_user(
            db=db,
            email=email,
            hashed_password=get_password_hash(password),
            full_name=f"Ban Dau {prefix}",
            is_verified=False,
        )
        db.commit()
        uid = user.id
    finally:
        db.close()
    token = create_access_token(uid)
    return uid, email, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def test_unauthenticated_returns_401():
    """Chưa đăng nhập: 401 cho cả PATCH /api/v1/me/profile và POST /api/v1/auth/change-password."""
    _reset_rl()
    r1 = client.patch("/api/v1/me/profile", headers={"X-Client-Platform": "ios"}, json={"full_name": "Test"})
    assert r1.status_code == 401, r1.text

    r2 = client.post(
        "/api/v1/auth/change-password",
        headers={"X-Client-Platform": "ios"},
        json={"current_password": "OldPass123", "new_password": "NewPass456", "confirm_password": "NewPass456"},
    )
    assert r2.status_code == 401, r2.text


def test_patch_me_profile_validation_encryption_and_no_pii_leak():
    """PATCH hợp lệ: 200, tên đã đổi (giải mã DB), email/role không đổi; birth_date tương lai 422; bio 501 422; http avatar 422; response không lộ email đầy đủ/hash."""
    _reset_rl()
    uid, email, headers = _create_user_with_password("prof_user")

    # birth_date tương lai -> 422
    future_date = (date.today() + timedelta(days=5)).isoformat()
    r_fut = client.patch("/api/v1/me/profile", headers=headers, json={"birth_date": future_date})
    assert r_fut.status_code == 422, r_fut.text

    # bio 501 ký tự -> 422
    r_bio = client.patch("/api/v1/me/profile", headers=headers, json={"bio": "a" * 501})
    assert r_bio.status_code == 422, r_bio.text

    # avatar_url http:// -> 422
    r_http = client.patch(
        "/api/v1/me/profile",
        headers=headers,
        json={"avatar_url": "http://example.com/a.png"},
    )
    assert r_http.status_code == 422, r_http.text

    # PATCH hợp lệ (kèm cố thử đổi email/role/is_verified -> phải bị bỏ qua, không nâng quyền)
    r_ok = client.patch(
        "/api/v1/me/profile",
        headers=headers,
        json={
            "full_name": "Nguyễn Minh An",
            "avatar_url": "https://cdn.example.com/avatar.png",
            "birth_date": "1996-08-15",
            "gender": "prefer_not_say",
            "bio": "Yêu thích đọc sách và thiền.",
            "email": "hacked@evil.com",
            "role": "ADMIN",
            "is_verified": True,
        },
    )
    assert r_ok.status_code == 200, r_ok.text
    data = r_ok.json()["data"]
    assert data["full_name"] == "Nguyễn Minh An"
    assert data["avatar_url"] == "https://cdn.example.com/avatar.png"
    assert data["birth_date"] == "1996-08-15"
    assert data["gender"] == "prefer_not_say"
    assert data["bio"] == "Yêu thích đọc sách và thiền."
    assert data["id"] == uid
    assert "user_id" not in data
    assert "hashed_password" not in data
    assert email not in str(data)
    assert "***@" in data.get("email_masked", "")

    # Kiểm qua DB giải mã: tên đã đổi, email và role không đổi
    db = SessionLocal()
    try:
        ident = IdentityVaultRepository.get_decrypted_identity(db, uid)
        assert ident["full_name"] == "Nguyễn Minh An"
        assert ident["email"] == email
        assert ident["date_of_birth"] == "1996-08-15"
        user_row = db.query(User).filter(User.id == uid).first()
        assert user_row.role != "ADMIN"
        assert user_row.is_verified is False
    finally:
        db.close()


def test_change_password_validation_revocation_and_fixed_notification():
    """Sai mật khẩu cũ -> lỗi envelope & mật khẩu không đổi; new==current 422; yếu 422; confirm lệch 422;
    đổi thành công: đăng nhập mới OK, cũ bị từ chối, refresh token khác bị thu hồi, thông báo cố định không chứa mật khẩu."""
    _reset_rl()
    old_pw = "OldPass123"
    new_pw = "NewStrongPass456"
    uid, email, headers = _create_user_with_password("chg_pw", password=old_pw)

    # Tạo một refresh token từ phiên khác để kiểm chứng thu hồi
    db = SessionLocal()
    try:
        user_obj = db.query(User).filter(User.id == uid).first()
        _at, other_refresh, _exp = AuthService.issue_session(db, user=user_obj, platform="ios")
    finally:
        db.close()

    # Sai mật khẩu cũ -> lỗi envelope (400/401), mật khẩu không đổi
    r_wrong = client.post(
        "/api/v1/auth/change-password",
        headers=headers,
        json={"current_password": "WrongPassword99", "new_password": new_pw, "confirm_password": new_pw},
    )
    assert r_wrong.status_code in (400, 401), r_wrong.text
    assert r_wrong.json()["success"] is False

    # new == current -> 422
    r_same = client.post(
        "/api/v1/auth/change-password",
        headers=headers,
        json={"current_password": old_pw, "new_password": old_pw, "confirm_password": old_pw},
    )
    assert r_same.status_code == 422, r_same.text

    # Yếu (không có số) -> 422
    r_weak = client.post(
        "/api/v1/auth/change-password",
        headers=headers,
        json={"current_password": old_pw, "new_password": "OnlyLettersHere", "confirm_password": "OnlyLettersHere"},
    )
    assert r_weak.status_code == 422, r_weak.text

    # confirm không khớp -> 422
    r_mismatch = client.post(
        "/api/v1/auth/change-password",
        headers=headers,
        json={"current_password": old_pw, "new_password": new_pw, "confirm_password": "DifferentPass789"},
    )
    assert r_mismatch.status_code == 422, r_mismatch.text

    # Đổi thành công -> 200
    r_ok = client.post(
        "/api/v1/auth/change-password",
        headers=headers,
        json={"current_password": old_pw, "new_password": new_pw, "confirm_password": new_pw},
    )
    assert r_ok.status_code == 200, r_ok.text
    assert new_pw not in r_ok.text
    assert old_pw not in r_ok.text

    _reset_rl()
    # Đăng nhập bằng mật khẩu cũ bị từ chối
    r_login_old = client.post(
        "/api/v1/auth/login",
        headers={"X-Client-Platform": "ios"},
        json={"email": email, "password": old_pw},
    )
    assert r_login_old.status_code == 401

    # Đăng nhập bằng mật khẩu mới thành công
    r_login_new = client.post(
        "/api/v1/auth/login",
        headers={"X-Client-Platform": "ios"},
        json={"email": email, "password": new_pw},
    )
    assert r_login_new.status_code == 200, r_login_new.text

    # Refresh token của phiên khác đã bị thu hồi
    r_ref = client.post(
        "/api/v1/auth/refresh",
        headers={"X-Client-Platform": "ios"},
        json={"refresh_token": other_refresh},
    )
    assert r_ref.status_code == 401, r_ref.text

    # Thông báo cố định được tạo và không chứa mật khẩu
    db = SessionLocal()
    try:
        notifs = db.query(Notification).filter(Notification.user_id == uid).all()
        assert any(n.message == "Mật khẩu của bạn vừa được thay đổi." for n in notifs)
        assert all(new_pw not in n.message and old_pw not in n.message for n in notifs)
        revoked_rows = db.query(RefreshToken).filter(RefreshToken.user_id == uid, RefreshToken.is_revoked.is_(True)).all()
        assert len(revoked_rows) >= 1
    finally:
        db.close()

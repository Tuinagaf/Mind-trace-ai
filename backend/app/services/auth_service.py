"""Service xử lý phiên đăng nhập, refresh token rotation, cửa sổ ân hạn 10s và phát hiện reuse."""

from datetime import datetime, timedelta, timezone
import json
from typing import Callable, Optional, Tuple
import uuid

from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.exceptions import AppException, ErrorCode
from app.core.security import (
    create_access_token,
    generate_refresh_token,
    hash_refresh_token,
)
from app.models.models import User
from app.repositories.refresh_token_repository import RefreshTokenRepository

GRACE_WINDOW_SECONDS = 10.0


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


class AuthService:
    @staticmethod
    def issue_session(
        db: Session,
        *,
        user: User,
        platform: str,
        clock: Optional[Callable[[], datetime]] = None,
    ) -> Tuple[str, str, int]:
        now = clock() if clock else _utcnow()
        family_id = str(uuid.uuid4())
        access_token = create_access_token(
            subject=user.id,
            role=user.role,
            now=now,
            session_family_id=family_id,
        )
        raw_refresh = generate_refresh_token()
        expires_at = now + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)

        RefreshTokenRepository.create_token(
            db,
            token_id=str(uuid.uuid4()),
            user_id=user.id,
            token_hash=hash_refresh_token(raw_refresh),
            family_id=family_id,
            platform=platform,
            expires_at=expires_at,
            created_at=now,
        )
        db.commit()
        return access_token, raw_refresh, settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60

    @staticmethod
    def refresh_session(
        db: Session,
        *,
        raw_refresh_token: str,
        clock: Optional[Callable[[], datetime]] = None,
    ) -> Tuple[str, str, int, str]:
        """Trả về (access_token, refresh_token, expires_in, platform)."""
        now = _as_utc(clock() if clock else _utcnow())
        token_hash = hash_refresh_token(raw_refresh_token)
        token_rec = RefreshTokenRepository.get_by_hash(db, token_hash)
        if token_rec is None:
            raise AppException(
                status_code=401,
                code=ErrorCode.AUTH_UNAUTHORIZED,
                message="Refresh token không hợp lệ.",
            )

        if _as_utc(token_rec.expires_at) <= now:
            raise AppException(
                status_code=401,
                code=ErrorCode.AUTH_UNAUTHORIZED,
                message="Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
            )

        user = (
            db.query(User)
            .filter(User.id == token_rec.user_id, User.is_active == True)  # noqa: E712
            .first()
        )
        if user is None:
            raise AppException(
                status_code=401,
                code=ErrorCode.AUTH_UNAUTHORIZED,
                message="Tài khoản không hợp lệ.",
            )

        expires_in = settings.ACCESS_TOKEN_EXPIRE_MINUTES * 60

        if not token_rec.is_revoked:
            new_token_id = str(uuid.uuid4())
            new_raw_refresh = generate_refresh_token()
            new_access = create_access_token(
                subject=user.id,
                role=user.role,
                now=now,
                session_family_id=token_rec.family_id,
            )
            new_expires_at = now + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)

            RefreshTokenRepository.mark_revoked(db, token_rec, replaced_by_id=new_token_id)
            RefreshTokenRepository.create_token(
                db,
                token_id=new_token_id,
                user_id=user.id,
                token_hash=hash_refresh_token(new_raw_refresh),
                family_id=token_rec.family_id,
                platform=token_rec.platform,
                expires_at=new_expires_at,
                created_at=now,
            )
            RefreshTokenRepository.save_rotation_record(
                db,
                user_id=user.id,
                old_token_id=token_rec.id,
                access_token=new_access,
                refresh_token=new_raw_refresh,
                rotated_at=now,
                expires_at=now + timedelta(hours=24),
            )
            try:
                db.commit()
                return new_access, new_raw_refresh, expires_in, token_rec.platform
            except IntegrityError:
                db.rollback()
                token_rec = RefreshTokenRepository.get_by_hash(db, token_hash)
                if token_rec is None:
                    raise AppException(
                        status_code=401,
                        code=ErrorCode.AUTH_UNAUTHORIZED,
                        message="Refresh token không hợp lệ.",
                    )

        # Token đã bị thu hồi trước đó: kiểm tra logout hay rotation trong cửa sổ ân hạn
        if token_rec.replaced_by_id is None:
            raise AppException(
                status_code=401,
                code=ErrorCode.AUTH_UNAUTHORIZED,
                message="Phiên đăng nhập đã kết thúc.",
            )

        rot_rec = RefreshTokenRepository.get_rotation_record(db, user.id, token_rec.id)
        if rot_rec is not None and RefreshTokenRepository.family_has_active_token(db, token_rec.family_id):
            meta = json.loads(rot_rec.response_json)
            rotated_at = _as_utc(datetime.fromisoformat(meta["rotated_at"]))
            elapsed = (now - rotated_at).total_seconds()
            if elapsed <= GRACE_WINDOW_SECONDS and RefreshTokenRepository.claim_grace_once(
                db, user.id, token_rec.id
            ):
                db.commit()
                return meta["access_token"], meta["refresh_token"], expires_in, token_rec.platform

        RefreshTokenRepository.revoke_family(db, token_rec.family_id)
        db.commit()
        raise AppException(
            status_code=401,
            code=ErrorCode.AUTH_TOKEN_REUSED,
            message="Phát hiện tái sử dụng refresh token. Vui lòng đăng nhập lại.",
        )

    @staticmethod
    def logout_session(db: Session, *, raw_refresh_token: Optional[str]) -> None:
        if not raw_refresh_token:
            return
        token_rec = RefreshTokenRepository.get_by_hash(db, hash_refresh_token(raw_refresh_token))
        if token_rec is None:
            return
        RefreshTokenRepository.revoke_family(db, token_rec.family_id)
        db.commit()

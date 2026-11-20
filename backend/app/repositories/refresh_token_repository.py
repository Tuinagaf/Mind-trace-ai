"""Repository quản lý RefreshToken và trạng thái rotation/grace window."""

from datetime import datetime
import json
from typing import Optional
from sqlalchemy.orm import Session

from app.models.models import IdempotencyKey, RefreshToken

AUTH_REFRESH_ROUTE = "auth.refresh"
GRACE_AVAILABLE = "grace_available"
GRACE_USED = "grace_used"


class RefreshTokenRepository:
    @staticmethod
    def create_token(
        db: Session,
        *,
        token_id: str,
        user_id: str,
        token_hash: str,
        family_id: str,
        platform: str,
        expires_at: datetime,
        created_at: datetime,
    ) -> RefreshToken:
        record = RefreshToken(
            id=token_id,
            user_id=user_id,
            token_hash=token_hash,
            family_id=family_id,
            platform=platform,
            is_revoked=False,
            replaced_by_id=None,
            expires_at=expires_at,
            created_at=created_at,
        )
        db.add(record)
        return record

    @staticmethod
    def get_by_hash(db: Session, token_hash: str) -> Optional[RefreshToken]:
        return db.query(RefreshToken).filter(RefreshToken.token_hash == token_hash).first()

    @staticmethod
    def get_by_id(db: Session, token_id: str) -> Optional[RefreshToken]:
        return db.query(RefreshToken).filter(RefreshToken.id == token_id).first()

    @staticmethod
    def mark_revoked(
        db: Session,
        token: RefreshToken,
        *,
        replaced_by_id: Optional[str] = None,
    ) -> None:
        token.is_revoked = True
        if replaced_by_id is not None:
            token.replaced_by_id = replaced_by_id

    @staticmethod
    def revoke_family(db: Session, family_id: str) -> int:
        updated = (
            db.query(RefreshToken)
            .filter(RefreshToken.family_id == family_id, RefreshToken.is_revoked == False)  # noqa: E712
            .update({RefreshToken.is_revoked: True}, synchronize_session=False)
        )
        return updated

    @staticmethod
    def family_has_active_token(db: Session, family_id: str) -> bool:
        return (
            db.query(RefreshToken.id)
            .filter(RefreshToken.family_id == family_id, RefreshToken.is_revoked == False)  # noqa: E712
            .first()
            is not None
        )

    @staticmethod
    def save_rotation_record(
        db: Session,
        *,
        user_id: str,
        old_token_id: str,
        access_token: str,
        refresh_token: str,
        rotated_at: datetime,
        expires_at: datetime,
    ) -> IdempotencyKey:
        rec = IdempotencyKey(
            user_id=user_id,
            route=AUTH_REFRESH_ROUTE,
            key=old_token_id,
            request_hash=GRACE_AVAILABLE,
            response_json=json.dumps(
                {
                    "access_token": access_token,
                    "refresh_token": refresh_token,
                    "rotated_at": rotated_at.isoformat(),
                }
            ),
            status_code=200,
            created_at=rotated_at.replace(tzinfo=None),
            expires_at=expires_at.replace(tzinfo=None),
        )
        db.add(rec)
        return rec

    @staticmethod
    def get_rotation_record(db: Session, user_id: str, old_token_id: str) -> Optional[IdempotencyKey]:
        return (
            db.query(IdempotencyKey)
            .filter(
                IdempotencyKey.user_id == user_id,
                IdempotencyKey.route == AUTH_REFRESH_ROUTE,
                IdempotencyKey.key == old_token_id,
            )
            .first()
        )

    @staticmethod
    def claim_grace_once(db: Session, user_id: str, old_token_id: str) -> bool:
        """Đánh dấu đã dùng 1 lần ân hạn một cách nguyên tử; trả True nếu là lần đầu."""
        updated = (
            db.query(IdempotencyKey)
            .filter(
                IdempotencyKey.user_id == user_id,
                IdempotencyKey.route == AUTH_REFRESH_ROUTE,
                IdempotencyKey.key == old_token_id,
                IdempotencyKey.request_hash == GRACE_AVAILABLE,
            )
            .update({IdempotencyKey.request_hash: GRACE_USED}, synchronize_session=False)
        )
        return updated == 1

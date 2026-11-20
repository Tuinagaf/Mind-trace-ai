"""Tiện ích Idempotency-Key dùng chung (UUID v4 hoặc ASCII <= 128, HMAC-SHA256, TTL 24h)."""

from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import json
from typing import Any, Dict, Optional
import uuid

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.exceptions import AppException, ErrorCode
from app.models.models import IdempotencyKey

IDEMPOTENCY_TTL_HOURS = 24


def validate_idempotency_key(raw_key: Optional[str]) -> str:
    key = (raw_key or "").strip()
    if not key or len(key) > 128:
        raise AppException(
            status_code=400,
            code=ErrorCode.BAD_REQUEST,
            message="Thiếu hoặc sai định dạng header Idempotency-Key.",
        )
    try:
        parsed = uuid.UUID(key)
        if parsed.version == 4:
            return key
    except ValueError:
        pass
    if not key.isascii() or any(ch.isspace() for ch in key):
        raise AppException(
            status_code=400,
            code=ErrorCode.BAD_REQUEST,
            message="Idempotency-Key phải là UUID v4 hoặc chuỗi ASCII <= 128 ký tự.",
        )
    return key


def compute_request_hash(payload_dict: Dict[str, Any]) -> str:
    canonical = json.dumps(
        payload_dict,
        sort_keys=True,
        separators=(",", ":"),
        ensure_ascii=False,
    )
    secret = (settings.CURSOR_SIGNING_KEY or settings.SECRET_KEY).encode("utf-8")
    return hmac.new(secret, canonical.encode("utf-8"), hashlib.sha256).hexdigest()


def get_active_idempotency_key(
    db: Session,
    user_id: str,
    route: str,
    key: str,
    now_naive: Optional[datetime] = None,
) -> Optional[IdempotencyKey]:
    current = now_naive or datetime.now(timezone.utc).replace(tzinfo=None)
    return (
        db.query(IdempotencyKey)
        .filter(
            IdempotencyKey.user_id == user_id,
            IdempotencyKey.route == route,
            IdempotencyKey.key == key,
            IdempotencyKey.expires_at >= current,
        )
        .first()
    )


def delete_expired_idempotency_key(
    db: Session,
    user_id: str,
    route: str,
    key: str,
    now_naive: datetime,
) -> None:
    (
        db.query(IdempotencyKey)
        .filter(
            IdempotencyKey.user_id == user_id,
            IdempotencyKey.route == route,
            IdempotencyKey.key == key,
            IdempotencyKey.expires_at < now_naive,
        )
        .delete(synchronize_session=False)
    )


def build_idempotency_record(
    *,
    user_id: str,
    route: str,
    key: str,
    request_hash: str,
    metadata: Dict[str, Any],
    now_naive: datetime,
    status_code: int = 200,
) -> IdempotencyKey:
    return IdempotencyKey(
        user_id=user_id,
        route=route,
        key=key,
        request_hash=request_hash,
        response_json=json.dumps(metadata),
        status_code=status_code,
        created_at=now_naive,
        expires_at=now_naive + timedelta(hours=IDEMPOTENCY_TTL_HOURS),
    )

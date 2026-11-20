"""Encode/decode cursor không trong suốt (base64url JSON + chữ ký HMAC-SHA256)."""

import base64
import hashlib
import hmac
import json
from datetime import datetime, timezone
from typing import Tuple

from app.core.config import settings
from app.core.exceptions import AppException, ErrorCode


def _get_cursor_key() -> bytes:
    secret = settings.CURSOR_SIGNING_KEY.strip()
    if not secret:
        if settings.ENV == "production":
            raise RuntimeError("CURSOR_SIGNING_KEY bắt buộc phải cấu hình trong môi trường production.")
        secret = f"dev-cursor-signing-key:{settings.SECRET_KEY}"
    return secret.encode("utf-8")


def encode_cursor(created_at: datetime, item_id: str) -> str:
    """Mã hóa (created_at, id) thành chuỗi cursor có chữ ký HMAC-SHA256."""
    if created_at.tzinfo is None:
        dt_utc = created_at.replace(tzinfo=timezone.utc)
    else:
        dt_utc = created_at.astimezone(timezone.utc)

    payload_obj = {"t": dt_utc.isoformat(), "i": str(item_id)}
    payload_bytes = json.dumps(payload_obj, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    payload_b64 = base64.urlsafe_b64encode(payload_bytes).decode("ascii").rstrip("=")

    sig = hmac.new(_get_cursor_key(), payload_b64.encode("ascii"), hashlib.sha256).digest()
    sig_b64 = base64.urlsafe_b64encode(sig).decode("ascii").rstrip("=")
    return f"{payload_b64}.{sig_b64}"


def decode_cursor(cursor: str) -> Tuple[datetime, str]:
    """Giải mã và xác thực chữ ký HMAC-SHA256 của cursor. Trả 400 BAD_REQUEST nếu sai."""
    invalid_exc = AppException(
        status_code=400,
        code=ErrorCode.BAD_REQUEST,
        message="Con trỏ phân trang (cursor) không hợp lệ hoặc đã bị thay đổi.",
    )
    if not cursor or "." not in cursor:
        raise invalid_exc

    parts = cursor.split(".")
    if len(parts) != 2:
        raise invalid_exc
    payload_b64, sig_b64 = parts
    if not payload_b64 or not sig_b64:
        raise invalid_exc

    expected_sig = hmac.new(_get_cursor_key(), payload_b64.encode("ascii"), hashlib.sha256).digest()
    expected_b64 = base64.urlsafe_b64encode(expected_sig).decode("ascii").rstrip("=")
    if not hmac.compare_digest(sig_b64, expected_b64):
        raise invalid_exc

    try:
        padded = payload_b64 + "=" * (-len(payload_b64) % 4)
        raw_json = base64.urlsafe_b64decode(padded.encode("ascii")).decode("utf-8")
        data = json.loads(raw_json)
        t_str = data["t"]
        item_id = data["i"]
        if not isinstance(t_str, str) or not isinstance(item_id, str) or not item_id:
            raise invalid_exc
        dt = datetime.fromisoformat(t_str)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt, item_id
    except AppException:
        raise
    except Exception as exc:
        raise invalid_exc from exc

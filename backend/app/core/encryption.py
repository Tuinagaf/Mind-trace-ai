"""Mã hóa mức trường (field-level encryption) và giả danh HMAC-SHA256 cho Mind Trace AI.

- Dùng Fernet (AES-128-CBC + HMAC-SHA256) cho dữ liệu định danh trực tiếp (DI) trong `identity_vault`
  và nội dung nhạy cảm (`journal_entries.content`).
- Dùng HMAC-SHA256 để sinh `subject_id` giả danh cho tầng `analytics`.
- Tuyệt đối không ghi log giá trị văn bản gốc.
"""

import base64
import hashlib
import hmac
from typing import Optional

from cryptography.fernet import Fernet, InvalidToken

from app.core.config import settings

ENC_PREFIX = "enc:v1:"


def _get_fernet() -> Fernet:
    raw_key = settings.FIELD_ENCRYPTION_KEY.strip()
    if not raw_key:
        if settings.ENV == "production":
            raise RuntimeError("FIELD_ENCRYPTION_KEY bắt buộc phải cấu hình trong môi trường production.")
        # Khóa dẫn xuất chỉ dùng cho môi trường dev/test cục bộ
        derived = hashlib.sha256(f"dev-field-key:{settings.SECRET_KEY}".encode("utf-8")).digest()
        fernet_key = base64.urlsafe_b64encode(derived)
    else:
        try:
            # Nếu key đã đúng chuẩn Fernet 32-byte urlsafe base64
            Fernet(raw_key.encode("utf-8"))
            fernet_key = raw_key.encode("utf-8")
        except Exception:
            derived = hashlib.sha256(raw_key.encode("utf-8")).digest()
            fernet_key = base64.urlsafe_b64encode(derived)
    return Fernet(fernet_key)


def encrypt_field(plaintext: Optional[str]) -> Optional[str]:
    """Mã hóa chuỗi văn bản sang dạng `enc:v1:<ciphertext>`."""
    if plaintext is None:
        return None
    if plaintext.startswith(ENC_PREFIX):
        return plaintext
    token = _get_fernet().encrypt(plaintext.encode("utf-8")).decode("utf-8")
    return f"{ENC_PREFIX}{token}"


def decrypt_field(value: Optional[str]) -> Optional[str]:
    """Giải mã chuỗi `enc:v1:<ciphertext>`. Giữ tương thích đọc bản ghi cũ chưa mã hóa ở dev."""
    if value is None:
        return None
    if not value.startswith(ENC_PREFIX):
        return value
    token = value[len(ENC_PREFIX):].encode("utf-8")
    try:
        return _get_fernet().decrypt(token).decode("utf-8")
    except InvalidToken as exc:
        raise ValueError("Không thể giải mã trường dữ liệu (khóa mã hóa không khớp hoặc dữ liệu hỏng).") from exc


def pseudonymize_user_id(user_id: str) -> str:
    """Sinh `subject_id` giả danh bằng HMAC-SHA256(user_id, ANALYTICS_SECRET)."""
    secret = settings.ANALYTICS_SECRET.strip()
    if not secret:
        if settings.ENV == "production":
            raise RuntimeError("ANALYTICS_SECRET bắt buộc phải cấu hình trong môi trường production.")
        secret = f"dev-analytics-secret:{settings.SECRET_KEY}"
    return hmac.new(
        secret.encode("utf-8"),
        user_id.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def compute_blind_index(value: str) -> str:
    """Sinh blind index (HMAC-SHA256) cho email đã chuẩn hóa lowercase + strip.

    Dùng khóa riêng `BLIND_INDEX_KEY`, tách biệt hoàn toàn khỏi `FIELD_ENCRYPTION_KEY`.
    """
    normalized = value.strip().lower()
    secret = settings.BLIND_INDEX_KEY.strip()
    if not secret:
        if settings.ENV == "production":
            raise RuntimeError("BLIND_INDEX_KEY bắt buộc phải cấu hình trong môi trường production.")
        secret = f"dev-blind-index:{settings.SECRET_KEY}"
    return hmac.new(
        secret.encode("utf-8"),
        normalized.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()

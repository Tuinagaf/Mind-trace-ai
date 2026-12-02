from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import secrets
from typing import Any, Optional, Union
import bcrypt
from jose import jwt

from app.core.config import settings


def verify_password(plain_password: str, hashed_password: str) -> bool:
    try:
        return bcrypt.checkpw(
            plain_password.encode("utf-8"),
            hashed_password.encode("utf-8"),
        )
    except Exception:
        return False


def get_password_hash(password: str) -> str:
    salt = bcrypt.gensalt()
    hashed = bcrypt.hashpw(password.encode("utf-8"), salt)
    return hashed.decode("utf-8")


def create_access_token(
    subject: Union[str, Any],
    role: str = "USER",
    expires_delta: Optional[timedelta] = None,
    now: Optional[datetime] = None,
    session_family_id: Optional[str] = None,
) -> str:
    current_time = now or datetime.now(timezone.utc)
    if expires_delta:
        expire = current_time + expires_delta
    else:
        expire = current_time + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)

    to_encode = {
        "exp": expire,
        "sub": str(subject),
        "role": role,
        "iat": current_time,
    }
    if session_family_id:
        to_encode["sid"] = str(session_family_id)
    encoded_jwt = jwt.encode(
        to_encode,
        settings.SECRET_KEY,
        algorithm=settings.ALGORITHM,
    )
    return encoded_jwt


def decode_access_token(token: str) -> Optional[dict]:
    try:
        payload = jwt.decode(
            token,
            settings.SECRET_KEY,
            algorithms=[settings.ALGORITHM],
        )
        return payload
    except Exception:
        return None


def generate_refresh_token() -> str:
    """Sinh chuỗi refresh token ngẫu nhiên đủ entropy."""
    return f"rt_{secrets.token_urlsafe(36)}"


def hash_refresh_token(raw_token: str) -> str:
    """Băm SHA-256 hex (64 ký tự) để lưu trong refresh_tokens."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def generate_csrf_token() -> str:
    """Sinh chuỗi CSRF token ngẫu nhiên cho double-submit cookie."""
    return secrets.token_urlsafe(32)


def constant_time_equals(a: str, b: str) -> bool:
    """So sánh chuỗi an toàn theo thời gian hằng số."""
    return hmac.compare_digest(a.encode("utf-8"), b.encode("utf-8"))

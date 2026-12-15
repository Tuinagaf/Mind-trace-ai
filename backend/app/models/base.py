import uuid
from datetime import datetime, timezone
from typing import Optional

from app.core.database import Base


def generate_uuid() -> str:
    return str(uuid.uuid4())


def utc_now() -> datetime:
    """Trả về thời gian UTC timezone-aware."""
    return datetime.now(timezone.utc)


def to_utc(dt: Optional[datetime]) -> Optional[datetime]:
    """Chuẩn hóa datetime về UTC timezone-aware (an toàn cho cả SQLite naive & Postgres aware)."""
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def utc_iso(dt: Optional[datetime]) -> Optional[str]:
    """Chuyển datetime sang chuỗi ISO-8601 UTC."""
    normalized = to_utc(dt)
    return normalized.isoformat() if normalized is not None else None


__all__ = ["Base", "generate_uuid", "utc_now", "to_utc", "utc_iso"]

import uuid
from datetime import datetime, timezone

from app.core.database import Base


def generate_uuid() -> str:
    return str(uuid.uuid4())


def utc_now() -> datetime:
    """Trả về thời gian UTC timezone-aware."""
    return datetime.now(timezone.utc)


__all__ = ["Base", "generate_uuid", "utc_now"]

import uuid
from typing import Optional
from fastapi import APIRouter, Depends, Header
from sqlalchemy.orm import Session

from app.core.csrf import verify_web_csrf
from app.core.deps import get_db, get_current_user
from app.core.exceptions import AppException, ErrorCode
from app.models.models import User
from app.schemas.schemas import EmotionCheckinCreate, EmotionCheckinOut
from app.services.dashboard_service import DashboardService

router = APIRouter(prefix="/dashboard", tags=["Dashboard Analytics"])


def _validate_idempotency_key(raw_key: Optional[str]) -> str:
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


@router.get("/overview")
def get_overview(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    x_timezone: Optional[str] = Header(default=None, alias="X-Timezone"),
):
    return DashboardService.get_overview(db, current_user.id, x_timezone=x_timezone)


@router.post("/checkin", response_model=EmotionCheckinOut)
def record_checkin(
    checkin_in: EmotionCheckinCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    x_timezone: Optional[str] = Header(default=None, alias="X-Timezone"),
    idempotency_key: Optional[str] = Header(default=None, alias="Idempotency-Key"),
    _csrf: None = Depends(verify_web_csrf),
):
    validated_key = _validate_idempotency_key(idempotency_key)
    return DashboardService.record_checkin(
        db,
        current_user.id,
        checkin_in,
        x_timezone=x_timezone,
        idempotency_key=validated_key,
    )

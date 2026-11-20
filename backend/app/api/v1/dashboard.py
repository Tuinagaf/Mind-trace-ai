from typing import Optional
from fastapi import APIRouter, Depends, Header
from sqlalchemy.orm import Session

from app.core.deps import get_db, get_current_user
from app.models.models import User
from app.schemas.schemas import EmotionCheckinCreate, EmotionCheckinOut
from app.services.dashboard_service import DashboardService

router = APIRouter(prefix="/dashboard", tags=["Dashboard Analytics"])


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
):
    return DashboardService.record_checkin(db, current_user.id, checkin_in, x_timezone=x_timezone)

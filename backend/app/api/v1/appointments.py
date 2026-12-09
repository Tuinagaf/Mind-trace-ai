"""User-facing expert directory (/experts) and slot-based appointment endpoints (/appointments)."""

from typing import List, Optional

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.csrf import verify_web_csrf
from app.core.deps import get_current_user, get_db
from app.core.responses import ok
from app.models.user import User
from app.services.expert_slot_service import ExpertSlotService

experts_router = APIRouter(prefix="/experts", tags=["Expert Directory"])
appointments_router = APIRouter(prefix="/appointments", tags=["Appointments"])


@experts_router.get("")
def list_verified_experts(
    topic: Optional[str] = Query(None),
    format: Optional[str] = Query(None),
    sort: str = Query("fit"),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
):
    """Danh sách chuyên gia đã duyệt kèm slot trống 14 ngày tới; sắp theo chuyên môn khớp rồi giá."""
    return ok(
        ExpertSlotService.list_experts(
            db,
            topic=topic,
            fmt=format,
            sort=sort,
            limit=limit,
            offset=offset,
        )
    )


@experts_router.get("/{professional_id}")
def get_verified_expert_detail(
    professional_id: str,
    db: Session = Depends(get_db),
):
    """Hồ sơ chi tiết chuyên gia đã xác minh kiểu LinkedIn kèm danh sách khung giờ trống."""
    return ok(ExpertSlotService.get_expert_detail(db, professional_id))


class BookSlotsRequest(BaseModel):
    slot_ids: List[str] = Field(..., min_length=1)
    format: str = Field(...)
    reason_topic: Optional[str] = Field(None, max_length=500)


@appointments_router.post("", status_code=status.HTTP_201_CREATED)
def book_appointment_slots(
    payload: BookSlotsRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    return ok(
        ExpertSlotService.book_slots(
            db,
            user_id=current_user.id,
            slot_ids=payload.slot_ids,
            fmt=payload.format,
            reason_topic=payload.reason_topic,
        )
    )


@appointments_router.get("")
def list_my_appointments(
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return ok(
        ExpertSlotService.list_user_appointments(
            db,
            user_id=current_user.id,
            limit=limit,
            offset=offset,
        )
    )


@appointments_router.post("/{appointment_id}/cancel")
def cancel_my_appointment(
    appointment_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    return ok(ExpertSlotService.cancel_appointment_by_user(db, current_user.id, appointment_id))


class ConfirmShareRequest(BaseModel):
    agreed: bool


@appointments_router.post("/{appointment_id}/confirm-share")
def confirm_appointment_share(
    appointment_id: str,
    payload: ConfirmShareRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    return ok(ExpertSlotService.confirm_share(db, current_user.id, appointment_id, payload.agreed))


class AppointmentMessageRequest(BaseModel):
    content: str


@appointments_router.post("/{appointment_id}/messages", status_code=status.HTTP_201_CREATED)
def send_appointment_message(
    appointment_id: str,
    payload: AppointmentMessageRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    return ok(ExpertSlotService.send_message(db, appointment_id, current_user, payload.content))


@appointments_router.get("/{appointment_id}/messages")
def list_appointment_messages(
    appointment_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return ok(ExpertSlotService.list_messages(db, appointment_id, current_user))


@appointments_router.get("/{appointment_id}/summary")
def get_my_appointment_summary(
    appointment_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Trả tóm tắt buổi tư vấn được phép chia sẻ (không bao giờ trả private_notes)."""
    return ok(ExpertSlotService.get_user_appointment_summary(db, current_user.id, appointment_id))

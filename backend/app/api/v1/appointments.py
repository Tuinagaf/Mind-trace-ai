"""User-facing expert directory (/experts) and slot-based appointment endpoints (/appointments)."""

from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, Form, Header, Query, Response, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.csrf import verify_web_csrf
from app.core.deps import get_current_user, get_db
from app.core.responses import ok
from app.models.user import User
from app.services.chat_media_service import MAX_CHAT_VIDEO_BYTES
from app.services.escrow_service import EscrowService
from app.services.expert_review_service import ExpertReviewService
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
    """Hồ sơ chi tiết chuyên gia đã xác minh kiểu LinkedIn kèm danh sách khung giờ trống và đánh giá xác thực."""
    return ok(ExpertSlotService.get_expert_detail(db, professional_id))


@experts_router.get("/{professional_id}/reviews")
def list_verified_expert_reviews(
    professional_id: str,
    limit: int = Query(20, ge=1, le=50),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
):
    """Danh sách đánh giá đã xác thực (chỉ từ khách hàng hoàn tất buổi tham vấn, lọc chống spam)."""
    return ok(
        ExpertReviewService.list_expert_reviews(
            db,
            professional_id,
            limit=limit,
            offset=offset,
        )
    )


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
    content: str = ""
    message_type: str = "text"
    attachment: Optional[Dict[str, Any]] = None


@appointments_router.post("/{appointment_id}/messages", status_code=status.HTTP_201_CREATED)
def send_appointment_message(
    appointment_id: str,
    payload: AppointmentMessageRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    return ok(
        ExpertSlotService.send_message(
            db,
            appointment_id,
            current_user,
            payload.content,
            message_type=payload.message_type,
            attachment=payload.attachment,
        )
    )


@appointments_router.post("/{appointment_id}/messages/media", status_code=status.HTTP_201_CREATED)
async def send_appointment_message_media(
    appointment_id: str,
    file: UploadFile = File(...),
    caption: str = Form(""),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    raw = await file.read(MAX_CHAT_VIDEO_BYTES + 1)
    return ok(
        ExpertSlotService.send_media_message(
            db,
            appointment_id,
            current_user,
            data=raw,
            filename=file.filename or "",
            caption=caption,
        )
    )


@appointments_router.get("/{appointment_id}/messages/{message_id}/media")
def get_appointment_message_media(
    appointment_id: str,
    message_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    content, mime = ExpertSlotService.get_message_media(db, appointment_id, message_id, current_user)
    return Response(content=content, media_type=mime)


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


class AppointmentReviewRequest(BaseModel):
    rating: int = Field(..., ge=1, le=5)
    comment: Optional[str] = Field(None, max_length=1000)
    is_anonymous: bool = False


@appointments_router.post("/{appointment_id}/review", status_code=status.HTTP_201_CREATED)
def submit_appointment_review(
    appointment_id: str,
    payload: AppointmentReviewRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Gửi đánh giá cho buổi tham vấn đã hoàn tất (có 6 lớp chống bom review & chống tự spam 5 sao)."""
    return ok(
        ExpertReviewService.submit_review(
            db,
            current_user,
            appointment_id,
            rating=payload.rating,
            comment=payload.comment,
            is_anonymous=payload.is_anonymous,
        )
    )


# ---------------------------------------------------------------------------
# PR 1: Billing / Overdue Guard / Escrow Checkout / 2-Way Check-In / Disputes
# ---------------------------------------------------------------------------
@appointments_router.get("/billing/status")
def get_my_billing_status(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Kiểm tra dư nợ quá giờ (UNPAID_OVERTIME) chặn đặt lịch & lịch sử giao dịch Escrow của người dùng."""
    return ok(EscrowService.get_user_billing_status(db, current_user.id))


@appointments_router.get("/sessions-overview")
def get_my_sessions_overview(
    scope: str = Query(default="auto", max_length=24),
    limit: int = Query(default=50, ge=1, le=100),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Tổng quan & chi tiết toàn bộ phiên tham vấn cho Người dùng hoặc Chuyên gia (thời lượng, hình thức, Escrow, tóm tắt)."""
    from app.services.session_timer_service import SessionTimerService

    return ok(
        SessionTimerService.get_sessions_overview(
            db, current_user, scope=scope, limit=limit
        )
    )


class UpdateLocationRequest(BaseModel):
    location_text: str = Field(..., min_length=2, max_length=255)


@appointments_router.patch("/{appointment_id}/location")
def update_appointment_location(
    appointment_id: str,
    payload: UpdateLocationRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Chuyên gia cập nhật địa điểm gặp mặt (Offline) hoặc liên kết phòng (Online) cho lịch hẹn."""
    from app.models.professional import Appointment, Professional
    from app.core.exceptions import AppException, ErrorCode

    pro = db.query(Professional).filter(Professional.user_id == current_user.id).first()
    if not pro or not bool(pro.is_verified):
        raise AppException(status_code=403, code=ErrorCode.AUTH_FORBIDDEN, message="Chỉ chuyên gia đã xác minh mới được cập nhật địa điểm lịch hẹn.")
    apt = db.query(Appointment).filter(Appointment.id == appointment_id, Appointment.professional_id == pro.id).first()
    if not apt:
        raise AppException(status_code=404, code=ErrorCode.RESOURCE_NOT_FOUND, message="Không tìm thấy lịch hẹn.")
    if apt.status in ("completed", "cancelled", "declined"):
        raise AppException(status_code=409, code=ErrorCode.IDEMPOTENCY_CONFLICT, message="Không thể đổi địa điểm của lịch đã đóng.")
    apt.location_text = payload.location_text.strip()[:255]
    db.commit()
    db.refresh(apt)
    return ok({"appointment_id": apt.id, "location_text": apt.location_text})


class PayEscrowRequest(BaseModel):
    payment_method: str = Field(default="DEMO_WALLET", max_length=32)


@appointments_router.post("/{appointment_id}/pay")
def pay_appointment_escrow(
    appointment_id: str,
    payload: PayEscrowRequest = PayEscrowRequest(),
    idempotency_key: Optional[str] = Header(default=None, alias="Idempotency-Key"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Thanh toán tạm giữ tiền (HELD_IN_ESCROW) — idempotent chống bấm đúp."""
    return ok(
        EscrowService.pay_appointment_escrow(
            db,
            current_user,
            appointment_id,
            payment_method=payload.payment_method,
            idempotency_key=idempotency_key,
        )
    )


@appointments_router.get("/{appointment_id}/escrow")
def get_appointment_escrow(
    appointment_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Chi tiết trạng thái thanh toán/Escrow, cửa sổ check-in 2 phía và tranh chấp của lịch hẹn."""
    return ok(EscrowService.get_appointment_escrow_detail(db, current_user, appointment_id))


@appointments_router.post("/{appointment_id}/check-in")
def check_in_appointment(
    appointment_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Xác nhận 'Tôi đã tham gia' (User & Chuyên gia). Đủ cả 2 bên -> tự động giải ngân HELD_IN_ESCROW."""
    return ok(EscrowService.check_in_appointment(db, current_user, appointment_id))


class OpenDisputeRequest(BaseModel):
    dispute_type: str = Field(default="CHECKIN_NO_SHOW", max_length=32)
    reason: str = Field(..., min_length=10, max_length=1000)
    evidence_urls: Optional[List[str]] = None
    overtime_invoice_id: Optional[str] = None


@appointments_router.post("/{appointment_id}/disputes", status_code=status.HTTP_201_CREATED)
def open_appointment_dispute(
    appointment_id: str,
    payload: OpenDisputeRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Mở khiếu nại Check-in/No-show/Escrow để Admin (ops_admin) phân xử (tự đóng băng khoản đang HELD)."""
    return ok(
        EscrowService.open_dispute(
            db,
            current_user,
            appointment_id,
            dispute_type=payload.dispute_type,
            reason=payload.reason,
            evidence_urls=payload.evidence_urls,
            overtime_invoice_id=payload.overtime_invoice_id,
        )
    )


@appointments_router.post("/overtime/{invoice_id}/pay")
def pay_my_overtime_invoice(
    invoice_id: str,
    payload: PayEscrowRequest = PayEscrowRequest(),
    idempotency_key: Optional[str] = Header(default=None, alias="Idempotency-Key"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Tất toán hóa đơn phí quá giờ (UNPAID_OVERTIME) để mở khóa đặt lịch mới."""
    return ok(
        EscrowService.pay_overtime_invoice(
            db,
            current_user,
            invoice_id,
            payment_method=payload.payment_method,
            idempotency_key=idempotency_key,
        )
    )


# ---------------------------------------------------------------------------
# PR 2: Session Timer, 2-Way Start, Heartbeat Checkpoint & Overtime Billing
# ---------------------------------------------------------------------------
@appointments_router.get("/{appointment_id}/session")
def get_appointment_session_timer(
    appointment_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Lấy trạng thái đồng hồ đếm ngược / quá giờ chuẩn UTC và ước tính phí phát sinh."""
    from app.services.session_timer_service import SessionTimerService

    return ok(SessionTimerService.get_session_state(db, current_user, appointment_id))


@appointments_router.post("/{appointment_id}/session/start")
def start_appointment_session(
    appointment_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Xác nhận 'Bắt đầu lịch tham vấn' (2 phía). Đồng hồ chỉ chạy & giải ngân khi CẢ HAI đã xác nhận."""
    from app.services.session_timer_service import SessionTimerService

    return ok(SessionTimerService.start_session(db, current_user, appointment_id))


@appointments_router.post("/{appointment_id}/session/heartbeat")
def heartbeat_appointment_session(
    appointment_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Checkpoint overtime_seconds định kỳ (~20s) lên server để không mất dữ liệu khi rớt mạng."""
    from app.services.session_timer_service import SessionTimerService

    return ok(SessionTimerService.record_heartbeat(db, current_user, appointment_id))


@appointments_router.post("/{appointment_id}/session/end")
def end_appointment_session(
    appointment_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Kết thúc phiên tham vấn (idempotent), chốt thời gian dư & chuẩn bị quyết định phí quá giờ."""
    from app.services.session_timer_service import SessionTimerService

    return ok(SessionTimerService.end_session(db, current_user, appointment_id))


class OvertimeDecisionRequest(BaseModel):
    action: str = Field(..., max_length=16)  # CHARGE | WAIVE
    final_amount_vnd: Optional[int] = Field(default=None, ge=0)


@appointments_router.post("/{appointment_id}/overtime/decide")
def decide_appointment_overtime(
    appointment_id: str,
    payload: OvertimeDecisionRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Chuyên gia chốt CHARGE (tính thêm tiền <= gợi ý) hoặc WAIVE (không tính phí quá giờ)."""
    from app.services.session_timer_service import SessionTimerService

    return ok(
        SessionTimerService.decide_overtime(
            db,
            current_user,
            appointment_id,
            action=payload.action,
            final_amount_vnd=payload.final_amount_vnd,
        )
    )

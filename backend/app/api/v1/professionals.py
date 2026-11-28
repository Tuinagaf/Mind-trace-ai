import json
from datetime import datetime, timezone
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import and_, or_
from sqlalchemy.orm import Session, joinedload

from app.core.cursor import decode_cursor, encode_cursor
from app.core.csrf import verify_web_csrf
from app.core.deps import get_current_user, get_db, require_expert_access, require_role
from app.core.encryption import decrypt_field
from app.core.exceptions import AppException, ErrorCode
from app.core.responses import ok
from app.models.privacy import ExpertConsent
from app.models.professional import Appointment, Professional, ProfessionalVerification
from app.models.user import User
from app.schemas.schemas import AppointmentCreate, AppointmentOut
from app.services.expert_slot_service import ExpertSlotService, _serialize_appointment_for_pro

router = APIRouter(prefix="/professionals", tags=["Professional Directory & Consultation"])


def _get_pro_name(pro: Professional | None) -> str:
    if pro and pro.user and pro.user.identity_vault and pro.user.identity_vault.full_name_encrypted:
        return decrypt_field(pro.user.identity_vault.full_name_encrypted) or "Chuyên gia"
    return "Chuyên gia"


@router.get("")
def list_professionals(db: Session = Depends(get_db)):
    pros = (
        db.query(Professional)
        .options(
            joinedload(Professional.user).joinedload(User.profile),
            joinedload(Professional.user).joinedload(User.identity_vault),
        )
        .all()
    )
    out = []
    for p in pros:
        specs = json.loads(p.specializations_json) if p.specializations_json else []
        slots = json.loads(p.available_slots_json) if p.available_slots_json else []
        full_name = _get_pro_name(p)
        avatar_url = p.user.profile.avatar_url if p.user and p.user.profile else ""
        out.append({
            "id": p.id,
            "full_name": full_name,
            "avatar_url": avatar_url,
            "title": p.title,
            "bio": p.bio,
            "hourly_rate": p.hourly_rate,
            "specializations": specs,
            "experience_years": p.experience_years,
            "rating": p.rating,
            "reviews_count": p.reviews_count,
            "is_verified": p.is_verified,
            "is_demonstration_data": p.is_demonstration_data,
            "available_slots": slots,
        })
    return out


@router.post("/appointments", response_model=AppointmentOut, status_code=status.HTTP_201_CREATED)
def book_appointment(
    apt_in: AppointmentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    pro = (
        db.query(Professional)
        .options(joinedload(Professional.user).joinedload(User.identity_vault))
        .filter(Professional.id == apt_in.professional_id)
        .first()
    )
    if not pro:
        raise HTTPException(status_code=404, detail="Không tìm thấy chuyên gia tương ứng.")

    apt = Appointment(
        user_id=current_user.id,
        professional_id=pro.id,
        scheduled_time=apt_in.scheduled_time,
        format=apt_in.format,
        status="confirmed",
        notes=apt_in.notes,
    )
    db.add(apt)
    db.commit()
    db.refresh(apt)

    pro_name = _get_pro_name(pro)

    return AppointmentOut(
        id=apt.id,
        professional_id=pro.id,
        professional_name=pro_name,
        scheduled_time=apt.scheduled_time,
        format=apt.format,
        status=apt.status,
        notes=apt.notes,
        created_at=apt.created_at,
    )


@router.get("/user/appointments")
def get_user_appointments(
    cursor: Optional[str] = Query(None),
    limit: int = Query(20, ge=1, le=50),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    parsed_cursor = decode_cursor(cursor) if cursor else None
    q = (
        db.query(Appointment)
        .options(joinedload(Appointment.professional).joinedload(Professional.user).joinedload(User.identity_vault))
        .filter(Appointment.user_id == current_user.id)
    )
    if parsed_cursor is not None:
        cursor_t, cursor_i = parsed_cursor
        cursor_t_cmp = cursor_t.replace(tzinfo=None) if cursor_t.tzinfo else cursor_t
        q = q.filter(
            or_(
                Appointment.created_at < cursor_t_cmp,
                and_(Appointment.created_at == cursor_t_cmp, Appointment.id < cursor_i),
            )
        )
    rows = q.order_by(Appointment.created_at.desc(), Appointment.id.desc()).limit(limit + 1).all()
    has_more = len(rows) > limit
    apts = rows[:limit]
    next_cursor = encode_cursor(apts[-1].created_at, apts[-1].id) if has_more and apts else None

    out = []
    for a in apts:
        pro_name = _get_pro_name(a.professional)
        out.append(
            AppointmentOut(
                id=a.id,
                professional_id=a.professional_id,
                professional_name=pro_name,
                scheduled_time=a.scheduled_time,
                format=a.format,
                status=a.status,
                notes=a.notes,
                created_at=a.created_at,
            )
        )
    return ok(out, meta={"next_cursor": next_cursor})


@router.post("/appointments/{appointment_id}/cancel")
def cancel_user_appointment(
    appointment_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Hủy lịch hẹn thuộc về người dùng hiện tại."""
    apt = (
        db.query(Appointment)
        .filter(
            Appointment.id == appointment_id,
            Appointment.user_id == current_user.id,
        )
        .first()
    )
    if not apt:
        raise HTTPException(status_code=404, detail="Không tìm thấy lịch hẹn")
    if apt.status in ("completed", "cancelled"):
        raise HTTPException(status_code=409, detail="Lịch hẹn không thể hủy ở trạng thái hiện tại")
    apt.status = "cancelled"
    db.commit()
    db.refresh(apt)
    return ok({"id": apt.id, "status": apt.status})


@router.get("/me/clients/{user_id}/summary")
def get_client_summary_for_professional(
    user_id: str,
    _pro_user=Depends(require_expert_access),
):
    return ok({"user_id": user_id, "summary": {}})


def _get_current_professional(db: Session, pro_user: User) -> Professional:
    pro = (
        db.query(Professional)
        .options(joinedload(Professional.user).joinedload(User.identity_vault))
        .filter(Professional.user_id == pro_user.id)
        .first()
    )
    if not pro:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy hồ sơ chuyên gia")
    return pro


def _require_verified_professional(pro: Professional) -> Professional:
    if not pro.is_verified:
        raise AppException(
            status_code=status.HTTP_403_FORBIDDEN,
            code=ErrorCode.AUTH_FORBIDDEN,
            message="Hồ sơ chuyên gia chưa được phê duyệt.",
        )
    return pro


@router.get("/me/profile")
def get_my_professional_profile(
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
):
    pro = _get_current_professional(db, pro_user)
    return ok({
        "id": pro.id,
        "full_name": _get_pro_name(pro),
        "title": pro.title,
        "bio": pro.bio,
        "hourly_rate": pro.hourly_rate,
        "specializations": json.loads(pro.specializations_json) if pro.specializations_json else [],
        "available_slots": json.loads(pro.available_slots_json) if pro.available_slots_json else [],
        "is_verified": pro.is_verified,
    })


class AppointmentStatusUpdate(BaseModel):
    status: str


@router.patch("/me/appointments/{appointment_id}")
def update_my_professional_appointment_status(
    appointment_id: str,
    payload: AppointmentStatusUpdate,
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
):
    if payload.status not in ("confirmed", "cancelled"):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Trạng thái không hợp lệ")
    pro = _require_verified_professional(_get_current_professional(db, pro_user))
    apt = (
        db.query(Appointment)
        .filter(Appointment.id == appointment_id, Appointment.professional_id == pro.id)
        .first()
    )
    if not apt:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy lịch hẹn")
    apt.status = payload.status
    db.commit()
    db.refresh(apt)
    return ok({
        "id": apt.id,
        "user_id": apt.user_id,
        "scheduled_time": apt.scheduled_time,
        "format": apt.format,
        "status": apt.status,
        "notes": apt.notes,
        "created_at": apt.created_at.isoformat() if apt.created_at else None,
    })


@router.get("/me/appointments")
def get_my_professional_appointments(
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
):
    pro = _require_verified_professional(_get_current_professional(db, pro_user))
    apts = (
        db.query(Appointment)
        .filter(Appointment.professional_id == pro.id)
        .order_by(Appointment.created_at.desc())
        .all()
    )
    return ok([_serialize_appointment_for_pro(a) for a in apts])


class CreateSlotsRequest(BaseModel):
    starts_at: List[datetime] = Field(..., min_length=1)


@router.post("/me/slots", status_code=status.HTTP_201_CREATED)
def create_my_slots(
    payload: CreateSlotsRequest,
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    pro = _require_verified_professional(_get_current_professional(db, pro_user))
    return ok(ExpertSlotService.create_slots(db, pro, payload.starts_at))


@router.get("/me/slots")
def list_my_slots(
    from_dt: Optional[datetime] = Query(None, alias="from"),
    to_dt: Optional[datetime] = Query(None, alias="to"),
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
):
    pro = _require_verified_professional(_get_current_professional(db, pro_user))
    return ok(ExpertSlotService.list_my_slots(db, pro, from_dt=from_dt, to_dt=to_dt))


@router.delete("/me/slots/{slot_id}")
def delete_my_slot(
    slot_id: str,
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    pro = _require_verified_professional(_get_current_professional(db, pro_user))
    return ok(ExpertSlotService.delete_my_slot(db, pro, slot_id))


class AcceptAppointmentRequest(BaseModel):
    location_text: Optional[str] = None
    price_total: Optional[str] = None


@router.post("/me/appointments/{appointment_id}/accept")
def accept_my_appointment(
    appointment_id: str,
    payload: AcceptAppointmentRequest = AcceptAppointmentRequest(),
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    pro = _require_verified_professional(_get_current_professional(db, pro_user))
    return ok(
        ExpertSlotService.accept_appointment(
            db,
            pro,
            appointment_id,
            location_text=payload.location_text,
            price_total=payload.price_total,
        )
    )


class DeclineAppointmentRequest(BaseModel):
    reason: Optional[str] = None
    proposed_alt_time: Optional[datetime] = None


@router.post("/me/appointments/{appointment_id}/decline")
def decline_my_appointment(
    appointment_id: str,
    payload: DeclineAppointmentRequest = DeclineAppointmentRequest(),
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    pro = _require_verified_professional(_get_current_professional(db, pro_user))
    return ok(
        ExpertSlotService.decline_appointment(
            db,
            pro,
            appointment_id,
            reason=payload.reason,
            proposed_alt_time=payload.proposed_alt_time,
        )
    )


@router.post("/me/appointments/{appointment_id}/complete")
def complete_my_appointment(
    appointment_id: str,
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    pro = _require_verified_professional(_get_current_professional(db, pro_user))
    return ok(ExpertSlotService.complete_appointment(db, pro, appointment_id))


@router.post("/me/appointments/{appointment_id}/cancel")
def cancel_my_professional_appointment(
    appointment_id: str,
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    pro = _require_verified_professional(_get_current_professional(db, pro_user))
    return ok(ExpertSlotService.cancel_appointment_by_pro(db, pro, appointment_id))


@router.get("/me/clients")
def get_my_consented_clients(
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
):
    pro = _require_verified_professional(_get_current_professional(db, pro_user))
    consents = (
        db.query(ExpertConsent)
        .filter(
            ExpertConsent.professional_id == pro.id,
            ExpertConsent.revoked_at.is_(None),
        )
        .order_by(ExpertConsent.granted_at.desc())
        .all()
    )
    return ok([
        {
            "user_id": c.user_id,
            "scope": c.scope,
            "granted_at": c.granted_at.isoformat() if c.granted_at else None,
        }
        for c in consents
    ])


class ProfessionalRegisterRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    bio: str = Field(..., min_length=1, max_length=2000)
    hourly_rate: str = Field(..., min_length=1, max_length=100)
    specializations: List[str] = Field(..., min_length=1, max_length=10)
    license_number: str = Field(..., min_length=1, max_length=100)
    issuing_authority: str = Field(..., min_length=1, max_length=255)

    @field_validator("title", "bio", "hourly_rate", "license_number", "issuing_authority")
    @classmethod
    def _non_blank(cls, v: str) -> str:
        s = v.strip()
        if not s:
            raise ValueError("Trường không được để trống.")
        return s

    @field_validator("specializations")
    @classmethod
    def _validate_specs(cls, v: List[str]) -> List[str]:
        cleaned = []
        for item in v:
            s = item.strip()
            if not s or len(s) > 100:
                raise ValueError("Mỗi chuyên môn phải có độ dài 1–100 ký tự.")
            cleaned.append(s)
        return cleaned


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register_professional(
    payload: ProfessionalRegisterRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Đăng ký hồ sơ chuyên gia (trạng thái pending, chỉ có quyền nhận khách sau khi admin duyệt)."""
    existing = db.query(Professional).filter(Professional.user_id == current_user.id).first()
    if existing:
        raise AppException(
            status_code=status.HTTP_409_CONFLICT,
            code=ErrorCode.IDEMPOTENCY_CONFLICT,
            message="Bạn đã có hồ sơ chuyên gia.",
        )

    pro = Professional(
        user_id=current_user.id,
        title=payload.title,
        bio=payload.bio,
        hourly_rate=payload.hourly_rate,
        specializations_json=json.dumps(payload.specializations, ensure_ascii=False),
        is_verified=False,
        is_demonstration_data=False,
    )
    db.add(pro)
    db.flush()

    ver = ProfessionalVerification(
        professional_id=pro.id,
        license_number=payload.license_number,
        issuing_authority=payload.issuing_authority,
        verification_status="pending",
    )
    db.add(ver)
    db.commit()
    db.refresh(pro)

    return ok({"professional_id": pro.id, "status": "pending"})


class ExpertAppealRequest(BaseModel):
    text: str


@router.post("/me/appeal")
def submit_my_suspension_appeal(
    payload: ExpertAppealRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Chuyên gia đang suspended gửi kháng nghị trong thời hạn 7 ngày."""
    text_clean = (payload.text or "").strip()
    if not text_clean or len(text_clean) > 2000:
        raise AppException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            code=ErrorCode.VALIDATION_ERROR,
            message="Nội dung kháng nghị bắt buộc có độ dài từ 1 đến 2000 ký tự.",
        )

    pro = db.query(Professional).filter(Professional.user_id == current_user.id).first()
    if not pro:
        raise AppException(
            status_code=status.HTTP_409_CONFLICT,
            code=ErrorCode.IDEMPOTENCY_CONFLICT,
            message="Hồ sơ chuyên gia không ở trạng thái có thể kháng nghị.",
        )

    ver = (
        db.query(ProfessionalVerification)
        .filter(ProfessionalVerification.professional_id == pro.id)
        .first()
    )
    now = datetime.now(timezone.utc)
    if (
        ver is None
        or ver.verification_status != "suspended"
        or ver.appeal_status != "open"
        or ver.appeal_deadline is None
    ):
        raise AppException(
            status_code=status.HTTP_409_CONFLICT,
            code=ErrorCode.IDEMPOTENCY_CONFLICT,
            message="Hồ sơ chuyên gia không ở trạng thái có thể kháng nghị.",
        )

    dl = (
        ver.appeal_deadline.replace(tzinfo=timezone.utc)
        if ver.appeal_deadline.tzinfo is None
        else ver.appeal_deadline
    )
    if now > dl:
        raise AppException(
            status_code=status.HTTP_409_CONFLICT,
            code=ErrorCode.IDEMPOTENCY_CONFLICT,
            message="Đã quá thời hạn gửi kháng nghị.",
        )

    ver.appeal_text = text_clean
    ver.appeal_status = "open"
    db.commit()
    db.refresh(ver)
    return ok(
        {
            "professional_id": pro.id,
            "appeal_status": ver.appeal_status,
            "appeal_deadline": ver.appeal_deadline.isoformat() if ver.appeal_deadline else None,
        }
    )

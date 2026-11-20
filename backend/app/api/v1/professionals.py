import json
from typing import List
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.deps import get_db, get_current_user
from app.models.models import Professional, Appointment, User
from app.schemas.schemas import AppointmentCreate, AppointmentOut

router = APIRouter(prefix="/professionals", tags=["Professional Directory & Consultation"])


@router.get("")
def list_professionals(db: Session = Depends(get_db)):
    pros = db.query(Professional).all()
    out = []
    for p in pros:
        specs = json.loads(p.specializations_json) if p.specializations_json else []
        slots = json.loads(p.available_slots_json) if p.available_slots_json else []
        full_name = p.user.profile.full_name if p.user and p.user.profile else "Chuyên gia"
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
):
    pro = db.query(Professional).filter(Professional.id == apt_in.professional_id).first()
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

    pro_name = pro.user.profile.full_name if pro.user and pro.user.profile else "Chuyên gia"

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


@router.get("/user/appointments", response_model=List[AppointmentOut])
def get_user_appointments(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    apts = db.query(Appointment).filter(Appointment.user_id == current_user.id).order_by(Appointment.created_at.desc()).all()
    out = []
    for a in apts:
        pro_name = a.professional.user.profile.full_name if a.professional and a.professional.user and a.professional.user.profile else "Chuyên gia"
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
    return out


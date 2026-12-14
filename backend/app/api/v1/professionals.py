import json
import uuid
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import List, Optional, Tuple
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import and_, or_
from sqlalchemy.orm import Session, joinedload

from app.core.config import settings
from app.core.cursor import decode_cursor, encode_cursor
from app.core.csrf import verify_web_csrf
from app.core.deps import get_current_user, get_db, require_role
from app.core.encryption import decrypt_field, encrypt_field
from app.core.exceptions import AppException, ErrorCode
from app.core.responses import ok
from app.models.privacy import ExpertConsent
from app.models.professional import (
    Appointment,
    ExpertAppointmentNote,
    Professional,
    ProfessionalProfileChangeRequest,
    ProfessionalVerification,
)
from app.models.user import User
from app.schemas.schemas import AppointmentOut
from app.services.expert_slot_service import ExpertSlotService, _serialize_appointment_for_pro
from app.services.notification_service import notify_users_with_roles

router = APIRouter(prefix="/professionals", tags=["Professional Directory & Consultation"])


def _get_pro_name(pro: Professional | None) -> str:
    if pro and pro.user and pro.user.identity_vault and pro.user.identity_vault.full_name_encrypted:
        return decrypt_field(pro.user.identity_vault.full_name_encrypted) or "Chuyên gia"
    return "Chuyên gia"


@router.get("")
def list_professionals(db: Session = Depends(get_db)):
    pros = (
        db.query(Professional)
        .filter(Professional.is_verified.is_(True))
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
    """Hủy lịch hẹn thuộc về người dùng hiện tại (ủy quyền đầy đủ qua ExpertSlotService + EscrowService)."""
    res = ExpertSlotService.cancel_appointment_by_user(db, current_user.id, appointment_id)
    return ok({"id": res["id"], "status": res["status"], "refund_info": res.get("refund_info")})


@router.get("/me/clients/{user_id}")
def get_my_client_detail(
    user_id: str,
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
):
    """Chi tiết khách cho chuyên gia đã duyệt: yêu cầu có lịch agreed_share=true hoặc ExpertConsent còn hiệu lực."""
    pro = _require_verified_professional(_get_current_professional(db, pro_user))
    apts = (
        db.query(Appointment)
        .filter(Appointment.professional_id == pro.id, Appointment.user_id == user_id)
        .order_by(Appointment.created_at.desc())
        .all()
    )
    def _as_utc(dt: Optional[datetime]) -> Optional[datetime]:
        if dt is None:
            return None
        return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)

    latest_consent = (
        db.query(ExpertConsent)
        .filter(
            ExpertConsent.professional_id == pro.id,
            ExpertConsent.user_id == user_id,
        )
        .order_by(ExpertConsent.granted_at.desc(), ExpertConsent.id.desc())
        .first()
    )
    has_active_consent = bool(latest_consent is not None and latest_consent.revoked_at is None)
    revoked_at_utc = _as_utc(latest_consent.revoked_at) if (latest_consent and latest_consent.revoked_at) else None

    active_shared_apts = [
        a for a in apts
        if bool(a.agreed_share) and a.status not in ("cancelled", "declined")
    ]
    if revoked_at_utc is not None:
        # Nếu người dùng đã chủ động thu hồi consent, chỉ cho phép lại nếu có lịch hẹn mới xác nhận chia sẻ sau mốc thu hồi.
        has_shared_apt = any(
            (_as_utc(a.created_at) or datetime.min.replace(tzinfo=timezone.utc)) > revoked_at_utc
            for a in active_shared_apts
        )
    else:
        has_shared_apt = bool(active_shared_apts)

    if not has_shared_apt and not has_active_consent:
        if latest_consent is not None and latest_consent.revoked_at is not None:
            raise AppException(
                status_code=status.HTTP_403_FORBIDDEN,
                code=ErrorCode.AUTH_FORBIDDEN,
                message="Quyền truy cập thông tin khách hàng đã bị thu hồi.",
            )
        raise AppException(
            status_code=status.HTTP_404_NOT_FOUND,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy thông tin khách hàng.",
        )

    client_user = (
        db.query(User)
        .options(
            joinedload(User.identity_vault),
            joinedload(User.profile),
        )
        .filter(User.id == user_id)
        .first()
    )
    if not client_user:
        raise AppException(
            status_code=status.HTTP_404_NOT_FOUND,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy thông tin khách hàng.",
        )

    display_name = "Người dùng"
    if client_user.identity_vault and client_user.identity_vault.full_name_encrypted:
        display_name = decrypt_field(client_user.identity_vault.full_name_encrypted) or "Người dùng"
    avatar_url = (
        client_user.profile.avatar_url
        if client_user.profile and client_user.profile.avatar_url
        else None
    )

    apt_ids = [a.id for a in apts]
    notes_rows = (
        db.query(ExpertAppointmentNote)
        .filter(
            ExpertAppointmentNote.appointment_id.in_(apt_ids),
            ExpertAppointmentNote.professional_id == pro.id,
        )
        .all()
        if apt_ids
        else []
    )
    shareable_by_apt = {n.appointment_id: n.summary_shareable for n in notes_rows}
    private_by_apt = {
        n.appointment_id: (decrypt_field(n.private_notes) if n.private_notes else None)
        for n in notes_rows
    }
    followup_by_apt = {n.appointment_id: n.follow_up_plan for n in notes_rows}
    completed_sessions = sum(1 for a in apts if a.status == "completed")

    from app.models.companion import DailyMood, SessionInsight
    from app.models.models import ScreeningResult
    from app.models.wellness import EmotionCheckin, WellnessActivityFeedback

    screening_rows = (
        db.query(ScreeningResult)
        .filter(ScreeningResult.user_id == user_id)
        .order_by(ScreeningResult.created_at.desc())
        .limit(5)
        .all()
    )
    insight_rows = (
        db.query(SessionInsight)
        .filter(SessionInsight.user_id == user_id)
        .order_by(SessionInsight.created_at.desc())
        .limit(5)
        .all()
    )
    mood_rows = (
        db.query(DailyMood)
        .filter(DailyMood.user_id == user_id)
        .order_by(DailyMood.day.desc())
        .limit(14)
        .all()
    )
    checkin_rows = (
        db.query(EmotionCheckin)
        .filter(EmotionCheckin.user_id == user_id)
        .order_by(EmotionCheckin.created_at.desc())
        .limit(14)
        .all()
    )
    feedback_rows = (
        db.query(WellnessActivityFeedback)
        .filter(WellnessActivityFeedback.user_id == user_id)
        .all()
    )

    now_utc = datetime.now(timezone.utc)
    cutoff_7d = now_utc - timedelta(days=7)
    cutoff_7d_date = (now_utc + timedelta(hours=7)).date() - timedelta(days=6)

    # DailyMood.label nằm trên thang 1..5 (còn DailyMood.score là thang [-1.0, +1.0]).
    mood_7d = [m for m in mood_rows if m.day is not None and m.day >= cutoff_7d_date]
    avg_mood_7d = (
        round(
            sum(
                float(m.label) if m.label is not None else max(1.0, min(5.0, (float(m.score) + 1.0) * 2.0 + 1.0))
                for m in mood_7d
            )
            / len(mood_7d),
            2,
        )
        if mood_7d
        else None
    )
    checkins_7d = [
        c
        for c in checkin_rows
        if c.created_at is not None
        and (c.created_at.replace(tzinfo=timezone.utc) if c.created_at.tzinfo is None else c.created_at.astimezone(timezone.utc))
        >= cutoff_7d
    ]
    energies = [int(c.energy_level) for c in checkins_7d if c.energy_level is not None]
    stresses = [int(c.stress_level) for c in checkins_7d if c.stress_level is not None]
    completed_act = sum(1 for f in feedback_rows if f.outcome == "completed")
    skipped_act = sum(1 for f in feedback_rows if f.outcome == "skipped")
    total_act = completed_act + skipped_act

    upcoming_apts = sorted(
        [
            a
            for a in apts
            if a.status in ("requested", "accepted", "confirmed", "pending")
            and a.scheduled_at is not None
        ],
        key=lambda a: a.scheduled_at,
    )
    future_apts = [
        a
        for a in upcoming_apts
        if (
            a.scheduled_at.replace(tzinfo=timezone.utc)
            if a.scheduled_at.tzinfo is None
            else a.scheduled_at
        )
        >= now_utc
    ]
    next_apt = future_apts[0] if future_apts else (upcoming_apts[-1] if upcoming_apts else None)

    return ok(
        {
            "display_name": display_name,
            "avatar_url": avatar_url,
            "bio": client_user.profile.bio if client_user.profile else None,
            "gender": client_user.profile.gender if client_user.profile else None,
            "joined_at": client_user.created_at.isoformat() if client_user.created_at else None,
            "completed_sessions": completed_sessions,
            "total_appointments": len(apts),
            "next_appointment": (
                {
                    "id": next_apt.id,
                    "scheduled_at": next_apt.scheduled_at.isoformat() if next_apt.scheduled_at else None,
                    "scheduled_time": next_apt.scheduled_time,
                    "status": next_apt.status,
                    "format": next_apt.format,
                    "reason_topic": next_apt.notes,
                }
                if next_apt is not None
                else None
            ),
            "upcoming_appointments": [
                {
                    "id": a.id,
                    "scheduled_at": a.scheduled_at.isoformat() if a.scheduled_at else None,
                    "scheduled_time": a.scheduled_time,
                    "status": a.status,
                    "format": a.format,
                    "reason_topic": a.notes,
                }
                for a in future_apts
            ],
            "wellness_metrics": {
                "avg_mood_7d": avg_mood_7d,
                "avg_energy_7d": round(sum(energies) / len(energies), 2) if energies else None,
                "avg_stress_7d": round(sum(stresses) / len(stresses), 2) if stresses else None,
                "completed_activities": completed_act,
                "skipped_activities": skipped_act,
                "completion_rate_pct": round((completed_act / total_act) * 100, 1) if total_act else None,
            },
            "daily_moods": [
                {
                    "day": m.day.isoformat() if m.day else None,
                    "score": float(m.score),
                    "label": m.label,
                    "topics": m.topics if isinstance(m.topics, list) else [],
                }
                for m in reversed(mood_rows)
            ],
            "recent_checkins": [
                {
                    "local_day": c.local_day,
                    "slot_label": c.slot_label,
                    "mood_score": c.mood_score,
                    "energy_level": c.energy_level,
                    "stress_level": c.stress_level,
                    "mood_label": c.mood_label,
                }
                for c in reversed(checkin_rows)
            ],
            "shared_screenings": [
                {
                    "id": s.id,
                    "questionnaire_code": s.questionnaire_code,
                    "score": s.score,
                    "max_score": s.max_score,
                    "severity_level": s.severity_level,
                    "interpretation": s.interpretation,
                    "is_crisis_signal": bool(s.is_crisis_signal),
                    "created_at": s.created_at.isoformat() if s.created_at else None,
                }
                for s in screening_rows
            ],
            "shared_ai_insights": [
                {
                    "id": ins.id,
                    "score": ins.score,
                    "label": ins.label,
                    "topics": ins.topics if isinstance(ins.topics, list) else [],
                    "summary": ins.summary,
                    "created_at": ins.created_at.isoformat() if ins.created_at else None,
                }
                for ins in insight_rows
            ],
            "appointments": [
                {
                    "id": a.id,
                    "scheduled_at": a.scheduled_at.isoformat() if a.scheduled_at else None,
                    "scheduled_time": a.scheduled_time,
                    "status": a.status,
                    "format": a.format,
                    "summary_shareable": shareable_by_apt.get(a.id),
                    "private_notes": private_by_apt.get(a.id),
                    "follow_up_plan": followup_by_apt.get(a.id),
                }
                for a in apts
            ],
        }
    )


class AppointmentNotesUpsertRequest(BaseModel):
    summary_shareable: Optional[str] = None
    private_notes: Optional[str] = None
    follow_up_plan: Optional[str] = None


def _serialize_appointment_note(note: ExpertAppointmentNote) -> dict:
    return {
        "id": note.id,
        "appointment_id": note.appointment_id,
        "summary_shareable": note.summary_shareable,
        "private_notes": decrypt_field(note.private_notes) if note.private_notes else None,
        "follow_up_plan": note.follow_up_plan,
        "created_at": note.created_at.isoformat() if note.created_at else None,
        "updated_at": note.updated_at.isoformat() if note.updated_at else None,
    }


@router.post("/me/appointments/{appointment_id}/notes")
def upsert_my_appointment_notes(
    appointment_id: str,
    payload: AppointmentNotesUpsertRequest,
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Upsert ghi chú buổi hẹn (private_notes mã hóa encrypt_field, không ghi audit/thông báo)."""
    pro = _require_verified_professional(_get_current_professional(db, pro_user))
    apt = (
        db.query(Appointment)
        .filter(Appointment.id == appointment_id, Appointment.professional_id == pro.id)
        .first()
    )
    if not apt:
        raise AppException(
            status_code=status.HTTP_404_NOT_FOUND,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy lịch hẹn.",
        )

    if payload.summary_shareable is not None and len(payload.summary_shareable) > 1000:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="summary_shareable tối đa 1000 ký tự.",
        )
    if payload.private_notes is not None and len(payload.private_notes) > 2000:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="private_notes tối đa 2000 ký tự.",
        )
    if payload.follow_up_plan is not None and len(payload.follow_up_plan) > 500:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="follow_up_plan tối đa 500 ký tự.",
        )

    now = datetime.now(timezone.utc)
    note = (
        db.query(ExpertAppointmentNote)
        .filter(
            ExpertAppointmentNote.appointment_id == apt.id,
            ExpertAppointmentNote.professional_id == pro.id,
        )
        .first()
    )
    if note is None:
        note = ExpertAppointmentNote(
            appointment_id=apt.id,
            professional_id=pro.id,
            created_at=now,
            updated_at=now,
        )
        db.add(note)

    if payload.summary_shareable is not None:
        note.summary_shareable = payload.summary_shareable
    if payload.private_notes is not None:
        note.private_notes = encrypt_field(payload.private_notes) if payload.private_notes else None
    if payload.follow_up_plan is not None:
        note.follow_up_plan = payload.follow_up_plan
    note.updated_at = now

    db.commit()
    db.refresh(note)
    return ok(_serialize_appointment_note(note))


@router.get("/me/appointments/{appointment_id}/notes")
def get_my_appointment_notes(
    appointment_id: str,
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
):
    """Đọc ghi chú buổi hẹn thuộc chính chuyên gia (private_notes đã giải mã)."""
    pro = _require_verified_professional(_get_current_professional(db, pro_user))
    apt = (
        db.query(Appointment)
        .filter(Appointment.id == appointment_id, Appointment.professional_id == pro.id)
        .first()
    )
    if not apt:
        raise AppException(
            status_code=status.HTTP_404_NOT_FOUND,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy lịch hẹn.",
        )
    note = (
        db.query(ExpertAppointmentNote)
        .filter(
            ExpertAppointmentNote.appointment_id == apt.id,
            ExpertAppointmentNote.professional_id == pro.id,
        )
        .first()
    )
    if not note:
        raise AppException(
            status_code=status.HTTP_404_NOT_FOUND,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy ghi chú buổi hẹn.",
        )
    return ok(_serialize_appointment_note(note))


@router.get("/me/stats")
def get_my_professional_stats(
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
):
    """Thống kê tổng hợp chuyên sâu của chính chuyên gia (không trả danh tính khách)."""
    from app.models.professional import ExpertReview

    pro = _require_verified_professional(_get_current_professional(db, pro_user))
    apts = db.query(Appointment).filter(Appointment.professional_id == pro.id).all()

    now = datetime.now(timezone.utc)
    cutoff_30d = now - timedelta(days=30)

    first_seen_by_client: dict[str, datetime] = {}
    sessions_per_client: dict[str, int] = {}
    status_counts: dict[str, int] = {
        "requested": 0,
        "accepted": 0,
        "declined": 0,
        "completed": 0,
        "cancelled": 0,
    }
    breakdown_by_type = {"chat_free": 0, "online_paid": 0, "offline_paid": 0}

    total_revenue_vnd = 0
    month_revenue_vnd = 0
    paid_completed_count = 0
    total_minutes_completed = 0

    # Prepare 6-month trend buckets (oldest -> current month)
    month_buckets: list[tuple[int, int]] = []
    y, m = now.year, now.month
    for _ in range(6):
        month_buckets.append((y, m))
        m -= 1
        if m == 0:
            m = 12
            y -= 1
    month_buckets.reverse()
    trend_map: dict[tuple[int, int], dict[str, int]] = {
        k: {"sessions": 0, "revenue_vnd": 0} for k in month_buckets
    }

    def _apt_price_vnd(a: Appointment) -> int:
        if (getattr(a, "session_type", None) or "").upper() == "CHAT_FREE":
            return 0
        if getattr(a, "price_vnd", None) is not None and int(a.price_vnd or 0) > 0:
            return int(a.price_vnd)
        raw = str(getattr(a, "price_total", "") or "").strip()
        digits = "".join(ch for ch in raw if ch.isdigit())
        return int(digits) if digits else 0

    # Compute authoritative settled revenue from immutable EscrowTransaction ledger
    # (ESCROW_RELEASE + OVERTIME_PAYMENT), avoiding overcounting refunded/partial/unpaid appointments.
    from app.models.professional import EscrowTransaction

    ledger_rows = (
        db.query(EscrowTransaction)
        .filter(
            EscrowTransaction.professional_id == pro.id,
            EscrowTransaction.tx_type.in_(("ESCROW_RELEASE", "OVERTIME_PAYMENT")),
        )
        .all()
    )
    ledger_by_apt: dict[str, int] = {}
    for tx in ledger_rows:
        amt = int(tx.amount_vnd or 0)
        if amt <= 0:
            continue
        total_revenue_vnd += amt
        if tx.appointment_id:
            ledger_by_apt[tx.appointment_id] = ledger_by_apt.get(tx.appointment_id, 0) + amt
        tx_dt = tx.created_at
        if tx_dt is not None:
            tx_utc = tx_dt.replace(tzinfo=timezone.utc) if tx_dt.tzinfo is None else tx_dt.astimezone(timezone.utc)
        else:
            tx_utc = now
        if tx_utc.year == now.year and tx_utc.month == now.month:
            month_revenue_vnd += amt
        ym_tx = (tx_utc.year, tx_utc.month)
        if ym_tx in trend_map:
            trend_map[ym_tx]["revenue_vnd"] += amt

    for a in apts:
        status_counts[a.status] = status_counts.get(a.status, 0) + 1
        ref_dt = a.scheduled_at or a.created_at
        if ref_dt is not None:
            ref_utc = ref_dt.replace(tzinfo=timezone.utc) if ref_dt.tzinfo is None else ref_dt.astimezone(timezone.utc)
        else:
            ref_utc = now

        if a.created_at is not None:
            c_dt = a.created_at.replace(tzinfo=timezone.utc) if a.created_at.tzinfo is None else a.created_at.astimezone(timezone.utc)
            prev = first_seen_by_client.get(a.user_id)
            if prev is None or c_dt < prev:
                first_seen_by_client[a.user_id] = c_dt
        elif a.user_id not in first_seen_by_client:
            first_seen_by_client[a.user_id] = now

        if a.status in ("accepted", "confirmed", "in_progress", "completed"):
            sessions_per_client[a.user_id] = sessions_per_client.get(a.user_id, 0) + 1

        st_type = (getattr(a, "session_type", None) or "OFFLINE_PAID").upper()
        if st_type == "CHAT_FREE":
            breakdown_by_type["chat_free"] += 1
        elif (a.format or "").lower() == "offline":
            breakdown_by_type["offline_paid"] += 1
        else:
            breakdown_by_type["online_paid"] += 1

        apt_vnd = _apt_price_vnd(a)
        p_stat = getattr(a, "payment_status", None) or "NOT_REQUIRED"
        if ledger_by_apt.get(a.id, 0) > 0:
            paid_completed_count += 1
        elif a.status == "completed" and p_stat == "NOT_REQUIRED" and apt_vnd > 0:
            # Legacy pre-Escrow completed appointment (e.g. demo seed)
            total_revenue_vnd += apt_vnd
            paid_completed_count += 1
            if ref_utc.year == now.year and ref_utc.month == now.month:
                month_revenue_vnd += apt_vnd
            ym_leg = (ref_utc.year, ref_utc.month)
            if ym_leg in trend_map:
                trend_map[ym_leg]["revenue_vnd"] += apt_vnd

        if a.status == "completed":
            total_minutes_completed += int(getattr(a, "duration_minutes_total", None) or 30)

        ym = (ref_utc.year, ref_utc.month)
        if ym in trend_map and a.status in ("accepted", "confirmed", "in_progress", "completed"):
            trend_map[ym]["sessions"] += 1

    total_clients = len(first_seen_by_client)
    new_clients_30d = sum(1 for dt in first_seen_by_client.values() if dt >= cutoff_30d)
    engaged_clients = len(sessions_per_client)
    returning_clients_count = sum(1 for cnt in sessions_per_client.values() if cnt >= 2)
    returning_client_rate_pct = (
        round((returning_clients_count / engaged_clients) * 100.0, 1)
        if engaged_clients > 0
        else 0.0
    )

    completed = status_counts.get("completed", 0)
    cancelled = status_counts.get("cancelled", 0)
    pending_count = status_counts.get("requested", 0) + status_counts.get("pending", 0)
    confirmed_count = status_counts.get("accepted", 0) + status_counts.get("confirmed", 0)
    denom = completed + cancelled
    completion_rate = round(completed / denom, 4) if denom > 0 else 0.0

    published_reviews = (
        db.query(ExpertReview)
        .filter(
            ExpertReview.professional_id == pro.id,
            ExpertReview.moderation_status == "published",
        )
        .all()
    )
    reviews_count = len(published_reviews)
    avg_rating = (
        round(sum(int(r.rating or 0) for r in published_reviews) / reviews_count, 2)
        if reviews_count > 0
        else 0.0
    )

    avg_session_value_vnd = (
        int(round(total_revenue_vnd / paid_completed_count))
        if paid_completed_count > 0
        else 0
    )
    monthly_trend = [
        {
            "month_label": f"T{mm:02d}/{yy}",
            "sessions": trend_map[(yy, mm)]["sessions"],
            "revenue_vnd": trend_map[(yy, mm)]["revenue_vnd"],
        }
        for (yy, mm) in month_buckets
    ]

    return ok(
        {
            "total_clients": total_clients,
            "new_clients_30d": new_clients_30d,
            "appointments_by_status": status_counts,
            "completion_rate": completion_rate,
            "total_appointments": len(apts),
            "pending_appointments": pending_count,
            "confirmed_appointments": confirmed_count,
            "completed_appointments": completed,
            "cancelled_appointments": cancelled,
            "total_revenue_vnd": total_revenue_vnd,
            "month_revenue_vnd": month_revenue_vnd,
            "avg_session_value_vnd": avg_session_value_vnd,
            "wallet_available_vnd": int(getattr(pro, "wallet_available_vnd", 0) or 0),
            "wallet_held_vnd": int(getattr(pro, "wallet_held_vnd", 0) or 0),
            "returning_clients_count": returning_clients_count,
            "returning_client_rate_pct": returning_client_rate_pct,
            "total_hours_completed": round(total_minutes_completed / 60.0, 1),
            "avg_rating": avg_rating,
            "reviews_count": reviews_count,
            "breakdown_by_type": breakdown_by_type,
            "monthly_trend": monthly_trend,
        }
    )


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


def _serialize_pro_profile_fields(pro: Professional) -> dict:
    return {
        "title": pro.title or "",
        "bio": pro.bio or "",
        "introduction": pro.introduction or "",
        "hourly_rate": pro.hourly_rate or "",
        "specializations": json.loads(pro.specializations_json) if pro.specializations_json else [],
        "specialization_text": pro.specialization_text or "",
        "education": pro.education or "",
        "experience_years": int(pro.experience_years or 0),
        "workplace": pro.workplace or "",
        "languages": pro.languages or "",
        "approach": pro.approach or "",
        "target_clients": pro.target_clients or "",
        "degree_name": pro.degree_name or "",
        "degree_institution": pro.degree_institution or "",
        "degree_year": pro.degree_year,
        "degree_number": pro.degree_number or "",
        "degree_evidence_url": pro.degree_evidence_url or "",
    }


def _serialize_pro_bank_account(pro: Professional) -> dict:
    return {
        "bank_name": pro.bank_name,
        "bank_bin": pro.bank_bin,
        "bank_account_number": pro.bank_account_number,
        "bank_account_holder": pro.bank_account_holder,
        "bank_qr_url": pro.bank_qr_url,
    }


def _serialize_profile_change_request(req: Optional[ProfessionalProfileChangeRequest]) -> Optional[dict]:
    if not req:
        return None
    try:
        proposed = json.loads(req.proposed_data_json or "{}")
    except Exception:
        proposed = {}
    try:
        previous = json.loads(req.previous_data_json or "{}")
    except Exception:
        previous = {}
    return {
        "id": req.id,
        "professional_id": req.professional_id,
        "status": req.status,
        "proposed_data": proposed,
        "previous_data": previous,
        "admin_note": req.admin_note,
        "reviewed_at": req.reviewed_at.isoformat() if req.reviewed_at else None,
        "created_at": req.created_at.isoformat() if req.created_at else None,
        "updated_at": req.updated_at.isoformat() if req.updated_at else None,
    }


@router.get("/me/profile")
def get_my_professional_profile(
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
):
    pro = _get_current_professional(db, pro_user)
    pending_req = (
        db.query(ProfessionalProfileChangeRequest)
        .filter(
            ProfessionalProfileChangeRequest.professional_id == pro.id,
            ProfessionalProfileChangeRequest.status == "pending",
        )
        .order_by(ProfessionalProfileChangeRequest.updated_at.desc(), ProfessionalProfileChangeRequest.created_at.desc())
        .first()
    )
    latest_req = (
        db.query(ProfessionalProfileChangeRequest)
        .filter(ProfessionalProfileChangeRequest.professional_id == pro.id)
        .order_by(ProfessionalProfileChangeRequest.updated_at.desc(), ProfessionalProfileChangeRequest.created_at.desc())
        .first()
    )
    fields = _serialize_pro_profile_fields(pro)
    return ok({
        "id": pro.id,
        "full_name": _get_pro_name(pro),
        **fields,
        "available_slots": json.loads(pro.available_slots_json) if pro.available_slots_json else [],
        "is_verified": pro.is_verified,
        "bank_account": _serialize_pro_bank_account(pro),
        "pending_change_request": _serialize_profile_change_request(pending_req),
        "latest_change_request": _serialize_profile_change_request(latest_req),
    })


class AppointmentStatusUpdate(BaseModel):
    status: str


@router.patch("/me/appointments/{appointment_id}")
def update_my_professional_appointment_status(
    appointment_id: str,
    payload: AppointmentStatusUpdate,
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    if payload.status not in ("confirmed", "cancelled"):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Trạng thái không hợp lệ")
    pro = _require_verified_professional(_get_current_professional(db, pro_user))
    if payload.status == "cancelled":
        res = ExpertSlotService.cancel_appointment_by_pro(db, pro, appointment_id)
        return ok({
            "id": res["id"],
            "user_id": res["user_id"],
            "scheduled_time": res["scheduled_time"],
            "format": res["format"],
            "status": res["status"],
            "notes": res["notes"],
            "created_at": res["created_at"],
        })
    apt = (
        db.query(Appointment)
        .filter(Appointment.id == appointment_id, Appointment.professional_id == pro.id)
        .first()
    )
    if not apt:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy lịch hẹn")
    if apt.status not in ("requested", "pending"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Chỉ có thể xác nhận lịch hẹn đang chờ duyệt (requested/pending).",
        )
    if getattr(apt, "payment_status", None) == "PENDING_PAYMENT":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Lịch hẹn có phí đang chờ người dùng thanh toán Escrow, chưa thể xác nhận.",
        )
    apt.status = "confirmed"
    apt.confirmed_at = datetime.now(timezone.utc)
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
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
):
    pro = _require_verified_professional(_get_current_professional(db, pro_user))
    apts = (
        db.query(Appointment)
        .filter(Appointment.professional_id == pro.id)
        .order_by(Appointment.created_at.desc(), Appointment.id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    user_ids = list({a.user_id for a in apts})
    apt_ids = [a.id for a in apts]
    users_by_id: dict[str, str] = {}
    if user_ids:
        u_rows = (
            db.query(User)
            .options(joinedload(User.identity_vault))
            .filter(User.id.in_(user_ids))
            .all()
        )
        for u in u_rows:
            name = "Khách hàng"
            if u.identity_vault and u.identity_vault.full_name_encrypted:
                name = decrypt_field(u.identity_vault.full_name_encrypted) or "Khách hàng"
            users_by_id[u.id] = name

    notes_by_apt: dict[str, ExpertAppointmentNote] = {}
    if apt_ids:
        n_rows = (
            db.query(ExpertAppointmentNote)
            .filter(
                ExpertAppointmentNote.appointment_id.in_(apt_ids),
                ExpertAppointmentNote.professional_id == pro.id,
            )
            .all()
        )
        notes_by_apt = {n.appointment_id: n for n in n_rows}

    out = []
    for a in apts:
        item = _serialize_appointment_for_pro(a)
        note = notes_by_apt.get(a.id)
        item["client_name"] = (
            users_by_id.get(a.user_id, "Khách hàng")
            if bool(a.agreed_share)
            else "Khách hàng"
        )
        item["summary_shareable"] = note.summary_shareable if note else None
        item["private_notes"] = (
            decrypt_field(note.private_notes) if note and note.private_notes else None
        )
        item["follow_up_plan"] = note.follow_up_plan if note else None
        out.append(item)
    return ok(out)


class CreateSlotsRequest(BaseModel):
    starts_at: List[datetime] = Field(..., min_length=1)
    session_type: str = Field(default="OFFLINE_PAID", max_length=24)
    duration_minutes: int = Field(default=30, ge=15, le=60)
    price_override_vnd: Optional[int] = Field(default=None, ge=0)


class CreateRecurringSlotsRequest(BaseModel):
    weekdays: List[int] = Field(..., min_length=1, max_length=7)
    start_hour: int = Field(..., ge=0, le=23)
    end_hour: int = Field(..., ge=1, le=24)
    weeks: int = Field(2, ge=1, le=12)
    repeat_mode: str = Field(default="count_weeks", max_length=24)  # until_changed | count_weeks | date_range
    start_date: Optional[str] = Field(default=None, max_length=20)
    end_date: Optional[str] = Field(default=None, max_length=20)
    status: str = Field("open")
    tz_offset_hours: int = Field(7, ge=-12, le=14)
    session_type: str = Field(default="OFFLINE_PAID", max_length=24)
    duration_minutes: int = Field(default=30, ge=15, le=60)
    price_override_vnd: Optional[int] = Field(default=None, ge=0)


class CancelProAppointmentRequest(BaseModel):
    reason: str = Field(..., min_length=1, max_length=1000)


class UpdateSlotStatusRequest(BaseModel):
    status: Optional[str] = None
    session_type: Optional[str] = None
    price_override_vnd: Optional[int] = Field(default=None, ge=0)


@router.post("/me/slots/recurring", status_code=status.HTTP_201_CREATED)
def create_my_recurring_slots(
    payload: CreateRecurringSlotsRequest,
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Tạo lịch cố định (rảnh hoặc bận, phân loại CHAT_FREE / CALL_PAID / OFFLINE_PAID) lặp lại hàng tuần."""
    pro = _require_verified_professional(_get_current_professional(db, pro_user))
    return ok(
        ExpertSlotService.create_recurring_slots(
            db,
            pro,
            weekdays=payload.weekdays,
            start_hour=payload.start_hour,
            end_hour=payload.end_hour,
            weeks=payload.weeks,
            repeat_mode=payload.repeat_mode,
            start_date=payload.start_date,
            end_date=payload.end_date,
            slot_status=payload.status,
            tz_offset_hours=payload.tz_offset_hours,
            session_type=payload.session_type,
            duration_minutes=payload.duration_minutes,
            price_override_vnd=payload.price_override_vnd,
        )
    )


@router.patch("/me/slots/{slot_id}")
def update_my_slot_status(
    slot_id: str,
    payload: UpdateSlotStatusRequest,
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Cập nhật trạng thái ('open'/'blocked') hoặc loại lịch ('CHAT_FREE'/'CALL_PAID'/'OFFLINE_PAID') cho slot chưa đặt."""
    pro = _require_verified_professional(_get_current_professional(db, pro_user))
    return ok(
        ExpertSlotService.update_slot_status(
            db,
            pro,
            slot_id,
            slot_status=payload.status,
            session_type=payload.session_type,
            price_override_vnd=payload.price_override_vnd,
        )
    )


@router.post("/me/slots", status_code=status.HTTP_201_CREATED)
def create_my_slots(
    payload: CreateSlotsRequest,
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    pro = _require_verified_professional(_get_current_professional(db, pro_user))
    return ok(
        ExpertSlotService.create_slots(
            db,
            pro,
            payload.starts_at,
            session_type=payload.session_type,
            duration_minutes=payload.duration_minutes,
            price_override_vnd=payload.price_override_vnd,
        )
    )


@router.get("/me/wallet")
def get_my_professional_wallet(
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
):
    """Xem số dư khả dụng, tiền đang tạm giữ Escrow và lịch sử giao dịch ví của chuyên gia."""
    from app.services.escrow_service import EscrowService

    pro = _require_verified_professional(_get_current_professional(db, pro_user))
    return ok(EscrowService.get_professional_wallet(db, pro))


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
    payload: Optional[CancelProAppointmentRequest] = None,
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    pro = _require_verified_professional(_get_current_professional(db, pro_user))
    return ok(
        ExpertSlotService.cancel_appointment_by_pro(
            db,
            pro,
            appointment_id,
            reason=payload.reason if payload is not None else None,
            require_reason=payload is not None,
        )
    )


@router.get("/me/clients")
def get_my_consented_clients(
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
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
        .order_by(ExpertConsent.granted_at.desc(), ExpertConsent.id.desc())
        .all()
    )
    shared_apts = (
        db.query(Appointment)
        .filter(
            Appointment.professional_id == pro.id,
            Appointment.agreed_share.is_(True),
            Appointment.status.in_(["requested", "accepted", "completed"]),
        )
        .order_by(Appointment.created_at.desc(), Appointment.id.desc())
        .all()
    )

    merged_by_uid: dict[str, dict] = {}
    for c in consents:
        if c.user_id not in merged_by_uid:
            merged_by_uid[c.user_id] = {
                "user_id": c.user_id,
                "scope": c.scope or "summary",
                "granted_at": c.granted_at.isoformat() if c.granted_at else None,
            }
    for apt in shared_apts:
        if apt.user_id not in merged_by_uid:
            merged_by_uid[apt.user_id] = {
                "user_id": apt.user_id,
                "scope": "summary",
                "granted_at": apt.created_at.isoformat() if apt.created_at else None,
            }

    all_entries = list(merged_by_uid.values())[offset : offset + limit]
    client_uids = [e["user_id"] for e in all_entries]
    avatars_by_uid: dict[str, Optional[str]] = {}
    names_by_uid: dict[str, str] = {}
    apts_by_uid: dict[str, list] = {uid: [] for uid in client_uids}
    mood_avg_by_uid: dict[str, Optional[float]] = {}
    latest_scr_by_uid: dict[str, dict] = {}

    if client_uids:
        from app.models.companion import DailyMood
        from app.models.models import ScreeningResult

        u_rows = (
            db.query(User)
            .options(joinedload(User.profile), joinedload(User.identity_vault))
            .filter(User.id.in_(client_uids))
            .all()
        )
        for u in u_rows:
            avatars_by_uid[u.id] = u.profile.avatar_url if u.profile and u.profile.avatar_url else None
            resolved_name = ""
            if u.identity_vault and u.identity_vault.full_name_encrypted:
                resolved_name = (decrypt_field(u.identity_vault.full_name_encrypted) or "").strip()
            if not resolved_name and u.profile and getattr(u.profile, "display_name", None):
                resolved_name = str(u.profile.display_name).strip()
            names_by_uid[u.id] = resolved_name or "Khách hàng"

        all_pro_apts = (
            db.query(Appointment)
            .filter(
                Appointment.professional_id == pro.id,
                Appointment.user_id.in_(client_uids),
            )
            .order_by(Appointment.scheduled_at.asc())
            .all()
        )
        for a in all_pro_apts:
            apts_by_uid.setdefault(a.user_id, []).append(a)

        for uid in client_uids:
            m_rows = (
                db.query(DailyMood)
                .filter(DailyMood.user_id == uid)
                .order_by(DailyMood.day.desc())
                .limit(7)
                .all()
            )
            if m_rows:
                mood_avg_by_uid[uid] = round(
                    sum(
                        float(m.label)
                        if m.label is not None
                        else max(1.0, min(5.0, (float(m.score) + 1.0) * 2.0 + 1.0))
                        for m in m_rows
                    )
                    / len(m_rows),
                    2,
                )
            scr = (
                db.query(ScreeningResult)
                .filter(ScreeningResult.user_id == uid)
                .order_by(ScreeningResult.created_at.desc())
                .first()
            )
            if scr:
                latest_scr_by_uid[uid] = {
                    "code": scr.questionnaire_code,
                    "score": scr.score,
                    "severity": scr.severity_level,
                }

    now_utc = datetime.now(timezone.utc)

    def _next_apt_for(uid: str) -> Optional[dict]:
        rows = [
            a
            for a in apts_by_uid.get(uid, [])
            if a.status in ("requested", "accepted", "confirmed", "pending")
            and a.scheduled_at is not None
        ]
        future = [
            a
            for a in rows
            if (
                a.scheduled_at.replace(tzinfo=timezone.utc)
                if a.scheduled_at.tzinfo is None
                else a.scheduled_at
            )
            >= now_utc
        ]
        pick = future[0] if future else (rows[-1] if rows else None)
        if not pick:
            return None
        return {
            "id": pick.id,
            "scheduled_at": pick.scheduled_at.isoformat() if pick.scheduled_at else None,
            "scheduled_time": pick.scheduled_time,
            "status": pick.status,
            "format": pick.format,
            "reason_topic": getattr(pick, "reason_topic", None),
        }

    return ok([
        {
            "user_id": e["user_id"],
            "display_name": names_by_uid.get(e["user_id"], "Khách hàng"),
            "avatar_url": avatars_by_uid.get(e["user_id"]),
            "scope": e["scope"],
            "granted_at": e["granted_at"],
            "completed_sessions": sum(
                1 for a in apts_by_uid.get(e["user_id"], []) if a.status == "completed"
            ),
            "total_appointments": len(apts_by_uid.get(e["user_id"], [])),
            "next_appointment": _next_apt_for(e["user_id"]),
            "avg_mood_7d": mood_avg_by_uid.get(e["user_id"]),
            "latest_screening": latest_scr_by_uid.get(e["user_id"]),
        }
        for e in all_entries
    ])


MAX_EVIDENCE_BYTES = 5 * 1024 * 1024  # 5 MB


def _detect_evidence_magic(data: bytes) -> Optional[Tuple[str, str]]:
    """Kiểm magic bytes thực tế (chỉ chấp nhận pdf/jpg/png)."""
    if data.startswith(b"%PDF"):
        return ".pdf", "application/pdf"
    if data.startswith(b"\xff\xd8\xff"):
        return ".jpg", "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png", "image/png"
    return None


def _get_latest_verification(db: Session, professional_id: str) -> Optional[ProfessionalVerification]:
    return (
        db.query(ProfessionalVerification)
        .filter(ProfessionalVerification.professional_id == professional_id)
        .order_by(ProfessionalVerification.created_at.desc(), ProfessionalVerification.id.desc())
        .first()
    )


class ProfessionalRegisterRequest(BaseModel):
    title: str = Field(..., min_length=1, max_length=255)
    bio: str = Field(..., min_length=1, max_length=2000)
    hourly_rate: str = Field(..., min_length=1, max_length=100)
    specializations: List[str] = Field(..., min_length=1, max_length=10)
    license_number: str = Field(..., min_length=1, max_length=100)
    issuing_authority: str = Field(..., min_length=1, max_length=255)
    specialization_text: str = Field(..., min_length=1, max_length=255)
    education: str = Field(..., min_length=1, max_length=255)
    experience_years: int = Field(..., ge=0, le=80)
    workplace: Optional[str] = Field(None, max_length=255)
    introduction: str = Field(..., min_length=1, max_length=1000)
    degree_name: Optional[str] = Field(None, max_length=255)
    degree_institution: Optional[str] = Field(None, max_length=255)
    degree_year: Optional[int] = Field(None, ge=1950, le=2035)
    degree_number: Optional[str] = Field(None, max_length=120)
    degree_evidence_url: Optional[str] = Field(None, max_length=500)

    @field_validator(
        "title",
        "bio",
        "hourly_rate",
        "license_number",
        "issuing_authority",
        "specialization_text",
        "education",
        "introduction",
    )
    @classmethod
    def _non_blank(cls, v: str) -> str:
        s = v.strip()
        if not s:
            raise ValueError("Trường không được để trống.")
        return s

    @field_validator("workplace")
    @classmethod
    def _clean_workplace(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return None
        s = v.strip()
        return s or None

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
    """Đăng ký hồ sơ chuyên gia (trạng thái pending; cho phép đăng ký lại khi bản cũ cancelled/rejected)."""
    now = datetime.now(timezone.utc)
    existing = db.query(Professional).filter(Professional.user_id == current_user.id).first()
    if existing:
        latest_ver = _get_latest_verification(db, existing.id)
        if latest_ver is None or latest_ver.verification_status not in ("cancelled", "rejected"):
            raise AppException(
                status_code=status.HTTP_409_CONFLICT,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Bạn đã có hồ sơ chuyên gia.",
            )
        # Đăng ký lại: cập nhật hồ sơ và tạo bản ghi verification mới (giữ nguyên bản cũ cancelled/rejected)
        existing.title = payload.title
        existing.bio = payload.bio
        existing.hourly_rate = payload.hourly_rate
        existing.specializations_json = json.dumps(payload.specializations, ensure_ascii=False)
        existing.specialization_text = payload.specialization_text
        existing.education = payload.education
        existing.experience_years = payload.experience_years
        existing.workplace = payload.workplace
        existing.introduction = payload.introduction
        existing.degree_name = (payload.degree_name or "").strip() or existing.degree_name or payload.education
        existing.degree_institution = (payload.degree_institution or "").strip() or existing.degree_institution or payload.issuing_authority
        if payload.degree_year is not None:
            existing.degree_year = payload.degree_year
        if payload.degree_number is not None:
            existing.degree_number = payload.degree_number.strip() or None
        if payload.degree_evidence_url is not None:
            existing.degree_evidence_url = payload.degree_evidence_url.strip() or None
        existing.is_verified = False
        pro = existing
    else:
        pro = Professional(
            user_id=current_user.id,
            title=payload.title,
            bio=payload.bio,
            hourly_rate=payload.hourly_rate,
            specializations_json=json.dumps(payload.specializations, ensure_ascii=False),
            specialization_text=payload.specialization_text,
            education=payload.education,
            experience_years=payload.experience_years,
            workplace=payload.workplace,
            introduction=payload.introduction,
            degree_name=(payload.degree_name or "").strip() or payload.education,
            degree_institution=(payload.degree_institution or "").strip() or payload.issuing_authority,
            degree_year=payload.degree_year,
            degree_number=(payload.degree_number or "").strip() or None,
            degree_evidence_url=(payload.degree_evidence_url or "").strip() or None,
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
        submitted_at=now,
    )
    db.add(ver)
    notify_users_with_roles(
        db,
        roles=("expert_reviewer", "ops_admin"),
        template_key="expert_application_submitted",
    )
    db.commit()
    db.refresh(pro)

    return ok({"professional_id": pro.id, "status": "pending"})


@router.post("/me/evidence", status_code=status.HTTP_201_CREATED)
async def upload_my_evidence(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Tải file minh chứng (pdf/jpg/png, <= 5 MB) cho hồ sơ đang ở trạng thái pending."""
    pro = db.query(Professional).filter(Professional.user_id == current_user.id).first()
    if not pro:
        raise AppException(
            status_code=status.HTTP_404_NOT_FOUND,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy hồ sơ chuyên gia.",
        )
    latest_ver = _get_latest_verification(db, pro.id)
    if not latest_ver:
        raise AppException(
            status_code=status.HTTP_404_NOT_FOUND,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy đơn đăng ký chuyên gia.",
        )
    if latest_ver.verification_status != "pending":
        raise AppException(
            status_code=status.HTTP_409_CONFLICT,
            code=ErrorCode.IDEMPOTENCY_CONFLICT,
            message="Chỉ có thể tải minh chứng khi hồ sơ đang chờ duyệt (pending).",
        )

    data = await file.read()
    if len(data) > MAX_EVIDENCE_BYTES:
        raise AppException(
            status_code=413,
            code=ErrorCode.VALIDATION_ERROR,
            message="Tệp minh chứng vượt quá dung lượng tối đa 5 MB.",
        )
    detected = _detect_evidence_magic(data)
    if detected is None:
        raise AppException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            code=ErrorCode.VALIDATION_ERROR,
            message="Định dạng tệp không hợp lệ (chỉ chấp nhận pdf, jpg, png).",
        )

    ext, mime = detected
    evidence_dir = Path(settings.EXPERT_EVIDENCE_DIR)
    evidence_dir.mkdir(parents=True, exist_ok=True)
    safe_name = f"{uuid.uuid4().hex}{ext}"
    (evidence_dir / safe_name).write_bytes(data)

    latest_ver.evidence_path = safe_name
    latest_ver.evidence_mime = mime
    db.commit()

    return ok(
        {
            "professional_id": pro.id,
            "status": latest_ver.verification_status,
            "evidence_uploaded": True,
            "evidence_mime": mime,
        }
    )


@router.post("/me/cancel")
def cancel_my_application(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Hủy đơn đăng ký chuyên gia đang pending -> cancelled."""
    pro = db.query(Professional).filter(Professional.user_id == current_user.id).first()
    if not pro:
        raise AppException(
            status_code=status.HTTP_404_NOT_FOUND,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy hồ sơ chuyên gia.",
        )
    latest_ver = _get_latest_verification(db, pro.id)
    if not latest_ver or latest_ver.verification_status != "pending":
        raise AppException(
            status_code=status.HTTP_409_CONFLICT,
            code=ErrorCode.IDEMPOTENCY_CONFLICT,
            message="Chỉ có thể hủy đơn đăng ký đang ở trạng thái pending.",
        )

    now = datetime.now(timezone.utc)
    latest_ver.verification_status = "cancelled"
    latest_ver.cancelled_at = now
    db.commit()
    db.refresh(latest_ver)

    return ok(
        {
            "professional_id": pro.id,
            "status": latest_ver.verification_status,
            "cancelled_at": latest_ver.cancelled_at.isoformat() if latest_ver.cancelled_at else None,
        }
    )


@router.get("/me/application")
def get_my_application(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Xem trạng thái đơn đăng ký chuyên gia của chính mình (không trả evidence_path)."""
    pro = db.query(Professional).filter(Professional.user_id == current_user.id).first()
    if not pro:
        raise AppException(
            status_code=status.HTTP_404_NOT_FOUND,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy hồ sơ chuyên gia.",
        )
    latest_ver = _get_latest_verification(db, pro.id)
    if not latest_ver:
        raise AppException(
            status_code=status.HTTP_404_NOT_FOUND,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy đơn đăng ký chuyên gia.",
        )

    return ok(
        {
            "professional_id": pro.id,
            "status": latest_ver.verification_status,
            "review_reason": latest_ver.review_reason if latest_ver.verification_status == "rejected" else None,
            "submitted_at": latest_ver.submitted_at.isoformat() if latest_ver.submitted_at else None,
            "cancelled_at": latest_ver.cancelled_at.isoformat() if latest_ver.cancelled_at else None,
            "has_evidence": bool(latest_ver.evidence_path),
            "title": pro.title,
            "bio": pro.bio,
            "hourly_rate": pro.hourly_rate,
            "specializations": json.loads(pro.specializations_json) if pro.specializations_json else [],
            "specialization_text": pro.specialization_text,
            "education": pro.education,
            "experience_years": pro.experience_years,
            "workplace": pro.workplace,
            "introduction": pro.introduction,
            "degree_name": pro.degree_name,
            "degree_institution": pro.degree_institution,
            "degree_year": pro.degree_year,
            "degree_number": pro.degree_number,
            "degree_evidence_url": pro.degree_evidence_url,
        }
    )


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
        .order_by(ProfessionalVerification.created_at.desc(), ProfessionalVerification.id.desc())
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
    notify_users_with_roles(
        db,
        roles=("ops_admin",),
        template_key="expert_appeal_submitted",
    )
    db.commit()
    db.refresh(ver)
    return ok(
        {
            "professional_id": pro.id,
            "appeal_status": ver.appeal_status,
            "appeal_deadline": ver.appeal_deadline.isoformat() if ver.appeal_deadline else None,
        }
    )


class ProfessionalProfileUpdateRequest(BaseModel):
    title: Optional[str] = Field(None, min_length=2, max_length=150)
    bio: Optional[str] = Field(None, max_length=2000)
    introduction: Optional[str] = Field(None, max_length=6000)
    hourly_rate: Optional[str] = Field(None, max_length=64)
    specializations: Optional[List[str]] = None
    specialization_text: Optional[str] = Field(None, max_length=255)
    education: Optional[str] = Field(None, max_length=255)
    experience_years: Optional[int] = Field(None, ge=0, le=60)
    workplace: Optional[str] = Field(None, max_length=255)
    languages: Optional[str] = Field(None, max_length=255)
    approach: Optional[str] = Field(None, max_length=255)
    target_clients: Optional[str] = Field(None, max_length=255)
    degree_name: Optional[str] = Field(None, max_length=255)
    degree_institution: Optional[str] = Field(None, max_length=255)
    degree_year: Optional[int] = Field(None, ge=1950, le=2035)
    degree_number: Optional[str] = Field(None, max_length=120)
    degree_evidence_url: Optional[str] = Field(None, max_length=500)


class ProBankAccountUpdateRequest(BaseModel):
    bank_name: Optional[str] = Field(None, max_length=120)
    bank_bin: Optional[str] = Field(None, max_length=32)
    bank_account_number: Optional[str] = Field(None, max_length=64)
    bank_account_holder: Optional[str] = Field(None, max_length=120)
    bank_qr_url: Optional[str] = Field(None, max_length=500)


class ExpertDaysOffUpdateRequest(BaseModel):
    days_off: List[str] = Field(default_factory=list, max_length=60)
    reason: Optional[str] = Field(None, max_length=200)


class ExpertClientNoteCreateRequest(BaseModel):
    content: str = Field(..., min_length=1, max_length=2000)
    category: str = Field("general", max_length=32)


@router.put("/me/profile")
def update_my_professional_profile(
    payload: ProfessionalProfileUpdateRequest,
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Chuyên gia gửi yêu cầu chỉnh sửa hồ sơ chuyên môn (cần Quản trị viên duyệt trước khi hiển thị công khai)."""
    pro = _get_current_professional(db, pro_user)
    previous_data = _serialize_pro_profile_fields(pro)
    proposed_data = dict(previous_data)

    if payload.title is not None:
        proposed_data["title"] = payload.title.strip()
    if payload.bio is not None:
        proposed_data["bio"] = payload.bio.strip()
    if payload.introduction is not None:
        proposed_data["introduction"] = payload.introduction.strip()
    if payload.hourly_rate is not None:
        proposed_data["hourly_rate"] = payload.hourly_rate.strip()
    if payload.specializations is not None:
        proposed_data["specializations"] = [s.strip() for s in payload.specializations if s and s.strip()][:12]
    if payload.specialization_text is not None:
        proposed_data["specialization_text"] = payload.specialization_text.strip()
    if payload.education is not None:
        proposed_data["education"] = payload.education.strip()
    if payload.experience_years is not None:
        proposed_data["experience_years"] = payload.experience_years
    if payload.workplace is not None:
        proposed_data["workplace"] = payload.workplace.strip()
    if payload.languages is not None:
        proposed_data["languages"] = payload.languages.strip()
    if payload.approach is not None:
        proposed_data["approach"] = payload.approach.strip()
    if payload.target_clients is not None:
        proposed_data["target_clients"] = payload.target_clients.strip()
    if payload.degree_name is not None:
        proposed_data["degree_name"] = payload.degree_name.strip()
    if payload.degree_institution is not None:
        proposed_data["degree_institution"] = payload.degree_institution.strip()
    if payload.degree_year is not None:
        proposed_data["degree_year"] = payload.degree_year
    if payload.degree_number is not None:
        proposed_data["degree_number"] = payload.degree_number.strip()
    if payload.degree_evidence_url is not None:
        proposed_data["degree_evidence_url"] = payload.degree_evidence_url.strip()

    now = datetime.now(timezone.utc)
    existing_pending = (
        db.query(ProfessionalProfileChangeRequest)
        .filter(
            ProfessionalProfileChangeRequest.professional_id == pro.id,
            ProfessionalProfileChangeRequest.status == "pending",
        )
        .order_by(ProfessionalProfileChangeRequest.updated_at.desc(), ProfessionalProfileChangeRequest.created_at.desc())
        .first()
    )
    if existing_pending:
        existing_pending.proposed_data_json = json.dumps(proposed_data, ensure_ascii=False)
        existing_pending.previous_data_json = json.dumps(previous_data, ensure_ascii=False)
        existing_pending.updated_at = now
        change_req = existing_pending
    else:
        change_req = ProfessionalProfileChangeRequest(
            professional_id=pro.id,
            user_id=pro_user.id,
            proposed_data_json=json.dumps(proposed_data, ensure_ascii=False),
            previous_data_json=json.dumps(previous_data, ensure_ascii=False),
            status="pending",
            created_at=now,
            updated_at=now,
        )
        db.add(change_req)

    notify_users_with_roles(
        db,
        roles=("ops_admin", "expert_reviewer"),
        template_key="pro_profile_change_requested",
    )
    db.commit()
    db.refresh(change_req)

    return ok(
        {
            "id": pro.id,
            "approval_status": "pending_approval",
            "requires_admin_approval": True,
            "change_request": _serialize_profile_change_request(change_req),
            "current_profile": previous_data,
            **previous_data,
            "is_verified": bool(pro.is_verified),
        }
    )


@router.get("/me/days-off")
def list_my_days_off(
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
):
    from app.models.social_vip import ExpertDayOff

    pro = _require_verified_professional(_get_current_professional(db, pro_user))
    rows = (
        db.query(ExpertDayOff)
        .filter(ExpertDayOff.professional_id == pro.id)
        .order_by(ExpertDayOff.day_off.asc())
        .all()
    )
    return ok(
        [
            {"id": r.id, "day_off": r.day_off, "reason": r.reason}
            for r in rows
        ]
    )


@router.put("/me/days-off")
def replace_my_days_off(
    payload: ExpertDaysOffUpdateRequest,
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """B4 — Lưu danh sách ngày nghỉ cố định của chuyên gia (định dạng YYYY-MM-DD)."""
    import re
    from app.models.social_vip import ExpertDayOff

    pro = _require_verified_professional(_get_current_professional(db, pro_user))
    clean_days = sorted({d.strip() for d in payload.days_off if re.fullmatch(r"\d{4}-\d{2}-\d{2}", d.strip())})
    db.query(ExpertDayOff).filter(ExpertDayOff.professional_id == pro.id).delete()
    created = []
    for d in clean_days:
        row = ExpertDayOff(professional_id=pro.id, day_off=d, reason=(payload.reason or "").strip() or None)
        db.add(row)
        created.append(row)
    db.commit()
    return ok([{"id": r.id, "day_off": r.day_off, "reason": r.reason} for r in created])


@router.get("/me/clients/{user_id}/notes")
def list_my_client_notes(
    user_id: str,
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
):
    """B4 — Xem ghi chú độc lập đã mã hóa của chuyên gia cho từng khách hàng."""
    from app.models.social_vip import ExpertClientNote

    pro = _require_verified_professional(_get_current_professional(db, pro_user))
    rows = (
        db.query(ExpertClientNote)
        .filter(
            ExpertClientNote.professional_id == pro.id,
            ExpertClientNote.client_user_id == user_id,
        )
        .order_by(ExpertClientNote.created_at.desc())
        .all()
    )
    return ok(
        [
            {
                "id": n.id,
                "client_user_id": n.client_user_id,
                "category": n.category,
                "content": decrypt_field(n.content_encrypted) or "",
                "created_at": n.created_at.isoformat() if n.created_at else None,
            }
            for n in rows
        ]
    )


@router.post("/me/clients/{user_id}/notes", status_code=status.HTTP_201_CREATED)
def create_my_client_note(
    user_id: str,
    payload: ExpertClientNoteCreateRequest,
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """B4 — Tạo ghi chú riêng tư mã hóa Fernet cho từng khách hàng."""
    from app.core.encryption import encrypt_field
    from app.models.social_vip import ExpertClientNote

    pro = _require_verified_professional(_get_current_professional(db, pro_user))
    has_apt = (
        db.query(Appointment)
        .filter(Appointment.professional_id == pro.id, Appointment.user_id == user_id)
        .first()
    )
    if not has_apt:
        raise AppException(status_code=404, code=ErrorCode.RESOURCE_NOT_FOUND, message="Không tìm thấy khách hàng thuộc danh sách lịch hẹn của bạn.")
    note = ExpertClientNote(
        professional_id=pro.id,
        client_user_id=user_id,
        category=(payload.category or "general").strip()[:32],
        content_encrypted=encrypt_field(payload.content.strip()),
    )
    db.add(note)
    db.commit()
    db.refresh(note)
    return ok(
        {
            "id": note.id,
            "client_user_id": note.client_user_id,
            "category": note.category,
            "content": payload.content.strip(),
            "created_at": note.created_at.isoformat() if note.created_at else None,
        }
    )


@router.delete("/me/clients/notes/{note_id}")
def delete_my_client_note(
    note_id: str,
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    from app.models.social_vip import ExpertClientNote

    pro = _require_verified_professional(_get_current_professional(db, pro_user))
    note = (
        db.query(ExpertClientNote)
        .filter(ExpertClientNote.id == note_id, ExpertClientNote.professional_id == pro.id)
        .first()
    )
    if not note:
        raise AppException(status_code=404, code=ErrorCode.RESOURCE_NOT_FOUND, message="Không tìm thấy ghi chú.")
    db.delete(note)
    db.commit()
    return ok({"deleted": True})


@router.get("/me/bank-account")
def get_my_pro_bank_account(
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
):
    """Đọc thông tin tài khoản ngân hàng & mã QR nhận giải ngân của chuyên gia đã xác minh."""
    pro = _require_verified_professional(_get_current_professional(db, pro_user))
    return ok(_serialize_pro_bank_account(pro))


@router.put("/me/bank-account")
def update_my_pro_bank_account(
    payload: ProBankAccountUpdateRequest,
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Cập nhật tài khoản ngân hàng & mã QR nhận tiền của chuyên gia (không hiển thị công khai)."""
    import re
    from urllib.parse import urlparse

    pro = _require_verified_professional(_get_current_professional(db, pro_user))
    if payload.bank_name is not None:
        pro.bank_name = payload.bank_name.strip()[:120] or None
    if payload.bank_bin is not None:
        pro.bank_bin = payload.bank_bin.strip()[:32] or None
    if payload.bank_account_number is not None:
        acct = re.sub(r"\s+", "", payload.bank_account_number.strip())
        pro.bank_account_number = acct[:64] or None
    if payload.bank_account_holder is not None:
        pro.bank_account_holder = payload.bank_account_holder.strip()[:120] or None
    if payload.bank_qr_url is not None:
        raw = payload.bank_qr_url.strip()
        if not raw:
            pro.bank_qr_url = None
        elif raw.startswith("/api/v1/me/profile/avatar/") and len(raw) <= 500:
            pro.bank_qr_url = raw
        else:
            parsed = urlparse(raw)
            if parsed.scheme not in ("https", "http") or not parsed.netloc or len(raw) > 500:
                raise AppException(status_code=422, code=ErrorCode.VALIDATION_ERROR, message="Đường dẫn ảnh mã QR không hợp lệ.")
            pro.bank_qr_url = raw

    db.commit()
    db.refresh(pro)
    return ok(_serialize_pro_bank_account(pro))


@router.post("/me/bank-qr")
async def upload_my_pro_bank_qr(
    file: UploadFile = File(...),
    pro_user: User = Depends(require_role("professional")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Tải ảnh mã QR ngân hàng nhận tiền của chuyên gia (JPG/PNG/WEBP/HEIC <= 8MB)."""
    from app.api.v1.consents import MAX_AVATAR_BYTES, _detect_avatar_magic
    from app.services.image_storage import get_image_storage

    pro = _require_verified_professional(_get_current_professional(db, pro_user))
    raw = await file.read(MAX_AVATAR_BYTES + 1)
    if not raw:
        raise AppException(status_code=422, code=ErrorCode.VALIDATION_ERROR, message="Tệp ảnh mã QR trống.")
    if len(raw) > MAX_AVATAR_BYTES:
        raise AppException(status_code=413, code=ErrorCode.VALIDATION_ERROR, message="Ảnh mã QR không được vượt quá 8MB.")
    detected = _detect_avatar_magic(raw)
    if detected is None:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Chỉ hỗ trợ ảnh mã QR định dạng JPG, PNG, WEBP hoặc HEIC.",
        )
    ext, _ = detected
    storage = get_image_storage()
    stored_ref = storage.save(raw, ext=ext)
    qr_url = (
        stored_ref
        if stored_ref.startswith(("https://", "http://"))
        else f"/api/v1/me/profile/avatar/{stored_ref}"
    )
    pro.bank_qr_url = qr_url
    db.commit()
    db.refresh(pro)
    return ok({"bank_qr_url": pro.bank_qr_url})


@router.post("/me/degree-evidence", status_code=status.HTTP_201_CREATED)
async def upload_my_degree_evidence(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Tải ảnh chụp bằng cấp chuyên ngành (JPG/PNG/WEBP/HEIC <= 8MB) để Admin đối chiếu (không hiển thị công khai)."""
    from app.api.v1.consents import MAX_AVATAR_BYTES, _detect_avatar_magic
    from app.services.image_storage import get_image_storage

    raw = await file.read(MAX_AVATAR_BYTES + 1)
    if not raw:
        raise AppException(status_code=422, code=ErrorCode.VALIDATION_ERROR, message="Tệp ảnh bằng cấp trống.")
    if len(raw) > MAX_AVATAR_BYTES:
        raise AppException(status_code=413, code=ErrorCode.VALIDATION_ERROR, message="Ảnh bằng cấp không được vượt quá 8MB.")
    detected = _detect_avatar_magic(raw)
    if detected is None:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Chỉ hỗ trợ ảnh bằng cấp định dạng JPG, PNG, WEBP hoặc HEIC.",
        )
    ext, _ = detected
    storage = get_image_storage()
    stored_ref = storage.save(raw, ext=ext)
    evidence_url = (
        stored_ref
        if stored_ref.startswith(("https://", "http://"))
        else f"/api/v1/me/profile/avatar/{stored_ref}"
    )

    pro = db.query(Professional).filter(Professional.user_id == current_user.id).first()
    if pro is not None and not pro.is_verified:
        pro.degree_evidence_url = evidence_url
        db.commit()
    return ok({"degree_evidence_url": evidence_url})

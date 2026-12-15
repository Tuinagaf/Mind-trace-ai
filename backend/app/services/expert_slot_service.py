"""Service quản lý slot 30 phút, đặt lịch liên tiếp, duyệt/từ chối, chia sẻ hồ sơ và tin nhắn mã hóa trong lịch."""

from __future__ import annotations

import json
import re
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional, Tuple

from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from app.core.encryption import decrypt_field, encrypt_field
from app.core.exceptions import AppException, ErrorCode
from app.models.base import to_utc as _to_utc
from app.models.professional import (
    Appointment,
    ConsultationThread,
    ExpertAppointmentMessage,
    ExpertSlot,
    Professional,
)
from app.models.user import User
from app.services.escrow_service import EscrowService, VALID_SESSION_TYPES, build_payment_reference_code
from app.services.notification_service import create_notification_from_template

MAX_CONSECUTIVE_SLOTS = 8  # 8 * 30 phút = 4 giờ
SLOT_DURATION_MINUTES = 30
DIRECTORY_WINDOW_DAYS = 14
VALID_FORMATS = frozenset({"online", "offline"})
ACTIVE_MESSAGE_STATUSES = frozenset({"requested", "accepted", "confirmed", "in_progress"})


def parse_hourly_rate_vnd(raw_rate: Optional[str]) -> int:
    """Chuyển chuỗi giá theo giờ sang số nguyên VND (ví dụ '500k' -> 500000, '600.000 VND' -> 600000)."""
    if not raw_rate:
        return 0
    s = raw_rate.strip().lower()
    # Dạng '500k' hoặc '1.5m'
    m_k = re.search(r"(\d+(?:[.,]\d+)?)\s*k\b", s)
    if m_k:
        val = float(m_k.group(1).replace(",", "."))
        return int(round(val * 1000))
    m_m = re.search(r"(\d+(?:[.,]\d+)?)\s*(?:m|tr|triệu)\b", s)
    if m_m:
        val = float(m_m.group(1).replace(",", "."))
        return int(round(val * 1_000_000))
    digits = re.sub(r"[^\d]", "", s)
    if digits:
        return int(digits)
    return 0


def _serialize_slot(slot: ExpertSlot, pro: Optional[Professional] = None) -> dict:
    s_type = (getattr(slot, "session_type", None) or "OFFLINE_PAID").upper()
    dur = int(slot.duration_minutes or SLOT_DURATION_MINUTES)
    if s_type == "CHAT_FREE":
        price_vnd = 0
    elif getattr(slot, "price_override_vnd", None) is not None:
        price_vnd = int(slot.price_override_vnd or 0)
    elif pro is not None:
        hourly = int(getattr(pro, "hourly_rate_vnd", 0) or 0) or parse_hourly_rate_vnd(pro.hourly_rate)
        price_vnd = int(round(hourly * dur / 60))
    else:
        price_vnd = 0
    return {
        "id": slot.id,
        "professional_id": slot.professional_id,
        "starts_at": _to_utc(slot.starts_at).isoformat(),
        "duration_minutes": dur,
        "session_type": s_type,
        "price_override_vnd": getattr(slot, "price_override_vnd", None),
        "price_vnd": price_vnd,
        "status": slot.status,
        "created_at": _to_utc(slot.created_at).isoformat() if slot.created_at else None,
    }


def _release_appointment_slots(db: Session, apt: Appointment) -> None:
    """Trả toàn bộ slot gắn với lịch hẹn về trạng thái open."""
    slots = db.query(ExpertSlot).filter(ExpertSlot.appointment_id == apt.id).all()
    seen_ids = set()
    for s in slots:
        s.status = "open"
        s.appointment_id = None
        seen_ids.add(s.id)
    if apt.slot_id and apt.slot_id not in seen_ids:
        primary = db.query(ExpertSlot).filter(ExpertSlot.id == apt.slot_id).first()
        if primary is not None:
            primary.status = "open"
            primary.appointment_id = None


def _serialize_appointment_for_user(
    apt: Appointment,
    pro: Optional[Professional],
    note: Optional[object] = None,
    my_review: Optional[dict] = None,
) -> dict:
    return {
        "id": apt.id,
        "professional_id": apt.professional_id,
        "professional_title": pro.title if pro else "Chuyên gia",
        "slot_id": apt.slot_id,
        "scheduled_at": _to_utc(apt.scheduled_at).isoformat() if apt.scheduled_at else None,
        "scheduled_end_at": _to_utc(apt.scheduled_end_at).isoformat() if getattr(apt, "scheduled_end_at", None) else None,
        "duration_minutes_total": int(getattr(apt, "duration_minutes_total", None) or 30),
        "scheduled_time": apt.scheduled_time,
        "format": apt.format,
        "session_type": getattr(apt, "session_type", None) or "OFFLINE_PAID",
        "status": apt.status,
        "notes": apt.notes,
        "price_total": apt.price_total,
        "price_vnd": int(getattr(apt, "price_vnd", None) or 0),
        "payment_status": getattr(apt, "payment_status", None) or "NOT_REQUIRED",
        "payment_reference_code": getattr(apt, "payment_reference_code", None),
        "payment_expires_at": _to_utc(apt.payment_expires_at).isoformat() if getattr(apt, "payment_expires_at", None) else None,
        "user_checked_in_at": _to_utc(apt.user_checked_in_at).isoformat() if getattr(apt, "user_checked_in_at", None) else None,
        "expert_checked_in_at": _to_utc(apt.expert_checked_in_at).isoformat() if getattr(apt, "expert_checked_in_at", None) else None,
        "no_show_outcome": getattr(apt, "no_show_outcome", None),
        "escrow_settled_at": _to_utc(apt.escrow_settled_at).isoformat() if getattr(apt, "escrow_settled_at", None) else None,
        "session_started_at": _to_utc(apt.session_started_at).isoformat() if getattr(apt, "session_started_at", None) else None,
        "session_ended_at": _to_utc(apt.session_ended_at).isoformat() if getattr(apt, "session_ended_at", None) else None,
        "user_joined_session_at": _to_utc(apt.user_joined_session_at).isoformat() if getattr(apt, "user_joined_session_at", None) else None,
        "expert_joined_session_at": _to_utc(apt.expert_joined_session_at).isoformat() if getattr(apt, "expert_joined_session_at", None) else None,
        "overtime_seconds": int(getattr(apt, "overtime_seconds", None) or 0),
        "overtime_status": getattr(apt, "overtime_status", None) or "NONE",
        "location_text": apt.location_text,
        "decline_reason": apt.decline_reason,
        "cancellation_reason": getattr(apt, "cancellation_reason", None),
        "cancelled_by_role": getattr(apt, "cancelled_by_role", None),
        "cancel_reason_ai_score": getattr(apt, "cancel_reason_ai_score", None),
        "cancel_reason_ai_flag": getattr(apt, "cancel_reason_ai_flag", None),
        "cancel_reason_ai_note": getattr(apt, "cancel_reason_ai_note", None),
        "proposed_alt_time": _to_utc(apt.proposed_alt_time).isoformat() if apt.proposed_alt_time else None,
        "agreed_share": bool(apt.agreed_share),
        "confirmed_at": _to_utc(apt.confirmed_at).isoformat() if apt.confirmed_at else None,
        "summary_shareable": getattr(note, "summary_shareable", None) if note else None,
        "follow_up_plan": getattr(note, "follow_up_plan", None) if note else None,
        "can_review": apt.status == "completed",
        "my_review": my_review,
        "created_at": _to_utc(apt.created_at).isoformat() if apt.created_at else None,
    }


def _serialize_appointment_for_pro(apt: Appointment) -> dict:
    return {
        "id": apt.id,
        "user_id": apt.user_id,
        "slot_id": apt.slot_id,
        "scheduled_at": _to_utc(apt.scheduled_at).isoformat() if apt.scheduled_at else None,
        "scheduled_end_at": _to_utc(apt.scheduled_end_at).isoformat() if getattr(apt, "scheduled_end_at", None) else None,
        "duration_minutes_total": int(getattr(apt, "duration_minutes_total", None) or 30),
        "scheduled_time": apt.scheduled_time,
        "format": apt.format,
        "session_type": getattr(apt, "session_type", None) or "OFFLINE_PAID",
        "status": apt.status,
        "notes": apt.notes,
        "price_total": apt.price_total,
        "price_vnd": int(getattr(apt, "price_vnd", None) or 0),
        "payment_status": getattr(apt, "payment_status", None) or "NOT_REQUIRED",
        "payment_reference_code": getattr(apt, "payment_reference_code", None),
        "payment_expires_at": _to_utc(apt.payment_expires_at).isoformat() if getattr(apt, "payment_expires_at", None) else None,
        "user_checked_in_at": _to_utc(apt.user_checked_in_at).isoformat() if getattr(apt, "user_checked_in_at", None) else None,
        "expert_checked_in_at": _to_utc(apt.expert_checked_in_at).isoformat() if getattr(apt, "expert_checked_in_at", None) else None,
        "no_show_outcome": getattr(apt, "no_show_outcome", None),
        "escrow_settled_at": _to_utc(apt.escrow_settled_at).isoformat() if getattr(apt, "escrow_settled_at", None) else None,
        "session_started_at": _to_utc(apt.session_started_at).isoformat() if getattr(apt, "session_started_at", None) else None,
        "session_ended_at": _to_utc(apt.session_ended_at).isoformat() if getattr(apt, "session_ended_at", None) else None,
        "user_joined_session_at": _to_utc(apt.user_joined_session_at).isoformat() if getattr(apt, "user_joined_session_at", None) else None,
        "expert_joined_session_at": _to_utc(apt.expert_joined_session_at).isoformat() if getattr(apt, "expert_joined_session_at", None) else None,
        "overtime_seconds": int(getattr(apt, "overtime_seconds", None) or 0),
        "overtime_status": getattr(apt, "overtime_status", None) or "NONE",
        "location_text": apt.location_text,
        "decline_reason": apt.decline_reason,
        "cancellation_reason": getattr(apt, "cancellation_reason", None),
        "cancelled_by_role": getattr(apt, "cancelled_by_role", None),
        "cancel_reason_ai_score": getattr(apt, "cancel_reason_ai_score", None),
        "cancel_reason_ai_flag": getattr(apt, "cancel_reason_ai_flag", None),
        "cancel_reason_ai_note": getattr(apt, "cancel_reason_ai_note", None),
        "proposed_alt_time": _to_utc(apt.proposed_alt_time).isoformat() if apt.proposed_alt_time else None,
        "agreed_share": bool(apt.agreed_share),
        "confirmed_at": _to_utc(apt.confirmed_at).isoformat() if apt.confirmed_at else None,
        "created_at": _to_utc(apt.created_at).isoformat() if apt.created_at else None,
    }


class ExpertSlotService:
    # ------------------------------------------------------------------
    # Professional slot management
    # ------------------------------------------------------------------
    @staticmethod
    def create_slots(
        db: Session,
        pro: Professional,
        starts_at_list: List[datetime],
        *,
        session_type: str = "OFFLINE_PAID",
        duration_minutes: int = SLOT_DURATION_MINUTES,
        price_override_vnd: Optional[int] = None,
    ) -> List[dict]:
        s_type = (session_type or "OFFLINE_PAID").strip().upper()
        if s_type not in VALID_SESSION_TYPES:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Loại lịch hẹn chỉ chấp nhận CHAT_FREE, CALL_PAID hoặc OFFLINE_PAID.",
            )
        dur = int(duration_minutes or SLOT_DURATION_MINUTES)
        if dur not in (15, 30, 45, 60):
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Thời lượng mỗi khung giờ phải là 15, 30, 45 hoặc 60 phút.",
            )
        if not starts_at_list or len(starts_at_list) > 50:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Danh sách khung giờ phải có từ 1 đến 50 mốc.",
            )

        now = datetime.now(timezone.utc)
        normalized: List[datetime] = []
        seen: set[datetime] = set()
        allowed_minutes = (0, 15, 30, 45) if dur in (15, 45) else (0, 30)
        for raw_dt in starts_at_list:
            dt = _to_utc(raw_dt)
            if dt.minute not in allowed_minutes or dt.second != 0 or dt.microsecond != 0:
                step_label = "15 phút (00, 15, 30, 45)" if dur in (15, 45) else "30 phút (00 hoặc 30)"
                raise AppException(
                    status_code=422,
                    code=ErrorCode.VALIDATION_ERROR,
                    message=f"Mốc bắt đầu slot {dur} phút phải là bội số của {step_label}, giây 00.",
                )
            if dt <= now:
                raise AppException(
                    status_code=422,
                    code=ErrorCode.VALIDATION_ERROR,
                    message="Không thể tạo khung giờ trong quá khứ.",
                )
            if dt in seen:
                raise AppException(
                    status_code=409,
                    code=ErrorCode.IDEMPOTENCY_CONFLICT,
                    message="Danh sách có khung giờ bị trùng lặp.",
                )
            seen.add(dt)
            normalized.append(dt)

        existing_slots = (
            db.query(ExpertSlot)
            .filter(ExpertSlot.professional_id == pro.id)
            .all()
        )
        existing_times = {_to_utc(s.starts_at) for s in existing_slots}
        for dt in normalized:
            if dt in existing_times:
                raise AppException(
                    status_code=409,
                    code=ErrorCode.IDEMPOTENCY_CONFLICT,
                    message="Khung giờ đã tồn tại.",
                )

        created: List[ExpertSlot] = []
        for dt in normalized:
            slot = ExpertSlot(
                professional_id=pro.id,
                starts_at=dt,
                duration_minutes=dur,
                session_type=s_type,
                price_override_vnd=0 if s_type == "CHAT_FREE" else price_override_vnd,
                status="open",
            )
            db.add(slot)
            created.append(slot)
        db.commit()
        for s in created:
            db.refresh(s)
        return [_serialize_slot(s, pro) for s in created]

    @staticmethod
    def create_recurring_slots(
        db: Session,
        pro: Professional,
        *,
        weekdays: List[int],
        start_hour: int,
        end_hour: int,
        weeks: int = 2,
        repeat_mode: str = "count_weeks",
        start_date: Optional[str] = None,
        end_date: Optional[str] = None,
        slot_status: str = "open",
        tz_offset_hours: int = 7,
        session_type: str = "OFFLINE_PAID",
        duration_minutes: int = SLOT_DURATION_MINUTES,
        price_override_vnd: Optional[int] = None,
    ) -> List[dict]:
        """Tạo lịch cố định (rảnh/bận, CHAT_FREE/CALL_PAID/OFFLINE_PAID) theo kiểu Google Calendar:
        - until_changed: lặp lại cho đến khi chuyên gia tự thay đổi (mở trước 12 tuần)
        - count_weeks: lặp lại theo số tuần (1..12)
        - date_range: lặp lại từ start_date đến end_date (YYYY-MM-DD, tối đa 120 ngày)
        """
        from datetime import date as _date

        s_type = (session_type or "OFFLINE_PAID").strip().upper()
        if s_type not in VALID_SESSION_TYPES:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Loại lịch hẹn chỉ chấp nhận CHAT_FREE, CALL_PAID hoặc OFFLINE_PAID.",
            )
        dur = int(duration_minutes or SLOT_DURATION_MINUTES)
        if dur not in (15, 30, 45, 60):
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Thời lượng mỗi khung giờ phải là 15, 30, 45 hoặc 60 phút.",
            )
        if slot_status not in ("open", "blocked"):
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Trạng thái slot phải là 'open' hoặc 'blocked'.",
            )
        valid_days = sorted({int(d) for d in weekdays if 0 <= int(d) <= 6})
        if not valid_days:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Vui lòng chọn ít nhất một thứ trong tuần (0=Thứ 2 .. 6=Chủ nhật).",
            )
        mode = (repeat_mode or "count_weeks").strip().lower()
        if mode not in ("count_weeks", "until_changed", "date_range"):
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Chế độ lặp lại chỉ chấp nhận until_changed, count_weeks hoặc date_range.",
            )
        if not (0 <= start_hour < end_hour <= 24):
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Khoảng giờ (0..24) không hợp lệ.",
            )

        now_utc = datetime.now(timezone.utc)
        tz_delta = timedelta(hours=tz_offset_hours)
        local_today = (now_utc + tz_delta).date()

        def _parse_iso_date(raw: Optional[str], field_name: str) -> Optional[_date]:
            if not raw or not raw.strip():
                return None
            try:
                return _date.fromisoformat(raw.strip()[:10])
            except ValueError as exc:
                raise AppException(
                    status_code=422,
                    code=ErrorCode.VALIDATION_ERROR,
                    message=f"{field_name} phải có định dạng YYYY-MM-DD hợp lệ.",
                ) from exc

        range_start = _parse_iso_date(start_date, "start_date") or local_today
        if range_start < local_today:
            range_start = local_today

        if mode == "until_changed":
            total_days = 12 * 7  # 12 tuần cuốn chiếu cho tới khi chuyên gia chỉnh sửa
        elif mode == "date_range":
            range_end = _parse_iso_date(end_date, "end_date")
            if range_end is None or range_end < range_start:
                raise AppException(
                    status_code=422,
                    code=ErrorCode.VALIDATION_ERROR,
                    message="Ngày kết thúc (end_date) phải lớn hơn hoặc bằng ngày bắt đầu (start_date).",
                )
            total_days = (range_end - range_start).days + 1
            if total_days > 120:
                raise AppException(
                    status_code=422,
                    code=ErrorCode.VALIDATION_ERROR,
                    message="Khoảng lặp lại theo ngày tối đa 120 ngày mỗi lần tạo.",
                )
        else:
            if weeks < 1 or weeks > 12:
                raise AppException(
                    status_code=422,
                    code=ErrorCode.VALIDATION_ERROR,
                    message="Số tuần lặp lại phải từ 1 đến 12 tuần.",
                )
            total_days = weeks * 7

        existing_slots = (
            db.query(ExpertSlot)
            .filter(ExpertSlot.professional_id == pro.id)
            .all()
        )
        existing_times = {_to_utc(s.starts_at) for s in existing_slots}

        created: List[ExpertSlot] = []
        max_slots_cap = 500
        step_minutes = dur if dur in (15, 30, 45, 60) else 30
        for day_offset in range(total_days):
            day_date = range_start + timedelta(days=day_offset)
            if day_date.weekday() not in valid_days:
                continue
            cur_min = start_hour * 60
            end_min = end_hour * 60
            while cur_min + step_minutes <= end_min:
                hour = cur_min // 60
                minute = cur_min % 60
                cur_min += step_minutes
                local_dt = datetime(
                    day_date.year, day_date.month, day_date.day, hour, minute, 0, tzinfo=timezone.utc
                )
                utc_dt = local_dt - tz_delta
                if utc_dt <= now_utc or utc_dt in existing_times:
                    continue
                slot = ExpertSlot(
                    professional_id=pro.id,
                    starts_at=utc_dt,
                    duration_minutes=dur,
                    session_type=s_type,
                    price_override_vnd=0 if s_type == "CHAT_FREE" else price_override_vnd,
                    status=slot_status,
                )
                db.add(slot)
                existing_times.add(utc_dt)
                created.append(slot)
                if len(created) >= max_slots_cap:
                    break
            if len(created) >= max_slots_cap:
                break

        db.commit()
        for s in created:
            db.refresh(s)
        return [_serialize_slot(s, pro) for s in created]

    @staticmethod
    def update_slot_status(
        db: Session,
        pro: Professional,
        slot_id: str,
        *,
        slot_status: Optional[str] = None,
        session_type: Optional[str] = None,
        price_override_vnd: Optional[int] = None,
    ) -> dict:
        """Cập nhật trạng thái ('open'/'blocked') hoặc loại lịch ('CHAT_FREE'/'CALL_PAID'/'OFFLINE_PAID') cho slot chưa đặt."""
        if slot_status is not None and slot_status not in ("open", "blocked"):
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Trạng thái slot chỉ chấp nhận 'open' hoặc 'blocked'.",
            )
        if session_type is not None:
            s_type = session_type.strip().upper()
            if s_type not in VALID_SESSION_TYPES:
                raise AppException(
                    status_code=422,
                    code=ErrorCode.VALIDATION_ERROR,
                    message="Loại lịch hẹn chỉ chấp nhận CHAT_FREE, CALL_PAID hoặc OFFLINE_PAID.",
                )
        else:
            s_type = None
        slot = (
            db.query(ExpertSlot)
            .filter(ExpertSlot.id == slot_id, ExpertSlot.professional_id == pro.id)
            .first()
        )
        if not slot:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy khung giờ.",
            )
        if slot.status == "booked" or slot.appointment_id is not None:
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Không thể chỉnh sửa khung giờ đã có khách đặt.",
            )
        if slot_status is not None:
            slot.status = slot_status
        if s_type is not None:
            slot.session_type = s_type
            if s_type == "CHAT_FREE":
                slot.price_override_vnd = 0
        if price_override_vnd is not None and (slot.session_type != "CHAT_FREE"):
            slot.price_override_vnd = int(price_override_vnd)
        db.commit()
        db.refresh(slot)
        return _serialize_slot(slot, pro)

    @staticmethod
    def list_my_slots(
        db: Session,
        pro: Professional,
        from_dt: Optional[datetime] = None,
        to_dt: Optional[datetime] = None,
    ) -> List[dict]:
        slots = (
            db.query(ExpertSlot)
            .filter(ExpertSlot.professional_id == pro.id)
            .order_by(ExpertSlot.starts_at.asc())
            .all()
        )
        f_utc = _to_utc(from_dt) if from_dt else None
        t_utc = _to_utc(to_dt) if to_dt else None
        out = []
        for s in slots:
            s_utc = _to_utc(s.starts_at)
            if f_utc and s_utc < f_utc:
                continue
            if t_utc and s_utc > t_utc:
                continue
            out.append(_serialize_slot(s, pro))
        return out

    @staticmethod
    def delete_my_slot(db: Session, pro: Professional, slot_id: str) -> dict:
        slot = (
            db.query(ExpertSlot)
            .filter(ExpertSlot.id == slot_id, ExpertSlot.professional_id == pro.id)
            .first()
        )
        if not slot:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy khung giờ.",
            )
        if slot.status != "open":
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Chỉ có thể xóa khung giờ đang ở trạng thái open.",
            )
        db.delete(slot)
        db.commit()
        return {"id": slot_id, "deleted": True}

    # ------------------------------------------------------------------
    # Professional appointment actions
    # ------------------------------------------------------------------
    @staticmethod
    def accept_appointment(
        db: Session,
        pro: Professional,
        appointment_id: str,
        *,
        location_text: Optional[str] = None,
        price_total: Optional[str] = None,
    ) -> dict:
        apt = (
            db.query(Appointment)
            .filter(Appointment.id == appointment_id, Appointment.professional_id == pro.id)
            .first()
        )
        if not apt:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy lịch hẹn.",
            )
        # Lazy settle expired payment hold / elapsed no-show before accepting
        EscrowService.settle_appointment_no_show_if_due(db, apt)
        db.refresh(apt)
        if apt.status != "requested":
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Chỉ có thể chấp nhận lịch hẹn đang ở trạng thái requested (chưa hết hạn).",
            )
        loc_clean = (location_text or "").strip() if location_text is not None else ""
        if apt.format == "offline" and not loc_clean:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Lịch hẹn trực tiếp (offline) bắt buộc có địa điểm (location_text).",
            )
        if len(loc_clean) > 255:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Địa điểm không được vượt quá 255 ký tự.",
            )
        parsed_vnd: Optional[int] = None
        if price_total is not None and str(price_total).strip():
            parsed_vnd = parse_hourly_rate_vnd(str(price_total).strip()[:50])
            if int(apt.price_vnd or 0) > 0 and parsed_vnd > int(apt.price_vnd or 0):
                raise AppException(
                    status_code=422,
                    code=ErrorCode.VALIDATION_ERROR,
                    message="Không thể tăng giá cao hơn mức khách hàng đã đặt lịch.",
                )
        if getattr(apt, "payment_status", None) == "PENDING_PAYMENT":
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Lịch hẹn có phí này đang chờ khách hàng thanh toán Escrow, chưa thể chấp nhận.",
            )

        apt.status = "accepted"
        apt.confirmed_at = datetime.now(timezone.utc)
        if loc_clean:
            apt.location_text = loc_clean
        if price_total is not None and str(price_total).strip():
            apt.price_total = str(price_total).strip()[:50]
            if parsed_vnd and parsed_vnd > 0:
                apt.price_vnd = parsed_vnd

        create_notification_from_template(
            db,
            user_id=apt.user_id,
            template_key="appointment_accepted",
        )
        db.commit()
        db.refresh(apt)
        return _serialize_appointment_for_pro(apt)

    @staticmethod
    def decline_appointment(
        db: Session,
        pro: Professional,
        appointment_id: str,
        *,
        reason: Optional[str] = None,
        proposed_alt_time: Optional[datetime] = None,
    ) -> dict:
        apt = (
            db.query(Appointment)
            .filter(Appointment.id == appointment_id, Appointment.professional_id == pro.id)
            .first()
        )
        if not apt:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy lịch hẹn.",
            )
        if apt.status != "requested":
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Chỉ có thể từ chối lịch hẹn đang ở trạng thái requested.",
            )
        reason_clean = (reason or "").strip() if reason is not None else ""
        if reason is not None and len(reason_clean) > 500:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Lý do từ chối tối đa 500 ký tự.",
            )
        if not reason_clean and proposed_alt_time is None:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Bắt buộc cung cấp lý do từ chối (reason) hoặc đề xuất thời gian khác (proposed_alt_time).",
            )

        apt.status = "declined"
        apt.decline_reason = reason_clean or None
        apt.proposed_alt_time = _to_utc(proposed_alt_time) if proposed_alt_time is not None else None
        _release_appointment_slots(db, apt)
        EscrowService.handle_cancellation_refund(db, apt, cancelled_by="professional")
        ExpertSlotService._pause_thread_if_no_other_active(db, apt, paused_by_role="professional")

        create_notification_from_template(
            db,
            user_id=apt.user_id,
            template_key="appointment_declined",
        )
        db.commit()
        db.refresh(apt)
        return _serialize_appointment_for_pro(apt)

    @staticmethod
    def complete_appointment(db: Session, pro: Professional, appointment_id: str) -> dict:
        apt = (
            db.query(Appointment)
            .filter(Appointment.id == appointment_id, Appointment.professional_id == pro.id)
            .first()
        )
        if not apt:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy lịch hẹn.",
            )
        if apt.status not in ("accepted", "confirmed", "in_progress"):
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Chỉ có thể hoàn tất lịch hẹn đang ở trạng thái accepted hoặc in_progress.",
            )
        p_stat = getattr(apt, "payment_status", None) or "NOT_REQUIRED"
        if p_stat == "PENDING_PAYMENT":
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Không thể hoàn tất lịch hẹn khi khách hàng chưa thanh toán Escrow.",
            )
        if p_stat == "DISPUTED":
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Lịch hẹn đang tạm đóng băng để xử lý khiếu nại, không thể hoàn tất thủ công.",
            )
        if p_stat == "HELD_IN_ESCROW":
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message=(
                    "Khoản tiền Escrow vẫn đang tạm giữ. Cần cả hai bên bấm 'Tôi đã tham gia' "
                    "hoặc 'Bắt đầu lịch tham vấn' để giải ngân trước khi hoàn tất."
                ),
            )
        if (
            getattr(apt, "session_type", "CHAT_FREE") != "CHAT_FREE"
            and int(getattr(apt, "price_vnd", 0) or 0) > 0
            and p_stat != "RELEASED_TO_EXPERT"
            and getattr(apt, "session_started_at", None) is None
        ):
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Phiên tham vấn có phí chỉ có thể hoàn tất sau khi hai bên đã xác nhận bắt đầu và giải ngân.",
            )
        apt.status = "completed"
        if getattr(apt, "session_ended_at", None) is None:
            apt.session_ended_at = datetime.now(timezone.utc)
        ExpertSlotService._pause_thread_if_no_other_active(db, apt, paused_by_role="professional")
        create_notification_from_template(
            db, user_id=apt.user_id, template_key="appointment_completed"
        )
        db.commit()
        db.refresh(apt)
        return _serialize_appointment_for_pro(apt)

    @staticmethod
    def cancel_appointment_by_pro(
        db: Session,
        pro: Professional,
        appointment_id: str,
        *,
        reason: Optional[str] = None,
        require_reason: bool = False,
    ) -> dict:
        from app.models.system import Notification
        from app.services.cancel_reason_grader import grade_cancel_reason
        from app.services.notification_service import notify_users_with_roles
        from app.services.realtime_chat import realtime_chat_hub

        apt = (
            db.query(Appointment)
            .filter(Appointment.id == appointment_id, Appointment.professional_id == pro.id)
            .first()
        )
        if not apt:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy lịch hẹn.",
            )
        if apt.status not in ("requested", "pending", "accepted", "confirmed"):
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Không thể hủy lịch hẹn ở trạng thái hiện tại.",
            )

        now_utc = datetime.now(timezone.utc)
        if apt.scheduled_at is not None:
            sched_utc = _to_utc(apt.scheduled_at)
            hours_left = (sched_utc - now_utc).total_seconds() / 3600.0
            if hours_left < 12.0:
                raise AppException(
                    status_code=409,
                    code=ErrorCode.IDEMPOTENCY_CONFLICT,
                    message=(
                        "Chuyên gia phải hủy lịch hẹn trước giờ hẹn tối thiểu 12 giờ. "
                        "Trường hợp khẩn cấp sát giờ vui lòng liên hệ Quản trị viên để được hỗ trợ."
                    ),
                )

        clean_reason = (reason or "").strip()
        if require_reason and len(clean_reason) < 10:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Vui lòng nhập lý do hủy lịch rõ ràng (tối thiểu 10 ký tự) để thông báo cho khách hàng.",
            )

        grade = (
            grade_cancel_reason(clean_reason)
            if clean_reason
            else {"score": 50, "flag": "questionable", "note": "Không cung cấp lý do cụ thể."}
        )

        apt.status = "cancelled"
        apt.cancellation_reason = clean_reason[:1000] if clean_reason else None
        apt.cancelled_by_role = "professional"
        apt.cancel_reason_ai_score = int(grade["score"])
        apt.cancel_reason_ai_flag = str(grade["flag"])
        apt.cancel_reason_ai_note = str(grade["note"])[:500]

        _release_appointment_slots(db, apt)
        EscrowService.handle_cancellation_refund(db, apt, cancelled_by="professional")
        ExpertSlotService._pause_thread_if_no_other_active(db, apt, paused_by_role="professional")

        # Format appointment date/time in VN UTC+7 for clear user notification
        pro_name = pro.title or "Chuyên gia"
        if pro.user and pro.user.identity_vault and pro.user.identity_vault.full_name_encrypted:
            plain = decrypt_field(pro.user.identity_vault.full_name_encrypted)
            if plain and plain.strip():
                pro_name = plain.strip()

        when_str = apt.scheduled_time or ""
        if apt.scheduled_at is not None:
            vn_dt = _to_utc(apt.scheduled_at) + timedelta(hours=7)
            when_str = vn_dt.strftime("%H:%M ngày %d/%m/%Y")

        notif_body = (
            f"Chuyên gia {pro_name} đã hủy lịch hẹn lúc {when_str}. "
            f"Lý do: {clean_reason or 'Chuyên gia có việc đột xuất'}. "
            "Nếu bạn đã thanh toán tạm giữ Escrow, tiền sẽ được hoàn 100%."
        )
        user_notif = Notification(
            user_id=apt.user_id,
            title="Chuyên gia đã hủy lịch hẹn",
            message=notif_body[:500],
            notification_type="warning",
            is_read=False,
            created_at=now_utc,
        )
        db.add(user_notif)
        db.flush()
        realtime_chat_hub.publish_to_users(
            [apt.user_id],
            "notification_created",
            {
                "id": user_notif.id,
                "title": user_notif.title,
                "message": user_notif.message,
                "type": user_notif.notification_type,
                "action_url": "/appointments",
                "action_label": "Xem lý do & đặt lịch mới",
                "category": "appointment",
                "priority": "high",
                "created_at": now_utc.isoformat(),
            },
        )

        # Alert Ops Admin if AI flagged unreasonable OR >= 2 questionable/unreasonable cancels in last 30 days
        cutoff_30d = now_utc - timedelta(days=30)
        weak_count_30d = (
            db.query(Appointment.id)
            .filter(
                Appointment.professional_id == pro.id,
                Appointment.cancelled_by_role == "professional",
                Appointment.cancel_reason_ai_flag.in_(("unreasonable", "questionable")),
                Appointment.created_at >= cutoff_30d,
            )
            .count()
        )
        if apt.cancel_reason_ai_flag == "unreasonable" or weak_count_30d >= 2:
            notify_users_with_roles(
                db,
                roles=("ops_admin",),
                template_key="expert_cancel_reason_alert",
            )

        db.commit()
        db.refresh(apt)
        return _serialize_appointment_for_pro(apt)

    # ------------------------------------------------------------------
    # User-facing directory & booking
    # ------------------------------------------------------------------
    @staticmethod
    def list_experts(
        db: Session,
        *,
        topic: Optional[str] = None,
        fmt: Optional[str] = None,
        sort: str = "fit",
        limit: int = 50,
        offset: int = 0,
    ) -> List[dict]:
        if sort not in ("fit", "price", "rating"):
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Tham số sort chỉ chấp nhận 'fit', 'price' hoặc 'rating'.",
            )
        if fmt is not None and fmt != "" and fmt not in VALID_FORMATS:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Tham số format chỉ chấp nhận 'online' hoặc 'offline'.",
            )

        pros = (
            db.query(Professional)
            .options(
                joinedload(Professional.user).joinedload(User.identity_vault),
                joinedload(Professional.user).joinedload(User.profile),
            )
            .filter(Professional.is_verified.is_(True))
            .all()
        )
        now = datetime.now(timezone.utc)
        window_end = now + timedelta(days=DIRECTORY_WINDOW_DAYS)

        pro_ids = [p.id for p in pros]
        slots_by_pro: Dict[str, List[dict]] = {pid: [] for pid in pro_ids}
        if pro_ids:
            all_open = (
                db.query(ExpertSlot)
                .filter(
                    ExpertSlot.professional_id.in_(pro_ids),
                    ExpertSlot.status == "open",
                )
                .order_by(ExpertSlot.starts_at.asc())
                .all()
            )
            pros_map = {p.id: p for p in pros}
            for s in all_open:
                s_utc = _to_utc(s.starts_at)
                if now < s_utc <= window_end:
                    slots_by_pro[s.professional_id].append(_serialize_slot(s, pros_map.get(s.professional_id)))

        from app.models.professional import ExpertReview
        from app.services.expert_review_service import compute_bayesian_rating

        review_sums: Dict[str, List[int]] = {pid: [] for pid in pro_ids}
        if pro_ids:
            rev_rows = (
                db.query(ExpertReview.professional_id, ExpertReview.rating)
                .filter(
                    ExpertReview.professional_id.in_(pro_ids),
                    ExpertReview.moderation_status == "published",
                )
                .all()
            )
            for pid, r_val in rev_rows:
                if r_val is not None:
                    review_sums[pid].append(int(r_val))

        topic_norm = (topic or "").strip().lower()
        scored = []
        for p in pros:
            specs = json.loads(p.specializations_json) if p.specializations_json else []
            price_val = parse_hourly_rate_vnd(p.hourly_rate)
            fit_score = 0
            if topic_norm:
                for sp in specs:
                    if topic_norm in str(sp).lower():
                        fit_score += 1
            display_name = p.title or "Chuyên gia"
            avatar_url = None
            if p.user:
                if p.user.identity_vault and p.user.identity_vault.full_name_encrypted:
                    plain_name = decrypt_field(p.user.identity_vault.full_name_encrypted)
                    if plain_name and plain_name.strip():
                        display_name = plain_name.strip()
                if p.user.profile and p.user.profile.avatar_url:
                    avatar_url = p.user.profile.avatar_url

            r_list = review_sums.get(p.id, [])
            rev_count = len(r_list)
            avg_rating = round(sum(r_list) / rev_count, 2) if rev_count > 0 else 0.0
            bayes = compute_bayesian_rating(avg_rating, rev_count)

            item = {
                "id": p.id,
                "display_name": display_name,
                "avatar_url": avatar_url,
                "title": p.title,
                "bio": p.bio,
                "hourly_rate": p.hourly_rate,
                "hourly_rate_vnd": price_val,
                "specializations": specs,
                "experience_years": p.experience_years,
                "rating": avg_rating,
                "reviews_count": rev_count,
                "bayesian_rating": bayes,
                "formats": ["online", "offline"],
                "open_slots": slots_by_pro.get(p.id, []),
            }
            scored.append((fit_score, price_val, bayes, rev_count, p.id, item))

        if sort == "price":
            scored.sort(key=lambda x: (x[1], -x[0], -x[2], x[4]))
        elif sort == "rating":
            scored.sort(key=lambda x: (-x[2], -x[3], -x[0], x[1], x[4]))
        else:
            scored.sort(key=lambda x: (-x[0], -x[2], x[1], x[4]))

        return [row[5] for row in scored[offset : offset + limit]]

    @staticmethod
    def get_expert_detail(db: Session, professional_id: str) -> dict:
        """Trả hồ sơ chi tiết chuyên gia đã xác minh kiểu LinkedIn (không lộ PII/số chứng chỉ)."""
        from app.models.professional import ProfessionalVerification

        pro = (
            db.query(Professional)
            .options(
                joinedload(Professional.user).joinedload(User.identity_vault),
                joinedload(Professional.user).joinedload(User.profile),
            )
            .filter(Professional.id == professional_id, Professional.is_verified.is_(True))
            .first()
        )
        if not pro:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy hồ sơ chuyên gia đã xác minh.",
            )

        now = datetime.now(timezone.utc)
        horizon = now + timedelta(days=14)
        open_slots = (
            db.query(ExpertSlot)
            .filter(
                ExpertSlot.professional_id == pro.id,
                ExpertSlot.status == "open",
                ExpertSlot.starts_at >= now,
                ExpertSlot.starts_at <= horizon,
            )
            .order_by(ExpertSlot.starts_at.asc())
            .all()
        )

        latest_ver = (
            db.query(ProfessionalVerification)
            .filter(
                ProfessionalVerification.professional_id == pro.id,
                ProfessionalVerification.verification_status == "approved",
            )
            .order_by(ProfessionalVerification.reviewed_at.desc(), ProfessionalVerification.created_at.desc())
            .first()
        )

        completed_count = (
            db.query(Appointment)
            .filter(Appointment.professional_id == pro.id, Appointment.status == "completed")
            .count()
        )

        from app.models.community import CommunityPost

        knowledge_rows = (
            db.query(CommunityPost)
            .filter(
                CommunityPost.author_id == pro.user_id,
                CommunityPost.topic_code == "knowledge",
                CommunityPost.approval_status == "approved",
                CommunityPost.is_hidden.is_(False),
                CommunityPost.is_flagged.is_(False),
                CommunityPost.is_anonymous.is_(False),
            )
            .order_by(CommunityPost.created_at.desc())
            .limit(10)
            .all()
        )
        knowledge_posts = [
            {
                "id": kp.id,
                "title": kp.title or "Bài viết kiến thức",
                "excerpt": (kp.content or "")[:220],
                "likes_count": int(kp.likes_count or 0),
                "comments_count": int(kp.comments_count or 0),
                "created_at": kp.created_at.isoformat() if kp.created_at else None,
            }
            for kp in knowledge_rows
        ]

        display_name = pro.title or "Chuyên gia"
        avatar_url = None
        if pro.user:
            if pro.user.identity_vault and pro.user.identity_vault.full_name_encrypted:
                plain_name = decrypt_field(pro.user.identity_vault.full_name_encrypted)
                if plain_name and plain_name.strip():
                    display_name = plain_name.strip()
            if pro.user.profile and pro.user.profile.avatar_url:
                avatar_url = pro.user.profile.avatar_url

        from app.services.expert_review_service import ExpertReviewService

        review_bundle = ExpertReviewService.list_expert_reviews(db, pro.id, limit=10, offset=0)

        specs = json.loads(pro.specializations_json) if pro.specializations_json else []
        return {
            "id": pro.id,
            "user_id": pro.user_id,
            "display_name": display_name,
            "avatar_url": avatar_url,
            "title": pro.title,
            "bio": pro.bio,
            "introduction": pro.introduction or pro.bio,
            "hourly_rate": pro.hourly_rate,
            "hourly_rate_vnd": parse_hourly_rate_vnd(pro.hourly_rate),
            "specializations": specs,
            "specialization_text": pro.specialization_text,
            "education": pro.education,
            "experience_years": pro.experience_years,
            "workplace": pro.workplace,
            "languages": pro.languages,
            "approach": pro.approach,
            "target_clients": pro.target_clients,
            "issuing_authority": latest_ver.issuing_authority if latest_ver else None,
            "verified_at": (
                latest_ver.reviewed_at.isoformat()
                if latest_ver and latest_ver.reviewed_at
                else None
            ),
            "is_verified": bool(pro.is_verified),
            "completed_sessions_count": int(completed_count),
            "rating": review_bundle["average_rating"],
            "reviews_count": review_bundle["reviews_count"],
            "bayesian_rating": review_bundle["bayesian_rating"],
            "rating_breakdown": review_bundle["rating_breakdown"],
            "reviews": review_bundle["items"],
            "formats": ["online", "offline"],
            "open_slots": [_serialize_slot(s, pro) for s in open_slots],
            "knowledge_posts": knowledge_posts,
        }

    @staticmethod
    def book_slots(
        db: Session,
        user_id: str,
        *,
        slot_ids: List[str],
        fmt: str,
        reason_topic: Optional[str] = None,
    ) -> dict:
        # PR 1: Block booking immediately if user has any unresolved UNPAID_OVERTIME debt
        EscrowService.assert_user_has_no_overdue_debt(db, user_id)

        if fmt not in VALID_FORMATS:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Hình thức lịch hẹn chỉ chấp nhận 'online' hoặc 'offline'.",
            )
        if not slot_ids or len(slot_ids) > MAX_CONSECUTIVE_SLOTS:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message=f"Số slot đặt mỗi lần phải từ 1 đến {MAX_CONSECUTIVE_SLOTS} (tối đa 4 giờ).",
            )
        if len(set(slot_ids)) != len(slot_ids):
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Danh sách slot_ids không được chứa phần tử trùng lặp.",
            )

        slot_q = db.query(ExpertSlot).filter(ExpertSlot.id.in_(slot_ids))
        if db.bind is not None and getattr(db.bind.dialect, "name", "") != "sqlite":
            slot_q = slot_q.with_for_update()
        slots = slot_q.all()
        if len(slots) != len(slot_ids):
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Một hoặc nhiều khung giờ không tồn tại.",
            )

        pro_ids = {s.professional_id for s in slots}
        if len(pro_ids) != 1:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Tất cả các slot phải thuộc cùng một chuyên gia.",
            )
        pro_id = next(iter(pro_ids))
        pro = db.query(Professional).filter(Professional.id == pro_id).first()
        if not pro or not pro.is_verified:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Chuyên gia không khả dụng.",
            )
        if pro.user_id == user_id:
            raise AppException(
                status_code=400,
                code=ErrorCode.VALIDATION_ERROR,
                message="Bạn không thể tự đặt lịch tham vấn với chính hồ sơ chuyên gia của mình.",
            )

        now = datetime.now(timezone.utc)
        # Lazily release any expired PENDING_PAYMENT holds on requested slots before rejecting
        stale_apt_ids = {s.appointment_id for s in slots if s.status == "booked" and s.appointment_id}
        if stale_apt_ids:
            for stale_apt in db.query(Appointment).filter(Appointment.id.in_(list(stale_apt_ids))).all():
                if stale_apt.payment_status == "PENDING_PAYMENT":
                    EscrowService.settle_appointment_no_show_if_due(db, stale_apt, now=now)
            for s in slots:
                db.refresh(s)

        slots.sort(key=lambda s: _to_utc(s.starts_at))
        for s in slots:
            if s.status != "open":
                raise AppException(
                    status_code=409,
                    code=ErrorCode.IDEMPOTENCY_CONFLICT,
                    message="Khung giờ đã được đặt hoặc không còn trống.",
                )
            if _to_utc(s.starts_at) <= now:
                raise AppException(
                    status_code=422,
                    code=ErrorCode.VALIDATION_ERROR,
                    message="Không thể đặt khung giờ đã qua.",
                )

        # Kiểm tra cùng loại lịch (không trộn lẫn CHAT_FREE và lịch có phí trong cùng 1 booking)
        slot_types = {(getattr(s, "session_type", None) or "OFFLINE_PAID").upper() for s in slots}
        if len(slot_types) != 1:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Không thể gộp khung giờ miễn phí và có phí trong cùng một lịch hẹn.",
            )
        session_type = next(iter(slot_types))
        # Enforce canonical format matching slot session_type (Online vs Offline)
        if session_type in ("CHAT_FREE", "CALL_PAID"):
            fmt = "online"
        elif session_type == "OFFLINE_PAID":
            fmt = "offline"

        # Kiểm tra liên tiếp theo duration slot
        for idx in range(len(slots) - 1):
            expected_step = int(slots[idx].duration_minutes or SLOT_DURATION_MINUTES)
            diff = _to_utc(slots[idx + 1].starts_at) - _to_utc(slots[idx].starts_at)
            if diff != timedelta(minutes=expected_step):
                raise AppException(
                    status_code=422,
                    code=ErrorCode.VALIDATION_ERROR,
                    message=f"Các khung giờ đặt cùng một lịch phải liên tiếp nhau (cách nhau đúng {expected_step} phút).",
                )

        hourly_vnd = int(getattr(pro, "hourly_rate_vnd", 0) or 0) or parse_hourly_rate_vnd(pro.hourly_rate)
        if not getattr(pro, "hourly_rate_vnd", 0) and hourly_vnd > 0:
            pro.hourly_rate_vnd = hourly_vnd

        total_duration_minutes = sum(int(s.duration_minutes or SLOT_DURATION_MINUTES) for s in slots)
        if session_type == "CHAT_FREE":
            total_vnd = 0
        else:
            total_vnd = sum(
                int(s.price_override_vnd)
                if getattr(s, "price_override_vnd", None) is not None
                else int(round(hourly_vnd * int(s.duration_minutes or SLOT_DURATION_MINUTES) / 60))
                for s in slots
            )

        first_slot = slots[0]
        first_dt = _to_utc(first_slot.starts_at)
        end_dt = first_dt + timedelta(minutes=total_duration_minutes)

        # Prevent user double-booking overlapping time ranges across experts
        user_active_apts = (
            db.query(Appointment)
            .filter(
                Appointment.user_id == user_id,
                Appointment.status.in_(["requested", "pending", "accepted", "confirmed", "in_progress"]),
                Appointment.scheduled_at.isnot(None),
            )
            .all()
        )
        for ex_apt in user_active_apts:
            ex_start = _to_utc(ex_apt.scheduled_at)
            ex_end = (
                _to_utc(ex_apt.scheduled_end_at)
                if ex_apt.scheduled_end_at is not None
                else ex_start + timedelta(minutes=int(ex_apt.duration_minutes_total or SLOT_DURATION_MINUTES))
            )
            if ex_start < end_dt and ex_end > first_dt:
                raise AppException(
                    status_code=409,
                    code=ErrorCode.IDEMPOTENCY_CONFLICT,
                    message="Bạn đã có một lịch hẹn khác trùng khung giờ này. Vui lòng chọn khung giờ khác.",
                )

        policy = EscrowService.get_or_create_policy(db)

        if session_type == "CHAT_FREE":
            apt_status = "accepted"
            payment_status = "NOT_REQUIRED"
            payment_expires_at = None
            confirmed_at = now
        else:
            apt_status = "requested"
            payment_status = "PENDING_PAYMENT" if total_vnd > 0 else "NOT_REQUIRED"
            payment_expires_at = (now + timedelta(minutes=int(policy.payment_hold_minutes))) if total_vnd > 0 else None
            confirmed_at = None

        apt = Appointment(
            user_id=user_id,
            professional_id=pro.id,
            slot_id=first_slot.id,
            scheduled_at=first_dt,
            scheduled_end_at=end_dt,
            duration_minutes_total=total_duration_minutes,
            scheduled_time=first_dt.isoformat(),
            format="online" if session_type in ("CHAT_FREE", "CALL_PAID") else ("offline" if session_type == "OFFLINE_PAID" else fmt),
            session_type=session_type,
            status=apt_status,
            confirmed_at=confirmed_at,
            notes=(reason_topic or "").strip() or None,
            price_total=str(total_vnd),
            price_vnd=total_vnd,
            payment_status=payment_status,
            payment_expires_at=payment_expires_at,
            agreed_share=False,
        )
        db.add(apt)
        db.flush()
        if total_vnd > 0:
            apt.payment_reference_code = build_payment_reference_code(apt.id, prefix="MT")

        for s in slots:
            s.status = "booked"
            s.appointment_id = apt.id

        # PR 2: Reuse/reopen single persistent consultation thread per (user_id, professional_id)
        from app.services.session_timer_service import SessionTimerService

        SessionTimerService.get_or_create_thread(
            db,
            user_id=user_id,
            professional_id=pro.id,
            appointment=apt,
            policy=policy,
            reopen_if_paused=True,
        )

        create_notification_from_template(
            db,
            user_id=pro.user_id,
            template_key="appointment_accepted" if session_type == "CHAT_FREE" else "appointment_requested",
        )
        if session_type == "CHAT_FREE":
            create_notification_from_template(
                db,
                user_id=user_id,
                template_key="appointment_accepted",
            )
        db.commit()
        db.refresh(apt)

        data = _serialize_appointment_for_user(apt, pro)
        data["slot_ids"] = [s.id for s in slots]
        return data

    @staticmethod
    def list_user_appointments(
        db: Session,
        user_id: str,
        *,
        limit: int = 50,
        offset: int = 0,
    ) -> List[dict]:
        apts = (
            db.query(Appointment)
            .options(joinedload(Appointment.professional))
            .filter(Appointment.user_id == user_id)
            .order_by(Appointment.created_at.desc(), Appointment.id.desc())
            .offset(offset)
            .limit(limit)
            .all()
        )
        apt_ids = [a.id for a in apts]
        notes_by_apt: dict = {}
        if apt_ids:
            from app.models.professional import ExpertAppointmentNote

            note_rows = (
                db.query(ExpertAppointmentNote)
                .filter(ExpertAppointmentNote.appointment_id.in_(apt_ids))
                .all()
            )
            notes_by_apt = {n.appointment_id: n for n in note_rows}
        from app.services.expert_review_service import ExpertReviewService

        pro_ids = list({a.professional_id for a in apts if a.professional_id})
        reviews_by_pro = ExpertReviewService.get_user_reviews_by_pro(db, user_id, pro_ids)
        return [
            _serialize_appointment_for_user(
                a,
                a.professional,
                notes_by_apt.get(a.id),
                my_review=reviews_by_pro.get(a.professional_id),
            )
            for a in apts
        ]

    @staticmethod
    def get_user_appointment_summary(
        db: Session,
        user_id: str,
        appointment_id: str,
    ) -> dict:
        from app.models.professional import ExpertAppointmentNote

        apt = (
            db.query(Appointment)
            .filter(Appointment.id == appointment_id, Appointment.user_id == user_id)
            .first()
        )
        if not apt:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy lịch hẹn.",
            )
        note = (
            db.query(ExpertAppointmentNote)
            .filter(ExpertAppointmentNote.appointment_id == apt.id)
            .first()
        )
        return {
            "appointment_id": apt.id,
            "status": apt.status,
            "summary_shareable": note.summary_shareable if note else None,
            "follow_up_plan": note.follow_up_plan if note else None,
            "updated_at": _to_utc(note.updated_at).isoformat() if note and note.updated_at else None,
        }

    @staticmethod
    def cancel_appointment_by_user(db: Session, user_id: str, appointment_id: str) -> dict:
        apt = (
            db.query(Appointment)
            .options(joinedload(Appointment.professional))
            .filter(Appointment.id == appointment_id, Appointment.user_id == user_id)
            .first()
        )
        if not apt:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy lịch hẹn.",
            )
        now = datetime.now(timezone.utc)
        if apt.status in ("requested", "pending"):
            pass
        elif apt.status in ("accepted", "confirmed"):
            if any(
                [
                    apt.user_joined_session_at,
                    apt.expert_joined_session_at,
                    apt.user_checked_in_at,
                    apt.expert_checked_in_at,
                ]
            ):
                raise AppException(
                    status_code=409,
                    code=ErrorCode.IDEMPOTENCY_CONFLICT,
                    message="Đã có bên xác nhận tham gia phiên tham vấn, không thể tự hủy lịch lúc này.",
                )
            if apt.scheduled_at is not None and _to_utc(apt.scheduled_at) <= now:
                raise AppException(
                    status_code=409,
                    code=ErrorCode.IDEMPOTENCY_CONFLICT,
                    message="Không thể hủy lịch hẹn đã đến giờ.",
                )
        else:
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Không thể hủy lịch hẹn ở trạng thái hiện tại.",
            )

        apt.status = "cancelled"
        _release_appointment_slots(db, apt)
        refund_info = EscrowService.handle_cancellation_refund(db, apt, cancelled_by="user", now=now)
        ExpertSlotService._pause_thread_if_no_other_active(db, apt, paused_by_role="user")
        if apt.professional and apt.professional.user_id:
            create_notification_from_template(
                db, user_id=apt.professional.user_id, template_key="appointment_cancelled"
            )
        db.commit()
        db.refresh(apt)
        res = _serialize_appointment_for_user(apt, apt.professional)
        res["refund_info"] = refund_info
        return res

    @staticmethod
    def confirm_share(db: Session, user_id: str, appointment_id: str, agreed: bool) -> dict:
        from app.models.privacy import ExpertConsent

        apt = (
            db.query(Appointment)
            .options(joinedload(Appointment.professional))
            .filter(Appointment.id == appointment_id, Appointment.user_id == user_id)
            .first()
        )
        if not apt:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy lịch hẹn.",
            )
        if apt.status not in ("requested", "accepted", "completed"):
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Không thể thay đổi quyền chia sẻ hồ sơ cho lịch hẹn đã từ chối hoặc đã hủy.",
            )

        now = datetime.now(timezone.utc)
        apt.agreed_share = bool(agreed)

        # Đồng bộ hóa ExpertConsent để chuyên gia thấy khách hàng trong /professionals/me/clients
        active_consents = (
            db.query(ExpertConsent)
            .filter(
                ExpertConsent.user_id == user_id,
                ExpertConsent.professional_id == apt.professional_id,
                ExpertConsent.revoked_at.is_(None),
            )
            .all()
        )
        if agreed:
            if not active_consents:
                db.add(
                    ExpertConsent(
                        user_id=user_id,
                        professional_id=apt.professional_id,
                        scope="summary",
                        granted_at=now,
                        revoked_at=None,
                    )
                )
            if apt.professional and apt.professional.user_id:
                create_notification_from_template(
                    db,
                    user_id=apt.professional.user_id,
                    template_key="client_shared_summary",
                )
        else:
            other_shared = (
                db.query(Appointment.id)
                .filter(
                    Appointment.user_id == user_id,
                    Appointment.professional_id == apt.professional_id,
                    Appointment.id != apt.id,
                    Appointment.agreed_share.is_(True),
                    Appointment.status.in_(["requested", "accepted", "completed"]),
                )
                .first()
            )
            if not other_shared:
                for consent in active_consents:
                    consent.revoked_at = now

        db.commit()
        db.refresh(apt)
        return _serialize_appointment_for_user(apt, apt.professional)

    # ------------------------------------------------------------------
    # Encrypted in-appointment messages (PR 2 Persistent Thread Aware)
    # ------------------------------------------------------------------
    @staticmethod
    def _pause_thread_if_no_other_active(
        db: Session,
        apt: Appointment,
        *,
        paused_by_role: str = "system",
    ) -> None:
        """Pause persistent consultation thread when appointment ends and no other active booking exists."""
        thread = (
            db.query(ConsultationThread)
            .filter(
                ConsultationThread.user_id == apt.user_id,
                ConsultationThread.professional_id == apt.professional_id,
            )
            .first()
        )
        if thread is None:
            return
        other_active = (
            db.query(Appointment)
            .filter(
                Appointment.user_id == apt.user_id,
                Appointment.professional_id == apt.professional_id,
                Appointment.id != apt.id,
                Appointment.status.in_(list(ACTIVE_MESSAGE_STATUSES)),
            )
            .order_by(Appointment.scheduled_at.asc())
            .first()
        )
        now = datetime.now(timezone.utc)
        if other_active is not None:
            thread.active_appointment_id = other_active.id
            thread.status = "ACTIVE"
            thread.updated_at = now
        elif thread.status == "ACTIVE":
            thread.status = "PAUSED_BETWEEN_SESSIONS"
            thread.paused_at = now
            thread.paused_by_role = paused_by_role
            thread.updated_at = now

    @staticmethod
    def _resolve_message_participant(
        db: Session,
        appointment_id: str,
        current_user: User,
    ) -> Tuple[Appointment, Professional, str, ConsultationThread]:
        from app.services.session_timer_service import SessionTimerService

        apt, thread, is_expert = SessionTimerService.resolve_room_or_appointment(
            db, appointment_id, current_user
        )
        pro = db.query(Professional).filter(Professional.id == apt.professional_id).first()
        if not pro:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy lịch hẹn.",
            )
        return apt, pro, ("professional" if is_expert else "user"), thread

    @staticmethod
    def _serialize_consultation_msg(m: ExpertAppointmentMessage, pro: Professional) -> dict:
        att = None
        if getattr(m, "attachment_json", None):
            try:
                att = json.loads(m.attachment_json)
            except Exception:
                att = None
        msg_type = getattr(m, "message_type", None) or "text"
        media_url = (
            f"/api/v1/appointments/{m.appointment_id}/messages/{m.id}/media"
            if msg_type in ("image", "video") and att and att.get("media_ref")
            else None
        )
        if m.sender_role == "system":
            sender_name = "Hệ thống Mind Trace"
        elif m.sender_role == "professional":
            sender_name = pro.title
        else:
            sender_name = "Người dùng"
        return {
            "id": m.id,
            "appointment_id": m.appointment_id,
            "room_id": m.appointment_id,
            "thread_id": getattr(m, "thread_id", None),
            "sender_role": m.sender_role,
            "sender_display_name": sender_name,
            "content": decrypt_field(m.content) or "",
            "message_type": msg_type,
            "attachment": att,
            "media_url": media_url,
            "created_at": _to_utc(m.created_at).isoformat() if m.created_at else None,
        }

    @staticmethod
    def send_message(
        db: Session,
        appointment_id: str,
        current_user: User,
        content: str,
        *,
        message_type: str = "text",
        attachment: Optional[dict] = None,
    ) -> dict:
        from app.services.chat_media_service import sanitize_chat_attachment

        apt, pro, sender_role, thread = ExpertSlotService._resolve_message_participant(
            db, appointment_id, current_user
        )
        if sender_role == "professional" and not bool(pro.is_verified):
            raise AppException(
                status_code=403,
                code=ErrorCode.AUTH_FORBIDDEN,
                message="Tài khoản chuyên gia đang tạm ngưng xác minh, không thể gửi tin nhắn tư vấn.",
            )
        if thread.status == "PAUSED_BETWEEN_SESSIONS":
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Phiên tư vấn đã kết thúc. Lịch sử trò chuyện được giữ nguyên và sẽ mở lại ở lần đặt lịch tiếp theo.",
            )
        if apt.status not in ACTIVE_MESSAGE_STATUSES:
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Chỉ có thể nhắn tin khi lịch hẹn đang hoạt động.",
            )
        msg_type = message_type if message_type in ("text", "share_post", "share_exercise") else "text"
        text = (content or "").strip()
        clean_attachment: Optional[dict] = None
        if msg_type == "text":
            if not text or len(text) > 1000:
                raise AppException(
                    status_code=422,
                    code=ErrorCode.VALIDATION_ERROR,
                    message="Nội dung tin nhắn phải có từ 1 đến 1000 ký tự.",
                )
        else:
            clean_attachment = sanitize_chat_attachment(msg_type, attachment)
            if not text:
                title = (clean_attachment or {}).get("title") or (
                    "Bài viết cộng đồng" if msg_type == "share_post" else "Bài tập tinh thần"
                )
                text = f"Đã chia sẻ: {title}"

        now = datetime.now(timezone.utc)
        msg = ExpertAppointmentMessage(
            appointment_id=apt.id,
            thread_id=thread.id,
            sender_role=sender_role,
            content=encrypt_field(text),
            message_type=msg_type,
            attachment_json=json.dumps(clean_attachment, ensure_ascii=False) if clean_attachment else None,
            created_at=now,
        )
        db.add(msg)
        thread.last_message_at = now
        thread.updated_at = now
        recipient_id = apt.user_id if sender_role == "professional" else pro.user_id
        if recipient_id and recipient_id != current_user.id:
            create_notification_from_template(
                db, user_id=recipient_id, template_key="consultation_message_received"
            )
        db.commit()
        db.refresh(msg)
        payload = ExpertSlotService._serialize_consultation_msg(msg, pro)
        from app.services.realtime_chat import realtime_chat_hub

        realtime_chat_hub.publish_to_users(
            [apt.user_id, pro.user_id],
            "consultation_message",
            payload,
        )
        return payload

    @staticmethod
    def send_media_message(
        db: Session,
        appointment_id: str,
        current_user: User,
        *,
        data: bytes,
        filename: str = "",
        caption: str = "",
    ) -> dict:
        from app.services.chat_media_service import save_chat_media

        apt, pro, sender_role, thread = ExpertSlotService._resolve_message_participant(
            db, appointment_id, current_user
        )
        if sender_role == "professional" and not bool(pro.is_verified):
            raise AppException(
                status_code=403,
                code=ErrorCode.AUTH_FORBIDDEN,
                message="Tài khoản chuyên gia đang tạm ngưng xác minh, không thể gửi tệp tư vấn.",
            )
        if thread.status == "PAUSED_BETWEEN_SESSIONS":
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Phiên tư vấn đã kết thúc. Lịch sử trò chuyện được giữ nguyên và sẽ mở lại ở lần đặt lịch tiếp theo.",
            )
        if apt.status not in ACTIVE_MESSAGE_STATUSES:
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Chỉ có thể gửi tệp khi lịch hẹn đang hoạt động.",
            )
        media_ref, kind, mime = save_chat_media(data)
        text = (caption or "").strip()[:500] or ("Đã gửi một hình ảnh" if kind == "image" else "Đã gửi một video")
        att = {
            "media_ref": media_ref,
            "media_type": mime,
            "filename": (filename or "")[:120],
            "size_bytes": len(data),
        }
        now = datetime.now(timezone.utc)
        msg = ExpertAppointmentMessage(
            appointment_id=apt.id,
            thread_id=thread.id,
            sender_role=sender_role,
            content=encrypt_field(text),
            message_type=kind,
            attachment_json=json.dumps(att, ensure_ascii=False),
            created_at=now,
        )
        db.add(msg)
        thread.last_message_at = now
        thread.updated_at = now
        recipient_id = apt.user_id if sender_role == "professional" else pro.user_id
        if recipient_id and recipient_id != current_user.id:
            create_notification_from_template(
                db, user_id=recipient_id, template_key="consultation_message_received"
            )
        db.commit()
        db.refresh(msg)
        payload = ExpertSlotService._serialize_consultation_msg(msg, pro)
        from app.services.realtime_chat import realtime_chat_hub

        realtime_chat_hub.publish_to_users(
            [apt.user_id, pro.user_id],
            "consultation_message",
            payload,
        )
        return payload

    @staticmethod
    def get_message_media(
        db: Session,
        appointment_id: str,
        message_id: str,
        current_user: User,
    ) -> Tuple[bytes, str]:
        from app.services.chat_media_service import read_chat_media

        apt, _pro, _role, thread = ExpertSlotService._resolve_message_participant(
            db, appointment_id, current_user
        )
        msg = (
            db.query(ExpertAppointmentMessage)
            .filter(
                ExpertAppointmentMessage.id == message_id,
                or_(
                    ExpertAppointmentMessage.appointment_id == apt.id,
                    ExpertAppointmentMessage.thread_id == thread.id,
                ),
            )
            .first()
        )
        if not msg or not msg.attachment_json or msg.message_type not in ("image", "video"):
            raise AppException(status_code=404, code=ErrorCode.RESOURCE_NOT_FOUND, message="Không tìm thấy tệp phương tiện.")
        att = json.loads(msg.attachment_json)
        media_ref = att.get("media_ref")
        if not media_ref:
            raise AppException(status_code=404, code=ErrorCode.RESOURCE_NOT_FOUND, message="Tin nhắn không có tệp đính kèm.")
        return read_chat_media(media_ref)

    @staticmethod
    def list_messages(
        db: Session,
        appointment_id: str,
        current_user: User,
    ) -> List[dict]:
        apt, pro, _sender_role, thread = ExpertSlotService._resolve_message_participant(
            db, appointment_id, current_user
        )
        pair_apt_ids = [
            row[0]
            for row in db.query(Appointment.id)
            .filter(
                Appointment.user_id == thread.user_id,
                Appointment.professional_id == thread.professional_id,
            )
            .all()
        ]
        rows = (
            db.query(ExpertAppointmentMessage)
            .filter(
                or_(
                    ExpertAppointmentMessage.thread_id == thread.id,
                    ExpertAppointmentMessage.appointment_id.in_(pair_apt_ids) if pair_apt_ids else False,
                )
            )
            .order_by(ExpertAppointmentMessage.created_at.asc(), ExpertAppointmentMessage.id.asc())
            .all()
        )
        if not rows and apt.status not in (ACTIVE_MESSAGE_STATUSES | {"completed"}):
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Chỉ có thể xem tin nhắn khi lịch hẹn đang ở trạng thái requested, accepted hoặc đã hoàn tất.",
            )
        return [ExpertSlotService._serialize_consultation_msg(m, pro) for m in rows]

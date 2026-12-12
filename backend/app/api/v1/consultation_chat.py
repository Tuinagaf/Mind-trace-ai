"""1-on-1 Consultation Chat API v1 Router (/api/v1/consultation-chat/*).

Built directly on existing SQLAlchemy `appointments`, `professionals`, and
encrypted `expert_appointment_messages` tables:
- Zero raw PII (never exposes email, phone, or unverified personal identifiers).
- Field-level encryption via `encrypt_field` / `decrypt_field`.
- Strict participant isolation (only client or assigned professional can access).
- Stable `limit` / `offset` pagination compatible with SQLite and PostgreSQL 16.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, Form, Query, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.core.csrf import verify_web_csrf
from app.core.deps import get_current_user, get_db
from app.core.encryption import decrypt_field
from app.core.responses import ok
from app.models.professional import Appointment, ExpertAppointmentMessage, Professional
from app.models.user import User
from app.services.chat_media_service import MAX_CHAT_VIDEO_BYTES
from app.services.expert_slot_service import ACTIVE_MESSAGE_STATUSES, ExpertSlotService
from app.services.presence_service import get_last_active_iso, is_user_online

router = APIRouter(prefix="/consultation-chat", tags=["Consultation Chat"])


def _to_utc_iso(dt: Optional[datetime]) -> Optional[str]:
    if dt is None:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc).isoformat()


class ConsultationChatMessageCreate(BaseModel):
    content: str = Field("", max_length=1000)
    message_type: str = "text"
    attachment: Optional[Dict[str, Any]] = None


@router.get("/rooms")
def list_consultation_rooms(
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Liệt kê danh sách phòng nhắn tin 1-1 gắn với lịch hẹn của người dùng hoặc chuyên gia."""
    my_pro = db.query(Professional).filter(Professional.user_id == current_user.id).first()

    if my_pro is not None:
        cond = or_(
            Appointment.user_id == current_user.id,
            Appointment.professional_id == my_pro.id,
        )
    else:
        cond = Appointment.user_id == current_user.id

    appointments = (
        db.query(Appointment)
        .filter(cond)
        .order_by(Appointment.created_at.desc(), Appointment.id.asc())
        .all()
    )

    if not appointments:
        return ok([])

    pro_ids = {a.professional_id for a in appointments}
    pros_by_id = {
        p.id: p
        for p in db.query(Professional).filter(Professional.id.in_(pro_ids)).all()
    }

    apt_ids = [a.id for a in appointments]
    all_msgs = (
        db.query(ExpertAppointmentMessage)
        .filter(ExpertAppointmentMessage.appointment_id.in_(apt_ids))
        .order_by(ExpertAppointmentMessage.created_at.asc(), ExpertAppointmentMessage.id.asc())
        .all()
    )
    msgs_by_apt: Dict[str, List[ExpertAppointmentMessage]] = {}
    for m in all_msgs:
        msgs_by_apt.setdefault(m.appointment_id, []).append(m)

    from app.models.professional import ExpertAppointmentNote

    notes_rows = (
        db.query(ExpertAppointmentNote)
        .filter(ExpertAppointmentNote.appointment_id.in_(apt_ids))
        .all()
    )
    notes_by_apt = {n.appointment_id: n for n in notes_rows}

    rooms: List[Dict[str, Any]] = []
    for apt in appointments:
        pro = pros_by_id.get(apt.professional_id)
        is_pro_viewer = my_pro is not None and apt.professional_id == my_pro.id
        apt_msgs = msgs_by_apt.get(apt.id, [])
        apt_note = notes_by_apt.get(apt.id)
        last_msg_row = apt_msgs[-1] if apt_msgs else None
        last_msg_text = decrypt_field(last_msg_row.content) if last_msg_row else None
        last_activity_dt = (
            last_msg_row.created_at
            if last_msg_row and last_msg_row.created_at
            else apt.created_at
        )
        sort_ts = (
            last_activity_dt.replace(tzinfo=timezone.utc).timestamp()
            if last_activity_dt and last_activity_dt.tzinfo is None
            else (last_activity_dt.timestamp() if last_activity_dt else 0.0)
        )

        peer_uid = apt.user_id if is_pro_viewer else (pro.user_id if pro else None)
        rooms.append(
            {
                "_sort_ts": sort_ts,
                "room_id": apt.id,
                "appointment_id": apt.id,
                "peer_role": "user" if is_pro_viewer else "professional",
                "peer_display_name": "Người dùng" if is_pro_viewer else (pro.title if pro else "Chuyên gia"),
                "peer_is_verified": bool(pro.is_verified) if pro else False,
                "peer_is_online": is_user_online(peer_uid),
                "peer_last_active_at": get_last_active_iso(peer_uid),
                "scheduled_time": apt.scheduled_time,
                "appointment_status": apt.status,
                "format": apt.format,
                "can_send": apt.status in ACTIVE_MESSAGE_STATUSES,
                "summary_shareable": apt_note.summary_shareable if apt_note else None,
                "follow_up_plan": apt_note.follow_up_plan if apt_note else None,
                "message_count": len(apt_msgs),
                "last_message": last_msg_text,
                "last_message_at": _to_utc_iso(last_msg_row.created_at) if last_msg_row else None,
            }
        )

    rooms.sort(key=lambda r: (-r["_sort_ts"], r["room_id"]))
    sliced = rooms[offset : offset + limit]
    for r in sliced:
        r.pop("_sort_ts", None)
    return ok(sliced)


@router.get("/rooms/{room_id}/messages")
def list_consultation_room_messages(
    room_id: str,
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Lấy danh sách tin nhắn đã giải mã của phòng 1-1 với phân trang ổn định."""
    messages = ExpertSlotService.list_messages(db, room_id, current_user)
    return ok(messages[offset : offset + limit])


@router.post("/rooms/{room_id}/messages", status_code=status.HTTP_201_CREATED)
def send_consultation_room_message(
    room_id: str,
    payload: ConsultationChatMessageCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Gửi tin nhắn 1-1 mã hóa (hoặc thẻ chia sẻ bài tập/bài viết) vào phòng lịch hẹn đang hoạt động."""
    return ok(
        ExpertSlotService.send_message(
            db,
            room_id,
            current_user,
            payload.content,
            message_type=payload.message_type,
            attachment=payload.attachment,
        )
    )


@router.post("/rooms/{room_id}/messages/media", status_code=status.HTTP_201_CREATED)
async def send_consultation_room_media(
    room_id: str,
    file: UploadFile = File(...),
    caption: str = Form(""),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Gửi ảnh (≤5MB) hoặc video (≤20MB) trong phòng tư vấn 1-1."""
    raw = await file.read(MAX_CHAT_VIDEO_BYTES + 1)
    return ok(
        ExpertSlotService.send_media_message(
            db,
            room_id,
            current_user,
            data=raw,
            filename=file.filename or "",
            caption=caption,
        )
    )

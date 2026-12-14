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
from app.models.professional import (
    Appointment,
    ConsultationThread,
    ExpertAppointmentMessage,
    Professional,
)
from app.models.user import User
from app.services.chat_media_service import MAX_CHAT_VIDEO_BYTES
from app.services.escrow_service import EscrowService
from app.services.expert_slot_service import ACTIVE_MESSAGE_STATUSES, ExpertSlotService
from app.services.presence_service import get_last_active_iso, is_user_online
from app.services.session_timer_service import SYSTEM_MSG_PAUSED, SessionTimerService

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
    """Liệt kê danh sách phòng nhắn tin 1-1 bền vững theo cặp User–Chuyên gia (giữ nguyên lịch sử xuyên suốt nhiều lịch)."""
    from sqlalchemy.orm import joinedload
    from app.models.professional import ExpertAppointmentNote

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

    # Group appointments by persistent (user_id, professional_id) pair
    pair_apts: Dict[tuple[str, str], List[Appointment]] = {}
    for a in appointments:
        pair_apts.setdefault((a.user_id, a.professional_id), []).append(a)

    pro_ids = {a.professional_id for a in appointments}
    pros_by_id = {
        p.id: p
        for p in db.query(Professional).filter(Professional.id.in_(pro_ids)).all()
    }

    client_ids = {a.user_id for a in appointments}
    clients_by_id = {
        u.id: u
        for u in db.query(User)
        .options(joinedload(User.identity_vault), joinedload(User.profile))
        .filter(User.id.in_(client_ids))
        .all()
    }

    policy = EscrowService.get_or_create_policy(db)
    threads_by_pair: Dict[tuple[str, str], ConsultationThread] = {}
    for pair_key, apt_list in pair_apts.items():
        uid, pid = pair_key
        # Prefer in_progress, then other active appointments, else most recent
        primary_apt = (
            next((x for x in apt_list if x.status == "in_progress"), None)
            or next((x for x in apt_list if x.status in ACTIVE_MESSAGE_STATUSES), None)
            or apt_list[0]
        )
        thread = SessionTimerService.get_or_create_thread(
            db,
            user_id=uid,
            professional_id=pid,
            appointment=primary_apt,
            policy=policy,
        )
        threads_by_pair[pair_key] = thread
    db.commit()

    all_apt_ids = [a.id for a in appointments]
    all_thread_ids = [t.id for t in threads_by_pair.values()]
    all_msgs = (
        db.query(ExpertAppointmentMessage)
        .filter(
            or_(
                ExpertAppointmentMessage.thread_id.in_(all_thread_ids),
                ExpertAppointmentMessage.appointment_id.in_(all_apt_ids),
            )
        )
        .order_by(ExpertAppointmentMessage.created_at.asc(), ExpertAppointmentMessage.id.asc())
        .all()
    )
    apt_to_pair = {a.id: (a.user_id, a.professional_id) for a in appointments}
    thread_to_pair = {t.id: pair for pair, t in threads_by_pair.items()}
    msgs_by_pair: Dict[tuple[str, str], List[ExpertAppointmentMessage]] = {}
    for m in all_msgs:
        pk = thread_to_pair.get(m.thread_id) if m.thread_id else apt_to_pair.get(m.appointment_id)
        if pk:
            msgs_by_pair.setdefault(pk, []).append(m)

    notes_rows = (
        db.query(ExpertAppointmentNote)
        .filter(ExpertAppointmentNote.appointment_id.in_(all_apt_ids))
        .all()
    )
    notes_by_apt = {n.appointment_id: n for n in notes_rows}

    rooms: List[Dict[str, Any]] = []
    for pair_key, apt_list in pair_apts.items():
        uid, pid = pair_key
        thread = threads_by_pair[pair_key]
        primary_apt = (
            next((x for x in apt_list if x.status == "in_progress"), None)
            or next((x for x in apt_list if x.id == thread.active_appointment_id and x.status in ACTIVE_MESSAGE_STATUSES), None)
            or next((x for x in apt_list if x.status in ACTIVE_MESSAGE_STATUSES), None)
            or next((x for x in apt_list if x.id == thread.active_appointment_id), None)
            or apt_list[0]
        )
        # Keep active_appointment_id consistent with primary_apt to prevent UI format/session mismatches
        resolved_active_apt_id = primary_apt.id
        pro = pros_by_id.get(pid)
        is_pro_viewer = my_pro is not None and pid == my_pro.id
        pair_msgs = msgs_by_pair.get(pair_key, [])
        apt_note = notes_by_apt.get(primary_apt.id)
        last_msg_row = pair_msgs[-1] if pair_msgs else None
        last_msg_text = decrypt_field(last_msg_row.content) if last_msg_row else None
        last_activity_dt = (
            last_msg_row.created_at
            if last_msg_row and last_msg_row.created_at
            else primary_apt.created_at
        )
        sort_ts = (
            last_activity_dt.replace(tzinfo=timezone.utc).timestamp()
            if last_activity_dt and last_activity_dt.tzinfo is None
            else (last_activity_dt.timestamp() if last_activity_dt else 0.0)
        )

        # Privacy-first display name: only show client's real name to expert if client consented to share
        if is_pro_viewer:
            from app.models.privacy import ExpertConsent

            latest_ec = (
                db.query(ExpertConsent)
                .filter(
                    ExpertConsent.professional_id == pid,
                    ExpertConsent.user_id == uid,
                )
                .order_by(ExpertConsent.granted_at.desc(), ExpertConsent.id.desc())
                .first()
            )
            active_shared_apts = [
                x for x in apt_list
                if bool(x.agreed_share) and x.status not in ("cancelled", "declined")
            ]
            if latest_ec is not None and latest_ec.revoked_at is not None:
                rev_dt = (
                    latest_ec.revoked_at.replace(tzinfo=timezone.utc)
                    if latest_ec.revoked_at.tzinfo is None
                    else latest_ec.revoked_at.astimezone(timezone.utc)
                )
                has_shared = any(
                    (
                        (x.created_at.replace(tzinfo=timezone.utc) if x.created_at and x.created_at.tzinfo is None else x.created_at)
                        or datetime.min.replace(tzinfo=timezone.utc)
                    )
                    > rev_dt
                    for x in active_shared_apts
                )
            else:
                has_shared = bool(active_shared_apts) or bool(latest_ec is not None and latest_ec.revoked_at is None)
            peer_name = "Người dùng"
            if has_shared:
                client_u = clients_by_id.get(uid)
                if client_u and client_u.identity_vault and client_u.identity_vault.full_name_encrypted:
                    dec = (decrypt_field(client_u.identity_vault.full_name_encrypted) or "").strip()
                    if dec:
                        peer_name = dec
        else:
            peer_name = pro.title if pro else "Chuyên gia"

        # Lazy settle expired payment / elapsed no-show so room status & timer are never stale
        EscrowService.settle_appointment_no_show_if_due(db, primary_apt)
        db.refresh(primary_apt)
        db.refresh(thread)

        timer_snap = SessionTimerService.build_timer_snapshot(
            db, primary_apt, policy=policy, pro=pro
        )
        can_send = (
            thread.status == "ACTIVE"
            and primary_apt.status in ACTIVE_MESSAGE_STATUSES
        )

        from app.models.professional import BookingDispute

        has_open_dispute = (
            db.query(BookingDispute.id)
            .filter(
                BookingDispute.appointment_id == primary_apt.id,
                BookingDispute.status.in_(["OPEN", "UNDER_REVIEW"]),
            )
            .first()
            is not None
        )
        peer_uid = uid if is_pro_viewer else (pro.user_id if pro else None)
        rooms.append(
            {
                "_sort_ts": sort_ts,
                "room_id": primary_apt.id,
                "thread_id": thread.id,
                "thread_status": thread.status,
                "appointment_id": primary_apt.id,
                "active_appointment_id": resolved_active_apt_id,
                "appointment_ids": [a.id for a in apt_list],
                "professional_id": pid,
                "session_type": getattr(primary_apt, "session_type", None) or "OFFLINE_PAID",
                "payment_status": getattr(primary_apt, "payment_status", None) or "NOT_REQUIRED",
                "price_vnd": int(getattr(primary_apt, "price_vnd", 0) or 0),
                "duration_minutes_total": int(getattr(primary_apt, "duration_minutes_total", 30) or 30),
                "user_checked_in_at": _to_utc_iso(getattr(primary_apt, "user_checked_in_at", None)),
                "expert_checked_in_at": _to_utc_iso(getattr(primary_apt, "expert_checked_in_at", None)),
                "location_text": getattr(primary_apt, "location_text", None),
                "notes": getattr(primary_apt, "notes", None),
                "delivery_mode": timer_snap.get("delivery_mode"),
                "can_start_now": bool(timer_snap.get("can_start_now")),
                "can_finish_chat_now": bool(timer_snap.get("can_finish_chat_now")),
                "start_block_code": timer_snap.get("start_block_code"),
                "no_show_outcome": timer_snap.get("no_show_outcome"),
                "start_window_opens_at": timer_snap.get("start_window_opens_at"),
                "start_window_closes_at": timer_snap.get("start_window_closes_at"),
                "start_blocked_reason": timer_snap.get("start_blocked_reason"),
                "ended_early": bool(timer_snap.get("ended_early")),
                "has_open_dispute": has_open_dispute,
                "peer_role": "user" if is_pro_viewer else "professional",
                "peer_display_name": peer_name,
                "peer_is_verified": bool(pro.is_verified) if pro else False,
                "peer_is_online": is_user_online(peer_uid),
                "peer_last_active_at": get_last_active_iso(peer_uid),
                "scheduled_time": primary_apt.scheduled_time,
                "appointment_status": primary_apt.status,
                "format": timer_snap.get("format") or primary_apt.format,
                "can_send": can_send,
                "paused_at": _to_utc_iso(thread.paused_at),
                "paused_by_role": thread.paused_by_role,
                "auto_pause_at": _to_utc_iso(thread.auto_pause_at),
                "paused_banner": SYSTEM_MSG_PAUSED if thread.status == "PAUSED_BETWEEN_SESSIONS" else None,
                "session_timer": timer_snap,
                "summary_shareable": apt_note.summary_shareable if apt_note else None,
                "follow_up_plan": apt_note.follow_up_plan if apt_note else None,
                "message_count": len(pair_msgs),
                "last_message": last_msg_text,
                "last_message_at": _to_utc_iso(last_msg_row.created_at) if last_msg_row else None,
            }
        )

    rooms.sort(key=lambda r: (-r["_sort_ts"], r["room_id"]))
    sliced = rooms[offset : offset + limit]
    for r in sliced:
        r.pop("_sort_ts", None)
    return ok(sliced)


@router.post("/rooms/{room_id}/finish-session")
def finish_consultation_chat_session(
    room_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Chuyên gia bấm 'Đã nhắn tin xong lịch này' -> chuyển phòng sang PAUSED_BETWEEN_SESSIONS, giữ 100% lịch sử."""
    return ok(SessionTimerService.finish_chat_session(db, room_id, current_user))


@router.get("/rooms/{room_id}/messages")
def list_consultation_room_messages(
    room_id: str,
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    tail: bool = Query(False),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Lấy danh sách tin nhắn đã giải mã của phòng 1-1 (hỗ trợ tail=true để lấy limit tin nhắn mới nhất)."""
    messages = ExpertSlotService.list_messages(db, room_id, current_user)
    if tail and offset == 0 and len(messages) > limit:
        return ok(messages[-limit:])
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

"""PR 2 Session Timer, Persistent Consultation Threads (Pause & Preserve Context),
Overtime Billing Decision, and Ops Admin Live Session Monitor service.

All timestamps are UTC. All state transitions and invoice creations are idempotent.
"""

from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session, joinedload

from app.services.role_service import validate_audit_detail
from app.core.encryption import decrypt_field, encrypt_field
from app.core.exceptions import AppException, ErrorCode
from app.models.admin_role import AdminAuditLog
from app.models.base import utc_now
from app.models.professional import (
    Appointment,
    ConsultationThread,
    ExpertAppointmentMessage,
    OvertimeInvoice,
    PlatformBillingPolicy,
    Professional,
)
from app.models.user import User
from app.services.escrow_service import EscrowService, serialize_overtime_invoice
from app.services.notification_service import create_notification_from_template
from app.services.push_sender import send_push_to_user
from app.services.realtime_chat import realtime_chat_hub

RECONNECT_GRACE_SECONDS = 5 * 60  # 5 minutes temporary disconnect tolerance
ACTIVE_CHAT_APPOINTMENT_STATUSES = frozenset({"requested", "pending", "accepted", "confirmed", "in_progress"})
TERMINAL_APPOINTMENT_STATUSES = frozenset(
    {"completed", "cancelled", "declined", "expert_no_show", "user_no_show", "expired_no_show"}
)

SYSTEM_MSG_TIME_UP = (
    "Đã hết thời gian đặt lịch. Hai bên vẫn có thể hoàn tất lời chào hoặc kết thúc trao đổi; "
    "chuyên gia hãy bấm \"Đã nhắn tin xong lịch này\" khi hoàn tất."
)
SYSTEM_MSG_PAUSED = (
    "Phiên tư vấn đã kết thúc. Toàn bộ lịch sử trò chuyện được giữ nguyên cho lần đặt lịch tiếp theo."
)
SYSTEM_MSG_AUTO_PAUSED = (
    "Phiên tư vấn đã tự động tạm dừng sau thời gian chờ an toàn. "
    "Toàn bộ lịch sử trò chuyện được giữ nguyên cho lần đặt lịch tiếp theo."
)


from app.models.base import to_utc as _to_utc, utc_iso as _utc_iso


def _utc_now(now: Optional[datetime] = None) -> datetime:
    return _to_utc(now) if now is not None else datetime.now(timezone.utc)


def calculate_overtime_quote(
    overtime_seconds: int,
    hourly_rate_vnd: int,
    policy: PlatformBillingPolicy,
) -> Dict[str, Any]:
    """Transparent overtime formula: free grace minutes, then round UP per block."""
    ot_sec = max(0, int(overtime_seconds or 0))
    grace_min = max(0, int(policy.overtime_grace_minutes or 3))
    block_min = max(1, int(policy.overtime_block_minutes or 5))
    rate = max(0, int(hourly_rate_vnd or 0))

    excess_sec = max(0, ot_sec - grace_min * 60)
    if excess_sec <= 0:
        billable_blocks = 0
        billable_minutes = 0
        suggested_vnd = 0
    else:
        billable_blocks = int(math.ceil(excess_sec / float(block_min * 60)))
        billable_minutes = billable_blocks * block_min
        suggested_vnd = int(round(rate * billable_minutes / 60.0))

    return {
        "overtime_seconds": ot_sec,
        "grace_minutes": grace_min,
        "block_minutes": block_min,
        "billable_blocks": billable_blocks,
        "billable_minutes": billable_minutes,
        "hourly_rate_vnd": rate,
        "suggested_amount_vnd": suggested_vnd,
    }


def _resolve_user_name(user: Optional[User], fallback: str = "Khách hàng") -> str:
    if not user:
        return fallback
    if user.identity_vault and user.identity_vault.full_name_encrypted:
        val = (decrypt_field(user.identity_vault.full_name_encrypted) or "").strip()
        if val:
            return val
    if user.profile and getattr(user.profile, "display_name", None):
        val = str(user.profile.display_name).strip()
        if val:
            return val
    return fallback


class SessionTimerService:
    # ------------------------------------------------------------------
    # Persistent Consultation Thread Management (Pause & Preserve Context)
    # ------------------------------------------------------------------
    @staticmethod
    def get_or_create_thread(
        db: Session,
        *,
        user_id: str,
        professional_id: str,
        appointment: Optional[Appointment] = None,
        policy: Optional[PlatformBillingPolicy] = None,
        reopen_if_paused: bool = False,
    ) -> ConsultationThread:
        thread = (
            db.query(ConsultationThread)
            .filter(
                ConsultationThread.user_id == user_id,
                ConsultationThread.professional_id == professional_id,
            )
            .first()
        )
        now = _utc_now()
        pol = policy or EscrowService.get_or_create_policy(db)
        auto_pause_at = None
        if appointment and appointment.scheduled_end_at:
            auto_pause_at = _to_utc(appointment.scheduled_end_at) + timedelta(
                hours=int(pol.chat_auto_pause_hours or 8)
            )

        if thread is None:
            initial_status = "ACTIVE"
            if appointment and appointment.status in ("completed", "cancelled", "declined"):
                initial_status = "PAUSED_BETWEEN_SESSIONS"
            thread = ConsultationThread(
                user_id=user_id,
                professional_id=professional_id,
                status=initial_status,
                active_appointment_id=appointment.id if appointment else None,
                auto_pause_at=auto_pause_at,
                created_at=now,
                updated_at=now,
            )
            db.add(thread)
            db.flush()
            # Attach any legacy messages for this pair to this thread
            pair_apt_ids = [
                row[0]
                for row in db.query(Appointment.id)
                .filter(
                    Appointment.user_id == user_id,
                    Appointment.professional_id == professional_id,
                )
                .all()
            ]
            if pair_apt_ids:
                db.query(ExpertAppointmentMessage).filter(
                    ExpertAppointmentMessage.appointment_id.in_(pair_apt_ids),
                    ExpertAppointmentMessage.thread_id.is_(None),
                ).update({"thread_id": thread.id}, synchronize_session=False)
        else:
            if (
                reopen_if_paused
                and appointment
                and appointment.status in ("requested", "pending", "accepted", "confirmed", "in_progress")
            ):
                thread.active_appointment_id = appointment.id
                thread.status = "ACTIVE"
                thread.paused_at = None
                thread.paused_by_role = None
                if auto_pause_at is not None:
                    thread.auto_pause_at = auto_pause_at
                thread.updated_at = now
            elif (
                appointment
                and thread.status == "ACTIVE"
                and appointment.status in ("requested", "pending", "accepted", "confirmed", "in_progress")
                and thread.active_appointment_id is None
            ):
                thread.active_appointment_id = appointment.id
                if auto_pause_at is not None:
                    thread.auto_pause_at = auto_pause_at
                thread.updated_at = now
        return thread

    @staticmethod
    def insert_system_notice(
        db: Session,
        *,
        appointment: Appointment,
        thread: ConsultationThread,
        content: str,
        now: Optional[datetime] = None,
    ) -> ExpertAppointmentMessage:
        ts = _utc_now(now)
        msg = ExpertAppointmentMessage(
            appointment_id=appointment.id,
            thread_id=thread.id,
            sender_role="system",
            content=encrypt_field(content),
            message_type="system_notice",
            created_at=ts,
        )
        db.add(msg)
        thread.last_message_at = ts
        thread.updated_at = ts
        db.flush()

        pro = db.query(Professional).filter(Professional.id == appointment.professional_id).first()
        recipients = [appointment.user_id]
        if pro and pro.user_id:
            recipients.append(pro.user_id)
        realtime_chat_hub.publish_to_users(
            recipients,
            "consultation_message",
            {
                "id": msg.id,
                "room_id": appointment.id,
                "thread_id": thread.id,
                "appointment_id": appointment.id,
                "sender_role": "system",
                "sender_display_name": "Hệ thống Mind Trace",
                "content": content,
                "message_type": "system_notice",
                "attachment": None,
                "media_url": None,
                "created_at": _utc_iso(ts),
                "thread_status": thread.status,
            },
        )
        return msg

    @staticmethod
    def resolve_room_or_appointment(
        db: Session,
        room_or_apt_id: str,
        actor_user: User,
    ) -> Tuple[Appointment, ConsultationThread, bool]:
        """Resolve either a consultation_thread.id or an appointment.id with strict participant isolation.

        Returns (appointment, thread, is_expert_viewer).
        """
        apt = db.query(Appointment).filter(Appointment.id == room_or_apt_id).first()
        thread = None
        if apt is None:
            thread = db.query(ConsultationThread).filter(ConsultationThread.id == room_or_apt_id).first()
            if thread is not None:
                if thread.active_appointment_id:
                    apt = db.query(Appointment).filter(Appointment.id == thread.active_appointment_id).first()
                if apt is None:
                    apt = (
                        db.query(Appointment)
                        .filter(
                            Appointment.user_id == thread.user_id,
                            Appointment.professional_id == thread.professional_id,
                        )
                        .order_by(Appointment.created_at.desc())
                        .first()
                    )
        if apt is None:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy phòng tư vấn hoặc lịch hẹn.",
            )

        pro = db.query(Professional).filter(Professional.id == apt.professional_id).first()
        is_client = apt.user_id == actor_user.id
        is_expert = pro is not None and pro.user_id == actor_user.id
        if not (is_client or is_expert):
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy phòng tư vấn hoặc lịch hẹn.",
            )

        if thread is None:
            thread = SessionTimerService.get_or_create_thread(
                db,
                user_id=apt.user_id,
                professional_id=apt.professional_id,
                appointment=apt,
            )
            db.commit()
        if (
            apt.status not in ACTIVE_CHAT_APPOINTMENT_STATUSES
            and thread.status == "ACTIVE"
            and thread.active_appointment_id
            and thread.active_appointment_id != apt.id
        ):
            active_apt = (
                db.query(Appointment)
                .filter(Appointment.id == thread.active_appointment_id)
                .first()
            )
            if active_apt is not None and active_apt.status in ACTIVE_CHAT_APPOINTMENT_STATUSES:
                apt = active_apt
        return apt, thread, is_expert

    @staticmethod
    def cleanup_legacy_threads(db: Session) -> Dict[str, int]:
        """Chuẩn hóa dữ liệu chat cũ: tạm dừng thread không còn lịch hoạt động & backfill thread_id."""
        now = _utc_now()
        paused_count = 0
        backfilled_msgs = 0

        active_threads = (
            db.query(ConsultationThread)
            .filter(ConsultationThread.status == "ACTIVE")
            .all()
        )
        for th in active_threads:
            live_apt = (
                db.query(Appointment)
                .filter(
                    Appointment.user_id == th.user_id,
                    Appointment.professional_id == th.professional_id,
                    Appointment.status.in_(list(ACTIVE_CHAT_APPOINTMENT_STATUSES)),
                )
                .order_by(Appointment.scheduled_at.desc(), Appointment.created_at.desc())
                .first()
            )
            if live_apt is None:
                th.status = "PAUSED_BETWEEN_SESSIONS"
                th.paused_at = th.paused_at or now
                th.paused_by_role = th.paused_by_role or "system_cleanup"
                th.updated_at = now
                paused_count += 1
            elif th.active_appointment_id != live_apt.id:
                th.active_appointment_id = live_apt.id
                th.updated_at = now

        orphan_msgs = (
            db.query(ExpertAppointmentMessage)
            .filter(ExpertAppointmentMessage.thread_id.is_(None))
            .limit(500)
            .all()
        )
        for msg in orphan_msgs:
            apt = db.query(Appointment).filter(Appointment.id == msg.appointment_id).first()
            if apt is None:
                continue
            th = (
                db.query(ConsultationThread)
                .filter(
                    ConsultationThread.user_id == apt.user_id,
                    ConsultationThread.professional_id == apt.professional_id,
                )
                .first()
            )
            if th is None:
                th = SessionTimerService.get_or_create_thread(
                    db,
                    user_id=apt.user_id,
                    professional_id=apt.professional_id,
                    appointment=apt,
                )
            msg.thread_id = th.id
            backfilled_msgs += 1

        if paused_count > 0 or backfilled_msgs > 0:
            db.commit()
        return {"paused_stale_threads": paused_count, "backfilled_messages": backfilled_msgs}

    @staticmethod
    def finish_chat_session(
        db: Session,
        room_or_apt_id: str,
        actor_user: User,
        *,
        now: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        """Expert clicks 'Đã nhắn tin xong lịch này': pauses thread while preserving 100% history."""
        current = _utc_now(now)
        apt, thread, is_expert = SessionTimerService.resolve_room_or_appointment(
            db, room_or_apt_id, actor_user
        )
        if not is_expert:
            raise AppException(
                status_code=403,
                code=ErrorCode.AUTH_FORBIDDEN,
                message="Chỉ chuyên gia mới có thể kết thúc phiên nhắn tin này.",
            )
        if apt.session_type != "CHAT_FREE":
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Phiên tham vấn có phí (Online/Offline) phải được kết thúc qua nút 'Kết thúc phiên' để chốt thời lượng và đảm bảo an toàn Escrow.",
            )
        policy = EscrowService.get_or_create_policy(db)
        sched_start = _to_utc(apt.scheduled_at)
        before_min = int(policy.checkin_open_before_minutes or 15)
        if (
            sched_start is not None
            and current < (sched_start - timedelta(minutes=before_min))
            and apt.session_started_at is None
            and apt.time_up_notified_at is None
        ):
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message=f"Chưa đến giờ hẹn lịch nhắn tin miễn phí (mở từ {before_min} phút trước giờ hẹn), không thể chốt kết thúc sớm.",
            )

        already_paused = thread.status == "PAUSED_BETWEEN_SESSIONS"
        if not already_paused:
            thread.status = "PAUSED_BETWEEN_SESSIONS"
            thread.paused_at = current
            thread.paused_by_role = "professional"
            thread.updated_at = current
            # Only complete appointment automatically for CHAT_FREE; paid sessions must go through
            # /session/end + Escrow & overtime workflow so funds are never stranded in HELD_IN_ESCROW.
            if (
                apt.session_type == "CHAT_FREE"
                and apt.status in ("requested", "pending", "accepted", "confirmed", "in_progress")
            ):
                apt.status = "completed"
                apt.session_ended_at = apt.session_ended_at or current
                apt.overtime_status = "COMPLETED_NO_OVERTIME"
            SessionTimerService.insert_system_notice(
                db,
                appointment=apt,
                thread=thread,
                content=SYSTEM_MSG_PAUSED,
                now=current,
            )
            create_notification_from_template(
                db,
                user_id=apt.user_id,
                template_key="session_chat_paused",
            )
            send_push_to_user(
                db,
                apt.user_id,
                title="Phiên trò chuyện đã tạm dừng",
                body="Lịch sử trò chuyện được giữ nguyên cho lần đặt lịch tiếp theo.",
                route=f"/consultation/{apt.id}",
            )
            db.commit()
            db.refresh(thread)
            db.refresh(apt)

        return {
            "thread_id": thread.id,
            "appointment_id": apt.id,
            "thread_status": thread.status,
            "appointment_status": apt.status,
            "paused_at": _utc_iso(thread.paused_at),
            "paused_by_role": thread.paused_by_role,
            "already_paused": already_paused,
            "banner_message": SYSTEM_MSG_PAUSED,
        }

    # ------------------------------------------------------------------
    # Session Timer & Overtime Calculation (CHAT_FREE / CALL_PAID / OFFLINE_PAID)
    # ------------------------------------------------------------------
    @staticmethod
    def build_timer_snapshot(
        db: Session,
        apt: Appointment,
        *,
        now: Optional[datetime] = None,
        policy: Optional[PlatformBillingPolicy] = None,
        pro: Optional[Professional] = None,
    ) -> Dict[str, Any]:
        current = _utc_now(now)
        pol = policy or EscrowService.get_or_create_policy(db)
        if pro is None:
            pro = db.query(Professional).filter(Professional.id == apt.professional_id).first()

        duration_min = max(1, int(apt.duration_minutes_total or 30))
        duration_sec = duration_min * 60
        started_utc = _to_utc(apt.session_started_at)
        ended_utc = _to_utc(apt.session_ended_at)
        sched_start = _to_utc(apt.scheduled_at)
        sched_end = _to_utc(apt.scheduled_end_at) or (
            sched_start + timedelta(minutes=duration_min) if sched_start else None
        )

        # Effective countdown anchor:
        # - For CALL_PAID / OFFLINE_PAID: ONLY after both joined -> session_started_at!
        # - For CHAT_FREE: session_started_at if set, else scheduled_at when reached.
        anchor_start = started_utc
        if anchor_start is None and apt.session_type == "CHAT_FREE" and sched_start and current >= sched_start:
            anchor_start = sched_start

        if anchor_start is not None:
            effective_now = ended_utc if ended_utc is not None else current
            elapsed_sec = max(0, int((effective_now - anchor_start).total_seconds()))
            remaining_sec = max(0, duration_sec - elapsed_sec)
            computed_overtime_sec = max(0, elapsed_sec - duration_sec)
            effective_overtime_sec = max(int(apt.overtime_seconds or 0), computed_overtime_sec)
            planned_end = anchor_start + timedelta(seconds=duration_sec)
        else:
            elapsed_sec = 0
            remaining_sec = duration_sec
            effective_overtime_sec = int(apt.overtime_seconds or 0)
            planned_end = sched_end

        fmt_raw = (apt.format or "").strip().lower()
        is_offline = fmt_raw == "offline" or (apt.session_type == "OFFLINE_PAID" and fmt_raw != "online")
        before_min = int(pol.checkin_open_before_minutes or 15)
        grace_after_min = int(pol.checkin_grace_after_minutes or 15)
        start_window_opens = (
            sched_start - timedelta(minutes=before_min) if sched_start is not None else None
        )
        # Unified authoritative check-in/start close window matching EscrowService (+grace_after_min)
        start_window_closes = (
            sched_start + timedelta(minutes=grace_after_min) if sched_start is not None else None
        )

        user_joined = apt.user_joined_session_at or apt.user_checked_in_at
        expert_joined = apt.expert_joined_session_at or apt.expert_checked_in_at
        is_started = started_utc is not None
        is_no_show = apt.status in ("expert_no_show", "user_no_show", "expired_no_show")
        is_ended = ended_utc is not None or apt.status in TERMINAL_APPOINTMENT_STATUSES
        is_time_up = bool(anchor_start is not None and elapsed_sec >= duration_sec)
        ended_early = bool(
            apt.session_type != "CHAT_FREE"
            and ended_utc is not None
            and started_utc is not None
            and elapsed_sec < max(60, duration_sec - 60)
        )

        start_block_code: Optional[str] = None
        start_blocked_reason: Optional[str] = None
        if is_no_show:
            can_start_now = False
            start_block_code = "NO_SHOW"
            if apt.status == "expert_no_show":
                start_blocked_reason = "Chuyên gia không xác nhận tham gia đúng hạn (EXPERT_NO_SHOW). Phiên đã đóng."
            elif apt.status == "user_no_show":
                start_blocked_reason = "Người dùng không xác nhận tham gia đúng hạn (USER_NO_SHOW). Phiên đã đóng."
            else:
                start_blocked_reason = (
                    f"Đã quá thời hạn xác nhận tham gia ({grace_after_min} phút sau giờ hẹn). "
                    "Lịch hẹn đã tự động đóng (EXPIRED_NO_SHOW)."
                )
        elif is_ended:
            can_start_now = False
            start_block_code = "ENDED"
            start_blocked_reason = "Phiên tham vấn đã kết thúc hoặc đã đóng."
        elif apt.payment_status == "DISPUTED":
            can_start_now = False
            start_block_code = "DISPUTED"
            start_blocked_reason = "Phiên đang tạm đóng băng để xử lý khiếu nại."
        elif apt.session_type != "CHAT_FREE" and apt.payment_status == "PENDING_PAYMENT":
            can_start_now = False
            start_block_code = "PENDING_PAYMENT"
            start_blocked_reason = "Cần thanh toán tạm giữ Escrow trước khi bắt đầu phiên."
        elif is_started:
            can_start_now = True
        elif start_window_opens is not None and current < start_window_opens:
            can_start_now = False
            start_block_code = "TOO_EARLY"
            start_blocked_reason = f"Chưa đến giờ mở phiên (mở từ {before_min} phút trước giờ hẹn)."
        elif (
            apt.session_type != "CHAT_FREE"
            and start_window_closes is not None
            and current > start_window_closes
        ):
            can_start_now = False
            start_block_code = "WINDOW_EXPIRED"
            start_blocked_reason = (
                f"Đã quá thời hạn xác nhận bắt đầu ({grace_after_min} phút sau giờ hẹn). "
                "Lịch hẹn đã quá giờ và không thể bấm bắt đầu."
            )
        else:
            can_start_now = True

        can_finish_chat_now = bool(
            apt.session_type == "CHAT_FREE"
            and not is_ended
            and (
                start_window_opens is None
                or current >= start_window_opens
                or is_started
                or apt.time_up_notified_at is not None
            )
        )

        last_hb = _to_utc(apt.last_heartbeat_at)
        connection_state = "IDLE"
        if is_ended:
            connection_state = "ENDED"
        elif is_started:
            # In-person offline sessions do not depend on continuous online network heartbeats
            if is_offline or last_hb is None or (current - last_hb).total_seconds() <= RECONNECT_GRACE_SECONDS:
                connection_state = "ACTIVE"
            else:
                connection_state = "RECONNECTING"
        elif start_block_code == "WINDOW_EXPIRED":
            connection_state = "EXPIRED"
        elif user_joined or expert_joined:
            connection_state = "WAITING_PEER"

        hourly_rate = int(getattr(pro, "hourly_rate_vnd", 0) or 0) if pro else 0
        quote = calculate_overtime_quote(effective_overtime_sec, hourly_rate, pol)

        overtime_inv = (
            db.query(OvertimeInvoice)
            .filter(OvertimeInvoice.appointment_id == apt.id)
            .first()
        )

        return {
            "appointment_id": apt.id,
            "session_type": apt.session_type,
            "format": "offline" if is_offline else "online",
            "delivery_mode": "offline" if is_offline else "online",
            "timing_mode": "in_person_manual" if is_offline else "realtime_online",
            "location_text": getattr(apt, "location_text", None),
            "status": apt.status,
            "no_show_outcome": getattr(apt, "no_show_outcome", None),
            "server_now_utc": _utc_iso(current),
            "scheduled_at": _utc_iso(sched_start),
            "scheduled_end_at": _utc_iso(sched_end),
            "planned_end_at": _utc_iso(planned_end),
            "start_window_opens_at": _utc_iso(start_window_opens),
            "start_window_closes_at": _utc_iso(start_window_closes),
            "can_start_now": can_start_now,
            "can_finish_chat_now": can_finish_chat_now,
            "start_block_code": start_block_code,
            "start_blocked_reason": start_blocked_reason,
            "duration_minutes": duration_min,
            "duration_seconds": duration_sec,
            "user_joined_session_at": _utc_iso(user_joined),
            "expert_joined_session_at": _utc_iso(expert_joined),
            "both_joined": bool(user_joined and expert_joined),
            "session_started_at": _utc_iso(started_utc),
            "session_ended_at": _utc_iso(ended_utc),
            "is_started": is_started,
            "is_ended": is_ended,
            "ended_early": ended_early,
            "elapsed_seconds": elapsed_sec,
            "remaining_seconds": remaining_sec,
            "is_time_up": is_time_up,
            "overtime_seconds": effective_overtime_sec,
            "overtime_status": apt.overtime_status or "NONE",
            "last_heartbeat_at": _utc_iso(last_hb),
            "connection_state": connection_state,
            "time_up_notified_at": _utc_iso(apt.time_up_notified_at),
            "overtime_quote": quote,
            "overtime_invoice": serialize_overtime_invoice(overtime_inv) if overtime_inv else None,
        }

    @staticmethod
    def _assert_participant(
        db: Session,
        actor_user: User,
        appointment_id: str,
        *,
        require_verified_expert: bool = False,
    ) -> Tuple[Appointment, Professional, bool]:
        apt = db.query(Appointment).filter(Appointment.id == appointment_id).first()
        if not apt:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy lịch hẹn.",
            )
        pro = db.query(Professional).filter(Professional.id == apt.professional_id).first()
        is_client = apt.user_id == actor_user.id
        is_expert = pro is not None and pro.user_id == actor_user.id
        if not (is_client or is_expert):
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy lịch hẹn.",
            )
        if is_expert and require_verified_expert and not bool(pro.is_verified):
            raise AppException(
                status_code=403,
                code=ErrorCode.AUTH_FORBIDDEN,
                message="Tài khoản chuyên gia đang tạm ngưng xác minh, không thể thao tác phiên tham vấn.",
            )
        return apt, pro, is_expert

    @staticmethod
    def get_session_state(
        db: Session,
        actor_user: User,
        appointment_id: str,
        *,
        now: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        current = _utc_now(now)
        apt, pro, is_expert = SessionTimerService._assert_participant(db, actor_user, appointment_id)
        # Lazy settle expired payment / no-show on read so /session is never stale
        EscrowService.settle_appointment_no_show_if_due(db, apt, now=current)
        db.refresh(apt)
        snap = SessionTimerService.build_timer_snapshot(db, apt, now=current, pro=pro)
        snap["viewer_role"] = "professional" if is_expert else "user"
        return snap

    @staticmethod
    def start_session(
        db: Session,
        actor_user: User,
        appointment_id: str,
        *,
        now: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        """2-way start for OFFLINE_PAID / CALL_PAID (and CHAT_FREE).

        Timer (`session_started_at`) starts ONLY when BOTH user AND expert have confirmed start!
        Also satisfies PR 1 check-in & triggers escrow release if HELD_IN_ESCROW.
        """
        current = _utc_now(now)
        apt, pro, is_expert = SessionTimerService._assert_participant(
            db, actor_user, appointment_id, require_verified_expert=True
        )

        # Lazy settle expired payment / elapsed no-show window before allowing session start
        EscrowService.settle_appointment_no_show_if_due(db, apt, now=current)
        db.refresh(apt)

        if apt.status in TERMINAL_APPOINTMENT_STATUSES:
            if apt.status in ("expert_no_show", "user_no_show", "expired_no_show"):
                raise AppException(
                    status_code=409,
                    code=ErrorCode.IDEMPOTENCY_CONFLICT,
                    message="Đã quá thời hạn xác nhận tham gia cho lịch hẹn này. Lịch đã tự động đóng do quá giờ (No-show).",
                )
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Lịch hẹn này đã hoàn tất, bị hủy hoặc đã đóng, không thể bắt đầu phiên.",
            )
        if apt.payment_status == "DISPUTED":
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Lịch hẹn đang tạm đóng băng để xử lý khiếu nại, không thể bắt đầu phiên.",
            )
        if apt.session_type != "CHAT_FREE" and apt.payment_status == "PENDING_PAYMENT":
            raise AppException(
                status_code=402,
                code=ErrorCode.OVERDUE_OVERTIME,
                message="Người dùng cần thanh toán vào Ví tạm giữ (Escrow) trước khi bắt đầu phiên.",
            )

        # Enforce scheduled time window (both lower bound AND upper bound)
        policy = EscrowService.get_or_create_policy(db)
        sched_start = _to_utc(apt.scheduled_at)
        before_min = int(policy.checkin_open_before_minutes or 15)
        grace_after_min = int(policy.checkin_grace_after_minutes or 15)
        if sched_start is not None and apt.session_started_at is None:
            opens_at = sched_start - timedelta(minutes=before_min)
            closes_at = sched_start + timedelta(minutes=grace_after_min)
            if current < opens_at:
                raise AppException(
                    status_code=409,
                    code=ErrorCode.IDEMPOTENCY_CONFLICT,
                    message=f"Chưa đến giờ mở phiên tham vấn (chỉ có thể xác nhận tham gia từ {before_min} phút trước giờ hẹn).",
                )
            if apt.session_type != "CHAT_FREE" and current > closes_at:
                raise AppException(
                    status_code=409,
                    code=ErrorCode.IDEMPOTENCY_CONFLICT,
                    message=(
                        f"Đã quá thời hạn xác nhận bắt đầu ({grace_after_min} phút sau giờ hẹn). "
                        "Lịch hẹn đã quá giờ và không thể bắt đầu phiên."
                    ),
                )

        was_started = apt.session_started_at is not None
        if is_expert:
            if apt.expert_joined_session_at is None:
                apt.expert_joined_session_at = current
            if apt.expert_checked_in_at is None:
                apt.expert_checked_in_at = current
        else:
            if apt.user_joined_session_at is None:
                apt.user_joined_session_at = current
            if apt.user_checked_in_at is None:
                apt.user_checked_in_at = current

        # Reconcile legacy check-in timestamps so /check-in + /session/start never deadlock
        if apt.user_checked_in_at is not None and apt.user_joined_session_at is None:
            apt.user_joined_session_at = apt.user_checked_in_at
        if apt.expert_checked_in_at is not None and apt.expert_joined_session_at is None:
            apt.expert_joined_session_at = apt.expert_checked_in_at

        apt.last_heartbeat_at = current

        # Start official timer ONLY when BOTH sides have joined/confirmed!
        if apt.user_joined_session_at and apt.expert_joined_session_at:
            if apt.session_started_at is None:
                apt.session_started_at = current
            if apt.status in ("requested", "pending", "accepted", "confirmed"):
                apt.status = "in_progress"
            # Automatically release Escrow if still HELD_IN_ESCROW (same key as check-in for idempotency)
            if apt.payment_status == "HELD_IN_ESCROW" and apt.price_vnd > 0 and pro is not None:
                EscrowService._release_escrow_internal(
                    db,
                    apt,
                    pro,
                    amount_vnd=int(apt.price_vnd),
                    idempotency_key=f"escrow_release:{apt.id}",
                    note="Giải ngân tự động khi cả hai bên xác nhận bắt đầu phiên tham vấn.",
                    now=current,
                )
            if not was_started:
                fmt_raw = (apt.format or "").strip().lower()
                is_offline = fmt_raw == "offline" or (apt.session_type == "OFFLINE_PAID" and fmt_raw != "online")
                mode_lbl = "trực tiếp (Offline)" if is_offline else "trực tuyến (Online)"
                thread = SessionTimerService.get_or_create_thread(
                    db,
                    user_id=apt.user_id,
                    professional_id=apt.professional_id,
                    appointment=apt,
                    policy=policy,
                    reopen_if_paused=True,
                )
                SessionTimerService.insert_system_notice(
                    db,
                    appointment=apt,
                    thread=thread,
                    content=f"Cả hai bên đã xác nhận tham gia. Phiên tham vấn {mode_lbl} đã chính thức bắt đầu tính giờ!",
                    now=current,
                )

        db.commit()
        db.refresh(apt)

        snap = SessionTimerService.build_timer_snapshot(db, apt, now=current, pro=pro)
        snap["viewer_role"] = "professional" if is_expert else "user"

        recipients = [apt.user_id]
        if pro and pro.user_id:
            recipients.append(pro.user_id)
        realtime_chat_hub.publish_to_users(
            recipients,
            "session_state_updated",
            {
                "appointment_id": apt.id,
                "status": apt.status,
                "is_started": snap["is_started"],
                "both_joined": snap["both_joined"],
                "connection_state": snap["connection_state"],
                "server_now_utc": snap["server_now_utc"],
            },
        )
        return snap

    @staticmethod
    def record_heartbeat(
        db: Session,
        actor_user: User,
        appointment_id: str,
        *,
        now: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        """Server-authoritative checkpoint every ~20s so disconnects/crashes never lose overtime."""
        current = _utc_now(now)
        apt, pro, is_expert = SessionTimerService._assert_participant(db, actor_user, appointment_id)
        policy = EscrowService.get_or_create_policy(db)

        snap = SessionTimerService.build_timer_snapshot(db, apt, now=current, policy=policy, pro=pro)

        if snap["is_started"] and not snap["is_ended"]:
            apt.last_heartbeat_at = current
            if snap["overtime_seconds"] > int(apt.overtime_seconds or 0):
                apt.overtime_seconds = int(snap["overtime_seconds"])

            if snap["is_time_up"] and apt.time_up_notified_at is None:
                apt.time_up_notified_at = current
                SessionTimerService._dispatch_time_up_events(db, apt, pro, now=current)

            db.commit()
            db.refresh(apt)
            snap = SessionTimerService.build_timer_snapshot(db, apt, now=current, policy=policy, pro=pro)

        snap["viewer_role"] = "professional" if is_expert else "user"
        return snap

    @staticmethod
    def _dispatch_time_up_events(
        db: Session,
        apt: Appointment,
        pro: Optional[Professional],
        *,
        now: Optional[datetime] = None,
    ) -> None:
        current = _utc_now(now)
        if apt.session_type == "CHAT_FREE":
            thread = SessionTimerService.get_or_create_thread(
                db,
                user_id=apt.user_id,
                professional_id=apt.professional_id,
                appointment=apt,
            )
            SessionTimerService.insert_system_notice(
                db,
                appointment=apt,
                thread=thread,
                content=SYSTEM_MSG_TIME_UP,
                now=current,
            )
        else:
            create_notification_from_template(db, user_id=apt.user_id, template_key="session_time_up")
            send_push_to_user(
                db,
                apt.user_id,
                title="Đã hết thời gian đặt lịch",
                body="Từ thời điểm này hệ thống bắt đầu ghi nhận thời gian phát sinh.",
                route=f"/features/session-live?appointmentId={apt.id}",
            )
            if pro and pro.user_id:
                create_notification_from_template(db, user_id=pro.user_id, template_key="session_time_up")
                send_push_to_user(
                    db,
                    pro.user_id,
                    title="Đã hết thời gian đặt lịch",
                    body="Từ thời điểm này hệ thống bắt đầu ghi nhận thời gian phát sinh.",
                    route=f"/features/session-live?appointmentId={apt.id}",
                )
            recipients = [apt.user_id]
            if pro and pro.user_id:
                recipients.append(pro.user_id)
            realtime_chat_hub.publish_to_users(
                recipients,
                "session_time_up",
                {
                    "appointment_id": apt.id,
                    "session_type": apt.session_type,
                    "message": "Thời gian đặt lịch đã hết. Từ thời điểm này hệ thống bắt đầu tính thời gian phát sinh.",
                    "server_now_utc": _utc_iso(current),
                },
            )

    @staticmethod
    def end_session(
        db: Session,
        actor_user: User,
        appointment_id: str,
        *,
        now: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        """Ends an active session idempotently, locks overtime_seconds, and prepares expert overtime decision."""
        current = _utc_now(now)
        apt, pro, is_expert = SessionTimerService._assert_participant(
            db, actor_user, appointment_id, require_verified_expert=True
        )
        policy = EscrowService.get_or_create_policy(db)

        if apt.status in ("cancelled", "declined", "expert_no_show", "user_no_show", "expired_no_show"):
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Lịch hẹn đã bị hủy hoặc đóng, không thể kết thúc phiên.",
            )
        if apt.payment_status == "PENDING_PAYMENT":
            raise AppException(
                status_code=402,
                code=ErrorCode.OVERDUE_OVERTIME,
                message="Lịch hẹn chưa được thanh toán vào Ví tạm giữ (Escrow), không thể hoàn tất phiên.",
            )
        if apt.payment_status == "DISPUTED":
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Lịch hẹn đang có tranh chấp đóng băng Escrow, không thể tự kết thúc phiên.",
            )
        if apt.session_ended_at is None:
            if apt.session_type == "CHAT_FREE":
                if not is_expert:
                    raise AppException(
                        status_code=403,
                        code=ErrorCode.AUTH_FORBIDDEN,
                        message="Chỉ chuyên gia mới có thể chốt kết thúc phiên nhắn tin miễn phí.",
                    )
                sched_start = _to_utc(apt.scheduled_at)
                before_min = int(policy.checkin_open_before_minutes or 15)
                if (
                    sched_start is not None
                    and current < (sched_start - timedelta(minutes=before_min))
                    and apt.session_started_at is None
                ):
                    raise AppException(
                        status_code=409,
                        code=ErrorCode.IDEMPOTENCY_CONFLICT,
                        message=f"Chưa đến giờ hẹn lịch nhắn tin miễn phí (mở từ {before_min} phút trước giờ hẹn), không thể kết thúc sớm.",
                    )
            elif (
                apt.session_started_at is None
                and apt.status != "in_progress"
            ):
                raise AppException(
                    status_code=409,
                    code=ErrorCode.IDEMPOTENCY_CONFLICT,
                    message="Phiên tham vấn chưa bắt đầu (cần cả hai bên xác nhận bắt đầu trước khi kết thúc).",
                )
            # Compute final elapsed/overtime before freezing session_ended_at
            pre_snap = SessionTimerService.build_timer_snapshot(db, apt, now=current, policy=policy, pro=pro)
            apt.overtime_seconds = max(int(apt.overtime_seconds or 0), int(pre_snap["overtime_seconds"] or 0))
            apt.session_ended_at = current
            apt.last_heartbeat_at = current
            if apt.status not in ("cancelled", "declined"):
                apt.status = "completed"

            hourly_rate = int(getattr(pro, "hourly_rate_vnd", 0) or 0) if pro else 0
            quote = calculate_overtime_quote(apt.overtime_seconds, hourly_rate, policy)
            if apt.session_type != "CHAT_FREE" and quote["billable_minutes"] > 0 and quote["suggested_amount_vnd"] > 0:
                if apt.overtime_status in ("NONE", "", None):
                    apt.overtime_status = "PENDING_EXPERT_DECISION"
            else:
                if apt.overtime_status in ("NONE", "", None):
                    apt.overtime_status = "COMPLETED_NO_OVERTIME"

            elapsed_min = int(round(int(pre_snap["elapsed_seconds"] or 0) / 60.0))
            booked_min = int(pre_snap["duration_minutes"] or 30)
            ended_early = bool(
                apt.session_type != "CHAT_FREE"
                and int(pre_snap["elapsed_seconds"] or 0) < max(60, int(pre_snap["duration_seconds"] or 1800) - 60)
            )
            actor_label = "Chuyên gia" if is_expert else "Người dùng"
            notice_text = (
                f"{actor_label} đã kết thúc phiên tham vấn (thời lượng thực tế {elapsed_min}/{booked_min} phút). "
                + (
                    "Lưu ý: Phiên kết thúc sớm hơn gói đã đặt — người dùng có thể gửi khiếu nại/hoàn tiền hoặc đánh giá ngay tại mục Tổng quan phiên."
                    if ended_early
                    else "Cảm ơn hai bên đã hoàn tất buổi tham vấn. Người dùng có thể xem chi tiết phiên và gửi đánh giá."
                )
            )
            thread = SessionTimerService.get_or_create_thread(
                db,
                user_id=apt.user_id,
                professional_id=apt.professional_id,
                appointment=apt,
                policy=policy,
            )
            from app.services.expert_slot_service import ExpertSlotService

            ExpertSlotService._pause_thread_if_no_other_active(
                db,
                apt,
                paused_by_role="professional" if is_expert else "user",
            )
            SessionTimerService.insert_system_notice(
                db,
                appointment=apt,
                thread=thread,
                content=notice_text,
                now=current,
            )
            peer_uid = apt.user_id if is_expert else (pro.user_id if pro else None)
            if peer_uid:
                send_push_to_user(
                    db,
                    peer_uid,
                    title="Phiên tham vấn đã kết thúc",
                    body=notice_text[:140],
                    route="/features/sessions",
                )

            db.commit()
            db.refresh(apt)

            recipients = [apt.user_id]
            if pro and pro.user_id:
                recipients.append(pro.user_id)
            realtime_chat_hub.publish_to_users(
                recipients,
                "session_state_updated",
                {
                    "appointment_id": apt.id,
                    "status": apt.status,
                    "is_started": True,
                    "is_ended": True,
                    "connection_state": "ENDED",
                    "server_now_utc": _utc_iso(current),
                },
            )

        snap = SessionTimerService.build_timer_snapshot(db, apt, now=current, policy=policy, pro=pro)
        snap["viewer_role"] = "professional" if is_expert else "user"
        return snap

    @staticmethod
    def decide_overtime(
        db: Session,
        actor_user: User,
        appointment_id: str,
        *,
        action: str,
        final_amount_vnd: Optional[int] = None,
        now: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        """Expert decides CHARGE or WAIVE overtime after session ends (idempotent, anti-overcharge)."""
        current = _utc_now(now)
        apt, pro, is_expert = SessionTimerService._assert_participant(
            db, actor_user, appointment_id, require_verified_expert=True
        )
        if not is_expert:
            raise AppException(
                status_code=403,
                code=ErrorCode.AUTH_FORBIDDEN,
                message="Chỉ chuyên gia của phiên tham vấn mới được chốt phí quá giờ.",
            )
        if apt.session_type == "CHAT_FREE":
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Lịch hỗ trợ nhắn tin miễn phí (0đ) không áp dụng tính phí quá giờ.",
            )

        act = (action or "").strip().upper()
        if act not in ("CHARGE", "WAIVE"):
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Hành động chỉ chấp nhận CHARGE (Tính thêm tiền) hoặc WAIVE (Không tính phí).",
            )

        # Ensure session is ended so overtime_seconds is frozen
        if apt.session_ended_at is None:
            SessionTimerService.end_session(db, actor_user, appointment_id, now=current)
            db.refresh(apt)

        policy = EscrowService.get_or_create_policy(db)
        hourly_rate = int(getattr(pro, "hourly_rate_vnd", 0) or 0) if pro else 0
        quote = calculate_overtime_quote(int(apt.overtime_seconds or 0), hourly_rate, policy)

        existing = (
            db.query(OvertimeInvoice)
            .filter(OvertimeInvoice.appointment_id == apt.id)
            .first()
        )
        if existing is not None:
            snap = SessionTimerService.build_timer_snapshot(db, apt, now=current, policy=policy, pro=pro)
            snap["viewer_role"] = "professional"
            snap["idempotent_replay"] = True
            return snap

        if act == "WAIVE" or quote["suggested_amount_vnd"] <= 0 or (final_amount_vnd is not None and int(final_amount_vnd) == 0):
            apt.overtime_status = "COMPLETED_NO_OVERTIME"
            db.commit()
            db.refresh(apt)
            snap = SessionTimerService.build_timer_snapshot(db, apt, now=current, policy=policy, pro=pro)
            snap["viewer_role"] = "professional"
            return snap

        # act == "CHARGE"
        suggested = int(quote["suggested_amount_vnd"])
        amount = suggested if final_amount_vnd is None else int(final_amount_vnd)
        if amount <= 0:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Số tiền tính thêm phải lớn hơn 0đ (hoặc chọn Không tính phí phát sinh).",
            )
        if amount > suggested:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message=f"Số tiền tính thêm ({amount:,}đ) không được vượt quá mức gợi ý chuẩn ({suggested:,}đ).",
            )

        inv = OvertimeInvoice(
            appointment_id=apt.id,
            user_id=apt.user_id,
            professional_id=apt.professional_id,
            overtime_seconds=int(apt.overtime_seconds or 0),
            billable_minutes=int(quote["billable_minutes"]),
            suggested_amount_vnd=suggested,
            final_amount_vnd=amount,
            status="UNPAID_OVERTIME",
            booking_unlock_override=False,
            due_at=current + timedelta(days=7),
            created_at=current,
            updated_at=current,
        )
        db.add(inv)
        apt.overtime_status = "BILLED_UNPAID"
        create_notification_from_template(
            db,
            user_id=apt.user_id,
            template_key="overtime_billed_user",
        )
        send_push_to_user(
            db,
            apt.user_id,
            title="Phát sinh phí quá giờ tham vấn",
            body=f"Phiên vừa qua phát sinh {quote['billable_minutes']} phút tính phí ({amount:,} VNĐ). Vui lòng thanh toán để đặt lịch tiếp theo.",
            route="/features/checkout?mode=debt",
        )
        db.commit()
        db.refresh(apt)

        snap = SessionTimerService.build_timer_snapshot(db, apt, now=current, policy=policy, pro=pro)
        snap["viewer_role"] = "professional"
        return snap

    # ------------------------------------------------------------------
    # Ops Admin: Live Session Monitor & Thread Interventions
    # ------------------------------------------------------------------
    @staticmethod
    def admin_list_live_sessions(
        db: Session,
        *,
        now: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        current = _utc_now(now)
        policy = EscrowService.get_or_create_policy(db)
        alert_threshold_sec = int(policy.max_overtime_alert_minutes or 60) * 60

        live_apts = (
            db.query(Appointment)
            .filter(
                Appointment.status.in_(["in_progress", "accepted", "confirmed"]),
                Appointment.session_started_at.isnot(None),
                Appointment.session_ended_at.is_(None),
            )
            .order_by(Appointment.session_started_at.asc())
            .all()
        )
        active_threads = (
            db.query(ConsultationThread)
            .order_by(ConsultationThread.updated_at.desc())
            .limit(60)
            .all()
        )

        # Load readable names (metadata only — never decrypt messages here)
        user_ids = {a.user_id for a in live_apts} | {t.user_id for t in active_threads}
        pro_ids = {a.professional_id for a in live_apts} | {t.professional_id for t in active_threads}

        users_by_id: Dict[str, User] = {}
        if user_ids:
            for u in (
                db.query(User)
                .options(joinedload(User.identity_vault), joinedload(User.profile))
                .filter(User.id.in_(list(user_ids)))
                .all()
            ):
                users_by_id[u.id] = u

        pros_by_id: Dict[str, Professional] = {}
        if pro_ids:
            for p in (
                db.query(Professional)
                .options(joinedload(Professional.user).joinedload(User.identity_vault))
                .filter(Professional.id.in_(list(pro_ids)))
                .all()
            ):
                pros_by_id[p.id] = p

        sessions_out: List[Dict[str, Any]] = []
        for a in live_apts:
            pro = pros_by_id.get(a.professional_id)
            snap = SessionTimerService.build_timer_snapshot(db, a, now=current, policy=policy, pro=pro)
            c_name = _resolve_user_name(users_by_id.get(a.user_id), "Khách hàng")
            p_name = _resolve_user_name(pro.user if pro else None, pro.title if pro else "Chuyên gia")
            is_stuck_alert = snap["overtime_seconds"] >= alert_threshold_sec
            sessions_out.append(
                {
                    **snap,
                    "client_name": c_name,
                    "professional_name": p_name,
                    "session_label": f"{c_name} ↔ {p_name}",
                    "is_overtime_alert": is_stuck_alert,
                }
            )

        threads_out: List[Dict[str, Any]] = []
        for t in active_threads:
            pro = pros_by_id.get(t.professional_id)
            c_name = _resolve_user_name(users_by_id.get(t.user_id), "Khách hàng")
            p_name = _resolve_user_name(pro.user if pro else None, pro.title if pro else "Chuyên gia")
            auto_p = _to_utc(t.auto_pause_at)
            overdue_autopause = bool(t.status == "ACTIVE" and auto_p is not None and current >= auto_p)
            threads_out.append(
                {
                    "id": t.id,
                    "user_id": t.user_id,
                    "professional_id": t.professional_id,
                    "client_name": c_name,
                    "professional_name": p_name,
                    "thread_label": f"{c_name} ↔ {p_name}",
                    "status": t.status,
                    "active_appointment_id": t.active_appointment_id,
                    "paused_at": _utc_iso(t.paused_at),
                    "paused_by_role": t.paused_by_role,
                    "auto_pause_at": _utc_iso(t.auto_pause_at),
                    "last_message_at": _utc_iso(t.last_message_at),
                    "overdue_autopause": overdue_autopause,
                }
            )

        return {
            "server_now_utc": _utc_iso(current),
            "max_overtime_alert_minutes": int(policy.max_overtime_alert_minutes or 60),
            "live_sessions": sessions_out,
            "stuck_alerts_count": sum(1 for s in sessions_out if s["is_overtime_alert"]),
            "consultation_threads": threads_out,
        }

    @staticmethod
    def admin_force_end_session(
        db: Session,
        admin_user: User,
        appointment_id: str,
        *,
        reason: str,
        now: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        clean_reason = (reason or "").strip()
        if len(clean_reason) < 10:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Vui lòng nhập lý do tối thiểu 10 ký tự để lưu Nhật ký Audit.",
            )
        current = _utc_now(now)
        apt = db.query(Appointment).filter(Appointment.id == appointment_id).first()
        if not apt:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy lịch hẹn.",
            )
        if apt.payment_status == "DISPUTED":
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Lịch hẹn đang ở trạng thái tranh chấp (DISPUTED). Vui lòng phân xử qua mục Tranh chấp.",
            )

        pro = db.query(Professional).filter(Professional.id == apt.professional_id).first()
        # Prevent stranding HELD_IN_ESCROW when force-ending a stuck session
        if apt.payment_status == "HELD_IN_ESCROW" and int(apt.price_vnd or 0) > 0:
            if apt.session_started_at is not None or (apt.user_joined_session_at and apt.expert_joined_session_at):
                EscrowService._release_escrow_internal(
                    db,
                    apt,
                    pro,
                    amount_vnd=int(apt.price_vnd),
                    idempotency_key=f"escrow_release:{apt.id}",
                    note=f"Giải ngân khi Ops Admin buộc kết thúc phiên đã diễn ra: {clean_reason}",
                    now=current,
                )
            else:
                EscrowService._refund_escrow_internal(
                    db,
                    apt,
                    pro,
                    amount_vnd=int(apt.price_vnd),
                    idempotency_key=f"escrow_refund:{apt.id}",
                    note=f"Hoàn tiền khi Ops Admin buộc kết thúc phiên chưa bắt đầu: {clean_reason}",
                    now=current,
                )

        apt.session_ended_at = apt.session_ended_at or current
        apt.status = "completed"
        if apt.overtime_status in ("NONE", "PENDING_EXPERT_DECISION", "", None):
            apt.overtime_status = "COMPLETED_NO_OVERTIME"

        db.add(
            AdminAuditLog(
                actor_user_id=admin_user.id,
                action="admin_force_end_session",
                target_user_id=apt.user_id,
                role="ops_admin",
                detail=validate_audit_detail(
                    {
                        "source": "live_session_monitor",
                        "decision": "FORCE_END_SESSION",
                        "reason": clean_reason,
                        "target_id": apt.id,
                    }
                ),
                created_at=utc_now(),
            )
        )
        create_notification_from_template(
            db, user_id=apt.user_id, template_key="session_force_ended_admin"
        )
        if pro and pro.user_id:
            create_notification_from_template(
                db, user_id=pro.user_id, template_key="session_force_ended_admin"
            )
        db.commit()
        db.refresh(apt)
        return SessionTimerService.build_timer_snapshot(db, apt, now=current, pro=pro)

    @staticmethod
    def admin_update_thread_status(
        db: Session,
        admin_user: User,
        thread_id: str,
        *,
        action: str,
        reason: str,
        now: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        clean_reason = (reason or "").strip()
        if len(clean_reason) < 10:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Vui lòng nhập lý do tối thiểu 10 ký tự để lưu Nhật ký Audit.",
            )
        act = (action or "").strip().upper()
        if act not in ("PAUSE", "REOPEN"):
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Hành động chỉ chấp nhận PAUSE hoặc REOPEN.",
            )

        current = _utc_now(now)
        thread = db.query(ConsultationThread).filter(ConsultationThread.id == thread_id).first()
        if not thread:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy phòng trò chuyện.",
            )

        if act == "PAUSE":
            thread.status = "PAUSED_BETWEEN_SESSIONS"
            thread.paused_at = current
            thread.paused_by_role = "admin"
        else:
            policy = EscrowService.get_or_create_policy(db)
            thread.status = "ACTIVE"
            thread.paused_at = None
            thread.paused_by_role = None
            thread.auto_pause_at = current + timedelta(hours=int(policy.chat_auto_pause_hours or 8))
        thread.updated_at = current

        db.add(
            AdminAuditLog(
                actor_user_id=admin_user.id,
                action="admin_update_consultation_thread",
                target_user_id=thread.user_id,
                role="ops_admin",
                detail=validate_audit_detail(
                    {
                        "source": "live_session_monitor",
                        "decision": f"THREAD_{act}",
                        "reason": clean_reason,
                        "target_id": thread.id,
                    }
                ),
                created_at=utc_now(),
            )
        )
        db.commit()
        db.refresh(thread)
        return {
            "id": thread.id,
            "status": thread.status,
            "paused_at": _utc_iso(thread.paused_at),
            "paused_by_role": thread.paused_by_role,
            "auto_pause_at": _utc_iso(thread.auto_pause_at),
        }

    # ------------------------------------------------------------------
    # Unified Session Overview & Detail History (User & Professional)
    # ------------------------------------------------------------------
    @staticmethod
    def get_sessions_overview(
        db: Session,
        actor_user: User,
        *,
        scope: str = "auto",
        limit: int = 50,
        now: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        """Returns comprehensive session KPIs and detailed session records for User or Professional."""
        from app.models.professional import BookingDispute, ExpertAppointmentNote, ExpertReview

        current = _utc_now(now)
        policy = EscrowService.get_or_create_policy(db)
        my_pro = db.query(Professional).filter(Professional.user_id == actor_user.id).first()
        has_pro = my_pro is not None

        req_scope = (scope or "auto").strip().lower()
        if req_scope == "professional" and has_pro:
            effective_scope = "professional"
        elif req_scope == "user":
            effective_scope = "user"
        else:
            effective_scope = "professional" if has_pro else "user"

        q = db.query(Appointment).options(
            joinedload(Appointment.professional),
            joinedload(Appointment.user).joinedload(User.identity_vault),
            joinedload(Appointment.user).joinedload(User.profile),
        )
        if effective_scope == "professional" and my_pro is not None:
            apts = (
                q.filter(Appointment.professional_id == my_pro.id)
                .order_by(Appointment.scheduled_at.desc(), Appointment.created_at.desc())
                .limit(limit)
                .all()
            )
        else:
            apts = (
                q.filter(Appointment.user_id == actor_user.id)
                .order_by(Appointment.scheduled_at.desc(), Appointment.created_at.desc())
                .limit(limit)
                .all()
            )

        apt_ids = [a.id for a in apts]
        notes_by_apt: Dict[str, ExpertAppointmentNote] = {}
        reviews_by_apt: Dict[str, ExpertReview] = {}
        disputes_by_apt: Dict[str, List[BookingDispute]] = {}
        if apt_ids:
            for n in db.query(ExpertAppointmentNote).filter(ExpertAppointmentNote.appointment_id.in_(apt_ids)).all():
                notes_by_apt[n.appointment_id] = n
            for r in db.query(ExpertReview).filter(ExpertReview.appointment_id.in_(apt_ids)).all():
                reviews_by_apt[r.appointment_id] = r
            for d in db.query(BookingDispute).filter(BookingDispute.appointment_id.in_(apt_ids)).all():
                disputes_by_apt.setdefault(d.appointment_id, []).append(d)

        items: List[Dict[str, Any]] = []
        completed_count = 0
        active_count = 0
        upcoming_count = 0
        early_ended_count = 0
        overtime_count = 0
        total_actual_minutes = 0
        total_booked_minutes = 0
        total_amount_vnd = 0
        offline_count = 0
        online_count = 0

        for a in apts:
            if a.status in ("requested", "pending", "accepted", "confirmed") and a.session_started_at is None:
                if EscrowService.settle_appointment_no_show_if_due(db, a, now=current):
                    db.refresh(a)
            pro = a.professional
            snap = SessionTimerService.build_timer_snapshot(db, a, now=current, policy=policy, pro=pro)
            note = notes_by_apt.get(a.id)
            rev = reviews_by_apt.get(a.id)
            disp_list = disputes_by_apt.get(a.id, [])
            open_disp = next((d for d in disp_list if d.status in ("OPEN", "UNDER_REVIEW")), None)

            actual_min = int(round(int(snap["elapsed_seconds"] or 0) / 60.0)) if snap["is_started"] else 0
            booked_min = int(snap["duration_minutes"] or 30)
            is_offline = snap["delivery_mode"] == "offline"

            if is_offline:
                offline_count += 1
            else:
                online_count += 1
            if a.status == "completed":
                completed_count += 1
                total_actual_minutes += actual_min
                total_booked_minutes += booked_min
                total_amount_vnd += int(a.price_vnd or 0)
            elif a.status == "in_progress":
                active_count += 1
            elif a.status in ("requested", "pending", "accepted", "confirmed"):
                upcoming_count += 1
            if snap.get("ended_early"):
                early_ended_count += 1
            if int(snap.get("overtime_seconds") or 0) > 0:
                overtime_count += 1

            # Privacy-respecting peer display name
            if effective_scope == "professional":
                peer_name = _resolve_user_name(a.user, "Khách hàng") if a.agreed_share else "Khách hàng (Ẩn danh)"
            else:
                peer_name = pro.title if pro else "Chuyên gia"

            items.append(
                {
                    "appointment_id": a.id,
                    "professional_id": a.professional_id,
                    "professional_title": pro.title if pro else "Chuyên gia",
                    "peer_name": peer_name,
                    "session_type": a.session_type,
                    "format": snap["format"],
                    "delivery_mode": snap["delivery_mode"],
                    "timing_mode": snap["timing_mode"],
                    "location_text": a.location_text,
                    "status": a.status,
                    "payment_status": a.payment_status,
                    "price_vnd": int(a.price_vnd or 0),
                    "scheduled_at": snap["scheduled_at"],
                    "scheduled_end_at": snap["scheduled_end_at"],
                    "duration_minutes_total": booked_min,
                    "actual_duration_minutes": actual_min,
                    "elapsed_seconds": snap["elapsed_seconds"],
                    "remaining_seconds": snap["remaining_seconds"],
                    "overtime_seconds": snap["overtime_seconds"],
                    "overtime_status": snap["overtime_status"],
                    "overtime_invoice": snap["overtime_invoice"],
                    "user_checked_in_at": _utc_iso(a.user_checked_in_at),
                    "expert_checked_in_at": _utc_iso(a.expert_checked_in_at),
                    "session_started_at": snap["session_started_at"],
                    "session_ended_at": snap["session_ended_at"],
                    "can_start_now": snap["can_start_now"],
                    "start_window_opens_at": snap["start_window_opens_at"],
                    "start_window_closes_at": snap["start_window_closes_at"],
                    "start_block_code": snap["start_block_code"],
                    "start_blocked_reason": snap["start_blocked_reason"],
                    "no_show_outcome": snap["no_show_outcome"],
                    "ended_early": snap["ended_early"],
                    "connection_state": snap["connection_state"],
                    "has_open_dispute": open_disp is not None,
                    "disputes_count": len(disp_list),
                    "notes": a.notes,
                    "summary_shareable": note.summary_shareable if note else None,
                    "follow_up_plan": note.follow_up_plan if note else None,
                    "my_review": (
                        {
                            "rating": rev.rating,
                            "comment": rev.comment,
                            "moderation_status": rev.moderation_status,
                        }
                        if rev
                        else None
                    ),
                }
            )

        return {
            "scope": effective_scope,
            "has_professional_profile": has_pro,
            "kpis": {
                "total_sessions": len(items),
                "completed_sessions": completed_count,
                "active_sessions": active_count,
                "upcoming_sessions": upcoming_count,
                "early_ended_sessions": early_ended_count,
                "overtime_sessions": overtime_count,
                "offline_sessions": offline_count,
                "online_sessions": online_count,
                "total_actual_minutes": total_actual_minutes,
                "total_booked_minutes": total_booked_minutes,
                "total_amount_vnd": total_amount_vnd,
                "wallet_held_vnd": int(getattr(my_pro, "wallet_held_vnd", 0) or 0) if my_pro else 0,
                "wallet_available_vnd": int(getattr(my_pro, "wallet_available_vnd", 0) or 0) if my_pro else 0,
            },
            "items": items,
        }

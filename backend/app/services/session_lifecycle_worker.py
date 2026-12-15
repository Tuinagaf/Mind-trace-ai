"""PR 2 Deterministic Background Lifecycle Worker for Bookings, Session Timers, & Chat Auto-Pause.

Runs every 30s in FastAPI lifespan when ENV != "test", and exposes `run_lifecycle_tick(db, now)`
for 100% deterministic pytest execution and Ops Admin manual sweep.
"""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timedelta, timezone
from typing import Dict, Optional

from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.professional import Appointment, ConsultationThread, Professional
from app.services.escrow_service import EscrowService
from app.services.notification_service import create_notification_from_template
from app.services.push_sender import send_push_to_user
from app.services.session_timer_service import (
    SYSTEM_MSG_AUTO_PAUSED,
    SessionTimerService,
)

logger = logging.getLogger(__name__)


def _utc_now(now: Optional[datetime] = None) -> datetime:
    if now is None:
        return datetime.now(timezone.utc)
    return now.replace(tzinfo=timezone.utc) if now.tzinfo is None else now.astimezone(timezone.utc)


def _to_utc(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)


def run_lifecycle_tick(
    db: Session,
    *,
    now: Optional[datetime] = None,
) -> Dict[str, int]:
    """Single deterministic sweep handling PR 1 + PR 2 time-based transitions."""
    current = _utc_now(now)
    policy = EscrowService.get_or_create_policy(db)

    # 1. PR 1 sweeps: expired unpaid holds (10m) & no-shows (15m)
    escrow_summary = EscrowService.settle_all_due_appointments(db, now=current)

    counters: Dict[str, int] = {
        "PAYMENT_EXPIRED": int(escrow_summary.get("PAYMENT_EXPIRED", 0)),
        "EXPERT_NO_SHOW": int(escrow_summary.get("EXPERT_NO_SHOW", 0)),
        "USER_NO_SHOW": int(escrow_summary.get("USER_NO_SHOW", 0)),
        "EXPIRED_NO_SHOW": int(escrow_summary.get("EXPIRED_NO_SHOW", 0)),
        "START_NOTIFIED": 0,
        "TIME_UP_NOTIFIED": 0,
        "AUTO_PAUSED_THREADS": 0,
    }

    # 2. Exact scheduled start notification + CHAT_FREE auto-activation
    due_start = (
        db.query(Appointment)
        .filter(
            Appointment.status.in_(["accepted", "confirmed", "in_progress"]),
            Appointment.payment_status != "PENDING_PAYMENT",
            Appointment.scheduled_at.isnot(None),
            Appointment.start_notified_at.is_(None),
        )
        .all()
    )
    for apt in due_start:
        sched_start = _to_utc(apt.scheduled_at)
        if sched_start is None or current < sched_start:
            continue
        # Do not fire start notification for very old historical rows (>24h ago)
        if (current - sched_start) > timedelta(hours=24):
            apt.start_notified_at = current
            continue

        apt.start_notified_at = current
        pro = db.query(Professional).filter(Professional.id == apt.professional_id).first()

        if apt.session_type == "CHAT_FREE":
            if apt.session_started_at is None:
                apt.session_started_at = sched_start
            duration_min = max(1, int(apt.duration_minutes_total or 30))
            sched_end = _to_utc(apt.scheduled_end_at) or (sched_start + timedelta(minutes=duration_min))
            thread = SessionTimerService.get_or_create_thread(
                db,
                user_id=apt.user_id,
                professional_id=apt.professional_id,
                appointment=apt,
                policy=policy,
                reopen_if_paused=True,
            )
            thread.status = "ACTIVE"
            thread.active_appointment_id = apt.id
            thread.paused_at = None
            thread.paused_by_role = None
            thread.auto_pause_at = sched_end + timedelta(hours=int(policy.chat_auto_pause_hours or 8))
            thread.updated_at = current

        create_notification_from_template(db, user_id=apt.user_id, template_key="session_starting_now")
        send_push_to_user(
            db,
            apt.user_id,
            title="Đã đến giờ tham vấn",
            body="Lịch hẹn của bạn đã đến giờ bắt đầu. Hãy mở phòng ngay.",
            route=f"/consultation/{apt.id}"
            if apt.session_type == "CHAT_FREE"
            else f"/features/session-live?appointmentId={apt.id}",
        )
        if pro and pro.user_id:
            create_notification_from_template(db, user_id=pro.user_id, template_key="session_starting_now")
            send_push_to_user(
                db,
                pro.user_id,
                title="Đã đến giờ tham vấn",
                body="Lịch hẹn của bạn đã đến giờ bắt đầu.",
                route=f"/consultation/{apt.id}"
                if apt.session_type == "CHAT_FREE"
                else f"/features/session-live?appointmentId={apt.id}",
            )
        counters["START_NOTIFIED"] += 1

    # 3. Time-up check (CHAT_FREE System Message / Paid Popup notification)
    active_for_timeup = (
        db.query(Appointment)
        .filter(
            Appointment.status.in_(["accepted", "confirmed", "in_progress"]),
            Appointment.session_ended_at.is_(None),
            Appointment.time_up_notified_at.is_(None),
        )
        .all()
    )
    for apt in active_for_timeup:
        duration_min = max(1, int(apt.duration_minutes_total or 30))
        anchor = _to_utc(apt.session_started_at)
        if anchor is None and apt.session_type == "CHAT_FREE":
            anchor = _to_utc(apt.scheduled_at)
        if anchor is None:
            continue
        planned_end = anchor + timedelta(minutes=duration_min)
        if current < planned_end:
            continue

        apt.time_up_notified_at = current
        elapsed_ot = max(0, int((current - planned_end).total_seconds()))
        if elapsed_ot > int(apt.overtime_seconds or 0):
            apt.overtime_seconds = elapsed_ot
        pro = db.query(Professional).filter(Professional.id == apt.professional_id).first()
        SessionTimerService._dispatch_time_up_events(db, apt, pro, now=current)
        counters["TIME_UP_NOTIFIED"] += 1

    # 4. Safe Auto-Pause for ACTIVE consultation threads past `auto_pause_at` (default 8h)
    active_threads = (
        db.query(ConsultationThread)
        .filter(
            ConsultationThread.status == "ACTIVE",
            ConsultationThread.auto_pause_at.isnot(None),
        )
        .all()
    )
    for thread in active_threads:
        ap_at = _to_utc(thread.auto_pause_at)
        if ap_at is None or current < ap_at:
            continue
        thread.status = "PAUSED_BETWEEN_SESSIONS"
        thread.paused_at = current
        thread.paused_by_role = "system_auto"
        thread.updated_at = current

        apt = None
        if thread.active_appointment_id:
            apt = db.query(Appointment).filter(Appointment.id == thread.active_appointment_id).first()
        if apt is not None:
            if apt.session_type == "CHAT_FREE" and apt.status in ("accepted", "confirmed", "in_progress"):
                apt.status = "completed"
                apt.session_ended_at = apt.session_ended_at or current
                apt.overtime_status = "COMPLETED_NO_OVERTIME"
            SessionTimerService.insert_system_notice(
                db,
                appointment=apt,
                thread=thread,
                content=SYSTEM_MSG_AUTO_PAUSED,
                now=current,
            )
            create_notification_from_template(
                db,
                user_id=thread.user_id,
                template_key="session_chat_paused",
            )
        counters["AUTO_PAUSED_THREADS"] += 1

    db.commit()
    return counters


async def lifecycle_worker_loop(session_factory, interval_seconds: int = 30) -> None:
    """Lightweight asyncio loop running in FastAPI lifespan (disabled in ENV=test)."""
    if (settings.ENV or "").lower() == "test":
        return
    logger.info("PR 2 Session Lifecycle Worker started (interval=%ss)", interval_seconds)
    tick_counter = 0
    while True:
        try:
            await asyncio.sleep(interval_seconds)
            tick_counter += 1
            db = session_factory()
            try:
                res = run_lifecycle_tick(db)
                if any(v > 0 for v in res.values()):
                    logger.info("Lifecycle tick actions: %s", res)
                if tick_counter % 30 == 0:
                    from app.services.proactive_checkin_service import run_proactive_checkin_sweep

                    proactive_sent = run_proactive_checkin_sweep(db)
                    if proactive_sent > 0:
                        logger.info("Proactive AI friend check-ins sent: %s", proactive_sent)
            finally:
                db.close()
        except asyncio.CancelledError:
            logger.info("PR 2 Session Lifecycle Worker stopped.")
            break
        except Exception as exc:
            logger.warning("Lifecycle worker tick error (will retry): %s", exc)

"""Idempotent 24h / 1h Appointment Reminder Service (Đợt 3 — Mục f).

Generates fixed-template, zero-PII in-app reminder notifications for upcoming `accepted`
appointments within 24 hours (`reminder_24h`) or 1 hour (`reminder_1h`) for both the
client and the verified professional, without duplicating notifications on repeated polls.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy import or_
from sqlalchemy.orm import Session, joinedload

from app.models.professional import Appointment, Professional
from app.models.system import Notification
from app.services.notification_service import create_notification_from_template

REMINDER_24H_WINDOW_HOURS = 24
REMINDER_1H_WINDOW_HOURS = 1
DEDUPE_LOOKBACK_24H_HOURS = 24
DEDUPE_LOOKBACK_1H_HOURS = 2


def _to_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def sync_upcoming_appointment_reminders(
    db: Session,
    user_id: str,
    *,
    now: Optional[datetime] = None,
) -> Dict[str, Any]:
    """Check accepted appointments within 24h and emit idempotent fixed-template reminders."""
    current_time = _to_utc(now) if now is not None else datetime.now(timezone.utc)
    horizon_24h = current_time + timedelta(hours=REMINDER_24H_WINDOW_HOURS)

    my_pro = db.query(Professional).filter(Professional.user_id == user_id).first()
    ownership_filter = (
        or_(Appointment.user_id == user_id, Appointment.professional_id == my_pro.id)
        if my_pro is not None
        else (Appointment.user_id == user_id)
    )

    apts = (
        db.query(Appointment)
        .options(joinedload(Appointment.professional))
        .filter(
            ownership_filter,
            Appointment.status == "accepted",
            Appointment.scheduled_at.isnot(None),
        )
        .order_by(Appointment.scheduled_at.asc())
        .all()
    )

    upcoming: List[Dict[str, Any]] = []
    windows_needed: set[str] = set()

    for apt in apts:
        if apt.scheduled_at is None:
            continue
        sched_utc = _to_utc(apt.scheduled_at)
        if sched_utc <= current_time or sched_utc > horizon_24h:
            continue

        minutes_until = max(1, int((sched_utc - current_time).total_seconds() // 60))
        window = "1h" if minutes_until <= REMINDER_1H_WINDOW_HOURS * 60 else "24h"
        windows_needed.add(window)

        is_pro = my_pro is not None and apt.professional_id == my_pro.id
        upcoming.append(
            {
                "appointment_id": apt.id,
                "scheduled_at": sched_utc.isoformat(),
                "scheduled_time": apt.scheduled_time,
                "format": apt.format,
                "location_text": apt.location_text,
                "peer_title": "Người dùng" if is_pro else (apt.professional.title if apt.professional else "Chuyên gia"),
                "role": "professional" if is_pro else "user",
                "window": window,
                "minutes_until": minutes_until,
            }
        )

    generated_count = 0
    for window in sorted(windows_needed):
        notif_type = "reminder_1h" if window == "1h" else "reminder_24h"
        template_key = "appointment_reminder_1h" if window == "1h" else "appointment_reminder_24h"
        lookback_hours = DEDUPE_LOOKBACK_1H_HOURS if window == "1h" else DEDUPE_LOOKBACK_24H_HOURS
        lookback_cutoff = current_time - timedelta(hours=lookback_hours)

        existing = (
            db.query(Notification.id)
            .filter(
                Notification.user_id == user_id,
                Notification.notification_type == notif_type,
                Notification.created_at >= lookback_cutoff,
            )
            .first()
        )
        if existing is None:
            create_notification_from_template(
                db,
                user_id=user_id,
                template_key=template_key,
            )
            generated_count += 1

    if generated_count > 0:
        db.commit()

    return {
        "reminders": upcoming,
        "generated_count": generated_count,
    }

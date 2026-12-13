"""Non-blocking Expo Push Notification sender (zero PII in payload).

Reads active `DeviceToken` rows for a user and delivers safe system push notifications
with deep-link metadata (`data.route`). Automatically no-ops in ENV=test or when no
Expo push tokens are registered.
"""

from __future__ import annotations

import logging
from typing import Any, Dict, Optional

import httpx
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.user import DeviceToken

logger = logging.getLogger(__name__)

EXPO_PUSH_URL = "https://exp.host/--/api/v2/push/send"


def send_push_to_user(
    db: Session,
    user_id: str,
    *,
    title: str,
    body: str,
    route: Optional[str] = None,
    extra_data: Optional[Dict[str, Any]] = None,
) -> int:
    """Send safe Expo Push Notifications to all active Expo device tokens for user_id.

    Returns the number of push envelopes dispatched (0 in test env or when no Expo token exists).
    """
    if (settings.ENV or "").lower() == "test":
        return 0

    try:
        tokens = (
            db.query(DeviceToken)
            .filter(
                DeviceToken.user_id == user_id,
                DeviceToken.is_active.is_(True),
            )
            .all()
        )
    except Exception:
        return 0

    expo_tokens = [
        t.token
        for t in tokens
        if t.token and (t.token.startswith("ExponentPushToken[") or t.token.startswith("ExpoPushToken["))
    ]
    if not expo_tokens:
        return 0

    payload_data: Dict[str, Any] = {}
    if route:
        payload_data["route"] = route
    if extra_data:
        payload_data.update(extra_data)

    messages = [
        {
            "to": tok,
            "sound": "default",
            "title": title,
            "body": body,
            "data": payload_data,
        }
        for tok in expo_tokens
    ]
    try:
        with httpx.Client(timeout=4.0) as client:
            resp = client.post(
                EXPO_PUSH_URL,
                json=messages,
                headers={"Accept": "application/json", "Content-Type": "application/json"},
            )
            if resp.status_code >= 400:
                logger.warning("Expo push returned HTTP %s", resp.status_code)
                return 0
        return len(messages)
    except Exception as exc:
        logger.debug("Expo push dispatch skipped/failed: %s", exc)
        return 0

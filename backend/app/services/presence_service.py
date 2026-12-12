"""Lightweight in-process user presence (online indicator) & DM read-receipt tracker.

- Updates on every authenticated request (O(1), zero extra DB load) and SSE connect/disconnect.
- A user is considered `is_online=True` when holding an active SSE stream OR active within the last 120s.
- Also tracks per-(viewer, peer) last-read timestamps so unread badges clear immediately when opening a thread.
"""

from __future__ import annotations

import threading
from datetime import datetime, timedelta, timezone
from typing import Dict, Optional, Tuple

ONLINE_WINDOW_SECONDS = 120

_lock = threading.Lock()
_last_seen: Dict[str, datetime] = {}
_thread_read_at: Dict[Tuple[str, str], datetime] = {}


def _now_utc() -> datetime:
    return datetime.now(timezone.utc)


def touch_user(user_id: Optional[str]) -> None:
    if not user_id:
        return
    with _lock:
        _last_seen[user_id] = _now_utc()


def get_last_active_at(user_id: Optional[str]) -> Optional[datetime]:
    if not user_id:
        return None
    with _lock:
        return _last_seen.get(user_id)


def get_last_active_iso(user_id: Optional[str]) -> Optional[str]:
    dt = get_last_active_at(user_id)
    return dt.isoformat() if dt else None


def is_user_online(user_id: Optional[str]) -> bool:
    if not user_id:
        return False
    try:
        from app.services.realtime_chat import realtime_chat_hub

        if realtime_chat_hub.is_connected(user_id):
            return True
    except Exception:
        pass
    dt = get_last_active_at(user_id)
    if dt is None:
        return False
    return (_now_utc() - dt) <= timedelta(seconds=ONLINE_WINDOW_SECONDS)


def mark_thread_read(viewer_id: str, peer_id: str) -> None:
    if not viewer_id or not peer_id:
        return
    with _lock:
        _thread_read_at[(viewer_id, peer_id)] = _now_utc()


def get_thread_read_at(viewer_id: str, peer_id: str) -> Optional[datetime]:
    with _lock:
        return _thread_read_at.get((viewer_id, peer_id))

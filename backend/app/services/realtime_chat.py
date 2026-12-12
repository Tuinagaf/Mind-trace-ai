"""In-process thread-safe Server-Sent Events (SSE) pub/sub hub for realtime chat.

Supports both sync FastAPI endpoints (called in AnyIO worker threads) and async
SSE consumers running on the main uvicorn event loop via `loop.call_soon_threadsafe`.
"""

from __future__ import annotations

import asyncio
import json
import threading
from typing import Any, Dict, Iterable, List, Set, Tuple


class RealtimeChatHub:
    """Per-user asyncio.Queue broker for instant User<->User & User<->Expert chat updates."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._subscribers: Dict[str, Set[Tuple[asyncio.AbstractEventLoop, asyncio.Queue[str]]]] = {}

    def subscribe(self, user_id: str) -> Tuple[asyncio.AbstractEventLoop, asyncio.Queue[str]]:
        loop = asyncio.get_running_loop()
        queue: asyncio.Queue[str] = asyncio.Queue(maxsize=100)
        entry = (loop, queue)
        with self._lock:
            self._subscribers.setdefault(user_id, set()).add(entry)
        try:
            from app.services.presence_service import touch_user

            touch_user(user_id)
        except Exception:
            pass
        return entry

    def unsubscribe(
        self,
        user_id: str,
        entry: Tuple[asyncio.AbstractEventLoop, asyncio.Queue[str]],
    ) -> None:
        with self._lock:
            subs = self._subscribers.get(user_id)
            if not subs:
                return
            subs.discard(entry)
            if not subs:
                self._subscribers.pop(user_id, None)
        try:
            from app.services.presence_service import touch_user

            touch_user(user_id)
        except Exception:
            pass

    def is_connected(self, user_id: str) -> bool:
        with self._lock:
            return bool(self._subscribers.get(user_id))

    def publish_to_users(
        self,
        user_ids: Iterable[str],
        event_type: str,
        payload: Dict[str, Any],
    ) -> int:
        """Push a formatted SSE event to all active connections of the given users."""
        raw = f"event: {event_type}\ndata: {json.dumps(payload, ensure_ascii=False)}\n\n"
        targets: List[Tuple[asyncio.AbstractEventLoop, asyncio.Queue[str]]] = []
        unique_ids = {uid for uid in user_ids if uid}
        with self._lock:
            for uid in unique_ids:
                targets.extend(self._subscribers.get(uid, ()))

        delivered = 0
        for loop, queue in targets:
            if loop.is_closed():
                continue

            def _put_nowait(q: asyncio.Queue[str] = queue, msg: str = raw) -> None:
                try:
                    q.put_nowait(msg)
                except asyncio.QueueFull:
                    try:
                        q.get_nowait()
                        q.put_nowait(msg)
                    except Exception:
                        pass

            try:
                loop.call_soon_threadsafe(_put_nowait)
                delivered += 1
            except RuntimeError:
                pass
        return delivered


realtime_chat_hub = RealtimeChatHub()

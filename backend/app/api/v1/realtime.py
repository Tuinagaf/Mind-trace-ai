"""Realtime SSE Chat Stream API (/api/v1/realtime/chat/stream).

Streams instant chat events (`social_message`, `social_friend_update`,
`consultation_message`) over Server-Sent Events using existing cookie/Bearer auth.
"""

from __future__ import annotations

import asyncio
import json

from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import StreamingResponse

from app.core.deps import get_current_user
from app.models.user import User
from app.services.realtime_chat import realtime_chat_hub

router = APIRouter(prefix="/realtime", tags=["Realtime Chat"])


@router.get("/chat/stream")
async def stream_realtime_chat(
    request: Request,
    once: bool = Query(False),
    current_user: User = Depends(get_current_user),
):
    """Mở kết nối SSE nhận tin nhắn thời gian thực cho Người dùng <-> Người dùng và Người dùng <-> Chuyên gia."""
    user_id = current_user.id
    entry = realtime_chat_hub.subscribe(user_id)
    _loop, queue = entry

    async def event_generator():
        try:
            connected_payload = json.dumps({"status": "connected", "user_id": user_id})
            yield f"event: connected\ndata: {connected_payload}\n\n"
            if once:
                return
            while True:
                if await request.is_disconnected():
                    break
                try:
                    msg = await asyncio.wait_for(queue.get(), timeout=20.0)
                    yield msg
                except asyncio.TimeoutError:
                    yield ": keepalive\n\n"
        except asyncio.CancelledError:
            pass
        finally:
            realtime_chat_hub.unsubscribe(user_id, entry)

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache, no-transform",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )

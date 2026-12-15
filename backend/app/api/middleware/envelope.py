"""Middleware gắn X-Request-ID, kiểm tra X-Client-Version (426) và bọc Envelope v1.1 cho /api/v1/*."""

import json
import uuid
from typing import Tuple

from fastapi import Request
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import Response

from app.core.config import settings
from app.core.exceptions import ErrorCode
from app.core.responses import error_envelope, ok


def _parse_semver(version_str: str) -> Tuple[int, ...]:
    parts = []
    for p in version_str.strip().split("."):
        digits = "".join(ch for ch in p if ch.isdigit())
        parts.append(int(digits) if digits else 0)
    while len(parts) < 3:
        parts.append(0)
    return tuple(parts[:3])


class EnvelopeAndRequestIDMiddleware(BaseHTTPMiddleware):
    async def dispatch(self, request: Request, call_next) -> Response:
        request_id = str(uuid.uuid4())
        request.state.request_id = request_id

        path = request.url.path
        is_api_v1 = path.startswith(settings.API_V1_STR) and path != f"{settings.API_V1_STR}/openapi.json"

        # Kiểm tra phiên bản client (426 UPGRADE_REQUIRED) trên /api/v1/* nếu có header X-Client-Version
        client_version = request.headers.get("X-Client-Version")
        if is_api_v1 and client_version:
            if _parse_semver(client_version) < _parse_semver(settings.MIN_SUPPORTED_VERSION):
                body = error_envelope(
                    code=ErrorCode.UPGRADE_REQUIRED,
                    message="Phiên bản ứng dụng đã cũ. Vui lòng cập nhật để tiếp tục.",
                    request_id=request_id,
                    details=None,
                    is_crisis_signal=False,
                )
                return JSONResponse(
                    status_code=426,
                    content=body,
                    headers={"X-Request-ID": request_id},
                )

        response = await call_next(request)
        response.headers["X-Request-ID"] = request_id
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
        if (settings.ENV or "").lower() == "production":
            response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")

        # Chỉ bọc Envelope v1.1 cho các endpoint /api/v1/* thành công (2xx) trả về JSON
        content_type = response.headers.get("content-type", "")
        if is_api_v1 and 200 <= response.status_code < 300 and "application/json" in content_type:
            raw_body = b""
            async for chunk in response.body_iterator:
                raw_body += chunk

            try:
                parsed = json.loads(raw_body.decode("utf-8")) if raw_body else None
            except Exception:
                return Response(
                    content=raw_body,
                    status_code=response.status_code,
                    headers=dict(response.headers),
                    media_type=response.media_type,
                )

            if isinstance(parsed, dict) and "success" in parsed:
                wrapped = parsed
            else:
                wrapped = ok(parsed)

            wrapped_resp = JSONResponse(
                status_code=response.status_code,
                content=wrapped,
            )
            for k_bytes, v_bytes in response.headers.raw:
                k = k_bytes.decode("latin-1")
                v = v_bytes.decode("latin-1")
                kl = k.lower()
                if kl in ("content-length", "content-type"):
                    continue
                if kl == "set-cookie":
                    wrapped_resp.headers.append(k, v)
                else:
                    wrapped_resp.headers[k] = v
            return wrapped_resp

        return response

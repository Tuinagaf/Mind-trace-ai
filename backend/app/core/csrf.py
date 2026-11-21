"""CSRF protection for web requests with active sessions."""

from fastapi import Request

from app.core.exceptions import AppException, ErrorCode
from app.core.security import constant_time_equals

MOBILE_PLATFORMS = {"ios", "android"}
SESSION_COOKIE_NAMES = ("csrf_token", "session_hint", "refresh_token")


def verify_web_csrf(request: Request) -> None:
    """Kiểm tra CSRF token cho mọi client không phải mobile (ios/android).

    - Bỏ qua mobile (ios/android).
    - Với web (hoặc platform thiếu/lạ, fail-closed): bắt buộc phải có ít nhất một
      cookie phiên trong SESSION_COOKIE_NAMES, nếu không → 403 AUTH_FORBIDDEN.
    - Bắt buộc X-CSRF-Token khớp với cookie csrf_token bằng constant_time_equals.
    """
    raw_platform = (request.headers.get("X-Client-Platform") or "web").strip().lower()
    if raw_platform in MOBILE_PLATFORMS:
        return

    has_web_session = any(request.cookies.get(name) for name in SESSION_COOKIE_NAMES)
    if not has_web_session:
        raise AppException(
            status_code=403,
            code=ErrorCode.AUTH_FORBIDDEN,
            message="Thiếu phiên cookie hợp lệ cho yêu cầu từ web.",
        )

    cookie_csrf = request.cookies.get("csrf_token") or ""
    header_csrf = request.headers.get("X-CSRF-Token") or ""

    if not cookie_csrf or not header_csrf or not constant_time_equals(cookie_csrf, header_csrf):
        raise AppException(
            status_code=403,
            code=ErrorCode.AUTH_FORBIDDEN,
            message="CSRF token không hợp lệ hoặc bị thiếu.",
        )

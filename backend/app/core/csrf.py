"""CSRF protection for web requests with active sessions."""

from fastapi import Request

from app.core.exceptions import AppException, ErrorCode
from app.core.security import constant_time_equals

MOBILE_PLATFORMS = {"ios", "android"}
SESSION_COOKIE_NAMES = ("csrf_token", "session_hint", "refresh_token")


def verify_web_csrf(request: Request) -> None:
    """Kiểm tra CSRF token cho client Web có session cookie.

    Bỏ qua mobile (ios/android).
    Bỏ qua nếu client Web không mang cookie phiên nào trong SESSION_COOKIE_NAMES.
    Bắt buộc X-CSRF-Token khớp với cookie csrf_token nếu có session cookie.
    """
    raw_platform = (request.headers.get("X-Client-Platform") or "web").strip().lower()
    if raw_platform in MOBILE_PLATFORMS:
        return

    has_web_session = any(request.cookies.get(name) for name in SESSION_COOKIE_NAMES)
    if not has_web_session:
        return

    cookie_csrf = request.cookies.get("csrf_token") or ""
    header_csrf = request.headers.get("X-CSRF-Token") or ""

    if not cookie_csrf or not header_csrf or not constant_time_equals(cookie_csrf, header_csrf):
        raise AppException(
            status_code=403,
            code=ErrorCode.AUTH_FORBIDDEN,
            message="CSRF token không hợp lệ hoặc bị thiếu.",
        )

"""Unit tests for verify_web_csrf."""

from unittest.mock import MagicMock
import pytest
from fastapi import Request

from app.core.csrf import verify_web_csrf
from app.core.exceptions import AppException, ErrorCode


def _build_request(headers=None, cookies=None) -> Request:
    req = MagicMock(spec=Request)
    req.headers = headers or {}
    req.cookies = cookies or {}
    return req


def test_csrf_mobile_skips_check():
    for p in ("ios", "android", "  IOS  ", "Android"):
        req = _build_request(
            headers={"X-Client-Platform": p},
            cookies={"csrf_token": "token123", "session_hint": "1"},
        )
        # Không truyền X-CSRF-Token, mobile không bị chặn
        verify_web_csrf(req)


def test_csrf_web_without_session_cookies_fails():
    req = _build_request(headers={"X-Client-Platform": "web"}, cookies={})
    with pytest.raises(AppException) as exc_info:
        verify_web_csrf(req)
    assert exc_info.value.status_code == 403
    assert exc_info.value.code == ErrorCode.AUTH_FORBIDDEN


def test_csrf_web_with_csrf_token_cookie_missing_header_fails():
    req = _build_request(
        headers={"X-Client-Platform": "web"},
        cookies={"csrf_token": "valid_token"},
    )
    with pytest.raises(AppException) as exc_info:
        verify_web_csrf(req)
    assert exc_info.value.status_code == 403
    assert exc_info.value.code == ErrorCode.AUTH_FORBIDDEN


def test_csrf_web_with_session_hint_cookie_missing_header_fails():
    req = _build_request(
        headers={"X-Client-Platform": "web"},
        cookies={"session_hint": "1"},
    )
    with pytest.raises(AppException) as exc_info:
        verify_web_csrf(req)
    assert exc_info.value.status_code == 403
    assert exc_info.value.code == ErrorCode.AUTH_FORBIDDEN


def test_csrf_web_with_refresh_cookie_missing_header_fails():
    req = _build_request(
        headers={"X-Client-Platform": "web"},
        cookies={"refresh_token": "some_refresh"},
    )
    with pytest.raises(AppException) as exc_info:
        verify_web_csrf(req)
    assert exc_info.value.status_code == 403
    assert exc_info.value.code == ErrorCode.AUTH_FORBIDDEN


def test_csrf_web_mismatched_token_fails():
    req = _build_request(
        headers={"X-Client-Platform": "web", "X-CSRF-Token": "wrong"},
        cookies={"csrf_token": "actual_token"},
    )
    with pytest.raises(AppException) as exc_info:
        verify_web_csrf(req)
    assert exc_info.value.status_code == 403
    assert exc_info.value.code == ErrorCode.AUTH_FORBIDDEN


def test_csrf_web_matching_token_passes():
    req = _build_request(
        headers={"X-Client-Platform": "web", "X-CSRF-Token": "secret_csrf_123"},
        cookies={"csrf_token": "secret_csrf_123"},
    )
    verify_web_csrf(req)

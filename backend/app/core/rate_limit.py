"""Rate limiter với backend Redis (production) và Memory (development)."""

from __future__ import annotations

import hashlib
import ipaddress
import logging
import math
import time
from typing import Iterable, Protocol

from fastapi import Request

from app.core.config import settings
from app.core.exceptions import AppException, ErrorCode

logger = logging.getLogger(__name__)


def _now() -> float:
    return time.monotonic()


def hash_identifier(value: str) -> str:
    """Băm user_id hoặc định danh trước khi làm khóa Redis để tránh lộ PII."""
    return hashlib.sha256(value.encode("utf-8")).hexdigest()[:32]


def _is_trusted_proxy(socket_ip: str, trusted_entries: Iterable[str]) -> bool:
    """Kiểm tra socket_ip có khớp exact IP/host hoặc nằm trong dải CIDR đáng tin cậy hay không."""
    entries = [str(item).strip() for item in trusted_entries if str(item).strip()]
    if not entries:
        return False
    if socket_ip in entries:
        return True
    try:
        addr = ipaddress.ip_address(socket_ip)
    except ValueError:
        return False
    for entry in entries:
        if "/" not in entry:
            continue
        try:
            if addr in ipaddress.ip_network(entry, strict=False):
                return True
        except ValueError:
            continue
    return False


def get_client_ip(request: Request) -> str:
    """Lấy IP client theo quy tắc TRUSTED_PROXY_IPS (hỗ trợ cả IP lẻ và dải CIDR Docker/Proxy).

    Mặc định dùng IP socket (request.client.host).
    Chỉ lấy IP đầu tiên từ X-Forwarded-For khi IP socket thuộc TRUSTED_PROXY_IPS.
    """
    socket_ip = request.client.host if request.client else "unknown"
    trusted = getattr(settings, "TRUSTED_PROXY_IPS", []) or []
    if _is_trusted_proxy(socket_ip, trusted):
        xff = request.headers.get("X-Forwarded-For") or ""
        first_ip = xff.split(",")[0].strip()
        if first_ip:
            return first_ip
    return socket_ip


class RateLimiter(Protocol):
    def check(self, key: str, limit: int, window_seconds: int = 60) -> tuple[bool, int]:
        """Kiểm tra và tăng bộ đếm. Trả về (allowed, retry_after_seconds)."""
        ...


class MemoryRateLimiter:
    """Bộ đếm cửa sổ cố định trong bộ nhớ, chỉ dùng cho ENV=development."""

    def __init__(self) -> None:
        self._buckets: dict[str, tuple[int, float]] = {}

    def check(self, key: str, limit: int, window_seconds: int = 60) -> tuple[bool, int]:
        now = _now()
        count, window_start = self._buckets.get(key, (0, now))
        if now - window_start >= window_seconds:
            count = 0
            window_start = now
        count += 1
        self._buckets[key] = (count, window_start)
        if count > limit:
            retry_after = max(1, math.ceil(window_seconds - (now - window_start)))
            return False, retry_after
        return True, 0

    def reset(self) -> None:
        self._buckets.clear()


class RedisRateLimiter:
    """Bộ đếm cửa sổ cố định nguyên tử dùng Redis INCR + EXPIRE."""

    def __init__(self, redis_url: str) -> None:
        import redis  # type: ignore[import-untyped]

        self._client = redis.Redis.from_url(redis_url, decode_responses=True)

    def check(self, key: str, limit: int, window_seconds: int = 60) -> tuple[bool, int]:
        pipe = self._client.pipeline()
        pipe.incr(key)
        pipe.ttl(key)
        count, ttl = pipe.execute()
        if ttl is None or ttl < 0:
            self._client.expire(key, window_seconds)
            ttl = window_seconds
        if int(count) > limit:
            return False, max(1, int(ttl))
        return True, 0


def create_rate_limiter(env: str | None = None, redis_url: str | None = None) -> RateLimiter:
    """Khởi tạo RateLimiter theo ENV và REDIS_URL."""
    resolved_env = (env if env is not None else settings.ENV).strip().lower()
    resolved_redis = (redis_url if redis_url is not None else settings.REDIS_URL).strip()

    if resolved_redis:
        return RedisRateLimiter(resolved_redis)

    if resolved_env == "production":
        raise RuntimeError("ENV=production bắt buộc phải cấu hình REDIS_URL cho rate limiter.")

    logger.warning(
        "REDIS_URL chưa được cấu hình ở môi trường %s; sử dụng MemoryRateLimiter trong bộ nhớ.",
        resolved_env,
    )
    return MemoryRateLimiter()


_limiter: RateLimiter | None = None


def get_rate_limiter() -> RateLimiter:
    global _limiter
    if _limiter is None:
        _limiter = create_rate_limiter()
    return _limiter


def reset_rate_limiter_for_tests() -> None:
    global _limiter
    if isinstance(_limiter, MemoryRateLimiter):
        _limiter.reset()
    _limiter = None


def raise_rate_limit_exceeded(retry_after: int) -> None:
    exc = AppException(
        status_code=429,
        code=ErrorCode.RATE_LIMIT_EXCEEDED if hasattr(ErrorCode, "RATE_LIMIT_EXCEEDED") else "RATE_LIMIT_EXCEEDED",
        message="Bạn đã gửi quá nhiều yêu cầu. Vui lòng thử lại sau.",
    )
    exc.headers = {"Retry-After": str(retry_after)}  # type: ignore[attr-defined]
    raise exc

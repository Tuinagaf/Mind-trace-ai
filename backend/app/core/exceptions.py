"""Mã lỗi chuẩn và Global Exception Handlers theo API_CONTRACT.md mục 1.3 & 1.4."""

import logging
import uuid
from typing import Any, Dict, Optional

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.responses import error_envelope

logger = logging.getLogger(__name__)


class ErrorCode:
    BAD_REQUEST = "BAD_REQUEST"
    AUTH_UNAUTHORIZED = "AUTH_UNAUTHORIZED"
    AUTH_TOKEN_REUSED = "AUTH_TOKEN_REUSED"
    AUTH_FORBIDDEN = "AUTH_FORBIDDEN"
    RESOURCE_NOT_FOUND = "RESOURCE_NOT_FOUND"
    IDEMPOTENCY_CONFLICT = "IDEMPOTENCY_CONFLICT"
    APPOINTMENT_SLOT_TAKEN = "APPOINTMENT_SLOT_TAKEN"
    VALIDATION_ERROR = "VALIDATION_ERROR"
    OVERDUE_OVERTIME = "OVERDUE_OVERTIME"
    UPGRADE_REQUIRED = "UPGRADE_REQUIRED"
    RATE_LIMIT_EXCEEDED = "RATE_LIMIT_EXCEEDED"
    INTERNAL_ERROR = "INTERNAL_ERROR"


STATUS_TO_ERROR_CODE: Dict[int, str] = {
    400: ErrorCode.BAD_REQUEST,
    401: ErrorCode.AUTH_UNAUTHORIZED,
    402: ErrorCode.OVERDUE_OVERTIME,
    403: ErrorCode.AUTH_FORBIDDEN,
    404: ErrorCode.RESOURCE_NOT_FOUND,
    409: ErrorCode.IDEMPOTENCY_CONFLICT,
    422: ErrorCode.VALIDATION_ERROR,
    426: ErrorCode.UPGRADE_REQUIRED,
    429: ErrorCode.RATE_LIMIT_EXCEEDED,
    500: ErrorCode.INTERNAL_ERROR,
}


class AppException(Exception):
    """Exception nghiệp vụ chuẩn hóa cho phép chỉ định mã lỗi cụ thể."""

    def __init__(
        self,
        status_code: int,
        code: str,
        message: str,
        details: Optional[Any] = None,
        is_crisis_signal: bool = False,
        headers: Optional[Dict[str, str]] = None,
    ):
        self.status_code = status_code
        self.code = code
        self.message = message
        self.details = details
        self.is_crisis_signal = is_crisis_signal
        self.headers = headers or {}
        super().__init__(message)


def _get_request_id(request: Request) -> str:
    rid = getattr(request.state, "request_id", None)
    if not rid:
        rid = str(uuid.uuid4())
        request.state.request_id = rid
    return rid


def _attach_request_id_header(headers: Optional[Dict[str, str]], request_id: str) -> Dict[str, str]:
    merged = dict(headers or {})
    merged["X-Request-ID"] = request_id
    return merged


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppException)
    async def app_exception_handler(request: Request, exc: AppException) -> JSONResponse:
        request_id = _get_request_id(request)
        body = error_envelope(
            code=exc.code,
            message=exc.message,
            request_id=request_id,
            details=exc.details,
            is_crisis_signal=exc.is_crisis_signal,
        )
        return JSONResponse(
            status_code=exc.status_code,
            content=body,
            headers=_attach_request_id_header(exc.headers, request_id),
        )

    @app.exception_handler(StarletteHTTPException)
    async def http_exception_handler(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        request_id = _get_request_id(request)
        code = STATUS_TO_ERROR_CODE.get(exc.status_code, ErrorCode.BAD_REQUEST if exc.status_code < 500 else ErrorCode.INTERNAL_ERROR)
        message = exc.detail if isinstance(exc.detail, str) else "Yêu cầu không hợp lệ."
        body = error_envelope(
            code=code,
            message=message,
            request_id=request_id,
            details=None,
            is_crisis_signal=False,
        )
        return JSONResponse(
            status_code=exc.status_code,
            content=body,
            headers=_attach_request_id_header(getattr(exc, "headers", None), request_id),
        )

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
        request_id = _get_request_id(request)
        details = []
        for err in exc.errors():
            loc = [str(part) for part in err.get("loc", []) if part != "body"]
            field_name = ".".join(loc) if loc else "body"
            details.append({"field": field_name, "reason": err.get("msg", "Giá trị không hợp lệ")})

        body = error_envelope(
            code=ErrorCode.VALIDATION_ERROR,
            message="Dữ liệu gửi lên không hợp lệ.",
            request_id=request_id,
            details=details,
            is_crisis_signal=False,
        )
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            content=body,
            headers=_attach_request_id_header(None, request_id),
        )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(request: Request, exc: Exception) -> JSONResponse:
        request_id = _get_request_id(request)
        # Chỉ ghi log mã lỗi và request_id ở server, tuyệt đối không lộ stack trace hay PII ra client
        logger.exception("Unhandled error request_id=%s path=%s", request_id, request.url.path)
        body = error_envelope(
            code=ErrorCode.INTERNAL_ERROR,
            message="Đã xảy ra lỗi hệ thống. Vui lòng thử lại sau.",
            request_id=request_id,
            details=None,
            is_crisis_signal=False,
        )
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content=body,
            headers=_attach_request_id_header(None, request_id),
        )

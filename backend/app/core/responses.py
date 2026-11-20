"""Helper chuẩn hóa Response Envelope v1.1 theo API_CONTRACT.md mục 1.3."""

from typing import Any, Dict, Optional
from fastapi.encoders import jsonable_encoder


def ok(data: Any, meta: Optional[Dict[str, Any]] = None) -> Dict[str, Any]:
    """Tạo response thành công theo Envelope v1.1.

    - Không phân trang: chỉ gồm {"success": True, "data": ...} (không có key "meta").
    - Có phân trang: gồm {"success": True, "data": ..., "meta": {...}}.
    """
    payload: Dict[str, Any] = {
        "success": True,
        "data": jsonable_encoder(data),
    }
    if meta is not None:
        payload["meta"] = jsonable_encoder(meta)
    return payload


def error_envelope(
    code: str,
    message: str,
    request_id: str,
    details: Optional[Any] = None,
    is_crisis_signal: bool = False,
) -> Dict[str, Any]:
    """Tạo response lỗi chuẩn Envelope v1.1 theo API_CONTRACT.md mục 1.3."""
    return {
        "success": False,
        "error": {
            "code": code,
            "message": message,
            "request_id": request_id,
            "details": jsonable_encoder(details) if details is not None else None,
            "is_crisis_signal": is_crisis_signal,
        },
    }

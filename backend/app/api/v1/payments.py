"""SePay Bank Transfer Webhook & Payment Readiness Router.

Prepares Mind Trace AI for automated VietQR / Bank Transfer verification via SePay:
- POST /api/v1/payments/sepay/webhook: receives SePay webhook callbacks (Authorization: Apikey <SEPAY_WEBHOOK_API_KEY>),
  matches `MTxxxxxxxx` / `MTOTxxxxxxxx` transfer codes, and idempotently moves Escrow -> HELD_IN_ESCROW or Overtime -> PAID.
- GET /api/v1/payments/sepay/status: Ops Admin readiness & Escrow QR configuration overview.
"""

from __future__ import annotations

from typing import Any, Optional

from fastapi import APIRouter, Depends, Header, status
from pydantic import BaseModel, ConfigDict
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_db, require_role
from app.core.exceptions import AppException, ErrorCode
from app.core.responses import ok
from app.core.security import constant_time_equals
from app.models.user import User
from app.services.escrow_service import EscrowService, build_escrow_bank_payload

router = APIRouter(prefix="/payments", tags=["Payments & SePay Webhook"])


class SePayWebhookPayload(BaseModel):
    model_config = ConfigDict(extra="allow")

    id: Optional[Any] = None
    gateway: Optional[str] = None
    transactionDate: Optional[str] = None
    accountNumber: Optional[str] = None
    code: Optional[str] = None
    content: Optional[str] = None
    description: Optional[str] = None
    transferType: Optional[str] = "in"
    transferAmount: float = 0
    accumulated: Optional[float] = None
    subAccount: Optional[str] = None
    referenceCode: Optional[str] = None


@router.post("/sepay/webhook", status_code=status.HTTP_200_OK)
def sepay_webhook_receiver(
    payload: SePayWebhookPayload,
    authorization: Optional[str] = Header(default=None, alias="Authorization"),
    db: Session = Depends(get_db),
):
    """Webhook nhận thông báo biến động số dư từ SePay (idempotent, sẵn sàng cắm tài khoản thật)."""
    expected_key = (settings.SEPAY_WEBHOOK_API_KEY or "").strip()
    if expected_key:
        raw_auth = (authorization or "").strip()
        provided = ""
        if raw_auth.lower().startswith("apikey "):
            provided = raw_auth[7:].strip()
        elif raw_auth.lower().startswith("bearer "):
            provided = raw_auth[7:].strip()
        if not provided or not constant_time_equals(provided, expected_key):
            raise AppException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                code=ErrorCode.AUTH_UNAUTHORIZED,
                message="Khóa xác thực SePay Webhook không hợp lệ.",
            )
    elif (settings.ENV or "").lower() in ("production", "staging"):
        raise AppException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            code=ErrorCode.SERVICE_UNAVAILABLE,
            message="SEPAY_WEBHOOK_API_KEY chưa được cấu hình trên môi trường triển khai.",
        )

    result = EscrowService.process_sepay_webhook(db, payload.model_dump())
    return ok(result)


@router.get("/sepay/status")
def get_sepay_integration_status(
    _admin: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
):
    """Trạng thái sẵn sàng tích hợp SePay & tài khoản trung gian giữ tiền Escrow cho Ops Admin."""
    policy = EscrowService.get_or_create_policy(db)
    return ok(
        {
            "webhook_endpoint": f"{settings.API_V1_STR}/payments/sepay/webhook",
            "api_key_configured": bool((settings.SEPAY_WEBHOOK_API_KEY or "").strip()),
            "sepay_enabled": bool(getattr(policy, "sepay_enabled", False)),
            "escrow_bank": build_escrow_bank_payload(
                policy,
                amount_vnd=0,
                transfer_content="MTEXAMPLE1",
            ),
        }
    )

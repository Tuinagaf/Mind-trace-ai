"""B6 — VIP Membership Demo & Extensible Order Backend (sẵn sàng mở rộng cổng thanh toán thật)."""

from datetime import datetime, timedelta, timezone
from typing import Literal
import uuid

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.csrf import verify_web_csrf
from app.core.deps import get_current_user, get_db
from app.core.exceptions import AppException, ErrorCode
from app.core.responses import ok
from app.models.social_vip import VipOrder
from app.models.user import User
from app.services.notification_service import create_notification_from_template

router = APIRouter(prefix="/vip", tags=["VIP Membership (Demo)"])

VIP_PLANS = {
    "monthly": {
        "code": "monthly",
        "name": "Gói Đồng Hành 1 Tháng",
        "amount_vnd": 99000,
        "duration_days": 30,
        "perks": [
            "Rút bài Tarot chiêm nghiệm không giới hạn mỗi ngày",
            "Ưu tiên gợi ý lộ trình Wellness cá nhân hóa",
            "Huy hiệu thành viên Đồng Hành",
        ],
    },
    "quarterly": {
        "code": "quarterly",
        "name": "Gói Tĩnh Tâm 3 Tháng",
        "amount_vnd": 249000,
        "duration_days": 90,
        "perks": [
            "Tất cả quyền lợi gói 1 tháng",
            "Tiết kiệm 16% so với thanh toán từng tháng",
            "Báo cáo xu hướng cảm xúc mở rộng",
        ],
    },
    "yearly": {
        "code": "yearly",
        "name": "Gói Bình An 12 Tháng",
        "amount_vnd": 799000,
        "duration_days": 365,
        "perks": [
            "Tất cả quyền lợi gói 3 tháng",
            "Tiết kiệm 33% chi phí cả năm",
            "Ưu tiên hỗ trợ khi mở rộng tính năng mới",
        ],
    },
}


class VipOrderCreateRequest(BaseModel):
    plan_code: Literal["monthly", "quarterly", "yearly"]


class VipSimulatePaymentRequest(BaseModel):
    order_id: str


@router.get("/status")
def get_vip_status(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    now = datetime.now(timezone.utc)
    paid_orders = (
        db.query(VipOrder)
        .filter(VipOrder.user_id == current_user.id, VipOrder.status == "paid")
        .order_by(VipOrder.expires_at.desc(), VipOrder.created_at.desc())
        .all()
    )
    active_order = None
    best_exp: datetime | None = None
    for o in paid_orders:
        if o.expires_at is None:
            active_order = o
            break
        exp = o.expires_at if o.expires_at.tzinfo else o.expires_at.replace(tzinfo=timezone.utc)
        if exp > now and (best_exp is None or exp > best_exp):
            best_exp = exp
            active_order = o

    return ok(
        {
            "is_vip": active_order is not None,
            "is_demo_mode": True,
            "active_plan": active_order.plan_code if active_order else None,
            "expires_at": active_order.expires_at.isoformat() if active_order and active_order.expires_at else None,
            "plans": list(VIP_PLANS.values()),
        }
    )


@router.post("/orders", status_code=status.HTTP_201_CREATED)
def create_vip_order(
    payload: VipOrderCreateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    plan = VIP_PLANS[payload.plan_code]
    order = VipOrder(
        user_id=current_user.id,
        plan_code=plan["code"],
        amount_vnd=plan["amount_vnd"],
        status="pending",
        payment_ref=f"DEMO-{uuid.uuid4().hex[:10].upper()}",
    )
    db.add(order)
    db.commit()
    db.refresh(order)
    return ok(
        {
            "order_id": order.id,
            "plan_code": order.plan_code,
            "amount_vnd": order.amount_vnd,
            "status": order.status,
            "payment_ref": order.payment_ref,
            "is_demo_mode": True,
        }
    )


def compute_extended_vip_expiry(db: Session, user_id: str, duration_days: int) -> datetime:
    """Tính mốc hết hạn VIP cộng dồn từ thời điểm hiện tại hoặc hạn VIP đang còn hiệu lực."""
    now = datetime.now(timezone.utc)
    base_time = now
    paid_orders = (
        db.query(VipOrder)
        .filter(VipOrder.user_id == user_id, VipOrder.status == "paid")
        .all()
    )
    for o in paid_orders:
        if o.expires_at is None:
            continue
        exp = o.expires_at if o.expires_at.tzinfo else o.expires_at.replace(tzinfo=timezone.utc)
        if exp > base_time:
            base_time = exp
    return base_time + timedelta(days=duration_days)


@router.post("/simulate-payment")
def simulate_vip_payment(
    payload: VipSimulatePaymentRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Mô phỏng thanh toán thành công ở chế độ demo (chặn hoàn toàn ở production)."""
    from app.core.config import settings

    if (settings.ENV or "").lower() == "production":
        raise AppException(
            status_code=403,
            code=ErrorCode.AUTH_FORBIDDEN,
            message="Thanh toán mô phỏng VIP không khả dụng trên môi trường production.",
        )
    order = (
        db.query(VipOrder)
        .filter(VipOrder.id == payload.order_id, VipOrder.user_id == current_user.id)
        .first()
    )
    if not order:
        raise AppException(status_code=404, code=ErrorCode.RESOURCE_NOT_FOUND, message="Không tìm thấy đơn hàng VIP.")
    if order.status != "pending":
        raise AppException(
            status_code=409,
            code=ErrorCode.IDEMPOTENCY_CONFLICT,
            message="Đơn hàng VIP này không còn ở trạng thái chờ thanh toán.",
        )
    plan = VIP_PLANS.get(order.plan_code, VIP_PLANS["monthly"])
    order.status = "paid"
    order.expires_at = compute_extended_vip_expiry(db, current_user.id, plan["duration_days"])
    create_notification_from_template(db, user_id=current_user.id, template_key="vip_order_activated")
    db.commit()
    db.refresh(order)
    return ok(
        {
            "order_id": order.id,
            "status": order.status,
            "plan_code": order.plan_code,
            "expires_at": order.expires_at.isoformat() if order.expires_at else None,
            "is_vip": True,
        }
    )


@router.post("/orders/{order_id}/cancel")
def cancel_my_vip_order(
    order_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Hủy đơn hàng VIP đang ở trạng thái chờ thanh toán (pending)."""
    order = (
        db.query(VipOrder)
        .filter(VipOrder.id == order_id, VipOrder.user_id == current_user.id)
        .first()
    )
    if not order:
        raise AppException(status_code=404, code=ErrorCode.RESOURCE_NOT_FOUND, message="Không tìm thấy đơn hàng VIP.")
    if order.status != "pending":
        raise AppException(
            status_code=409,
            code=ErrorCode.IDEMPOTENCY_CONFLICT,
            message="Chỉ có thể hủy đơn hàng đang chờ thanh toán.",
        )
    order.status = "cancelled"
    create_notification_from_template(db, user_id=current_user.id, template_key="vip_order_cancelled")
    db.commit()
    db.refresh(order)
    return ok(
        {
            "order_id": order.id,
            "status": order.status,
            "plan_code": order.plan_code,
        }
    )


@router.get("/orders")
def list_my_vip_orders(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = (
        db.query(VipOrder)
        .filter(VipOrder.user_id == current_user.id)
        .order_by(VipOrder.created_at.desc())
        .limit(30)
        .all()
    )
    return ok(
        [
            {
                "id": o.id,
                "plan_code": o.plan_code,
                "amount_vnd": o.amount_vnd,
                "status": o.status,
                "payment_ref": o.payment_ref,
                "expires_at": o.expires_at.isoformat() if o.expires_at else None,
                "created_at": o.created_at.isoformat() if o.created_at else None,
            }
            for o in rows
        ]
    )

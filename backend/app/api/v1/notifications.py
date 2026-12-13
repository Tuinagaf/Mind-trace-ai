"""API endpoints cho thông báo trong ứng dụng (in-app notifications)."""

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from app.core.csrf import verify_web_csrf
from app.core.deps import get_current_user, get_db
from app.models.user import User
from app.services.notification_service import (
    delete_notification,
    list_notifications,
    mark_all_notifications_read,
    mark_notification_read,
    resolve_notification_meta,
)
from app.services.reminder_service import sync_upcoming_appointment_reminders

router = APIRouter(prefix="/notifications", tags=["Notifications"])


def _serialize_notification(n) -> dict:
    meta = resolve_notification_meta(n.title, n.notification_type or "info")
    return {
        "id": n.id,
        "title": n.title,
        "message": n.message,
        "notification_type": n.notification_type,
        "action_url": meta["action_url"],
        "action_label": meta["action_label"],
        "category": meta["category"],
        "priority": meta["priority"],
        "is_read": bool(n.is_read),
        "created_at": n.created_at.isoformat() if n.created_at else None,
    }


@router.get("")
def get_my_notifications(
    limit: int = Query(20, ge=1, le=100),
    offset: int = Query(0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Lấy danh sách thông báo của người dùng hiện tại (tự động đồng bộ nhắc lịch hẹn 24h/1h)."""
    sync_upcoming_appointment_reminders(db, current_user.id)
    items, total, unread_count = list_notifications(
        db,
        user_id=current_user.id,
        limit=limit,
        offset=offset,
    )
    return {
        "success": True,
        "data": {
            "items": [_serialize_notification(n) for n in items],
            "total": total,
            "unread_count": unread_count,
            "limit": limit,
            "offset": offset,
        },
    }


@router.get("/upcoming-reminders")
def get_upcoming_appointment_reminders(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Đồng bộ và trả danh sách lịch hẹn đã xác nhận trong vòng 24 giờ tới (idempotent, không PII)."""
    result = sync_upcoming_appointment_reminders(db, current_user.id)
    return {
        "success": True,
        "data": result,
    }


@router.patch("/{notification_id}/read")
def read_notification(
    notification_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Đánh dấu một thông báo của người dùng hiện tại là đã đọc."""
    notif = mark_notification_read(
        db,
        user_id=current_user.id,
        notification_id=notification_id,
    )
    if not notif:
        raise HTTPException(status_code=404, detail="Không tìm thấy thông báo")
    return {
        "success": True,
        "data": _serialize_notification(notif),
    }


@router.post("/read-all")
def read_all_notifications(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Đánh dấu toàn bộ thông báo của người dùng hiện tại là đã đọc."""
    updated = mark_all_notifications_read(db, user_id=current_user.id)
    return {
        "success": True,
        "data": {"updated": updated},
    }


@router.delete("/{notification_id}")
def remove_notification(
    notification_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Xóa một thông báo thuộc về người dùng hiện tại."""
    deleted = delete_notification(
        db,
        user_id=current_user.id,
        notification_id=notification_id,
    )
    if not deleted:
        raise HTTPException(status_code=404, detail="Không tìm thấy thông báo")
    return {
        "success": True,
        "data": {"deleted": True},
    }

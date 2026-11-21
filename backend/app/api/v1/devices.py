"""Device push-token registration and removal endpoints."""

from fastapi import APIRouter, Depends, Response, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.core.csrf import verify_web_csrf
from app.core.deps import get_current_user, get_db
from app.core.exceptions import AppException, ErrorCode
from app.models.user import DeviceToken, User

router = APIRouter(prefix="/devices", tags=["Devices"])


class DeviceRegisterRequest(BaseModel):
    platform: str = Field(..., min_length=2, max_length=20)
    push_token: str = Field(..., min_length=1, max_length=512)
    app_version: str = Field(default="1.0.0", max_length=50)


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register_device(
    payload: DeviceRegisterRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Đăng ký hoặc cập nhật push token thiết bị (idempotent theo push_token trong cùng user)."""
    existing = (
        db.query(DeviceToken)
        .filter(
            DeviceToken.user_id == current_user.id,
            DeviceToken.push_token == payload.push_token,
        )
        .first()
    )
    if existing:
        existing.platform = payload.platform
        existing.app_version = payload.app_version
        existing.is_active = True
        db.commit()
        return {"device_id": existing.id}

    device = DeviceToken(
        user_id=current_user.id,
        platform=payload.platform,
        push_token=payload.push_token,
        app_version=payload.app_version,
        is_active=True,
    )
    db.add(device)
    db.commit()
    db.refresh(device)
    return {"device_id": device.id}


@router.delete("/{device_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_device(
    device_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Hủy đăng ký thiết bị (chỉ chủ sở hữu; trả 404 nếu không phải)."""
    device = (
        db.query(DeviceToken)
        .filter(DeviceToken.id == device_id, DeviceToken.user_id == current_user.id)
        .first()
    )
    if not device:
        raise AppException(
            status_code=404,
            code=ErrorCode.NOT_FOUND if hasattr(ErrorCode, "NOT_FOUND") else "NOT_FOUND",
            message="Không tìm thấy thiết bị.",
        )
    db.delete(device)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)

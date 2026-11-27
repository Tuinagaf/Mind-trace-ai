"""Public application config endpoint."""

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.deps import get_db
from app.services.support_contact_service import get_published_support_contacts

router = APIRouter(prefix="/app", tags=["App Config"])


@router.get("/config")
def get_app_config(db: Session = Depends(get_db)):
    """Trả về cấu hình ứng dụng công khai (phiên bản tối thiểu và đường dây nóng)."""
    is_fallback = False
    hotlines: list[dict[str, str]] = []

    try:
        contacts = get_published_support_contacts(db)
        if settings.HOTLINES_VERIFIED:
            hotlines = [{"label_vi": c.label, "number": c.phone} for c in contacts]
        if not hotlines:
            is_fallback = True
            hotlines = [settings.EMERGENCY_FALLBACK_HOTLINE]
    except Exception:
        is_fallback = True
        hotlines = [settings.EMERGENCY_FALLBACK_HOTLINE]

    data = {
        "min_supported_version": {
            "ios": settings.MIN_SUPPORTED_VERSION,
            "android": settings.MIN_SUPPORTED_VERSION,
            "web": settings.MIN_SUPPORTED_VERSION,
        },
        "crisis_hotlines": hotlines,
        "config_version": settings.CONFIG_VERSION,
        "hotlines_verified": settings.HOTLINES_VERIFIED,
        "hotlines_status": "đã xác minh" if (settings.HOTLINES_VERIFIED and not is_fallback) else "đang cập nhật",
        "is_fallback": is_fallback,
    }
    if settings.HOTLINES_VERIFIED and not is_fallback:
        data["verified_source"] = settings.HOTLINES_VERIFIED_SOURCE
        data["verified_on"] = settings.HOTLINES_VERIFIED_ON
    return data

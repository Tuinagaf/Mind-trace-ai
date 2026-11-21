"""Public application config endpoint."""

from fastapi import APIRouter

from app.core.config import settings

router = APIRouter(prefix="/app", tags=["App Config"])


@router.get("/config")
def get_app_config():
    """Trả về cấu hình ứng dụng công khai (phiên bản tối thiểu và đường dây nóng)."""
    data = {
        "min_supported_version": {
            "ios": settings.MIN_SUPPORTED_VERSION,
            "android": settings.MIN_SUPPORTED_VERSION,
            "web": settings.MIN_SUPPORTED_VERSION,
        },
        "crisis_hotlines": settings.CRISIS_HOTLINES,
        "config_version": settings.CONFIG_VERSION,
        "hotlines_verified": settings.HOTLINES_VERIFIED,
    }
    if settings.HOTLINES_VERIFIED:
        data["verified_source"] = settings.HOTLINES_VERIFIED_SOURCE
        data["verified_on"] = settings.HOTLINES_VERIFIED_ON
    return data

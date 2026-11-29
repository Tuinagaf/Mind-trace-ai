"""Router quản lý quyền riêng tư và Consent (API_CONTRACT mục 4.1 & 4.2)."""

from datetime import date
from typing import Optional
from urllib.parse import urlparse

from fastapi import APIRouter, Depends
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.csrf import verify_web_csrf
from app.core.deps import get_current_user, get_db
from app.core.exceptions import AppException, ErrorCode
from app.core.responses import ok
from app.models.user import UserProfile
from app.repositories.identity_vault_repository import IdentityVaultRepository
from app.schemas.consents import ConsentsEnvelopeOut, ConsentSettingUpdateIn, ConsentsUpdateIn
from app.services.consent_service import ConsentService

ALLOWED_GENDERS = frozenset({"male", "female", "non_binary", "other", "prefer_not_say"})


def _mask_email(email: str) -> str:
    if not email or "@" not in email:
        return ""
    local, domain = email.split("@", 1)
    prefix = local[0] if local else "*"
    return f"{prefix}***@{domain}"


class UserProfilePatchRequest(BaseModel):
    full_name: Optional[str] = None
    avatar_url: Optional[str] = None
    birth_date: Optional[str] = None
    gender: Optional[str] = None
    bio: Optional[str] = None

router = APIRouter(prefix="/me", tags=["Privacy & Consents"])


@router.get("/consents", response_model=ConsentsEnvelopeOut)
def get_my_consents(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    data = ConsentService.get_consents(db, user_id=current_user.id)
    return ConsentsEnvelopeOut(success=True, data=data)


@router.put("/consents", response_model=ConsentsEnvelopeOut)
def update_my_consents(
    payload: ConsentsUpdateIn,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    data = ConsentService.update_consents(db, user_id=current_user.id, payload=payload)
    return ConsentsEnvelopeOut(success=True, data=data)


@router.put("/consents/{key}")
def update_my_consent_key(
    key: str,
    payload: ConsentSettingUpdateIn,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Bật hoặc rút lại đồng ý cho từng mục cụ thể; ghi vào consent_history, không ghi admin audit."""
    item = ConsentService.set_consent_key(
        db=db,
        user_id=current_user.id,
        key=key,
        granted=payload.granted,
        version=payload.version,
    )
    return ok(item.model_dump())


@router.get("/export")
def export_my_data(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Xuất dữ liệu cá nhân dạng JSON (giải mã, không gồm hash mật khẩu và nội dung audit)."""
    identity = IdentityVaultRepository.get_decrypted_identity(db, current_user.id) or {}
    consents = ConsentService.get_consents(db, user_id=current_user.id)
    payload = {
        "user": {
            "id": str(current_user.id),
            "email": identity.get("email") or "",
            "full_name": identity.get("full_name") or "",
            "role": current_user.role,
        },
        "consents": consents.model_dump() if hasattr(consents, "model_dump") else consents,
    }
    return JSONResponse(
        content=jsonable_encoder(payload),
        headers={"Content-Disposition": 'attachment; filename="mindtrace-export.json"'},
    )


@router.post("/expert-consents/{professional_id}")
def grant_expert_consent(
    professional_id: str,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    from app.models.privacy import ExpertConsent

    existing = (
        db.query(ExpertConsent)
        .filter(
            ExpertConsent.user_id == current_user.id,
            ExpertConsent.professional_id == professional_id,
            ExpertConsent.revoked_at.is_(None),
        )
        .first()
    )
    if not existing:
        existing = ExpertConsent(user_id=current_user.id, professional_id=professional_id)
        db.add(existing)
        db.commit()
    return {"success": True, "data": {"professional_id": professional_id, "granted": True}}


@router.delete("/expert-consents/{professional_id}")
def revoke_expert_consent(
    professional_id: str,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    from app.models.base import utc_now
    from app.models.privacy import ExpertConsent
    from app.models.professional import Professional
    from app.services.notification_service import create_notification_from_template

    active = (
        db.query(ExpertConsent)
        .filter(
            ExpertConsent.user_id == current_user.id,
            ExpertConsent.professional_id == professional_id,
            ExpertConsent.revoked_at.is_(None),
        )
        .all()
    )
    now = utc_now()
    for c in active:
        c.revoked_at = now
    pro = db.query(Professional).filter(Professional.id == professional_id).first()
    if pro:
        create_notification_from_template(
            db,
            user_id=pro.user_id,
            template_key="consent_revoked",
        )
    db.commit()
    return {"success": True, "data": {"professional_id": professional_id, "revoked": True}}


@router.patch("/profile")
def patch_my_profile(
    payload: UserProfilePatchRequest,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Cập nhật hồ sơ cá nhân của chính người dùng (không cho đổi email, role, is_verified)."""
    full_name_clean: Optional[str] = None
    if payload.full_name is not None:
        full_name_clean = payload.full_name.strip()
        if not full_name_clean or len(full_name_clean) > 120:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Họ tên phải có từ 1 đến 120 ký tự.",
            )

    avatar_clean: Optional[str] = None
    avatar_provided = payload.avatar_url is not None
    if avatar_provided:
        raw_url = (payload.avatar_url or "").strip()
        if raw_url == "":
            avatar_clean = None
        else:
            parsed = urlparse(raw_url)
            if parsed.scheme != "https" or not parsed.netloc or len(raw_url) > 500:
                raise AppException(
                    status_code=422,
                    code=ErrorCode.VALIDATION_ERROR,
                    message="avatar_url phải là URL https hợp lệ (tối đa 500 ký tự) hoặc để trống.",
                )
            avatar_clean = raw_url

    birth_date_clean: Optional[str] = None
    if payload.birth_date is not None:
        raw_bd = payload.birth_date.strip()
        try:
            bd_obj = date.fromisoformat(raw_bd)
        except ValueError:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="birth_date phải có định dạng YYYY-MM-DD hợp lệ.",
            )
        if bd_obj > date.today():
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="birth_date không được ở trong tương lai.",
            )
        birth_date_clean = bd_obj.isoformat()

    gender_clean: Optional[str] = None
    if payload.gender is not None:
        g = payload.gender.strip()
        if g not in ALLOWED_GENDERS:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="gender không hợp lệ.",
            )
        gender_clean = g

    bio_clean: Optional[str] = None
    if payload.bio is not None:
        if len(payload.bio) > 500:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="bio tối đa 500 ký tự.",
            )
        bio_clean = payload.bio

    if full_name_clean is not None or birth_date_clean is not None:
        IdentityVaultRepository.upsert_identity(
            db,
            user_id=current_user.id,
            full_name=full_name_clean,
            date_of_birth=birth_date_clean,
        )

    profile = db.query(UserProfile).filter(UserProfile.user_id == current_user.id).first()
    if profile is None:
        profile = UserProfile(user_id=current_user.id)
        db.add(profile)
    if avatar_provided:
        profile.avatar_url = avatar_clean
    if gender_clean is not None:
        profile.gender = gender_clean
    if bio_clean is not None:
        profile.bio = bio_clean

    db.commit()
    db.refresh(profile)

    identity = IdentityVaultRepository.get_decrypted_identity(db, current_user.id) or {}
    return ok(
        {
            "id": str(current_user.id),
            "full_name": identity.get("full_name") or "",
            "email_masked": _mask_email(identity.get("email") or ""),
            "avatar_url": profile.avatar_url,
            "birth_date": identity.get("date_of_birth"),
            "gender": profile.gender,
            "bio": profile.bio,
            "role": current_user.role,
            "is_verified": bool(current_user.is_verified),
        }
    )

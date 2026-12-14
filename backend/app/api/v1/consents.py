"""Router quản lý quyền riêng tư và Consent (API_CONTRACT mục 4.1 & 4.2)."""

from datetime import date
import re
from typing import Optional
from urllib.parse import urlparse

from fastapi import APIRouter, Depends, File, Response, UploadFile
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
from app.services.image_storage import get_image_storage

ALLOWED_GENDERS = frozenset({"male", "female", "non_binary", "other", "prefer_not_say"})
MAX_AVATAR_BYTES = 8 * 1024 * 1024  # 8 MB (hỗ trợ ảnh gốc iPhone/Android)


def _detect_avatar_magic(data: bytes) -> Optional[tuple[str, str]]:
    if data.startswith(b"\xff\xd8\xff"):
        return ".jpg", "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png", "image/png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ".webp", "image/webp"
    if len(data) >= 12 and data[4:8] == b"ftyp":
        brand = data[8:12].lower()
        if brand in (b"heic", b"heix", b"hevc", b"hevx", b"mif1", b"msf1"):
            return ".heic", "image/heic"
    return None


def _avatar_media_type(filename: str) -> str:
    low = filename.lower()
    if low.endswith(".png"):
        return "image/png"
    if low.endswith(".webp"):
        return "image/webp"
    if low.endswith(".heic"):
        return "image/heic"
    return "image/jpeg"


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


class BankAccountUpdateRequest(BaseModel):
    bank_name: Optional[str] = None
    bank_bin: Optional[str] = None
    bank_account_number: Optional[str] = None
    bank_account_holder: Optional[str] = None
    bank_qr_url: Optional[str] = None


def _clean_bank_str(val: Optional[str], max_len: int) -> Optional[str]:
    if val is None:
        return None
    s = val.strip()
    if not s:
        return None
    return s[:max_len]


def _validate_qr_url(raw_url: Optional[str]) -> Optional[str]:
    if raw_url is None:
        return None
    s = raw_url.strip()
    if not s:
        return None
    if s.startswith("/api/v1/me/profile/avatar/") and len(s) <= 500:
        return s
    parsed = urlparse(s)
    if parsed.scheme in ("https", "http") and parsed.netloc and len(s) <= 500:
        return s
    raise AppException(
        status_code=422,
        code=ErrorCode.VALIDATION_ERROR,
        message="Đường dẫn ảnh mã QR không hợp lệ.",
    )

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
    from app.models.professional import Professional

    pro = db.query(Professional).filter(Professional.id == professional_id).first()
    if not pro:
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy hồ sơ chuyên gia.",
        )

    ConsentService.set_consent_key(
        db=db,
        user_id=current_user.id,
        key=f"share_with_expert_{professional_id}",
        granted=True,
    )
    return {"success": True, "data": {"professional_id": professional_id, "granted": True}}


@router.delete("/expert-consents/{professional_id}")
def revoke_expert_consent(
    professional_id: str,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    from app.models.professional import Professional
    from app.services.notification_service import create_notification_from_template

    ConsentService.set_consent_key(
        db=db,
        user_id=current_user.id,
        key=f"share_with_expert_{professional_id}",
        granted=False,
    )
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
        elif raw_url.startswith("/api/v1/me/profile/avatar/") and len(raw_url) <= 500:
            avatar_clean = raw_url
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


@router.post("/profile/avatar")
async def upload_my_avatar(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Tải lên ảnh đại diện cá nhân (JPG/PNG/WEBP, tối đa 2MB, kiểm magic bytes)."""
    raw = await file.read(MAX_AVATAR_BYTES + 1)
    if not raw:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Tệp ảnh trống.",
        )
    if len(raw) > MAX_AVATAR_BYTES:
        raise AppException(
            status_code=413,
            code=ErrorCode.VALIDATION_ERROR,
            message="Ảnh đại diện không được vượt quá 8MB.",
        )
    detected = _detect_avatar_magic(raw)
    if detected is None:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Chỉ hỗ trợ định dạng ảnh JPG, PNG, WEBP hoặc HEIC hợp lệ.",
        )
    ext, _media = detected
    storage = get_image_storage()
    stored_ref = storage.save(raw, ext=ext)
    if stored_ref.startswith("https://") or stored_ref.startswith("http://"):
        avatar_url = stored_ref
    else:
        avatar_url = f"/api/v1/me/profile/avatar/{stored_ref}"

    profile = db.query(UserProfile).filter(UserProfile.user_id == current_user.id).first()
    if profile is None:
        profile = UserProfile(user_id=current_user.id)
        db.add(profile)
    profile.avatar_url = avatar_url
    db.commit()
    db.refresh(profile)
    return ok({"avatar_url": profile.avatar_url})


@router.get("/profile/avatar/{filename:path}")
def get_uploaded_avatar(filename: str):
    """Phục vụ tệp ảnh đại diện (cục bộ hoặc Cloudinary ref) — chặn path traversal."""
    if not filename or ".." in filename or filename.startswith("/") or not re.fullmatch(r"[A-Za-z0-9_.:/-]+", filename):
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy ảnh đại diện.",
        )
    storage = get_image_storage()
    try:
        data = storage.read(filename)
    except Exception:
        data = None
    if not data:
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy ảnh đại diện.",
        )
    return Response(content=data, media_type=_avatar_media_type(filename))


@router.get("/bank-account")
def get_my_refund_bank_account(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    """Đọc thông tin tài khoản ngân hàng & mã QR nhận hoàn tiền của người dùng."""
    profile = db.query(UserProfile).filter(UserProfile.user_id == current_user.id).first()
    return ok(
        {
            "bank_name": profile.bank_name if profile else None,
            "bank_bin": profile.bank_bin if profile else None,
            "bank_account_number": profile.bank_account_number if profile else None,
            "bank_account_holder": profile.bank_account_holder if profile else None,
            "bank_qr_url": profile.bank_qr_url if profile else None,
        }
    )


@router.put("/bank-account")
def update_my_refund_bank_account(
    payload: BankAccountUpdateRequest,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Cập nhật số tài khoản ngân hàng & mã QR nhận hoàn tiền cho người dùng."""
    profile = db.query(UserProfile).filter(UserProfile.user_id == current_user.id).first()
    if profile is None:
        profile = UserProfile(user_id=current_user.id)
        db.add(profile)

    if payload.bank_name is not None:
        profile.bank_name = _clean_bank_str(payload.bank_name, 120)
    if payload.bank_bin is not None:
        profile.bank_bin = _clean_bank_str(payload.bank_bin, 32)
    if payload.bank_account_number is not None:
        acct = re.sub(r"\s+", "", payload.bank_account_number.strip())
        profile.bank_account_number = acct[:64] if acct else None
    if payload.bank_account_holder is not None:
        profile.bank_account_holder = _clean_bank_str(payload.bank_account_holder, 120)
    if payload.bank_qr_url is not None:
        profile.bank_qr_url = _validate_qr_url(payload.bank_qr_url)

    db.commit()
    db.refresh(profile)
    return ok(
        {
            "bank_name": profile.bank_name,
            "bank_bin": profile.bank_bin,
            "bank_account_number": profile.bank_account_number,
            "bank_account_holder": profile.bank_account_holder,
            "bank_qr_url": profile.bank_qr_url,
        }
    )


@router.post("/bank-qr")
async def upload_my_refund_bank_qr(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Tải lên ảnh mã QR ngân hàng nhận hoàn tiền cho người dùng (JPG/PNG/WEBP/HEIC <= 8MB)."""
    raw = await file.read(MAX_AVATAR_BYTES + 1)
    if not raw:
        raise AppException(status_code=422, code=ErrorCode.VALIDATION_ERROR, message="Tệp ảnh mã QR trống.")
    if len(raw) > MAX_AVATAR_BYTES:
        raise AppException(status_code=413, code=ErrorCode.VALIDATION_ERROR, message="Ảnh mã QR không được vượt quá 8MB.")
    detected = _detect_avatar_magic(raw)
    if detected is None:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Chỉ hỗ trợ ảnh mã QR định dạng JPG, PNG, WEBP hoặc HEIC.",
        )
    ext, _ = detected
    storage = get_image_storage()
    stored_ref = storage.save(raw, ext=ext)
    qr_url = (
        stored_ref
        if stored_ref.startswith(("https://", "http://"))
        else f"/api/v1/me/profile/avatar/{stored_ref}"
    )
    profile = db.query(UserProfile).filter(UserProfile.user_id == current_user.id).first()
    if profile is None:
        profile = UserProfile(user_id=current_user.id)
        db.add(profile)
    profile.bank_qr_url = qr_url
    db.commit()
    db.refresh(profile)
    return ok({"bank_qr_url": profile.bank_qr_url})

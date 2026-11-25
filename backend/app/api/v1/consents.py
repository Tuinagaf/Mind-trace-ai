"""Router quản lý quyền riêng tư và Consent (API_CONTRACT mục 4.1 & 4.2)."""

from fastapi import APIRouter, Depends
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.core.csrf import verify_web_csrf
from app.core.deps import get_current_user, get_db
from app.repositories.identity_vault_repository import IdentityVaultRepository
from app.schemas.consents import ConsentsEnvelopeOut, ConsentsUpdateIn
from app.services.consent_service import ConsentService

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
    from app.models.system import Notification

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
        db.add(
            Notification(
                user_id=pro.user_id,
                title="Cập nhật quyền truy cập",
                message="Quyền truy cập bản tóm tắt đã kết thúc.",
            )
        )
    db.commit()
    return {"success": True, "data": {"professional_id": professional_id, "revoked": True}}

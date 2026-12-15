"""Admin routes (A3-A4): /me/roles, /audit-logs, and /experts/{expert_id}/review."""

from datetime import datetime, timedelta, timezone
from typing import Literal, Optional

from fastapi import APIRouter, Depends, File, Query, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import func, select, union
from sqlalchemy.orm import Session, joinedload

from app.core.csrf import verify_web_csrf
from app.core.deps import get_current_user, get_db, require_role
from app.core.exceptions import AppException, ErrorCode
from app.core.responses import ok
from app.models.admin_role import AdminAuditLog, UserRole
from app.models.base import utc_now
from app.models.community import CommunityPost, CommunityReport
from app.models.knowledge import KnowledgeArticle
from app.models.professional import (
    Professional,
    ProfessionalProfileChangeRequest,
    ProfessionalVerification,
)
from app.models.user import User
from app.models.wellness import EmotionCheckin, JournalEntry
from app.services.notification_service import create_notification_from_template
from app.services.professional_service import sync_professional_verification_status
from app.services.role_service import has_role, validate_audit_detail

router = APIRouter(prefix="/admin", tags=["Admin"])


class ExpertReviewRequest(BaseModel):
    decision: Literal["approved", "rejected"]
    reason: Optional[str] = None


@router.get("/me/roles")
def get_my_admin_roles(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Trả danh sách vai trò quản trị đang hiệu lực của chính người gọi (không lộ PII)."""
    rows = (
        db.query(UserRole)
        .filter(
            UserRole.user_id == current_user.id,
            UserRole.revoked_at.is_(None),
        )
        .order_by(UserRole.role.asc())
        .all()
    )
    items = [
        {
            "role": row.role,
            "granted_at": row.granted_at.isoformat() if row.granted_at else None,
        }
        for row in rows
    ]
    return ok(items)


@router.get("/audit-logs")
def list_admin_audit_logs(
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    _admin: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
):
    """Trả nhật ký kiểm toán quản trị (chỉ ops_admin, không chứa PII/email/tên)."""
    rows = (
        db.query(AdminAuditLog)
        .order_by(AdminAuditLog.created_at.desc(), AdminAuditLog.id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    items = [
        {
            "id": row.id,
            "action": row.action,
            "target_user_id": row.target_user_id,
            "role": row.role,
            "created_at": row.created_at.isoformat() if row.created_at else None,
            "detail": row.detail,
        }
        for row in rows
    ]
    return ok(items)


class AdminUserRoleGrantRequest(BaseModel):
    role: Literal["ops_admin", "expert_reviewer", "moderator", "content_editor"]


def _mask_admin_email(email: str) -> str:
    if not email or "@" not in email:
        return ""
    local, domain = email.split("@", 1)
    prefix = local[:2] if len(local) > 2 else (local[:1] or "*")
    return f"{prefix}***@{domain}"


@router.get("/users")
def list_admin_users(
    search: Optional[str] = Query(None, max_length=100),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    _admin: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
):
    """Liệt kê tài khoản kèm quyền quản trị hiện hành (chỉ ops_admin, email được che mờ)."""
    from app.core.encryption import decrypt_field

    users = (
        db.query(User)
        .options(joinedload(User.identity_vault))
        .order_by(User.created_at.desc())
        .all()
    )
    active_roles = (
        db.query(UserRole)
        .filter(UserRole.revoked_at.is_(None))
        .all()
    )
    roles_by_user: dict[str, list[str]] = {}
    for ur in active_roles:
        roles_by_user.setdefault(ur.user_id, []).append(ur.role)

    q = (search or "").strip().lower()
    results = []
    for u in users:
        full_name = "Người dùng"
        email_plain = ""
        if u.identity_vault:
            if u.identity_vault.full_name_encrypted:
                full_name = decrypt_field(u.identity_vault.full_name_encrypted) or "Người dùng"
            if u.identity_vault.email_encrypted:
                email_plain = decrypt_field(u.identity_vault.email_encrypted) or ""
        email_masked = _mask_admin_email(email_plain)
        if q and q not in full_name.lower() and q not in email_masked.lower() and q not in (u.role or "").lower():
            continue
        results.append(
            {
                "id": u.id,
                "full_name": full_name,
                "email_masked": email_masked,
                "base_role": u.role,
                "admin_roles": sorted(roles_by_user.get(u.id, [])),
                "is_verified": bool(u.is_verified),
                "created_at": u.created_at.isoformat() if u.created_at else None,
            }
        )

    total = len(results)
    sliced = results[offset : offset + limit]
    return ok({"items": sliced, "total": total})


@router.post("/users/{user_id}/roles", status_code=status.HTTP_201_CREATED)
def grant_admin_user_role(
    user_id: str,
    payload: AdminUserRoleGrantRequest,
    admin_user: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Cấp vai trò quản trị cho tài khoản mục tiêu (chỉ ops_admin, ghi audit log & gửi thông báo)."""
    from app.services.role_service import grant_role

    grant_role(db, actor=admin_user.id, user_id=user_id, role=payload.role)
    create_notification_from_template(db, user_id=user_id, template_key="role_updated")
    db.commit()
    active_roles = sorted(
        row.role
        for row in db.query(UserRole)
        .filter(UserRole.user_id == user_id, UserRole.revoked_at.is_(None))
        .all()
    )
    return ok({"user_id": user_id, "admin_roles": active_roles})


@router.delete("/users/{user_id}/roles/{role}")
def revoke_admin_user_role(
    user_id: str,
    role: str,
    admin_user: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Thu hồi vai trò quản trị (chặn tự thu hồi ops_admin của chính mình)."""
    from app.services.role_service import revoke_role

    if user_id == admin_user.id and role == "ops_admin":
        raise AppException(
            status_code=status.HTTP_409_CONFLICT,
            code=ErrorCode.AUTH_FORBIDDEN,
            message="Không thể tự thu hồi quyền ops_admin của chính bạn.",
        )
    revoke_role(db, actor=admin_user.id, user_id=user_id, role=role)
    create_notification_from_template(db, user_id=user_id, template_key="role_updated")
    db.commit()
    active_roles = sorted(
        row.role
        for row in db.query(UserRole)
        .filter(UserRole.user_id == user_id, UserRole.revoked_at.is_(None))
        .all()
    )
    return ok({"user_id": user_id, "admin_roles": active_roles})


@router.get("/experts")
def list_expert_applications(
    status: str = Query("pending"),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    _reviewer: User = Depends(require_role("expert_reviewer", "ops_admin")),
    db: Session = Depends(get_db),
):
    """Liệt kê hồ sơ đăng ký chuyên gia theo trạng thái (chỉ đọc, không ghi audit, không lộ PII/chứng chỉ)."""
    allowed = {"pending", "approved", "rejected", "cancelled"}
    if status not in allowed:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Tham số status chỉ chấp nhận 'pending', 'approved', 'rejected' hoặc 'cancelled'.",
        )

    order_expr = func.coalesce(
        ProfessionalVerification.submitted_at,
        ProfessionalVerification.created_at,
    )
    q = (
        db.query(ProfessionalVerification, Professional)
        .join(Professional, Professional.id == ProfessionalVerification.professional_id)
        .filter(ProfessionalVerification.verification_status == status)
    )
    if status == "pending":
        q = q.order_by(
            order_expr.asc(),
            ProfessionalVerification.created_at.asc(),
            ProfessionalVerification.id.asc(),
        )
    else:
        q = q.order_by(
            order_expr.desc(),
            ProfessionalVerification.created_at.desc(),
            ProfessionalVerification.id.desc(),
        )

    rows = q.offset(offset).limit(limit).all()
    items = [
        {
            "expert_id": pro.id,
            "verification_status": ver.verification_status,
            "submitted_at": ver.submitted_at.isoformat() if ver.submitted_at else None,
            "created_at": ver.created_at.isoformat() if ver.created_at else None,
            "specialization_text": pro.specialization_text,
            "education": pro.education,
            "experience_years": pro.experience_years,
            "workplace": pro.workplace,
            "degree_name": pro.degree_name,
            "degree_institution": pro.degree_institution,
            "degree_year": pro.degree_year,
            "has_degree_evidence": bool(pro.degree_evidence_url),
            "has_evidence": bool(ver.evidence_path),
        }
        for ver, pro in rows
    ]
    return ok(items)


@router.get("/experts/{expert_id}/credentials")
def get_expert_verification_credentials(
    expert_id: str,
    _reviewer: User = Depends(require_role("expert_reviewer", "ops_admin")),
    db: Session = Depends(get_db),
):
    """Xem chi tiết bằng cấp chuyên ngành & giấy phép hành nghề để Admin đối chiếu (không hiển thị công khai)."""
    from app.core.encryption import decrypt_field

    pro = (
        db.query(Professional)
        .options(joinedload(Professional.user).joinedload(User.identity_vault))
        .filter(Professional.id == expert_id)
        .first()
    )
    if not pro:
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy hồ sơ chuyên gia.",
        )
    latest_ver = (
        db.query(ProfessionalVerification)
        .filter(ProfessionalVerification.professional_id == pro.id)
        .order_by(ProfessionalVerification.created_at.desc(), ProfessionalVerification.id.desc())
        .first()
    )
    applicant_name = pro.title or "Chuyên gia"
    if pro.user and pro.user.identity_vault and pro.user.identity_vault.full_name_encrypted:
        plain = decrypt_field(pro.user.identity_vault.full_name_encrypted)
        if plain and plain.strip():
            applicant_name = plain.strip()

    used_role = "expert_reviewer" if has_role(db, _reviewer.id, "expert_reviewer") else "ops_admin"
    db.add(
        AdminAuditLog(
            actor_user_id=_reviewer.id,
            action="expert_credentials_viewed",
            target_user_id=pro.user_id,
            role=used_role,
            detail=validate_audit_detail({"source": "admin_api", "target_id": pro.id}),
            created_at=utc_now(),
        )
    )
    db.commit()

    return ok(
        {
            "expert_id": pro.id,
            "applicant_name": applicant_name,
            "title": pro.title,
            "education": pro.education,
            "specialization_text": pro.specialization_text,
            "experience_years": pro.experience_years,
            "workplace": pro.workplace,
            "introduction": pro.introduction,
            "degree_name": pro.degree_name,
            "degree_institution": pro.degree_institution,
            "degree_year": pro.degree_year,
            "degree_number": pro.degree_number,
            "degree_evidence_url": pro.degree_evidence_url,
            "verification_status": latest_ver.verification_status if latest_ver else None,
            "license_number": latest_ver.license_number if latest_ver else None,
            "issuing_authority": latest_ver.issuing_authority if latest_ver else None,
            "has_evidence": bool(latest_ver and latest_ver.evidence_path),
            "evidence_mime": latest_ver.evidence_mime if latest_ver else None,
            "submitted_at": latest_ver.submitted_at.isoformat() if latest_ver and latest_ver.submitted_at else None,
        }
    )


@router.post("/experts/{expert_id}/review")
def review_expert_verification(
    expert_id: str,
    payload: ExpertReviewRequest,
    reviewer: User = Depends(require_role("expert_reviewer", "ops_admin")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Phê duyệt hoặc từ chối hồ sơ chuyên gia (chỉ expert_reviewer hoặc ops_admin)."""
    reason_clean = (payload.reason or "").strip()
    if payload.decision == "rejected":
        if not reason_clean or len(reason_clean) > 1000:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Lý do từ chối bắt buộc có độ dài từ 1 đến 1000 ký tự.",
            )
    elif len(reason_clean) > 1000:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Lý do không được vượt quá 1000 ký tự.",
        )

    pro = db.query(Professional).filter(Professional.id == expert_id).first()
    if not pro:
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy hồ sơ chuyên gia.",
        )
    if pro.user_id == reviewer.id:
        raise AppException(
            status_code=403,
            code=ErrorCode.AUTH_FORBIDDEN,
            message="Không thể tự phê duyệt hồ sơ chuyên gia của chính bạn.",
        )

    ver = (
        db.query(ProfessionalVerification)
        .filter(ProfessionalVerification.professional_id == pro.id)
        .order_by(ProfessionalVerification.created_at.desc(), ProfessionalVerification.id.desc())
        .first()
    )
    if ver is not None and ver.verification_status != "pending":
        raise AppException(
            status_code=409,
            code=ErrorCode.IDEMPOTENCY_CONFLICT,
            message="Hồ sơ chuyên gia đã được duyệt trước đó.",
        )
    if ver is None:
        if pro.is_verified:
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Hồ sơ chuyên gia đã được duyệt trước đó.",
            )
        ver = ProfessionalVerification(
            professional_id=pro.id,
            license_number="N/A",
            issuing_authority="N/A",
            verification_status="pending",
        )
        db.add(ver)

    now = utc_now()
    ver.verification_status = payload.decision
    ver.review_reason = reason_clean if reason_clean else None
    ver.reviewed_by = reviewer.id
    ver.reviewed_at = now
    sync_professional_verification_status(
        db,
        pro,
        is_verified=(payload.decision == "approved"),
    )

    used_role = "expert_reviewer" if has_role(db, reviewer.id, "expert_reviewer") else "ops_admin"
    db.add(
        AdminAuditLog(
            actor_user_id=reviewer.id,
            action="expert_review",
            target_user_id=pro.user_id,
            role=used_role,
            detail=validate_audit_detail(
                {"source": "service", "role": used_role, "decision": payload.decision}
            ),
            created_at=now,
        )
    )
    create_notification_from_template(
        db,
        user_id=pro.user_id,
        template_key=(
            "expert_application_approved"
            if payload.decision == "approved"
            else "expert_application_rejected"
        ),
    )
    db.commit()
    db.refresh(ver)
    return ok(
        {
            "expert_id": pro.id,
            "status": ver.verification_status,
            "reviewed_at": ver.reviewed_at.isoformat() if ver.reviewed_at else None,
        }
    )


@router.get("/experts/{expert_id}/evidence")
def get_expert_evidence_file(
    expert_id: str,
    reviewer: User = Depends(require_role("expert_reviewer", "ops_admin")),
    db: Session = Depends(get_db),
):
    """Admin (expert_reviewer hoặc ops_admin) xem tệp minh chứng hồ sơ chuyên gia; ghi audit không chứa đường dẫn."""
    from pathlib import Path
    from fastapi.responses import Response
    from app.core.config import settings

    pro = db.query(Professional).filter(Professional.id == expert_id).first()
    if not pro:
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy hồ sơ chuyên gia.",
        )
    if pro.user_id == reviewer.id:
        raise AppException(
            status_code=403,
            code=ErrorCode.AUTH_FORBIDDEN,
            message="Không thể tự phê duyệt hồ sơ chuyên gia của chính bạn.",
        )
    ver = (
        db.query(ProfessionalVerification)
        .filter(ProfessionalVerification.professional_id == pro.id)
        .order_by(ProfessionalVerification.created_at.desc(), ProfessionalVerification.id.desc())
        .first()
    )
    if not ver or not ver.evidence_path:
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy tệp minh chứng.",
        )

    evidence_dir = Path(settings.EXPERT_EVIDENCE_DIR).resolve()
    file_path = (evidence_dir / Path(ver.evidence_path).name).resolve()
    if not file_path.is_file() or not str(file_path).startswith(str(evidence_dir)):
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy tệp minh chứng.",
        )

    used_role = "expert_reviewer" if has_role(db, reviewer.id, "expert_reviewer") else "ops_admin"
    db.add(
        AdminAuditLog(
            actor_user_id=reviewer.id,
            action="expert_evidence_view",
            target_user_id=pro.user_id,
            role=used_role,
            detail=validate_audit_detail({"source": "service", "role": used_role}),
            created_at=utc_now(),
        )
    )
    db.commit()

    return Response(
        content=file_path.read_bytes(),
        media_type=ver.evidence_mime or "application/octet-stream",
    )


class ReportResolveRequest(BaseModel):
    action: Literal["hide_post", "dismiss"]


class KnowledgeArticleCreateIn(BaseModel):
    slug: str
    title: str
    body: str


@router.get("/knowledge")
def list_admin_knowledge(
    status: str = Query("all"),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    _editor: User = Depends(require_role("content_editor", "ops_admin")),
    db: Session = Depends(get_db),
):
    """Danh sách bài kiến thức (bao gồm draft & published) cho content_editor hoặc ops_admin."""
    query = db.query(KnowledgeArticle)
    if status in ("draft", "published"):
        query = query.filter(KnowledgeArticle.status == status)
    elif status != "all":
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="status phải là all, draft hoặc published.",
        )

    rows = (
        query.order_by(KnowledgeArticle.created_at.desc(), KnowledgeArticle.id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    items = [
        {
            "id": row.id,
            "slug": row.slug,
            "title": row.title,
            "body": row.body,
            "status": row.status,
            "published_at": row.published_at.isoformat() if row.published_at else None,
            "created_at": row.created_at.isoformat() if row.created_at else None,
        }
        for row in rows
    ]
    return ok(items)


@router.post("/knowledge", status_code=201)
def create_admin_knowledge_draft(
    payload: KnowledgeArticleCreateIn,
    editor: User = Depends(require_role("content_editor", "ops_admin")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Tạo bài viết kiến thức ở trạng thái draft (content_editor hoặc ops_admin)."""
    import re

    slug = payload.slug.strip().lower()
    title = payload.title.strip()
    body = payload.body.strip()

    if not re.fullmatch(r"[a-z0-9]+(?:-[a-z0-9]+)*", slug) or len(slug) < 2 or len(slug) > 120:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Slug chỉ gồm chữ thường, số, dấu gạch ngang (2–120 ký tự).",
        )
    if len(title) < 3 or len(title) > 255:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Tiêu đề phải có từ 3 đến 255 ký tự.",
        )
    if len(body) < 10 or len(body) > 20000:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Nội dung bài viết phải có từ 10 đến 20.000 ký tự.",
        )

    existing = db.query(KnowledgeArticle).filter(KnowledgeArticle.slug == slug).first()
    if existing:
        raise AppException(
            status_code=409,
            code=ErrorCode.IDEMPOTENCY_CONFLICT,
            message="Slug bài viết đã tồn tại.",
        )

    now = utc_now()
    article = KnowledgeArticle(
        slug=slug,
        title=title,
        body=body,
        status="draft",
        created_at=now,
    )
    db.add(article)

    used_role = "content_editor" if has_role(db, editor.id, "content_editor") else "ops_admin"
    db.add(
        AdminAuditLog(
            actor_user_id=editor.id,
            action="knowledge_create",
            target_user_id=None,
            role=used_role,
            detail=validate_audit_detail({"source": "service", "role": used_role}),
            created_at=now,
        )
    )
    db.commit()
    db.refresh(article)
    return ok(
        {
            "id": article.id,
            "slug": article.slug,
            "title": article.title,
            "body": article.body,
            "status": article.status,
            "published_at": None,
            "created_at": article.created_at.isoformat() if article.created_at else None,
        }
    )


@router.post("/knowledge/{slug}/publish")
def publish_knowledge_article(
    slug: str,
    editor: User = Depends(require_role("content_editor", "ops_admin")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Xuất bản bài kiến thức từ draft -> published (content_editor hoặc ops_admin)."""
    article = db.query(KnowledgeArticle).filter(KnowledgeArticle.slug == slug).first()
    if not article:
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy bài kiến thức.",
        )
    if article.status == "published":
        raise AppException(
            status_code=409,
            code=ErrorCode.IDEMPOTENCY_CONFLICT,
            message="Bài kiến thức đã được xuất bản trước đó.",
        )

    now = utc_now()
    article.status = "published"
    article.reviewed_by = editor.id
    article.published_at = now

    used_role = "content_editor" if has_role(db, editor.id, "content_editor") else "ops_admin"
    db.add(
        AdminAuditLog(
            actor_user_id=editor.id,
            action="knowledge_publish",
            target_user_id=None,
            role=used_role,
            detail=validate_audit_detail({"source": "service", "role": used_role}),
            created_at=now,
        )
    )
    db.commit()
    db.refresh(article)
    return ok(
        {
            "slug": article.slug,
            "status": article.status,
            "published_at": article.published_at.isoformat() if article.published_at else None,
        }
    )


@router.get("/reports")
def list_community_reports(
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    _mod: User = Depends(require_role("moderator", "ops_admin")),
    db: Session = Depends(get_db),
):
    """Liệt kê báo cáo cộng đồng (moderator hoặc ops_admin; không lộ PII/user_id người báo cáo)."""
    rows = (
        db.query(CommunityReport)
        .order_by(CommunityReport.created_at.desc(), CommunityReport.id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    items = [
        {
            "id": row.id,
            "post_id": row.post_id,
            "reason_code": row.reason,
            "status": row.status,
            "created_at": row.created_at.isoformat() if row.created_at else None,
        }
        for row in rows
    ]
    return ok(items)


@router.post("/reports/{report_id}/resolve")
def resolve_community_report(
    report_id: str,
    payload: ReportResolveRequest,
    moderator: User = Depends(require_role("moderator", "ops_admin")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Xử lý báo cáo cộng đồng: hide_post hoặc dismiss (không xóa dữ liệu)."""
    report = db.query(CommunityReport).filter(CommunityReport.id == report_id).first()
    if not report:
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy báo cáo.",
        )
    if report.status == "resolved":
        raise AppException(
            status_code=409,
            code=ErrorCode.IDEMPOTENCY_CONFLICT,
            message="Báo cáo đã được xử lý trước đó.",
        )

    if payload.action == "hide_post":
        post = db.query(CommunityPost).filter(CommunityPost.id == report.post_id).first()
        if post:
            post.is_hidden = True
            post.is_flagged = True

    now = utc_now()
    report.status = "resolved"

    used_role = "moderator" if has_role(db, moderator.id, "moderator") else "ops_admin"
    db.add(
        AdminAuditLog(
            actor_user_id=moderator.id,
            action="report_resolve",
            target_user_id=None,
            role=used_role,
            detail=validate_audit_detail(
                {"source": "service", "role": used_role, "decision": payload.action}
            ),
            created_at=now,
        )
    )
    create_notification_from_template(
        db,
        user_id=report.reporter_id,
        template_key="report_resolved",
    )
    db.commit()
    db.refresh(report)
    return ok(
        {
            "id": report.id,
            "status": report.status,
            "action": payload.action,
        }
    )


_SMALL_CELL_THRESHOLD = 10


def _suppress_subgroup(count: int) -> dict:
    if count < _SMALL_CELL_THRESHOLD:
        return {"count": None, "suppressed": True}
    return {"count": int(count), "suppressed": False}


@router.get("/stats")
def get_admin_stats(
    _admin: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
):
    """Trả thống kê tổng hợp ẩn danh cho ops_admin (không ghi audit, áp dụng small-cell < 10 cho nhóm con)."""
    cutoff = utc_now() - timedelta(days=30)

    total_users = db.query(func.count(User.id)).scalar() or 0

    checkin_users = select(EmotionCheckin.user_id).where(EmotionCheckin.created_at >= cutoff)
    journal_users = select(JournalEntry.user_id).where(JournalEntry.created_at >= cutoff)
    active_union = union(checkin_users, journal_users).subquery()
    active_users_30d = db.query(func.count()).select_from(active_union).scalar() or 0

    checkins_30d = (
        db.query(func.count(EmotionCheckin.id))
        .filter(EmotionCheckin.created_at >= cutoff)
        .scalar()
        or 0
    )
    community_posts = db.query(func.count(CommunityPost.id)).scalar() or 0
    open_reports = (
        db.query(func.count(CommunityReport.id))
        .filter(CommunityReport.status.in_(("open", "pending")))
        .scalar()
        or 0
    )

    # Nhóm con: chuyên gia theo trạng thái (chỉ lấy bản ghi thẩm định mới nhất cho mỗi chuyên gia)
    pro_rows = (
        db.query(
            Professional.id,
            Professional.is_verified,
            ProfessionalVerification.verification_status,
            ProfessionalVerification.created_at,
            ProfessionalVerification.id,
        )
        .outerjoin(
            ProfessionalVerification,
            Professional.id == ProfessionalVerification.professional_id,
        )
        .order_by(
            Professional.id.asc(),
            ProfessionalVerification.created_at.desc(),
            ProfessionalVerification.id.desc(),
        )
        .all()
    )
    seen_pros: set[str] = set()
    pro_counts = {"pending": 0, "approved": 0}
    for pro_id, is_verified, ver_status, _ver_created, _ver_id in pro_rows:
        if pro_id in seen_pros:
            continue
        seen_pros.add(pro_id)
        if is_verified or ver_status == "approved":
            pro_counts["approved"] += 1
        elif ver_status not in ("rejected", "suspended"):
            pro_counts["pending"] += 1
    professionals_by_status = {
        status_key: _suppress_subgroup(cnt)
        for status_key, cnt in pro_counts.items()
        if cnt > 0
    }

    # Nhóm con: báo cáo theo lý do
    report_reason_rows = (
        db.query(CommunityReport.reason, func.count(CommunityReport.id))
        .group_by(CommunityReport.reason)
        .all()
    )
    reports_by_reason = {
        reason: _suppress_subgroup(cnt)
        for reason, cnt in report_reason_rows
        if reason and cnt > 0
    }

    return ok(
        {
            "total_users": int(total_users),
            "active_users_30d": int(active_users_30d),
            "checkins_30d": int(checkins_30d),
            "community_posts": int(community_posts),
            "open_reports": int(open_reports),
            "professionals_by_status": professionals_by_status,
            "reports_by_reason": reports_by_reason,
        }
    )


def _to_utc_dt(dt: Optional[datetime]) -> Optional[datetime]:
    if dt is None:
        return None
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)


def _compute_quality_metrics(db: Session) -> dict:
    """Tính chỉ số chất lượng vận hành ẩn danh (0 PII) cho ops_admin."""
    from app.models.professional import Appointment

    ver_rows = db.query(ProfessionalVerification).all()
    approved_cnt = sum(1 for v in ver_rows if v.verification_status == "approved")
    rejected_cnt = sum(1 for v in ver_rows if v.verification_status == "rejected")
    reviewed_total = approved_cnt + rejected_cnt
    expert_approval_rate = round(approved_cnt / reviewed_total, 4) if reviewed_total > 0 else None
    expert_rejection_rate = round(rejected_cnt / reviewed_total, 4) if reviewed_total > 0 else None

    appeal_hours: list[float] = []
    for v in ver_rows:
        if v.appeal_status in ("upheld", "overturned") and v.suspended_at and v.reviewed_at:
            start_dt = _to_utc_dt(v.suspended_at)
            end_dt = _to_utc_dt(v.reviewed_at)
            if start_dt and end_dt and end_dt >= start_dt:
                appeal_hours.append((end_dt - start_dt).total_seconds() / 3600.0)
    avg_appeal_resolution_hours = (
        round(sum(appeal_hours) / len(appeal_hours), 2) if appeal_hours else None
    )

    report_rows = db.query(CommunityReport).all()
    resolved_reports = [
        r for r in report_rows if (r.status or "").lower() in ("resolved", "reviewed", "dismissed")
    ]
    resolve_audit_times = sorted(
        [
            _to_utc_dt(a.created_at)
            for a in db.query(AdminAuditLog)
            .filter(AdminAuditLog.action.in_(("report_resolve", "report_resolved")))
            .all()
            if a.created_at is not None
        ]
    )
    now_utc = utc_now()
    within_24h = 0
    for r in resolved_reports:
        created_utc = _to_utc_dt(r.created_at)
        if created_utc is None:
            continue
        matched_time = next((t for t in resolve_audit_times if t is not None and t >= created_utc), None)
        resolved_at = matched_time or now_utc
        if (resolved_at - created_utc).total_seconds() <= 24 * 3600:
            within_24h += 1

    reports_resolved_total = len(resolved_reports)
    reports_resolved_within_24h_rate = (
        round(within_24h / reports_resolved_total, 4) if reports_resolved_total > 0 else None
    )

    apt_rows = db.query(Appointment.status).all()
    completed_apts = sum(1 for (st,) in apt_rows if st == "completed")
    cancelled_apts = sum(1 for (st,) in apt_rows if st == "cancelled")
    apt_denom = completed_apts + cancelled_apts
    appointment_completion_rate = (
        round(completed_apts / apt_denom, 4) if apt_denom > 0 else None
    )

    return {
        "experts_approved": approved_cnt,
        "experts_rejected": rejected_cnt,
        "experts_reviewed_total": reviewed_total,
        "expert_approval_rate": expert_approval_rate,
        "expert_rejection_rate": expert_rejection_rate,
        "appeals_decided_total": len(appeal_hours),
        "avg_appeal_resolution_hours": avg_appeal_resolution_hours,
        "reports_total": len(report_rows),
        "reports_resolved_total": reports_resolved_total,
        "reports_resolved_within_24h": within_24h,
        "reports_resolved_within_24h_rate": reports_resolved_within_24h_rate,
        "appointments_completed": completed_apts,
        "appointments_cancelled": cancelled_apts,
        "appointment_completion_rate": appointment_completion_rate,
    }


@router.get("/stats/quality")
def get_admin_quality_stats(
    _admin: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
):
    """Báo cáo chỉ số chất lượng vận hành cho ops_admin (không chứa PII)."""
    return ok(_compute_quality_metrics(db))


def _is_past_deadline(deadline: Optional[datetime], now: datetime) -> bool:
    if deadline is None:
        return True
    dl = deadline.replace(tzinfo=timezone.utc) if deadline.tzinfo is None else deadline
    n = now.replace(tzinfo=timezone.utc) if now.tzinfo is None else now
    return n > dl


class ExpertSuspendRequest(BaseModel):
    reason: str


class ExpertAppealDecisionRequest(BaseModel):
    decision: Literal["upheld", "overturned"]


@router.get("/experts/suspended")
def list_suspended_experts(
    _admin: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
):
    """Liệt kê chuyên gia đang suspended (chỉ ops_admin; không tự động gỡ khóa khi quá hạn)."""
    now = utc_now()
    rows = (
        db.query(ProfessionalVerification)
        .filter(ProfessionalVerification.verification_status == "suspended")
        .order_by(ProfessionalVerification.suspended_at.desc())
        .all()
    )
    items = [
        {
            "expert_id": row.professional_id,
            "status": row.verification_status,
            "suspended_at": row.suspended_at.isoformat() if row.suspended_at else None,
            "appeal_status": row.appeal_status,
            "appeal_deadline": row.appeal_deadline.isoformat() if row.appeal_deadline else None,
            "is_appeal_overdue": (
                row.appeal_status == "open" and _is_past_deadline(row.appeal_deadline, now)
            ),
            "appeal_text": row.appeal_text,
        }
        for row in rows
    ]
    return ok(items)


@router.get("/experts/{expert_id}/suspension")
def get_expert_suspension_detail(
    expert_id: str,
    admin_user: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
):
    """Trả chi tiết tạm ngưng gồm suspension_reason chỉ cho chính ops_admin đã ký khóa (chỉ đọc, không ghi audit)."""
    ver = (
        db.query(ProfessionalVerification)
        .filter(ProfessionalVerification.professional_id == expert_id)
        .order_by(ProfessionalVerification.created_at.desc(), ProfessionalVerification.id.desc())
        .first()
    )
    if ver is None or ver.verification_status != "suspended":
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy hồ sơ tạm ngưng.",
        )
    if ver.suspended_by is None or ver.suspended_by != admin_user.id:
        raise AppException(
            status_code=403,
            code=ErrorCode.AUTH_FORBIDDEN,
            message="Chỉ quản trị viên đã ký tạm ngưng mới có quyền xem lý do chi tiết.",
        )
    return ok(
        {
            "expert_id": ver.professional_id,
            "status": ver.verification_status,
            "suspended_at": ver.suspended_at.isoformat() if ver.suspended_at else None,
            "appeal_status": ver.appeal_status,
            "appeal_deadline": ver.appeal_deadline.isoformat() if ver.appeal_deadline else None,
            "suspension_reason": ver.suspension_reason,
            "appeal_text": ver.appeal_text,
        }
    )


@router.post("/experts/{expert_id}/suspend")
def suspend_expert(
    expert_id: str,
    payload: ExpertSuspendRequest,
    admin_user: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Tạm ngưng hồ sơ chuyên gia vi phạm (chỉ ops_admin), mở kháng nghị 7 ngày."""
    reason_clean = (payload.reason or "").strip()
    if not reason_clean or len(reason_clean) > 1000:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Lý do tạm ngưng bắt buộc có độ dài từ 1 đến 1000 ký tự.",
        )

    pro = db.query(Professional).filter(Professional.id == expert_id).first()
    if not pro:
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy hồ sơ chuyên gia.",
        )
    if pro.user_id == reviewer.id:
        raise AppException(
            status_code=403,
            code=ErrorCode.AUTH_FORBIDDEN,
            message="Không thể tự phê duyệt hồ sơ chuyên gia của chính bạn.",
        )

    ver = (
        db.query(ProfessionalVerification)
        .filter(ProfessionalVerification.professional_id == pro.id)
        .order_by(ProfessionalVerification.created_at.desc(), ProfessionalVerification.id.desc())
        .first()
    )
    if ver is not None and ver.verification_status == "suspended":
        raise AppException(
            status_code=409,
            code=ErrorCode.IDEMPOTENCY_CONFLICT,
            message="Hồ sơ chuyên gia đã ở trạng thái tạm ngưng.",
        )
    if ver is None:
        ver = ProfessionalVerification(
            professional_id=pro.id,
            license_number="N/A",
            issuing_authority="N/A",
            verification_status="pending",
        )
        db.add(ver)

    now = utc_now()
    sync_professional_verification_status(db, pro, is_verified=False)
    ver.verification_status = "suspended"
    ver.suspension_reason = reason_clean
    ver.suspended_by = admin_user.id
    ver.suspended_at = now
    ver.appeal_status = "open"
    ver.appeal_text = None
    ver.appeal_deadline = now + timedelta(days=7)

    db.add(
        AdminAuditLog(
            actor_user_id=admin_user.id,
            action="expert_suspend",
            target_user_id=pro.user_id,
            role="ops_admin",
            detail=validate_audit_detail({"source": "service", "role": "ops_admin"}),
            created_at=now,
        )
    )
    create_notification_from_template(
        db,
        user_id=pro.user_id,
        template_key="expert_suspended",
    )
    db.commit()
    db.refresh(ver)
    return ok(
        {
            "expert_id": pro.id,
            "status": ver.verification_status,
            "appeal_status": ver.appeal_status,
            "appeal_deadline": ver.appeal_deadline.isoformat() if ver.appeal_deadline else None,
        }
    )


@router.post("/experts/{expert_id}/appeal-decision")
def decide_expert_appeal(
    expert_id: str,
    payload: ExpertAppealDecisionRequest,
    admin_user: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Ra quyết định kháng nghị (upheld | overturned), yêu cầu ops_admin khác người ký suspend."""
    pro = db.query(Professional).filter(Professional.id == expert_id).first()
    if not pro:
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy hồ sơ chuyên gia.",
        )
    if pro.user_id == reviewer.id:
        raise AppException(
            status_code=403,
            code=ErrorCode.AUTH_FORBIDDEN,
            message="Không thể tự phê duyệt hồ sơ chuyên gia của chính bạn.",
        )

    ver = (
        db.query(ProfessionalVerification)
        .filter(ProfessionalVerification.professional_id == pro.id)
        .order_by(ProfessionalVerification.created_at.desc(), ProfessionalVerification.id.desc())
        .first()
    )
    now = utc_now()
    if (
        ver is None
        or ver.verification_status != "suspended"
        or ver.appeal_status != "open"
        or _is_past_deadline(ver.appeal_deadline, now)
    ):
        raise AppException(
            status_code=409,
            code=ErrorCode.IDEMPOTENCY_CONFLICT,
            message="Hồ sơ không có kháng nghị đang mở trong thời hạn.",
        )

    if ver.suspended_by is not None and ver.suspended_by == admin_user.id:
        raise AppException(
            status_code=403,
            code=ErrorCode.AUTH_FORBIDDEN,
            message="Người ra quyết định kháng nghị phải khác người đã tạm ngưng hồ sơ.",
        )

    if payload.decision == "upheld":
        ver.verification_status = "suspended"
        ver.appeal_status = "upheld"
        sync_professional_verification_status(db, pro, is_verified=False)
    else:
        ver.verification_status = "approved"
        ver.appeal_status = "overturned"
        sync_professional_verification_status(db, pro, is_verified=True)
    ver.reviewed_at = now
    ver.reviewed_by = admin_user.id

    db.add(
        AdminAuditLog(
            actor_user_id=admin_user.id,
            action="expert_appeal_decision",
            target_user_id=pro.user_id,
            role="ops_admin",
            detail=validate_audit_detail(
                {"source": "service", "role": "ops_admin", "decision": payload.decision}
            ),
            created_at=now,
        )
    )
    create_notification_from_template(
        db,
        user_id=pro.user_id,
        template_key=(
            "expert_appeal_overturned"
            if payload.decision == "overturned"
            else "expert_appeal_upheld"
        ),
    )
    db.commit()
    db.refresh(ver)
    return ok(
        {
            "expert_id": pro.id,
            "status": ver.verification_status,
            "appeal_status": ver.appeal_status,
        }
    )


@router.get("/stats/traffic")
def get_admin_traffic_stats(
    from_date: Optional[str] = Query(None, alias="from"),
    to_date: Optional[str] = Query(None, alias="to"),
    granularity: str = Query("day"),
    _admin_user: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
):
    """Thống kê lưu lượng ẩn danh DAU/WAU/MAU từ activity_events (chỉ ops_admin)."""
    from datetime import date as _date
    from app.services.activity_service import get_traffic_stats

    parsed_from: Optional[_date] = None
    parsed_to: Optional[_date] = None
    try:
        if from_date:
            parsed_from = _date.fromisoformat(from_date)
        if to_date:
            parsed_to = _date.fromisoformat(to_date)
    except ValueError:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Tham số from/to phải có định dạng YYYY-MM-DD.",
        )

    return ok(
        get_traffic_stats(
            db,
            from_date=parsed_from,
            to_date=parsed_to,
            granularity=granularity,
        )
    )


@router.get("/stats/retention")
def get_admin_retention_stats(
    _admin_user: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
):
    """Thống kê retention D1/D7/D30 theo cohort ngày đăng ký (small-cell < 10 che null; tổng không che)."""
    from app.services.activity_service import get_retention_stats

    return ok(get_retention_stats(db))


@router.get("/appeals")
def list_admin_appeals(
    status: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    _admin_user: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
):
    """Danh sách kháng cáo chuyên gia (chỉ đọc, lọc theo status=open|upheld|overturned, không trả email/họ tên)."""
    allowed = {"open", "upheld", "overturned"}
    if status is not None and status != "" and status not in allowed:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Tham số status chỉ chấp nhận 'open', 'upheld' hoặc 'overturned'.",
        )

    q = db.query(ProfessionalVerification)
    if status:
        q = q.filter(ProfessionalVerification.appeal_status == status)
    else:
        q = q.filter(ProfessionalVerification.appeal_status.in_(list(allowed)))

    rows = (
        q.order_by(
            ProfessionalVerification.created_at.desc(),
            ProfessionalVerification.id.desc(),
        )
        .offset(offset)
        .limit(limit)
        .all()
    )
    return ok(
        [
            {
                "expert_id": v.professional_id,
                "appeal_status": v.appeal_status,
                "appeal_deadline": v.appeal_deadline.isoformat() if v.appeal_deadline else None,
                "appeal_text": (v.appeal_text[:2000] if v.appeal_text else None),
                "submitted_at": (
                    v.submitted_at.isoformat()
                    if v.submitted_at
                    else (v.suspended_at.isoformat() if v.suspended_at else None)
                ),
            }
            for v in rows
        ]
    )


class AdminBroadcastRequest(BaseModel):
    title: str
    message: str
    target_role: Literal["ALL", "USER", "PROFESSIONAL"] = "ALL"


class AdminUserStatusPatchRequest(BaseModel):
    is_active: bool


class AdminEmergencyAccessRequest(BaseModel):
    reason: str


@router.post("/notifications/broadcast", status_code=status.HTTP_201_CREATED)
def admin_broadcast_notification(
    payload: AdminBroadcastRequest,
    admin_user: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """B2 — Phát thông báo hệ thống hàng loạt theo nhóm vai trò (chỉ ops_admin, ghi audit log)."""
    from app.models.system import Notification

    title = (payload.title or "").strip()
    msg = (payload.message or "").strip()
    if len(title) < 2 or len(title) > 160 or len(msg) < 2 or len(msg) > 1000:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Tiêu đề (2–160 ký tự) và nội dung thông báo (2–1000 ký tự) không hợp lệ.",
        )

    q = db.query(User.id).filter(User.is_active.is_(True))
    if payload.target_role == "USER":
        q = q.filter(func.upper(User.role) == "USER")
    elif payload.target_role == "PROFESSIONAL":
        q = q.filter(func.upper(User.role) == "PROFESSIONAL")
    user_ids = [row[0] for row in q.all()]

    for uid in user_ids:
        db.add(
            Notification(
                user_id=uid,
                title=title,
                message=msg,
                notification_type="broadcast",
            )
        )
    db.add(
        AdminAuditLog(
            actor_user_id=admin_user.id,
            action="broadcast_notification",
            target_user_id=None,
            role="ops_admin",
            detail=validate_audit_detail({"source": "admin_api", "decision": payload.target_role}),
            created_at=utc_now(),
        )
    )
    db.commit()
    if user_ids:
        from app.services.realtime_chat import realtime_chat_hub

        realtime_chat_hub.publish_to_users(
            user_ids,
            "notification",
            {
                "title": title,
                "message": msg,
                "notification_type": "broadcast",
                "action_url": "/dashboard",
                "action_label": "Xem thông báo",
                "category": "system",
                "priority": "high",
                "created_at": utc_now().isoformat(),
            },
        )
    return ok({"sent_count": len(user_ids), "target_role": payload.target_role})


@router.patch("/users/{user_id}/status")
def admin_toggle_user_status(
    user_id: str,
    payload: AdminUserStatusPatchRequest,
    admin_user: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """B3 — Khóa hoặc mở khóa tài khoản (chặn tự khóa chính mình, thu hồi toàn bộ phiên khi khóa)."""
    from app.models.user import RefreshToken

    if user_id == admin_user.id and not payload.is_active:
        raise AppException(
            status_code=409,
            code=ErrorCode.AUTH_FORBIDDEN,
            message="Không thể tự khóa tài khoản quản trị của chính bạn.",
        )
    target = db.query(User).filter(User.id == user_id).first()
    if not target:
        raise AppException(status_code=404, code=ErrorCode.RESOURCE_NOT_FOUND, message="Không tìm thấy tài khoản.")

    target.is_active = bool(payload.is_active)
    if not target.is_active:
        db.query(RefreshToken).filter(
            RefreshToken.user_id == target.id,
            RefreshToken.is_revoked.is_(False),
        ).update({"is_revoked": True}, synchronize_session=False)

    db.add(
        AdminAuditLog(
            actor_user_id=admin_user.id,
            action="user_status_update",
            target_user_id=target.id,
            role="ops_admin",
            detail=validate_audit_detail(
                {"source": "admin_api", "decision": "activate" if target.is_active else "lock"}
            ),
            created_at=utc_now(),
        )
    )
    db.commit()
    return ok({"user_id": target.id, "is_active": bool(target.is_active)})


@router.get("/appointments")
def admin_list_appointments(
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    _admin: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
):
    """B3 — Tổng quan lịch hẹn tham vấn ẩn danh (chỉ ops_admin, không lộ PII/ghi chú)."""
    from app.models.professional import Appointment

    rows = (
        db.query(Appointment)
        .order_by(Appointment.created_at.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    pro_ids = {a.professional_id for a in rows}
    pros_by_id = {}
    if pro_ids:
        for p in db.query(Professional).filter(Professional.id.in_(pro_ids)).all():
            pros_by_id[p.id] = p.title
    return ok(
        [
            {
                "id": a.id,
                "professional_title": pros_by_id.get(a.professional_id, "Chuyên gia"),
                "scheduled_at": a.scheduled_at.isoformat() if a.scheduled_at else None,
                "scheduled_time": a.scheduled_time,
                "format": a.format,
                "status": a.status,
                "agreed_share": bool(a.agreed_share),
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
            for a in rows
        ]
    )


@router.get("/screening/summary")
def admin_screening_summary(
    _admin: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
):
    """B3 — Tổng hợp ẩn danh kết quả sàng lọc theo thang đo và mức độ (chỉ ops_admin)."""
    from app.models.models import ScreeningResult

    rows = db.query(ScreeningResult).all()
    by_scale: dict[str, int] = {}
    by_severity: dict[str, int] = {}
    crisis_count = 0
    for r in rows:
        code = r.questionnaire_code or "OTHER"
        sev = r.severity_level or "unknown"
        by_scale[code] = by_scale.get(code, 0) + 1
        by_severity[sev] = by_severity.get(sev, 0) + 1
        if r.is_crisis_signal:
            crisis_count += 1
    return ok(
        {
            "total_submissions": len(rows),
            "crisis_signals": crisis_count,
            "by_scale": by_scale,
            "by_severity": by_severity,
        }
    )


@router.get("/vip/orders")
def admin_list_vip_orders(
    limit: int = Query(50, ge=1, le=100),
    _admin: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
):
    """B6 — Quản trị đơn hàng VIP demo (chỉ ops_admin)."""
    from app.models.social_vip import VipOrder

    rows = (
        db.query(VipOrder)
        .order_by(VipOrder.created_at.desc())
        .limit(limit)
        .all()
    )
    return ok(
        [
            {
                "id": o.id,
                "user_id": o.user_id,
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


class AdminVipOrderReviewRequest(BaseModel):
    decision: Literal["paid", "cancelled"]


@router.post("/vip/orders/{order_id}/review")
def admin_review_vip_order(
    order_id: str,
    payload: AdminVipOrderReviewRequest,
    admin_user: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Duyệt kích hoạt hoặc hủy đơn hàng VIP đang ở trạng thái pending (chỉ ops_admin, có Audit Log)."""
    from app.api.v1.vip import VIP_PLANS, compute_extended_vip_expiry
    from app.models.social_vip import VipOrder

    order = db.query(VipOrder).filter(VipOrder.id == order_id).first()
    if not order:
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy đơn hàng VIP.",
        )
    if order.status != "pending":
        raise AppException(
            status_code=409,
            code=ErrorCode.IDEMPOTENCY_CONFLICT,
            message="Đơn hàng VIP đã được xử lý trước đó.",
        )

    now = utc_now()
    if payload.decision == "paid":
        plan = VIP_PLANS.get(order.plan_code, VIP_PLANS["monthly"])
        order.status = "paid"
        order.expires_at = compute_extended_vip_expiry(db, order.user_id, plan["duration_days"])
        notif_key = "vip_order_activated"
    else:
        order.status = "cancelled"
        notif_key = "vip_order_cancelled"

    db.add(
        AdminAuditLog(
            actor_user_id=admin_user.id,
            action="vip_order_review",
            target_user_id=order.user_id,
            role="ops_admin",
            detail=validate_audit_detail(
                {"source": "service", "role": "ops_admin", "decision": payload.decision}
            ),
            created_at=now,
        )
    )
    create_notification_from_template(db, user_id=order.user_id, template_key=notif_key)
    db.commit()
    db.refresh(order)
    return ok(
        {
            "id": order.id,
            "status": order.status,
            "plan_code": order.plan_code,
            "expires_at": order.expires_at.isoformat() if order.expires_at else None,
        }
    )


@router.get("/ai/conversations")
def admin_list_ai_conversations(
    limit: int = Query(50, ge=1, le=100),
    _admin: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
):
    """B7 — Danh sách metadata hội thoại AI (không giải mã nội dung cho tới khi có emergency-access)."""
    from app.models.companion import Conversation, Message

    convs = (
        db.query(Conversation)
        .order_by(Conversation.created_at.desc())
        .limit(limit)
        .all()
    )
    out = []
    for c in convs:
        msg_count = db.query(Message).filter(Message.conversation_id == c.id).count()
        out.append(
            {
                "id": c.id,
                "user_id": c.user_id,
                "title": c.title,
                "message_count": msg_count,
                "created_at": c.created_at.isoformat() if c.created_at else None,
            }
        )
    return ok(out)


@router.post("/ai/conversations/{conversation_id}/emergency-access")
def admin_emergency_access_ai_conversation(
    conversation_id: str,
    payload: AdminEmergencyAccessRequest,
    admin_user: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """B7 — Truy cập khẩn cấp có kiểm toán bắt buộc vào hội thoại AI (chỉ ops_admin, bắt buộc lý do ≥ 10 ký tự)."""
    from app.core.encryption import decrypt_field
    from app.models.companion import Conversation, Message

    reason = (payload.reason or "").strip()
    if len(reason) < 10:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Vui lòng nhập lý do truy cập khẩn cấp tối thiểu 10 ký tự để lưu Nhật ký Audit.",
        )
    conv = db.query(Conversation).filter(Conversation.id == conversation_id).first()
    if not conv:
        raise AppException(status_code=404, code=ErrorCode.RESOURCE_NOT_FOUND, message="Không tìm thấy hội thoại AI.")

    db.add(
        AdminAuditLog(
            actor_user_id=admin_user.id,
            action="emergency_access_ai",
            target_user_id=conv.user_id,
            role="ops_admin",
            detail=validate_audit_detail(
                {
                    "source": "emergency_access",
                    "decision": "ai_conversation",
                    "reason": reason,
                    "target_id": conv.id,
                }
            ),
            created_at=utc_now(),
        )
    )
    db.commit()

    msgs = (
        db.query(Message)
        .filter(Message.conversation_id == conv.id)
        .order_by(Message.created_at.asc())
        .all()
    )
    return ok(
        {
            "conversation_id": conv.id,
            "audited": True,
            "messages": [
                {
                    "id": m.id,
                    "role": m.role,
                    "content": decrypt_field(m.content) if m.content else "",
                    "created_at": m.created_at.isoformat() if m.created_at else None,
                }
                for m in msgs
            ],
        }
    )


@router.get("/conversations")
def admin_list_consultation_conversations(
    limit: int = Query(50, ge=1, le=100),
    _admin: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
):
    """B7 — Danh sách metadata hội thoại tư vấn 1-1 kèm tên hiển thị rõ ràng (không trả nội dung tin nhắn)."""
    from app.core.encryption import decrypt_field
    from app.models.professional import Appointment, ExpertAppointmentMessage, Professional

    apts = (
        db.query(Appointment)
        .order_by(Appointment.created_at.desc())
        .limit(limit)
        .all()
    )
    pro_ids = {a.professional_id for a in apts if a.professional_id}
    pros_by_id: dict[str, Professional] = {}
    if pro_ids:
        for p in (
            db.query(Professional)
            .options(joinedload(Professional.user).joinedload(User.identity_vault))
            .filter(Professional.id.in_(list(pro_ids)))
            .all()
        ):
            pros_by_id[p.id] = p

    client_ids = {a.user_id for a in apts if a.user_id}
    clients_by_id: dict[str, User] = {}
    if client_ids:
        for u in (
            db.query(User)
            .options(joinedload(User.identity_vault), joinedload(User.profile))
            .filter(User.id.in_(list(client_ids)))
            .all()
        ):
            clients_by_id[u.id] = u

    def _client_name(uid: str) -> str:
        u = clients_by_id.get(uid)
        if u and u.identity_vault and u.identity_vault.full_name_encrypted:
            val = (decrypt_field(u.identity_vault.full_name_encrypted) or "").strip()
            if val:
                return val
        if u and u.profile and getattr(u.profile, "display_name", None):
            return str(u.profile.display_name).strip()
        return "Khách hàng"

    def _pro_name(pid: str) -> tuple[str, str]:
        p = pros_by_id.get(pid)
        if not p:
            return "Chuyên gia", "Chuyên gia"
        real = ""
        if p.user and p.user.identity_vault and p.user.identity_vault.full_name_encrypted:
            real = (decrypt_field(p.user.identity_vault.full_name_encrypted) or "").strip()
        return real or p.title or "Chuyên gia", p.title or "Chuyên gia"

    out = []
    for a in apts:
        cnt = (
            db.query(ExpertAppointmentMessage)
            .filter(ExpertAppointmentMessage.appointment_id == a.id)
            .count()
        )
        c_name = _client_name(a.user_id)
        p_name, p_title = _pro_name(a.professional_id)
        out.append(
            {
                "id": a.id,
                "status": a.status,
                "format": a.format,
                "session_type": getattr(a, "session_type", None) or "OFFLINE_PAID",
                "client_name": c_name,
                "professional_name": p_name,
                "professional_title": p_title,
                "conversation_label": f"{c_name} ↔ {p_name}",
                "message_count": cnt,
                "scheduled_time": a.scheduled_time,
                "scheduled_at": a.scheduled_at.isoformat() if a.scheduled_at else None,
                "created_at": a.created_at.isoformat() if a.created_at else None,
            }
        )
    return ok(out)


@router.post("/conversations/{conversation_id}/emergency-access")
def admin_emergency_access_consultation(
    conversation_id: str,
    payload: AdminEmergencyAccessRequest,
    admin_user: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """B7 — Truy cập khẩn cấp có kiểm toán bắt buộc vào hội thoại tư vấn 1-1 (chỉ ops_admin, lý do ≥ 10 ký tự)."""
    from app.core.encryption import decrypt_field
    from app.models.professional import Appointment, ExpertAppointmentMessage, Professional

    reason = (payload.reason or "").strip()
    if len(reason) < 10:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Vui lòng nhập lý do truy cập khẩn cấp tối thiểu 10 ký tự để lưu Nhật ký Audit.",
        )
    apt = db.query(Appointment).filter(Appointment.id == conversation_id).first()
    if not apt:
        raise AppException(status_code=404, code=ErrorCode.RESOURCE_NOT_FOUND, message="Không tìm thấy hội thoại tư vấn.")

    client_u = (
        db.query(User)
        .options(joinedload(User.identity_vault), joinedload(User.profile))
        .filter(User.id == apt.user_id)
        .first()
    )
    pro = (
        db.query(Professional)
        .options(joinedload(Professional.user).joinedload(User.identity_vault))
        .filter(Professional.id == apt.professional_id)
        .first()
    )
    client_name = "Khách hàng"
    if client_u and client_u.identity_vault and client_u.identity_vault.full_name_encrypted:
        client_name = (decrypt_field(client_u.identity_vault.full_name_encrypted) or "").strip() or "Khách hàng"
    elif client_u and client_u.profile and getattr(client_u.profile, "display_name", None):
        client_name = str(client_u.profile.display_name).strip()

    pro_name = pro.title if pro and pro.title else "Chuyên gia"
    if pro and pro.user and pro.user.identity_vault and pro.user.identity_vault.full_name_encrypted:
        pro_name = (decrypt_field(pro.user.identity_vault.full_name_encrypted) or "").strip() or pro_name

    db.add(
        AdminAuditLog(
            actor_user_id=admin_user.id,
            action="emergency_access_consultation",
            target_user_id=apt.user_id,
            role="ops_admin",
            detail=validate_audit_detail(
                {
                    "source": "emergency_access",
                    "decision": "consultation",
                    "reason": reason,
                    "target_id": apt.id,
                }
            ),
            created_at=utc_now(),
        )
    )
    db.commit()

    msgs = (
        db.query(ExpertAppointmentMessage)
        .filter(ExpertAppointmentMessage.appointment_id == apt.id)
        .order_by(ExpertAppointmentMessage.created_at.asc())
        .all()
    )
    return ok(
        {
            "conversation_id": apt.id,
            "client_name": client_name,
            "professional_name": pro_name,
            "conversation_label": f"{client_name} ↔ {pro_name}",
            "audited": True,
            "messages": [
                {
                    "id": m.id,
                    "sender_role": m.sender_role,
                    "sender_name": pro_name if m.sender_role == "professional" else client_name,
                    "content": decrypt_field(m.content) if m.content else "",
                    "created_at": m.created_at.isoformat() if m.created_at else None,
                }
                for m in msgs
            ],
        }
    )


# ═══════════════════════════════════════════════════════════════════════════
# DUYỆT BÀI VIẾT KIẾN THỨC CỘNG ĐỒNG, AI QUÉT ĐỘC HẠI (BẬT/TẮT) & BÁO CÁO USER
# ═══════════════════════════════════════════════════════════════════════════


class KnowledgePostReviewRequest(BaseModel):
    decision: str = Field(..., pattern="^(approve|reject)$")
    note: Optional[str] = Field(None, max_length=500)


class AiSafetyConfigUpdateRequest(BaseModel):
    enabled: bool


class AiSafetyAlertActionRequest(BaseModel):
    action: str = Field(..., pattern="^(hide|dismiss)$")


class AdminUserReportResolveRequest(BaseModel):
    action: str = Field(..., pattern="^(warn|deactivate|dismiss)$")
    note: Optional[str] = Field(None, max_length=500)


def _effective_mod_role(db: Session, user: User) -> str:
    return "moderator" if has_role(db, user.id, "moderator") else "ops_admin"


@router.get("/community/knowledge-posts")
def admin_list_knowledge_community_posts(
    status_filter: str = Query("pending_approval", alias="status"),
    limit: int = Query(50, ge=1, le=100),
    admin_user: User = Depends(require_role("moderator", "ops_admin")),
    db: Session = Depends(get_db),
):
    """Danh sách bài viết chủ đề Kiến thức trên Cộng đồng (chờ duyệt / đã duyệt / từ chối)."""
    from app.core.encryption import decrypt_field

    q = (
        db.query(CommunityPost)
        .options(
            joinedload(CommunityPost.author).joinedload(User.identity_vault),
            joinedload(CommunityPost.author).joinedload(User.professional_profile),
        )
        .filter(CommunityPost.topic_code == "knowledge")
    )
    if status_filter != "all":
        q = q.filter(CommunityPost.approval_status == status_filter)
    rows = q.order_by(CommunityPost.created_at.desc()).limit(limit).all()

    out = []
    for p in rows:
        author_name = "Thành viên"
        if p.author and p.author.identity_vault and p.author.identity_vault.full_name_encrypted:
            author_name = decrypt_field(p.author.identity_vault.full_name_encrypted) or author_name
        pro_title = (
            p.author.professional_profile.title
            if p.author and p.author.professional_profile and p.author.professional_profile.is_verified
            else None
        )
        out.append(
            {
                "id": p.id,
                "title": p.title or "",
                "content": p.content,
                "author_id": p.author_id,
                "author_name": author_name,
                "author_role_badge": p.author_role_badge or (p.author.role if p.author else "USER"),
                "professional_title": pro_title,
                "approval_status": p.approval_status,
                "approval_note": p.approval_note,
                "is_hidden": bool(p.is_hidden),
                "created_at": p.created_at.isoformat() if p.created_at else None,
                "approved_at": p.approved_at.isoformat() if p.approved_at else None,
            }
        )
    return ok(out)


@router.post("/community/knowledge-posts/{post_id}/review")
def admin_review_knowledge_community_post(
    post_id: str,
    payload: KnowledgePostReviewRequest,
    admin_user: User = Depends(require_role("moderator", "ops_admin")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Duyệt hoặc từ chối bài viết chủ đề Kiến thức trên Cộng đồng."""
    post = db.query(CommunityPost).filter(CommunityPost.id == post_id).first()
    if not post or post.topic_code != "knowledge":
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy bài viết Kiến thức.",
        )
    if post.approval_status != "pending_approval":
        raise AppException(
            status_code=409,
            code=ErrorCode.IDEMPOTENCY_CONFLICT,
            message="Bài viết Kiến thức này đã được duyệt/từ chối trước đó.",
        )

    now = utc_now()
    if payload.decision == "approve":
        post.approval_status = "approved"
        post.approved_by_id = admin_user.id
        post.approved_at = now
        post.approval_note = (payload.note or "").strip() or None
        post.is_hidden = False
        create_notification_from_template(db, user_id=post.author_id, template_key="knowledge_post_approved")
    else:
        post.approval_status = "rejected"
        post.approved_by_id = admin_user.id
        post.approved_at = now
        post.approval_note = (payload.note or "").strip() or "Nội dung chưa đáp ứng tiêu chuẩn bài viết Kiến thức."
        create_notification_from_template(db, user_id=post.author_id, template_key="knowledge_post_rejected")

    used_role = _effective_mod_role(db, admin_user)
    db.add(
        AdminAuditLog(
            actor_user_id=admin_user.id,
            action="review_knowledge_community_post",
            target_user_id=post.author_id,
            role=used_role,
            detail=validate_audit_detail({"source": "community_knowledge", "role": used_role, "decision": payload.decision}),
            created_at=now,
        )
    )
    db.commit()
    return ok(
        {
            "post_id": post.id,
            "approval_status": post.approval_status,
            "approval_note": post.approval_note,
        }
    )


@router.get("/ai-safety/config")
def admin_get_ai_safety_config(
    admin_user: User = Depends(require_role("moderator", "ops_admin")),
    db: Session = Depends(get_db),
):
    """Lấy trạng thái công tắc AI quét nội dung độc hại (mặc định TẮT để tiết kiệm quota)."""
    from app.services.ai_content_safety_service import get_ai_safety_config

    return ok(get_ai_safety_config(db))


@router.patch("/ai-safety/config")
def admin_update_ai_safety_config(
    payload: AiSafetyConfigUpdateRequest,
    admin_user: User = Depends(require_role("moderator", "ops_admin")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Bật/Tắt tính năng AI tự động quét bài viết độc hại trên Cộng đồng."""
    from app.services.ai_content_safety_service import set_ai_toxicity_scan_enabled

    cfg = set_ai_toxicity_scan_enabled(db, payload.enabled, admin_user.id)
    used_role = _effective_mod_role(db, admin_user)
    db.add(
        AdminAuditLog(
            actor_user_id=admin_user.id,
            action="toggle_ai_toxicity_scanner",
            target_user_id=admin_user.id,
            role=used_role,
            detail=validate_audit_detail(
                {"source": "ai_safety", "role": used_role, "decision": "enabled" if payload.enabled else "disabled"}
            ),
            created_at=utc_now(),
        )
    )
    db.commit()
    return ok(cfg)


@router.get("/ai-safety/alerts")
def admin_list_ai_safety_alerts(
    limit: int = Query(50, ge=1, le=100),
    admin_user: User = Depends(require_role("moderator", "ops_admin")),
    db: Session = Depends(get_db),
):
    """Danh sách bài viết bị AI cảnh báo có dấu hiệu độc hại/gây hại."""
    from app.core.encryption import decrypt_field

    rows = (
        db.query(CommunityPost)
        .options(joinedload(CommunityPost.author).joinedload(User.identity_vault))
        .filter(CommunityPost.ai_safety_status == "flagged")
        .order_by(CommunityPost.ai_safety_score.desc(), CommunityPost.created_at.desc())
        .limit(limit)
        .all()
    )
    out = []
    for p in rows:
        author_name = p.anonymous_label or "Người ẩn danh"
        if not p.is_anonymous and p.author and p.author.identity_vault and p.author.identity_vault.full_name_encrypted:
            author_name = decrypt_field(p.author.identity_vault.full_name_encrypted) or "Thành viên"
        out.append(
            {
                "post_id": p.id,
                "title": p.title or "",
                "content_preview": (p.content or "")[:300],
                "topic_code": p.topic_code,
                "author_label": author_name,
                "is_hidden": bool(p.is_hidden),
                "ai_safety_status": p.ai_safety_status,
                "ai_safety_score": int(p.ai_safety_score or 0),
                "ai_safety_reason": p.ai_safety_reason or "",
                "ai_scanned_at": p.ai_scanned_at.isoformat() if p.ai_scanned_at else None,
                "created_at": p.created_at.isoformat() if p.created_at else None,
            }
        )
    return ok(out)


@router.post("/ai-safety/scan-recent")
def admin_scan_recent_posts_with_ai(
    limit: int = Query(10, ge=1, le=20),
    admin_user: User = Depends(require_role("moderator", "ops_admin")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Quét thủ công tối đa 10-20 bài viết cộng đồng gần nhất chưa được quét."""
    from app.services.ai_content_safety_service import scan_recent_unscanned_posts

    results = scan_recent_unscanned_posts(db, limit=limit)
    flagged = sum(1 for r in results if r.get("status") == "flagged")
    used_role = _effective_mod_role(db, admin_user)
    db.add(
        AdminAuditLog(
            actor_user_id=admin_user.id,
            action="ai_safety_scan_recent",
            target_user_id=admin_user.id,
            role=used_role,
            detail=validate_audit_detail({"source": "ai_safety", "role": used_role, "decision": f"scanned_{len(results)}"}),
            created_at=utc_now(),
        )
    )
    db.commit()
    return ok({"scanned_count": len(results), "flagged_count": flagged, "results": results})


@router.post("/ai-safety/alerts/{post_id}/action")
def admin_handle_ai_safety_alert(
    post_id: str,
    payload: AiSafetyAlertActionRequest,
    admin_user: User = Depends(require_role("moderator", "ops_admin")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Xử lý cảnh báo AI: Ẩn bài viết độc hại hoặc Bỏ qua cảnh báo."""
    post = db.query(CommunityPost).filter(CommunityPost.id == post_id).first()
    if not post:
        raise AppException(status_code=404, code=ErrorCode.RESOURCE_NOT_FOUND, message="Không tìm thấy bài viết.")

    if payload.action == "hide":
        post.is_hidden = True
        post.is_flagged = True
        post.ai_safety_status = "dismissed"
    else:
        post.ai_safety_status = "safe"

    used_role = _effective_mod_role(db, admin_user)
    db.add(
        AdminAuditLog(
            actor_user_id=admin_user.id,
            action="resolve_ai_safety_alert",
            target_user_id=post.author_id,
            role=used_role,
            detail=validate_audit_detail({"source": "ai_safety", "role": used_role, "decision": payload.action}),
            created_at=utc_now(),
        )
    )
    db.commit()
    return ok({"post_id": post.id, "is_hidden": bool(post.is_hidden), "ai_safety_status": post.ai_safety_status})


@router.get("/user-reports")
def admin_list_user_reports(
    status_filter: str = Query("all", alias="status"),
    limit: int = Query(50, ge=1, le=100),
    admin_user: User = Depends(require_role("moderator", "ops_admin")),
    db: Session = Depends(get_db),
):
    """Danh sách báo cáo người dùng kiểu Messenger (kèm trạng thái ảnh minh chứng & quyền xem chat)."""
    from app.core.encryption import decrypt_field
    from app.models.social_vip import UserReport

    q = db.query(UserReport)
    if status_filter != "all":
        q = q.filter(UserReport.status == status_filter)
    rows = q.order_by(UserReport.created_at.desc()).limit(limit).all()

    uids = {r.reporter_id for r in rows} | {r.reported_user_id for r in rows}
    users_by_id: dict[str, User] = {}
    if uids:
        for u in (
            db.query(User)
            .options(joinedload(User.identity_vault))
            .filter(User.id.in_(list(uids)))
            .all()
        ):
            users_by_id[u.id] = u

    def _name(uid: str) -> str:
        u = users_by_id.get(uid)
        if u and u.identity_vault and u.identity_vault.full_name_encrypted:
            return decrypt_field(u.identity_vault.full_name_encrypted) or "Thành viên"
        return "Thành viên"

    out = []
    for r in rows:
        reported_user = users_by_id.get(r.reported_user_id)
        out.append(
            {
                "id": r.id,
                "reporter_id": r.reporter_id,
                "reporter_name": _name(r.reporter_id),
                "reported_user_id": r.reported_user_id,
                "reported_user_name": _name(r.reported_user_id),
                "reported_user_is_active": bool(reported_user.is_active) if reported_user else True,
                "reason": r.reason,
                "details": r.details,
                "has_evidence_image": bool(r.evidence_image_ref),
                "evidence_image_url": (
                    f"/api/v1/admin/user-reports/{r.id}/evidence" if r.evidence_image_ref else None
                ),
                "grant_chat_access": bool(r.grant_chat_access),
                "status": r.status,
                "admin_action": r.admin_action,
                "admin_note": r.admin_note,
                "created_at": r.created_at.isoformat() if r.created_at else None,
                "reviewed_at": r.reviewed_at.isoformat() if r.reviewed_at else None,
            }
        )
    return ok(out)


@router.get("/user-reports/{report_id}/evidence")
def admin_get_user_report_evidence(
    report_id: str,
    admin_user: User = Depends(require_role("moderator", "ops_admin")),
    db: Session = Depends(get_db),
):
    """Trả ảnh minh chứng của báo cáo người dùng cho quản trị viên (có ghi AuditLog)."""
    from fastapi import Response as FastAPIResponse
    from app.models.social_vip import UserReport
    from app.services.community_service import _media_type_for_ext
    from app.services.image_storage import get_image_storage

    report = db.query(UserReport).filter(UserReport.id == report_id).first()
    if not report or not report.evidence_image_ref:
        raise AppException(status_code=404, code=ErrorCode.RESOURCE_NOT_FOUND, message="Không tìm thấy ảnh minh chứng.")
    storage = get_image_storage()
    try:
        content = storage.read(report.evidence_image_ref)
    except FileNotFoundError:
        raise AppException(status_code=404, code=ErrorCode.RESOURCE_NOT_FOUND, message="Không tìm thấy tệp ảnh minh chứng.")
    used_role = _effective_mod_role(db, admin_user)
    db.add(
        AdminAuditLog(
            actor_user_id=admin_user.id,
            action="view_user_report_evidence",
            target_user_id=report.reported_user_id,
            role=used_role,
            detail=validate_audit_detail({"source": "user_report_evidence", "role": used_role, "decision": "viewed"}),
            created_at=utc_now(),
        )
    )
    db.commit()
    return FastAPIResponse(content=content, media_type=_media_type_for_ext(report.evidence_image_ref))


@router.get("/user-reports/{report_id}/chat-messages")
def admin_inspect_reported_chat_messages(
    report_id: str,
    admin_user: User = Depends(require_role("moderator", "ops_admin")),
    db: Session = Depends(get_db),
):
    """Xem đúng đoạn chat giữa người báo cáo và người bị báo cáo KHI VÀ CHỈ KHI người báo cáo đã cấp quyền."""
    from sqlalchemy import and_, or_
    from app.core.encryption import decrypt_field
    from app.models.social_vip import DirectMessage, UserReport

    report = db.query(UserReport).filter(UserReport.id == report_id).first()
    if not report:
        raise AppException(status_code=404, code=ErrorCode.RESOURCE_NOT_FOUND, message="Không tìm thấy báo cáo.")
    if not report.grant_chat_access:
        raise AppException(
            status_code=403,
            code=ErrorCode.AUTH_FORBIDDEN,
            message="Người báo cáo chưa cấp quyền truy cập đoạn chat này.",
        )

    used_role = _effective_mod_role(db, admin_user)
    db.add(
        AdminAuditLog(
            actor_user_id=admin_user.id,
            action="inspect_reported_user_chat",
            target_user_id=report.reported_user_id,
            role=used_role,
            detail=validate_audit_detail({"source": "user_report_chat", "role": used_role, "decision": "granted_access"}),
            created_at=utc_now(),
        )
    )
    db.commit()

    msgs = (
        db.query(DirectMessage)
        .filter(
            or_(
                and_(
                    DirectMessage.sender_id == report.reporter_id,
                    DirectMessage.receiver_id == report.reported_user_id,
                ),
                and_(
                    DirectMessage.sender_id == report.reported_user_id,
                    DirectMessage.receiver_id == report.reporter_id,
                ),
            )
        )
        .order_by(DirectMessage.created_at.asc())
        .limit(100)
        .all()
    )
    pair_users = {
        u.id: u
        for u in db.query(User)
        .options(joinedload(User.identity_vault), joinedload(User.profile))
        .filter(User.id.in_([report.reporter_id, report.reported_user_id]))
        .all()
    }

    def _pair_name(uid: str) -> str:
        u = pair_users.get(uid)
        if u and u.identity_vault and u.identity_vault.full_name_encrypted:
            val = (decrypt_field(u.identity_vault.full_name_encrypted) or "").strip()
            if val:
                return val
        if u and u.profile and getattr(u.profile, "display_name", None):
            return str(u.profile.display_name).strip()
        return "Thành viên"

    reporter_name = _pair_name(report.reporter_id)
    reported_name = _pair_name(report.reported_user_id)

    return ok(
        {
            "report_id": report.id,
            "reporter_name": reporter_name,
            "reported_user_name": reported_name,
            "conversation_label": f"{reporter_name} ↔ {reported_name}",
            "audited": True,
            "messages": [
                {
                    "id": m.id,
                    "sender_id": m.sender_id,
                    "sender_name": reported_name if m.sender_id == report.reported_user_id else reporter_name,
                    "is_reported_user": m.sender_id == report.reported_user_id,
                    "message_type": m.message_type or "text",
                    "content": decrypt_field(m.content_encrypted) or "",
                    "created_at": m.created_at.isoformat() if m.created_at else None,
                }
                for m in msgs
            ],
        }
    )


@router.post("/user-reports/{report_id}/resolve")
def admin_resolve_user_report(
    report_id: str,
    payload: AdminUserReportResolveRequest,
    admin_user: User = Depends(require_role("moderator", "ops_admin")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Xử lý báo cáo người dùng: cảnh cáo, tạm khóa tài khoản hoặc đóng báo cáo."""
    from app.models.social_vip import UserReport
    from app.models.user import RefreshToken

    report = db.query(UserReport).filter(UserReport.id == report_id).first()
    if not report:
        raise AppException(status_code=404, code=ErrorCode.RESOURCE_NOT_FOUND, message="Không tìm thấy báo cáo.")
    if report.status != "pending":
        raise AppException(
            status_code=409,
            code=ErrorCode.IDEMPOTENCY_CONFLICT,
            message="Báo cáo người dùng này đã được xử lý trước đó.",
        )

    if payload.action == "deactivate":
        target_u = db.query(User).filter(User.id == report.reported_user_id).first()
        if target_u is not None:
            from app.core.roles import ROLES as ADMIN_ROLES

            target_has_any_staff_role = any(has_role(db, target_u.id, r) for r in ADMIN_ROLES)
            actor_is_ops = has_role(db, admin_user.id, "ops_admin")
            if (
                target_u.id == admin_user.id
                or str(target_u.role or "").upper() == "ADMIN"
                or has_role(db, target_u.id, "ops_admin")
                or (target_has_any_staff_role and not actor_is_ops)
            ):
                raise AppException(
                    status_code=403,
                    code=ErrorCode.AUTH_FORBIDDEN,
                    message="Không thể tạm khóa tài khoản quản trị viên hoặc nhân sự vận hành.",
                )
            target_u.is_active = False
            db.query(RefreshToken).filter(
                RefreshToken.user_id == target_u.id,
                RefreshToken.is_revoked.is_(False),
            ).update({"is_revoked": True}, synchronize_session=False)

    now = utc_now()
    report.status = "dismissed" if payload.action == "dismiss" else "resolved"
    report.admin_action = payload.action
    report.admin_note = (payload.note or "").strip() or None
    report.reviewed_by_id = admin_user.id
    report.reviewed_at = now

    create_notification_from_template(db, user_id=report.reporter_id, template_key="user_report_resolved")
    used_role = _effective_mod_role(db, admin_user)
    db.add(
        AdminAuditLog(
            actor_user_id=admin_user.id,
            action="resolve_user_report",
            target_user_id=report.reported_user_id,
            role=used_role,
            detail=validate_audit_detail({"source": "user_report", "role": used_role, "decision": payload.action}),
            created_at=now,
        )
    )
    db.commit()
    return ok(
        {
            "id": report.id,
            "status": report.status,
            "admin_action": report.admin_action,
            "admin_note": report.admin_note,
        }
    )


# ---------------------------------------------------------------------------
# Quản lý Kho Bài tập Lộ trình chăm sóc (kèm link video YouTube)
# ---------------------------------------------------------------------------


class WellnessExerciseUpsertIn(BaseModel):
    id: Optional[str] = Field(default=None, max_length=64)
    title: str = Field(..., min_length=3, max_length=255)
    category: str = Field(default="breathing", max_length=48)
    duration_minutes: int = Field(default=5, ge=2, le=45)
    energy_required: str = Field(default="low", max_length=24)
    intensity: str = Field(default="gentle", max_length=24)
    target_audiences: list[str] = Field(default_factory=lambda: ["Mọi đối tượng"])
    needs_tags: list[str] = Field(default_factory=lambda: ["calm_mind"])
    short_description: str = Field(..., min_length=5, max_length=600)
    guide_steps: list[str] = Field(default_factory=list)
    video_url: Optional[str] = Field(default=None, max_length=500)
    is_active: bool = True
    sort_order: int = Field(default=100, ge=0, le=9999)


class WellnessExercisePatchIn(BaseModel):
    title: Optional[str] = Field(default=None, min_length=3, max_length=255)
    category: Optional[str] = Field(default=None, max_length=48)
    duration_minutes: Optional[int] = Field(default=None, ge=2, le=45)
    energy_required: Optional[str] = Field(default=None, max_length=24)
    intensity: Optional[str] = Field(default=None, max_length=24)
    target_audiences: Optional[list[str]] = None
    needs_tags: Optional[list[str]] = None
    short_description: Optional[str] = Field(default=None, min_length=5, max_length=600)
    guide_steps: Optional[list[str]] = None
    video_url: Optional[str] = Field(default=None, max_length=500)
    is_active: Optional[bool] = None
    sort_order: Optional[int] = Field(default=None, ge=0, le=9999)


@router.get("/wellness-exercises")
def admin_list_wellness_exercises(
    _editor: User = Depends(require_role("content_editor", "ops_admin")),
    db: Session = Depends(get_db),
):
    """Danh sách toàn bộ bài tập Lộ trình chăm sóc (bao gồm cả đang ẩn) cho quản trị viên."""
    from app.services.wellness_library import list_library_dicts

    return ok({"items": list_library_dicts(db, include_inactive=True)})


@router.post("/wellness-exercises", status_code=status.HTTP_201_CREATED)
def admin_create_wellness_exercise(
    payload: WellnessExerciseUpsertIn,
    editor: User = Depends(require_role("content_editor", "ops_admin")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Tạo mới bài tập Lộ trình chăm sóc (có hỗ trợ nhúng video YouTube)."""
    import re
    import uuid
    from app.models.wellness import WellnessExercise
    from app.services.wellness_library import (
        VALID_CATEGORIES,
        VALID_ENERGIES,
        VALID_INTENSITIES,
        serialize_exercise_row,
        sync_seed_exercises_to_db,
        validate_youtube_url,
    )

    sync_seed_exercises_to_db(db)

    cat = payload.category.strip().lower()
    if cat not in VALID_CATEGORIES:
        raise AppException(status_code=422, code=ErrorCode.VALIDATION_ERROR, message="Danh mục bài tập không hợp lệ.")
    eng = payload.energy_required.strip().lower()
    if eng not in VALID_ENERGIES:
        raise AppException(status_code=422, code=ErrorCode.VALIDATION_ERROR, message="Mức năng lượng chỉ nhận low/medium/high.")
    inten = payload.intensity.strip().lower()
    if inten not in VALID_INTENSITIES:
        raise AppException(status_code=422, code=ErrorCode.VALIDATION_ERROR, message="Cường độ chỉ nhận ultra_gentle/gentle/moderate.")

    try:
        clean_video = validate_youtube_url(payload.video_url)
    except ValueError as exc:
        raise AppException(status_code=422, code=ErrorCode.VALIDATION_ERROR, message=str(exc))

    raw_id = (payload.id or "").strip().lower()
    if raw_id:
        clean_id = re.sub(r"[^a-z0-9_-]+", "_", raw_id).strip("_")[:60]
    else:
        clean_id = f"custom_{uuid.uuid4().hex[:10]}"

    if not clean_id:
        clean_id = f"custom_{uuid.uuid4().hex[:10]}"

    if db.query(WellnessExercise).filter(WellnessExercise.id == clean_id).first() is not None:
        raise AppException(status_code=409, code=ErrorCode.IDEMPOTENCY_CONFLICT, message="Mã bài tập đã tồn tại.")

    steps = [s.strip() for s in payload.guide_steps if s and s.strip()][:12]
    audiences = [a.strip() for a in payload.target_audiences if a and a.strip()][:8] or ["Mọi đối tượng"]
    tags = [t.strip() for t in payload.needs_tags if t and t.strip()][:8] or ["calm_mind"]
    now = utc_now()

    row = WellnessExercise(
        id=clean_id,
        title=payload.title.strip(),
        category=cat,
        duration_minutes=payload.duration_minutes,
        energy_required=eng,
        intensity=inten,
        target_audiences_json=audiences,
        needs_tags_json=tags,
        short_description=payload.short_description.strip(),
        guide_steps_json=steps,
        video_url=clean_video,
        is_active=bool(payload.is_active),
        sort_order=payload.sort_order,
        created_by=editor.id,
        created_at=now,
        updated_at=now,
    )
    db.add(row)
    used_role = "content_editor" if has_role(db, editor.id, "content_editor") else "ops_admin"
    db.add(
        AdminAuditLog(
            actor_user_id=editor.id,
            action="wellness_exercise_create",
            target_user_id=None,
            role=used_role,
            detail=validate_audit_detail({"source": "wellness_catalog", "role": used_role}),
            created_at=now,
        )
    )
    db.commit()
    db.refresh(row)
    return ok(serialize_exercise_row(row))


@router.patch("/wellness-exercises/{exercise_id}")
def admin_update_wellness_exercise(
    exercise_id: str,
    payload: WellnessExercisePatchIn,
    editor: User = Depends(require_role("content_editor", "ops_admin")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Chỉnh sửa bài tập Lộ trình chăm sóc (bao gồm thêm/đổi link video YouTube bất cứ lúc nào)."""
    from app.models.wellness import WellnessExercise
    from app.services.wellness_library import (
        VALID_CATEGORIES,
        VALID_ENERGIES,
        VALID_INTENSITIES,
        serialize_exercise_row,
        sync_seed_exercises_to_db,
        validate_youtube_url,
    )

    sync_seed_exercises_to_db(db)
    row = db.query(WellnessExercise).filter(WellnessExercise.id == exercise_id).first()
    if not row:
        raise AppException(status_code=404, code=ErrorCode.RESOURCE_NOT_FOUND, message="Không tìm thấy bài tập.")

    if payload.title is not None:
        row.title = payload.title.strip()
    if payload.category is not None:
        cat = payload.category.strip().lower()
        if cat not in VALID_CATEGORIES:
            raise AppException(status_code=422, code=ErrorCode.VALIDATION_ERROR, message="Danh mục bài tập không hợp lệ.")
        row.category = cat
    if payload.duration_minutes is not None:
        row.duration_minutes = payload.duration_minutes
    if payload.energy_required is not None:
        eng = payload.energy_required.strip().lower()
        if eng not in VALID_ENERGIES:
            raise AppException(status_code=422, code=ErrorCode.VALIDATION_ERROR, message="Mức năng lượng không hợp lệ.")
        row.energy_required = eng
    if payload.intensity is not None:
        inten = payload.intensity.strip().lower()
        if inten not in VALID_INTENSITIES:
            raise AppException(status_code=422, code=ErrorCode.VALIDATION_ERROR, message="Cường độ không hợp lệ.")
        row.intensity = inten
    if payload.target_audiences is not None:
        row.target_audiences_json = [a.strip() for a in payload.target_audiences if a and a.strip()][:8] or ["Mọi đối tượng"]
    if payload.needs_tags is not None:
        row.needs_tags_json = [t.strip() for t in payload.needs_tags if t and t.strip()][:8] or ["calm_mind"]
    if payload.short_description is not None:
        row.short_description = payload.short_description.strip()
    if payload.guide_steps is not None:
        row.guide_steps_json = [s.strip() for s in payload.guide_steps if s and s.strip()][:12]
    if payload.video_url is not None:
        try:
            row.video_url = validate_youtube_url(payload.video_url)
        except ValueError as exc:
            raise AppException(status_code=422, code=ErrorCode.VALIDATION_ERROR, message=str(exc))
    if payload.is_active is not None:
        row.is_active = bool(payload.is_active)
    if payload.sort_order is not None:
        row.sort_order = payload.sort_order

    now = utc_now()
    row.updated_at = now
    used_role = "content_editor" if has_role(db, editor.id, "content_editor") else "ops_admin"
    db.add(
        AdminAuditLog(
            actor_user_id=editor.id,
            action="wellness_exercise_update",
            target_user_id=None,
            role=used_role,
            detail=validate_audit_detail({"source": "wellness_catalog", "role": used_role}),
            created_at=now,
        )
    )
    db.commit()
    db.refresh(row)
    return ok(serialize_exercise_row(row))


@router.delete("/wellness-exercises/{exercise_id}")
def admin_delete_wellness_exercise(
    exercise_id: str,
    editor: User = Depends(require_role("content_editor", "ops_admin")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Ẩn (soft-disable) bài tập khỏi thư viện công khai."""
    from app.models.wellness import WellnessExercise
    from app.services.wellness_library import sync_seed_exercises_to_db

    sync_seed_exercises_to_db(db)
    row = db.query(WellnessExercise).filter(WellnessExercise.id == exercise_id).first()
    if not row:
        raise AppException(status_code=404, code=ErrorCode.RESOURCE_NOT_FOUND, message="Không tìm thấy bài tập.")
    now = utc_now()
    row.is_active = False
    row.updated_at = now
    used_role = "content_editor" if has_role(db, editor.id, "content_editor") else "ops_admin"
    db.add(
        AdminAuditLog(
            actor_user_id=editor.id,
            action="wellness_exercise_disable",
            target_user_id=None,
            role=used_role,
            detail=validate_audit_detail({"source": "wellness_catalog", "role": used_role}),
            created_at=now,
        )
    )
    db.commit()
    return ok({"id": row.id, "is_active": False})


class AdminProProfileChangeReviewRequest(BaseModel):
    decision: Literal["approved", "rejected"]
    note: Optional[str] = Field(None, max_length=1000)


@router.get("/experts/profile-changes")
def admin_list_expert_profile_changes(
    status: str = Query("pending"),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    _admin: User = Depends(require_role("ops_admin", "expert_reviewer")),
    db: Session = Depends(get_db),
):
    """Danh sách yêu cầu chỉnh sửa hồ sơ chuyên gia chờ duyệt / đã xử lý (so sánh trước và sau)."""
    import json as _json
    from app.core.encryption import decrypt_field

    allowed = {"pending", "approved", "rejected", "all"}
    st = (status or "pending").strip().lower()
    if st not in allowed:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Tham số status chỉ chấp nhận pending, approved, rejected hoặc all.",
        )

    q = (
        db.query(ProfessionalProfileChangeRequest)
        .options(
            joinedload(ProfessionalProfileChangeRequest.professional)
            .joinedload(Professional.user)
            .joinedload(User.identity_vault)
        )
    )
    if st != "all":
        q = q.filter(ProfessionalProfileChangeRequest.status == st)

    rows = (
        q.order_by(
            ProfessionalProfileChangeRequest.updated_at.desc(),
            ProfessionalProfileChangeRequest.created_at.desc(),
        )
        .offset(offset)
        .limit(limit)
        .all()
    )

    items = []
    for req in rows:
        try:
            prev_data = _json.loads(req.previous_data_json or "{}")
        except Exception:
            prev_data = {}
        try:
            prop_data = _json.loads(req.proposed_data_json or "{}")
        except Exception:
            prop_data = {}
        changed_fields = [k for k in prop_data.keys() if prop_data.get(k) != prev_data.get(k)]
        pro = req.professional
        expert_name = pro.title if pro else "Chuyên gia"
        if pro and pro.user and pro.user.identity_vault and pro.user.identity_vault.full_name_encrypted:
            plain = decrypt_field(pro.user.identity_vault.full_name_encrypted)
            if plain and plain.strip():
                expert_name = plain.strip()

        items.append(
            {
                "id": req.id,
                "professional_id": req.professional_id,
                "expert_name": expert_name,
                "expert_title": pro.title if pro else "",
                "status": req.status,
                "previous_data": prev_data,
                "proposed_data": prop_data,
                "changed_fields": changed_fields,
                "admin_note": req.admin_note,
                "reviewed_at": req.reviewed_at.isoformat() if req.reviewed_at else None,
                "created_at": req.created_at.isoformat() if req.created_at else None,
                "updated_at": req.updated_at.isoformat() if req.updated_at else None,
            }
        )
    return ok(items)


@router.post("/experts/profile-changes/{request_id}/review")
def admin_review_expert_profile_change(
    request_id: str,
    payload: AdminProProfileChangeReviewRequest,
    reviewer: User = Depends(require_role("ops_admin", "expert_reviewer")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Phê duyệt hoặc từ chối yêu cầu chỉnh sửa hồ sơ công khai của chuyên gia."""
    import json as _json

    req = (
        db.query(ProfessionalProfileChangeRequest)
        .filter(ProfessionalProfileChangeRequest.id == request_id)
        .first()
    )
    if not req:
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy yêu cầu chỉnh sửa hồ sơ chuyên gia.",
        )
    if req.status != "pending":
        raise AppException(
            status_code=409,
            code=ErrorCode.IDEMPOTENCY_CONFLICT,
            message="Yêu cầu chỉnh sửa này đã được xử lý trước đó.",
        )

    note = (payload.note or "").strip() or None
    if payload.decision == "rejected" and not note:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Vui lòng nhập lý do khi từ chối yêu cầu cập nhật hồ sơ.",
        )

    pro = db.query(Professional).filter(Professional.id == req.professional_id).first()
    if not pro:
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy hồ sơ chuyên gia tương ứng.",
        )
    if pro.user_id == reviewer.id:
        raise AppException(
            status_code=403,
            code=ErrorCode.AUTH_FORBIDDEN,
            message="Không thể tự phê duyệt thay đổi hồ sơ chuyên gia của chính bạn.",
        )

    now = utc_now()
    if payload.decision == "approved":
        try:
            proposed = _json.loads(req.proposed_data_json or "{}")
        except Exception:
            proposed = {}

        if "title" in proposed and proposed["title"]:
            pro.title = str(proposed["title"]).strip()[:255]
        if "bio" in proposed and proposed["bio"] is not None:
            pro.bio = str(proposed["bio"]).strip()
        if "introduction" in proposed and proposed["introduction"] is not None:
            pro.introduction = str(proposed["introduction"]).strip() or None
        if "hourly_rate" in proposed and proposed["hourly_rate"] is not None:
            pro.hourly_rate = str(proposed["hourly_rate"]).strip()[:100]
        if "specializations" in proposed and isinstance(proposed["specializations"], list):
            clean_specs = [str(s).strip() for s in proposed["specializations"] if str(s).strip()][:12]
            pro.specializations_json = _json.dumps(clean_specs, ensure_ascii=False)
        if "specialization_text" in proposed and proposed["specialization_text"] is not None:
            pro.specialization_text = str(proposed["specialization_text"]).strip()[:255] or None
        if "education" in proposed and proposed["education"] is not None:
            pro.education = str(proposed["education"]).strip()[:255] or None
        if "experience_years" in proposed and proposed["experience_years"] is not None:
            pro.experience_years = max(0, min(60, int(proposed["experience_years"])))
        if "workplace" in proposed and proposed["workplace"] is not None:
            pro.workplace = str(proposed["workplace"]).strip()[:255] or None
        if "languages" in proposed and proposed["languages"] is not None:
            pro.languages = str(proposed["languages"]).strip()[:255] or None
        if "approach" in proposed and proposed["approach"] is not None:
            pro.approach = str(proposed["approach"]).strip()[:255] or None
        if "target_clients" in proposed and proposed["target_clients"] is not None:
            pro.target_clients = str(proposed["target_clients"]).strip()[:255] or None
        if "degree_name" in proposed and proposed["degree_name"] is not None:
            pro.degree_name = str(proposed["degree_name"]).strip()[:255] or None
        if "degree_institution" in proposed and proposed["degree_institution"] is not None:
            pro.degree_institution = str(proposed["degree_institution"]).strip()[:255] or None
        if "degree_year" in proposed and proposed["degree_year"] is not None:
            try:
                yr = int(proposed["degree_year"])
                if 1950 <= yr <= 2035:
                    pro.degree_year = yr
            except Exception:
                pass
        if "degree_number" in proposed and proposed["degree_number"] is not None:
            pro.degree_number = str(proposed["degree_number"]).strip()[:120] or None
        if "degree_evidence_url" in proposed and proposed["degree_evidence_url"] is not None:
            pro.degree_evidence_url = str(proposed["degree_evidence_url"]).strip()[:500] or None

        req.status = "approved"
        req.admin_note = note
        req.reviewed_by_id = reviewer.id
        req.reviewed_at = now
        req.updated_at = now
        create_notification_from_template(
            db,
            user_id=pro.user_id,
            template_key="pro_profile_change_approved",
        )
    else:
        req.status = "rejected"
        req.admin_note = note
        req.reviewed_by_id = reviewer.id
        req.reviewed_at = now
        req.updated_at = now
        create_notification_from_template(
            db,
            user_id=pro.user_id,
            template_key="pro_profile_change_rejected",
        )

    used_role = "expert_reviewer" if has_role(db, reviewer.id, "expert_reviewer") else "ops_admin"
    db.add(
        AdminAuditLog(
            actor_user_id=reviewer.id,
            action="expert_profile_change_review",
            target_user_id=pro.user_id,
            role=used_role,
            detail=validate_audit_detail(
                {"source": "expert_profile_change", "decision": payload.decision, "role": used_role}
            ),
            created_at=now,
        )
    )
    db.commit()
    db.refresh(req)
    return ok(
        {
            "id": req.id,
            "professional_id": req.professional_id,
            "status": req.status,
            "admin_note": req.admin_note,
            "reviewed_at": req.reviewed_at.isoformat() if req.reviewed_at else None,
        }
    )


# ---------------------------------------------------------------------------
# PR 1: Ops Admin Finance, Escrow Reconciliation, Disputes, Overtime & Policy
# ---------------------------------------------------------------------------
@router.get("/billing/overview")
def admin_billing_overview(
    admin_user: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
):
    """Tổng quan dòng tiền Escrow, đối soát sổ cái, công nợ quá giờ và cảnh báo No-show (chỉ ops_admin)."""
    from app.services.escrow_service import EscrowService

    return ok(EscrowService.get_admin_billing_overview(db))


@router.get("/billing/transactions")
def admin_list_escrow_transactions(
    tx_type: Optional[str] = Query(None),
    appointment_id: Optional[str] = Query(None),
    professional_id: Optional[str] = Query(None),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    admin_user: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
):
    """Tra cứu sổ cái Escrow bất biến."""
    from app.models.professional import EscrowTransaction
    from app.services.escrow_service import serialize_escrow_tx

    q = db.query(EscrowTransaction)
    if tx_type and tx_type != "all":
        q = q.filter(EscrowTransaction.tx_type == tx_type)
    if appointment_id:
        q = q.filter(EscrowTransaction.appointment_id == appointment_id)
    if professional_id:
        q = q.filter(EscrowTransaction.professional_id == professional_id)
    rows = q.order_by(EscrowTransaction.created_at.desc()).offset(offset).limit(limit).all()
    return ok([serialize_escrow_tx(r) for r in rows])


@router.get("/billing/wallets")
def admin_list_professional_wallets(
    admin_user: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
):
    """Danh sách số dư khả dụng, tạm giữ Escrow và tài khoản ngân hàng/QR nhận tiền của từng chuyên gia."""
    pros = db.query(Professional).filter(Professional.is_verified.is_(True)).all()
    return ok(
        [
            {
                "professional_id": p.id,
                "user_id": p.user_id,
                "title": p.title,
                "hourly_rate": p.hourly_rate,
                "hourly_rate_vnd": int(getattr(p, "hourly_rate_vnd", 0) or 0),
                "wallet_available_vnd": int(getattr(p, "wallet_available_vnd", 0) or 0),
                "wallet_held_vnd": int(getattr(p, "wallet_held_vnd", 0) or 0),
                "bank_account": {
                    "bank_name": p.bank_name,
                    "bank_bin": p.bank_bin,
                    "bank_account_number": p.bank_account_number,
                    "bank_account_holder": p.bank_account_holder,
                    "bank_qr_url": p.bank_qr_url,
                },
            }
            for p in pros
        ]
    )


class AdminPayoutRequest(BaseModel):
    amount_vnd: int = Field(..., gt=0)
    reason: str = Field(..., min_length=10, max_length=500)
    idempotency_key: Optional[str] = Field(default=None, max_length=128)


@router.post("/billing/wallets/{professional_id}/payout")
def admin_record_expert_payout(
    professional_id: str,
    payload: AdminPayoutRequest,
    admin_user: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Ghi nhận lệnh chi trả rút tiền cho chuyên gia (idempotent + AuditLog)."""
    from app.services.escrow_service import EscrowService

    return ok(
        EscrowService.admin_record_expert_payout(
            db,
            admin_user,
            professional_id,
            amount_vnd=payload.amount_vnd,
            reason=payload.reason,
            idempotency_key=payload.idempotency_key,
        )
    )


@router.get("/disputes")
def admin_list_booking_disputes(
    status_filter: str = Query("all", alias="status"),
    limit: int = Query(50, ge=1, le=200),
    admin_user: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
):
    """Danh sách khiếu nại Check-in / No-show / Escrow / Quá giờ."""
    from app.models.professional import Appointment, BookingDispute
    from app.models.user import UserProfile
    from app.services.escrow_service import serialize_dispute

    q = db.query(BookingDispute)
    if status_filter and status_filter != "all":
        q = q.filter(BookingDispute.status == status_filter)
    rows = q.order_by(BookingDispute.created_at.desc()).limit(limit).all()
    out = []
    for d in rows:
        item = serialize_dispute(d)
        apt = db.query(Appointment).filter(Appointment.id == d.appointment_id).first()
        if apt:
            item["appointment_status"] = apt.status
            item["payment_status"] = apt.payment_status
            item["price_vnd"] = int(apt.price_vnd or 0)
            item["scheduled_at"] = apt.scheduled_at.isoformat() if apt.scheduled_at else None
            u_prof = db.query(UserProfile).filter(UserProfile.user_id == apt.user_id).first()
            pro = db.query(Professional).filter(Professional.id == apt.professional_id).first()
            item["user_bank_account"] = (
                {
                    "bank_name": u_prof.bank_name,
                    "bank_bin": u_prof.bank_bin,
                    "bank_account_number": u_prof.bank_account_number,
                    "bank_account_holder": u_prof.bank_account_holder,
                    "bank_qr_url": u_prof.bank_qr_url,
                }
                if u_prof
                else None
            )
            item["expert_bank_account"] = (
                {
                    "bank_name": pro.bank_name,
                    "bank_bin": pro.bank_bin,
                    "bank_account_number": pro.bank_account_number,
                    "bank_account_holder": pro.bank_account_holder,
                    "bank_qr_url": pro.bank_qr_url,
                }
                if pro
                else None
            )
        out.append(item)
    return ok(out)


class AdminResolveDisputeRequest(BaseModel):
    resolution_action: str = Field(..., max_length=40)
    reason: str = Field(..., min_length=10, max_length=1000)
    refund_amount_vnd: int = Field(default=0, ge=0)
    release_amount_vnd: int = Field(default=0, ge=0)
    adjusted_overtime_vnd: Optional[int] = Field(default=None, ge=0)


@router.post("/disputes/{dispute_id}/resolve")
def admin_resolve_booking_dispute(
    dispute_id: str,
    payload: AdminResolveDisputeRequest,
    admin_user: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Phán quyết tranh chấp Escrow/No-show/Overtime (idempotent + bắt buộc AuditLog)."""
    from app.services.escrow_service import EscrowService

    return ok(
        EscrowService.resolve_dispute_by_admin(
            db,
            admin_user,
            dispute_id,
            resolution_action=payload.resolution_action,
            reason=payload.reason,
            refund_amount_vnd=payload.refund_amount_vnd,
            release_amount_vnd=payload.release_amount_vnd,
            adjusted_overtime_vnd=payload.adjusted_overtime_vnd,
        )
    )


@router.get("/overtime-invoices")
def admin_list_overtime_invoices(
    status_filter: str = Query("all", alias="status"),
    limit: int = Query(50, ge=1, le=200),
    admin_user: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
):
    """Danh sách hóa đơn quá giờ (công nợ chặn đặt lịch)."""
    from app.models.professional import OvertimeInvoice
    from app.services.escrow_service import serialize_overtime_invoice

    q = db.query(OvertimeInvoice)
    if status_filter and status_filter != "all":
        q = q.filter(OvertimeInvoice.status == status_filter)
    rows = q.order_by(OvertimeInvoice.created_at.desc()).limit(limit).all()
    return ok([serialize_overtime_invoice(r) for r in rows])


class AdminOverrideOvertimeRequest(BaseModel):
    action: str = Field(..., max_length=32)  # WAIVE | ADJUST | MARK_PAID | UNLOCK_BOOKING
    reason: str = Field(..., min_length=10, max_length=1000)
    final_amount_vnd: Optional[int] = Field(default=None, ge=0)


@router.post("/overtime-invoices/{invoice_id}/override")
def admin_override_overtime_invoice(
    invoice_id: str,
    payload: AdminOverrideOvertimeRequest,
    admin_user: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Miễn/giảm nợ quá giờ, đánh dấu đã thu hoặc mở khóa đặt lịch khẩn cấp cho người dùng."""
    from app.services.escrow_service import EscrowService

    return ok(
        EscrowService.admin_override_overtime_invoice(
            db,
            admin_user,
            invoice_id,
            action=payload.action,
            reason=payload.reason,
            final_amount_vnd=payload.final_amount_vnd,
        )
    )


@router.get("/billing/policies")
def admin_get_billing_policies(
    admin_user: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
):
    """Đọc cấu hình chính sách thanh toán, hủy lịch, check-in và overtime hiện hành."""
    from app.services.escrow_service import EscrowService, serialize_policy

    return ok(serialize_policy(EscrowService.get_or_create_policy(db)))


class AdminUpdateBillingPolicyRequest(BaseModel):
    checkin_open_before_minutes: Optional[int] = Field(default=None, ge=5, le=60)
    checkin_grace_after_minutes: Optional[int] = Field(default=None, ge=5, le=60)
    free_cancel_hours_before: Optional[int] = Field(default=None, ge=1, le=48)
    payment_hold_minutes: Optional[int] = Field(default=None, ge=5, le=60)
    user_no_show_expert_share_pct: Optional[int] = Field(default=None, ge=0, le=100)
    platform_fee_pct: Optional[int] = Field(default=None, ge=0, le=30)
    overtime_grace_minutes: Optional[int] = Field(default=None, ge=0, le=15)
    overtime_block_minutes: Optional[int] = Field(default=None, ge=1, le=30)
    chat_auto_pause_hours: Optional[int] = Field(default=None, ge=1, le=24)
    max_overtime_alert_minutes: Optional[int] = Field(default=None, ge=15, le=240)
    escrow_bank_name: Optional[str] = Field(default=None, max_length=120)
    escrow_bank_bin: Optional[str] = Field(default=None, max_length=32)
    escrow_bank_account_number: Optional[str] = Field(default=None, max_length=64)
    escrow_bank_account_holder: Optional[str] = Field(default=None, max_length=120)
    escrow_qr_url: Optional[str] = Field(default=None, max_length=500)
    sepay_enabled: Optional[bool] = None
    reason: str = Field(..., min_length=10, max_length=500)


@router.put("/billing/policies")
def admin_update_billing_policies(
    payload: AdminUpdateBillingPolicyRequest,
    admin_user: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Cập nhật chính sách vận hành động & cấu hình ngân hàng/QR kho Escrow trung gian (ghi AuditLog)."""
    from app.services.escrow_service import EscrowService

    updates = payload.model_dump(exclude={"reason"}, exclude_none=True)
    return ok(EscrowService.update_policy(db, admin_user, updates=updates, reason=payload.reason))


@router.post("/billing/escrow-qr")
async def admin_upload_escrow_qr(
    file: UploadFile = File(...),
    admin_user: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Ops Admin tải lên ảnh mã QR ngân hàng trung gian giữ tiền Escrow (JPG/PNG/WEBP/HEIC <= 8MB)."""
    from app.services.escrow_service import EscrowService, serialize_policy
    from app.services.image_storage import save_uploaded_image_url

    qr_url = await save_uploaded_image_url(file, label="ảnh mã QR")

    policy = EscrowService.get_or_create_policy(db)
    policy.escrow_qr_url = qr_url
    policy.updated_by_admin_id = admin_user.id
    policy.updated_at = utc_now()
    db.add(
        AdminAuditLog(
            actor_user_id=admin_user.id,
            action="escrow_qr_uploaded",
            target_user_id=None,
            role="ops_admin",
            detail=validate_audit_detail({"source": "billing_policy", "role": "ops_admin"}),
            created_at=utc_now(),
        )
    )
    db.commit()
    db.refresh(policy)
    return ok({"escrow_qr_url": policy.escrow_qr_url, "policy": serialize_policy(policy)})


@router.post("/billing/settle-due")
def admin_settle_due_escrow(
    admin_user: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Chạy chốt tự động vòng đời PR 1 + PR 2 (hết hạn thanh toán, No-show, hết giờ, auto-pause 8h)."""
    from app.services.session_lifecycle_worker import run_lifecycle_tick
    from app.services.session_timer_service import SessionTimerService

    result = run_lifecycle_tick(db)
    result["legacy_chat_cleanup"] = SessionTimerService.cleanup_legacy_threads(db)
    db.add(
        AdminAuditLog(
            actor_user_id=admin_user.id,
            action="billing_settle_due",
            target_user_id=admin_user.id,
            role="ops_admin",
            detail=validate_audit_detail({"source": "billing_lifecycle", "role": "ops_admin", "decision": "tick"}),
            created_at=utc_now(),
        )
    )
    db.commit()
    return ok(result)


# ---------------------------------------------------------------------------
# PR 2: Ops Admin Live Session Monitor & Thread Intervention
# ---------------------------------------------------------------------------
@router.get("/sessions/live")
def admin_list_live_sessions(
    admin_user: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
):
    """Giám sát phiên tham vấn đang diễn ra & danh sách phòng chat (chỉ metadata, không giải mã tin nhắn)."""
    from app.services.session_timer_service import SessionTimerService

    return ok(SessionTimerService.admin_list_live_sessions(db))


class AdminForceEndSessionRequest(BaseModel):
    reason: str = Field(..., min_length=10, max_length=500)


@router.post("/sessions/{appointment_id}/force-end")
def admin_force_end_session(
    appointment_id: str,
    payload: AdminForceEndSessionRequest,
    admin_user: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Buộc kết thúc an toàn phiên bị treo timer (chỉ ops_admin, bắt buộc nhập lý do + AuditLog)."""
    from app.services.session_timer_service import SessionTimerService

    return ok(
        SessionTimerService.admin_force_end_session(
            db,
            admin_user,
            appointment_id,
            reason=payload.reason,
        )
    )


class AdminThreadStatusRequest(BaseModel):
    action: Literal["PAUSE", "REOPEN"]
    reason: str = Field(..., min_length=10, max_length=500)


@router.post("/threads/{thread_id}/status")
def admin_update_consultation_thread_status(
    thread_id: str,
    payload: AdminThreadStatusRequest,
    admin_user: User = Depends(require_role("ops_admin")),
    db: Session = Depends(get_db),
    _csrf: None = Depends(verify_web_csrf),
):
    """Tạm dừng hoặc mở lại phòng trò chuyện chuyên gia thủ công (chỉ ops_admin, ghi AuditLog)."""
    from app.services.session_timer_service import SessionTimerService

    return ok(
        SessionTimerService.admin_update_thread_status(
            db,
            admin_user,
            thread_id,
            action=payload.action,
            reason=payload.reason,
        )
    )

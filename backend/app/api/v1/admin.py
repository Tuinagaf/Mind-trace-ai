"""Admin routes (A3-A4): /me/roles, /audit-logs, and /experts/{expert_id}/review."""

from typing import Literal, Optional

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.csrf import verify_web_csrf
from app.core.deps import get_current_user, get_db, require_role
from app.core.exceptions import AppException, ErrorCode
from app.core.responses import ok
from app.models.admin_role import AdminAuditLog, UserRole
from app.models.base import utc_now
from app.models.community import CommunityPost, CommunityReport
from app.models.knowledge import KnowledgeArticle
from app.models.professional import Professional, ProfessionalVerification
from app.models.user import User
from app.services.notification_service import create_notification_from_template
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

    ver = (
        db.query(ProfessionalVerification)
        .filter(ProfessionalVerification.professional_id == pro.id)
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
    pro.is_verified = payload.decision == "approved"
    if payload.decision == "approved":
        pro_user = db.query(User).filter(User.id == pro.user_id).first()
        if pro_user:
            pro_user.role = "professional"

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
    db.commit()
    db.refresh(ver)
    return ok(
        {
            "expert_id": pro.id,
            "status": ver.verification_status,
            "reviewed_at": ver.reviewed_at.isoformat() if ver.reviewed_at else None,
        }
    )


class ReportResolveRequest(BaseModel):
    action: Literal["hide_post", "dismiss"]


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

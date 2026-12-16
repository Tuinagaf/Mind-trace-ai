from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, Request, Response, UploadFile, status
from pydantic import BaseModel
from sqlalchemy.orm import Session, joinedload

from app.core.csrf import verify_web_csrf
from app.core.deps import get_current_user, get_db
from app.core.exceptions import AppException, ErrorCode
from app.core.responses import ok
from app.core.security import decode_access_token
from app.models.community import CommunityComment, CommunityPost
from app.repositories.identity_vault_repository import IdentityVaultRepository
from app.schemas.schemas import (
    CommentCreate,
    CommunityPostCreate,
    CommunityPostOut,
    ReactionToggleRequest,
    ReportCreate,
)
from app.services.community_service import MAX_IMAGE_BYTES, CommunityService

router = APIRouter(prefix="/community", tags=["Social Community"])


def _extract_optional_user_id(request: Request) -> Optional[str]:
    auth_header = request.headers.get("Authorization", "")
    token_str = ""
    if auth_header.startswith("Bearer "):
        token_str = auth_header[7:].strip()
    elif request.cookies.get("access_token"):
        token_str = (request.cookies.get("access_token") or "").strip()
    if token_str:
        payload = decode_access_token(token_str)
        if payload:
            return payload.get("sub")
        # Client explicitly sent an expired/invalid access token -> return 401 so auto-refresh triggers
        raise AppException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            code=ErrorCode.AUTH_TOKEN_EXPIRED,
            message="Phiên đăng nhập đã hết hạn, vui lòng làm mới.",
        )
    if request.cookies.get("refresh_token"):
        # Web browser dropped expired access_token cookie while refresh_token is still active -> trigger auto-refresh
        raise AppException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            code=ErrorCode.AUTH_TOKEN_EXPIRED,
            message="Phiên đăng nhập cần làm mới.",
        )
    return None


@router.get("/posts")
def get_posts(
    request: Request,
    cursor: Optional[str] = Query(None),
    topic: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    sort: str = Query("new"),
    limit: int = Query(20, ge=1, le=50),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
):
    current_user_id = _extract_optional_user_id(request)
    data, next_cursor = CommunityService.list_posts(
        db,
        limit=limit,
        cursor=cursor,
        current_user_id=current_user_id,
        topic=topic,
        sort=sort,
        offset=offset,
        search=search,
    )
    return ok(data, meta={"next_cursor": next_cursor})


@router.get("/posts/{post_id}")
def get_post_detail(
    post_id: str,
    request: Request,
    db: Session = Depends(get_db),
):
    current_user_id = _extract_optional_user_id(request)
    return ok(CommunityService.get_post_detail(db, post_id=post_id, current_user_id=current_user_id))


@router.post("/posts", response_model=CommunityPostOut, status_code=status.HTTP_201_CREATED)
def create_post(
    post_in: CommunityPostCreate,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    identity = IdentityVaultRepository.get_decrypted_identity(db, current_user.id) or {}
    full_name = identity.get("full_name") or "Thành viên"
    return CommunityService.create_post(db, user_id=current_user.id, full_name=full_name, payload=post_in)


@router.post("/posts/{post_id}/image", status_code=status.HTTP_201_CREATED)
async def upload_post_image(
    post_id: str,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    data = await file.read(MAX_IMAGE_BYTES + 1)
    return ok(CommunityService.upload_post_image(db, post_id=post_id, user_id=current_user.id, data=data))


@router.get("/posts/{post_id}/image")
def get_post_image(
    post_id: str,
    request: Request,
    index: int = Query(0, ge=0, le=10),
    db: Session = Depends(get_db),
):
    current_user_id = _extract_optional_user_id(request)
    content, media_type = CommunityService.get_post_image(
        db, post_id=post_id, index=index, current_user_id=current_user_id
    )
    return Response(content=content, media_type=media_type)


@router.post("/posts/{post_id}/reactions")
def toggle_post_reaction(
    post_id: str,
    payload: ReactionToggleRequest,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    return ok(CommunityService.toggle_reaction(db, post_id=post_id, user_id=current_user.id, kind=payload.kind))


@router.get("/posts/{post_id}/reactions")
def get_post_reactions(
    post_id: str,
    request: Request,
    db: Session = Depends(get_db),
):
    current_user_id = _extract_optional_user_id(request)
    return ok(CommunityService.get_reactions(db, post_id=post_id, current_user_id=current_user_id))


@router.post("/posts/{post_id}/save")
def save_post(
    post_id: str,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    return ok(CommunityService.save_post(db, post_id=post_id, user_id=current_user.id))


@router.delete("/posts/{post_id}/save")
def unsave_post(
    post_id: str,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    return ok(CommunityService.unsave_post(db, post_id=post_id, user_id=current_user.id))


@router.get("/saved")
def get_saved_posts(
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    return ok(CommunityService.list_saved_posts(db, user_id=current_user.id, limit=limit, offset=offset))


class CommunityPostHideRequest(BaseModel):
    is_hidden: bool


@router.get("/me/posts")
def list_my_posts(
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    rows = (
        db.query(CommunityPost)
        .filter(CommunityPost.author_id == current_user.id)
        .order_by(CommunityPost.created_at.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    return ok(
        [
            {
                "id": p.id,
                "title": p.title,
                "content": p.content,
                "topic_code": p.topic_code,
                "is_anonymous": bool(p.is_anonymous),
                "is_hidden": bool(p.is_hidden),
                "approval_status": getattr(p, "approval_status", "approved") or "approved",
                "approval_note": getattr(p, "approval_note", None),
                "likes_count": int(p.likes_count or 0),
                "comments_count": int(p.comments_count or 0),
                "created_at": p.created_at.isoformat() if p.created_at else None,
            }
            for p in rows
        ]
    )


@router.get("/me/comments")
def list_my_comments(
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0),
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
):
    rows = (
        db.query(CommunityComment)
        .options(joinedload(CommunityComment.post))
        .filter(CommunityComment.author_id == current_user.id)
        .order_by(CommunityComment.created_at.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    return ok(
        [
            {
                "id": c.id,
                "post_id": c.post_id,
                "post_title": (c.post.title if c.post and c.post.title else None),
                "content": c.content,
                "is_anonymous": bool(c.is_anonymous),
                "created_at": c.created_at.isoformat() if c.created_at else None,
            }
            for c in rows
        ]
    )


@router.post("/posts/{post_id}/hide")
def hide_post_from_my_feed(
    post_id: str,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    return ok(CommunityService.hide_post_for_user(db, post_id=post_id, user_id=current_user.id))


@router.delete("/posts/{post_id}/hide")
def unhide_post_from_my_feed(
    post_id: str,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    return ok(CommunityService.unhide_post_for_user(db, post_id=post_id, user_id=current_user.id))


@router.patch("/posts/{post_id}/hide")
def toggle_my_post_visibility(
    post_id: str,
    body: CommunityPostHideRequest,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    post = (
        db.query(CommunityPost)
        .filter(
            CommunityPost.id == post_id,
            CommunityPost.author_id == current_user.id,
        )
        .first()
    )
    if not post:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Không tìm thấy bài viết thuộc quyền sở hữu của bạn.",
        )
    if not bool(body.is_hidden) and bool(post.is_flagged):
        raise AppException(
            status_code=status.HTTP_403_FORBIDDEN,
            code=ErrorCode.AUTH_FORBIDDEN,
            message="Bài viết này đã bị kiểm duyệt viên ẩn và không thể tự hiển thị lại.",
        )
    post.is_hidden = bool(body.is_hidden)
    db.commit()
    db.refresh(post)
    return ok({"id": post.id, "is_hidden": bool(post.is_hidden)})


@router.get("/posts/{post_id}/comments")
def list_comments(
    post_id: str,
    request: Request,
    db: Session = Depends(get_db),
):
    current_user_id = _extract_optional_user_id(request)
    return ok(CommunityService.list_post_comments(db, post_id=post_id, current_user_id=current_user_id))


@router.post("/posts/{post_id}/comments")
def create_comment(
    post_id: str,
    comment_in: CommentCreate,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    return CommunityService.create_comment(db, post_id=post_id, user_id=current_user.id, payload=comment_in)


@router.post("/posts/{post_id}/report")
def report_post(
    post_id: str,
    report_in: ReportCreate,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    return CommunityService.report_post(db, post_id=post_id, user_id=current_user.id, payload=report_in)


@router.delete("/posts/{post_id}")
def delete_post(
    post_id: str,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    return CommunityService.delete_post(db, post_id=post_id, user_id=current_user.id)

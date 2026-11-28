from typing import Optional

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.orm import Session

from app.core.csrf import verify_web_csrf
from app.core.deps import get_current_user, get_db
from app.core.responses import ok
from app.core.security import decode_access_token
from app.repositories.identity_vault_repository import IdentityVaultRepository
from app.schemas.schemas import CommentCreate, CommunityPostCreate, CommunityPostOut, ReportCreate
from app.services.community_service import CommunityService

router = APIRouter(prefix="/community", tags=["Social Community"])


@router.get("/posts")
def get_posts(
    request: Request,
    cursor: Optional[str] = Query(None),
    limit: int = Query(20, ge=1, le=50),
    db: Session = Depends(get_db),
):
    current_user_id: Optional[str] = None
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        payload = decode_access_token(auth_header[7:].strip())
        if payload:
            current_user_id = payload.get("sub")
    data, next_cursor = CommunityService.list_posts(
        db,
        limit=limit,
        cursor=cursor,
        current_user_id=current_user_id,
    )
    return ok(data, meta={"next_cursor": next_cursor})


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

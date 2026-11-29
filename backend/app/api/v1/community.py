from typing import Optional

from fastapi import APIRouter, Depends, File, Query, Request, Response, UploadFile, status
from sqlalchemy.orm import Session

from app.core.csrf import verify_web_csrf
from app.core.deps import get_current_user, get_db
from app.core.responses import ok
from app.core.security import decode_access_token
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
    if auth_header.startswith("Bearer "):
        payload = decode_access_token(auth_header[7:].strip())
        if payload:
            return payload.get("sub")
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
    db: Session = Depends(get_db),
):
    content, media_type = CommunityService.get_post_image(db, post_id=post_id)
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
    db: Session = Depends(get_db),
):
    return ok(CommunityService.get_reactions(db, post_id=post_id))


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

import json
from typing import List, Optional
from fastapi import APIRouter, Depends, HTTPException, status, Query
from sqlalchemy.orm import Session

from app.core.deps import get_db, get_current_user
from app.models.models import CommunityPost, CommunityComment, CommunityReaction, CommunityReport, User
from app.schemas.schemas import CommunityPostCreate, CommunityPostOut, CommentCreate, ReportCreate

router = APIRouter(prefix="/community", tags=["Social Community"])


@router.get("/posts", response_model=List[CommunityPostOut])
def get_posts(
    skip: int = Query(0, ge=0),
    limit: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
):
    posts = (
        db.query(CommunityPost)
        .filter(CommunityPost.is_flagged == False)
        .order_by(CommunityPost.created_at.desc())
        .offset(skip)
        .limit(limit)
        .all()
    )

    out = []
    for p in posts:
        author_name = "Thành viên Ẩn danh" if p.is_anonymous else (
            p.author.profile.full_name if p.author and p.author.profile else "Người dùng"
        )
        tags = json.loads(p.tags_json) if p.tags_json else []
        out.append(
            CommunityPostOut(
                id=p.id,
                author_name=author_name,
                is_anonymous=p.is_anonymous,
                title=p.title,
                content=p.content,
                tags=tags,
                likes_count=p.likes_count,
                comments_count=p.comments_count,
                created_at=p.created_at,
            )
        )
    return out


@router.post("/posts", response_model=CommunityPostOut, status_code=status.HTTP_201_CREATED)
def create_post(
    post_in: CommunityPostCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    post = CommunityPost(
        author_id=current_user.id,
        title=post_in.title,
        content=post_in.content,
        tags_json=json.dumps(post_in.tags),
        is_anonymous=post_in.is_anonymous,
        likes_count=0,
        comments_count=0,
        is_flagged=False,
    )
    db.add(post)
    db.commit()
    db.refresh(post)

    author_name = "Thành viên Ẩn danh" if post.is_anonymous else (
        current_user.profile.full_name if current_user.profile else "Tôi"
    )

    return CommunityPostOut(
        id=post.id,
        author_name=author_name,
        is_anonymous=post.is_anonymous,
        title=post.title,
        content=post.content,
        tags=post_in.tags,
        likes_count=post.likes_count,
        comments_count=post.comments_count,
        created_at=post.created_at,
    )


@router.post("/posts/{post_id}/comments")
def add_comment(
    post_id: str,
    comment_in: CommentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    post = db.query(CommunityPost).filter(CommunityPost.id == post_id).first()
    if not post:
        raise HTTPException(status_code=404, detail="Bài viết không tồn tại.")

    comment = CommunityComment(
        post_id=post.id,
        author_id=current_user.id,
        content=comment_in.content,
        is_anonymous=comment_in.is_anonymous,
    )
    db.add(comment)
    post.comments_count += 1
    db.commit()

    return {"message": "Bình luận thành công.", "comment_id": comment.id}


@router.post("/posts/{post_id}/report")
def report_post(
    post_id: str,
    report_in: ReportCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    post = db.query(CommunityPost).filter(CommunityPost.id == post_id).first()
    if not post:
        raise HTTPException(status_code=404, detail="Bài viết không tồn tại.")

    report = CommunityReport(
        post_id=post.id,
        reporter_id=current_user.id,
        reason=report_in.reason,
        details=report_in.details,
        status="pending",
    )
    db.add(report)
    db.commit()

    return {"message": "Báo cáo của bạn đã được ghi nhận và chuyển tới ban kiểm duyệt."}


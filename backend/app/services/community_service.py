"""Service cộng đồng sử dụng CommunityRepository (joinedload chống N+1)."""

import json
from typing import List, Optional, Tuple

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.cursor import decode_cursor, encode_cursor
from app.core.encryption import decrypt_field
from app.repositories.community_repository import CommunityRepository
from app.schemas.schemas import CommentCreate, CommunityPostCreate, CommunityPostOut, ReportCreate


class CommunityService:
    @staticmethod
    def list_posts(
        db: Session,
        limit: int = 20,
        cursor: Optional[str] = None,
    ) -> Tuple[List[CommunityPostOut], Optional[str]]:
        parsed_cursor = decode_cursor(cursor) if cursor else None
        rows = CommunityRepository.list_posts(db, limit=limit, cursor=parsed_cursor)
        has_more = len(rows) > limit
        page_rows = rows[:limit]
        next_cursor = encode_cursor(page_rows[-1].created_at, page_rows[-1].id) if has_more and page_rows else None

        out = []
        for p in page_rows:
            if p.is_anonymous:
                author_name = "Thành viên Ẩn danh"
            elif p.author and p.author.identity_vault and p.author.identity_vault.full_name_encrypted:
                author_name = decrypt_field(p.author.identity_vault.full_name_encrypted) or "Người dùng"
            else:
                author_name = "Người dùng"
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
        return out, next_cursor

    @staticmethod
    def create_post(db: Session, user_id: str, full_name: str, payload: CommunityPostCreate) -> CommunityPostOut:
        post = CommunityRepository.create_post(
            db=db,
            author_id=user_id,
            title=payload.title,
            content=payload.content,
            tags=payload.tags,
            is_anonymous=payload.is_anonymous,
        )
        db.commit()
        db.refresh(post)
        author_name = "Thành viên Ẩn danh" if post.is_anonymous else full_name
        return CommunityPostOut(
            id=post.id,
            author_name=author_name,
            is_anonymous=post.is_anonymous,
            title=post.title,
            content=post.content,
            tags=payload.tags,
            likes_count=post.likes_count,
            comments_count=post.comments_count,
            created_at=post.created_at,
        )

    @staticmethod
    def create_comment(db: Session, post_id: str, user_id: str, payload: CommentCreate) -> dict:
        post = CommunityRepository.get_post(db, post_id)
        if not post:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Bài viết không tồn tại.",
            )
        comment = CommunityRepository.create_comment(
            db=db,
            post=post,
            author_id=user_id,
            content=payload.content,
            is_anonymous=payload.is_anonymous,
        )
        db.commit()
        db.refresh(comment)
        return {"message": "Bình luận đã được gửi thành công.", "comment_id": comment.id}

    @staticmethod
    def report_post(db: Session, post_id: str, user_id: str, payload: ReportCreate) -> dict:
        post = CommunityRepository.get_post(db, post_id)
        if not post:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Bài viết không tồn tại.",
            )
        CommunityRepository.create_report(
            db=db,
            post_id=post_id,
            reporter_id=user_id,
            reason=payload.reason,
            details=payload.details,
        )
        db.commit()
        return {"message": "Báo cáo của bạn đã được ghi nhận. Cảm ơn bạn đã góp phần giữ cộng đồng an toàn."}

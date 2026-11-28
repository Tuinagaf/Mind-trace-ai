"""Repository cho bảng `community_*` sử dụng `joinedload` để loại bỏ N+1 queries (RULE mục 6.2.3)."""

import json
from datetime import datetime
from typing import List, Optional, Tuple

from sqlalchemy import and_, or_
from sqlalchemy.orm import Session, joinedload

from app.models.community import CommunityComment, CommunityPost, CommunityReport
from app.models.user import User


class CommunityRepository:
    @staticmethod
    def list_posts(
        db: Session,
        limit: int = 20,
        cursor: Optional[Tuple[datetime, str]] = None,
    ) -> List[CommunityPost]:
        q = (
            db.query(CommunityPost)
            .options(joinedload(CommunityPost.author).joinedload(User.identity_vault))
            .filter(CommunityPost.is_flagged == False, CommunityPost.is_hidden == False)  # noqa: E712
        )
        if cursor is not None:
            cursor_t, cursor_i = cursor
            cursor_t_cmp = cursor_t.replace(tzinfo=None) if cursor_t.tzinfo else cursor_t
            q = q.filter(
                or_(
                    CommunityPost.created_at < cursor_t_cmp,
                    and_(CommunityPost.created_at == cursor_t_cmp, CommunityPost.id < cursor_i),
                )
            )
        return (
            q.order_by(CommunityPost.created_at.desc(), CommunityPost.id.desc())
            .limit(limit + 1)
            .all()
        )

    @staticmethod
    def get_post(db: Session, post_id: str) -> Optional[CommunityPost]:
        return db.query(CommunityPost).filter(CommunityPost.id == post_id).first()

    @staticmethod
    def create_post(
        db: Session,
        author_id: str,
        title: str,
        content: str,
        tags: List[str],
        is_anonymous: bool,
    ) -> CommunityPost:
        post = CommunityPost(
            author_id=author_id,
            title=title,
            content=content,
            tags_json=json.dumps(tags, ensure_ascii=False),
            is_anonymous=is_anonymous,
        )
        db.add(post)
        return post

    @staticmethod
    def create_comment(
        db: Session,
        post: CommunityPost,
        author_id: str,
        content: str,
        is_anonymous: bool,
    ) -> CommunityComment:
        comment = CommunityComment(
            post_id=post.id,
            author_id=author_id,
            content=content,
            is_anonymous=is_anonymous,
        )
        post.comments_count = (post.comments_count or 0) + 1
        db.add(comment)
        return comment

    @staticmethod
    def create_report(
        db: Session,
        post_id: str,
        reporter_id: str,
        reason: str,
        details: Optional[str],
    ) -> CommunityReport:
        report = CommunityReport(
            post_id=post_id,
            reporter_id=reporter_id,
            reason=reason,
            details=details,
        )
        db.add(report)
        return report

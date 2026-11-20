"""Repository cho bảng `community_*` sử dụng `joinedload` để loại bỏ N+1 queries (RULE mục 6.2.3)."""

import json
from typing import List, Optional

from sqlalchemy.orm import Session, joinedload

from app.models.community import CommunityComment, CommunityPost, CommunityReport
from app.models.user import User


class CommunityRepository:
    @staticmethod
    def list_posts(db: Session, skip: int = 0, limit: int = 20) -> List[CommunityPost]:
        return (
            db.query(CommunityPost)
            .options(joinedload(CommunityPost.author).joinedload(User.identity_vault))
            .filter(CommunityPost.is_flagged == False)  # noqa: E712
            .order_by(CommunityPost.created_at.desc())
            .offset(skip)
            .limit(limit)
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

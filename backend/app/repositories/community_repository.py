"""Repository cho bảng `community_*` sử dụng `joinedload` để loại bỏ N+1 queries (RULE mục 6.2.3)."""

import json
from datetime import datetime
from typing import List, Optional, Tuple

from sqlalchemy import and_, desc, func, or_
from sqlalchemy.orm import Session, joinedload

from app.models.community import (
    CommunityComment,
    CommunityHiddenPost,
    CommunityPost,
    CommunityReaction,
    CommunityReport,
)
from app.models.user import User


class CommunityRepository:
    @staticmethod
    def list_posts(
        db: Session,
        limit: int = 20,
        cursor: Optional[Tuple[datetime, str]] = None,
        topic: Optional[str] = None,
        sort: str = "new",
        offset: int = 0,
        search: Optional[str] = None,
        exclude_user_hidden_for: Optional[str] = None,
    ) -> List[CommunityPost]:
        q = (
            db.query(CommunityPost)
            .options(
                joinedload(CommunityPost.author).joinedload(User.identity_vault),
                joinedload(CommunityPost.author).joinedload(User.profile),
                joinedload(CommunityPost.author).joinedload(User.professional_profile),
            )
            .filter(
                CommunityPost.is_flagged == False,  # noqa: E712
                CommunityPost.is_hidden == False,  # noqa: E712
                CommunityPost.approval_status == "approved",
            )
        )
        if exclude_user_hidden_for:
            hidden_subq = db.query(CommunityHiddenPost.post_id).filter(
                CommunityHiddenPost.user_id == exclude_user_hidden_for
            )
            q = q.filter(~CommunityPost.id.in_(hidden_subq))
        if topic:
            q = q.filter(CommunityPost.topic_code == topic)
        if search:
            escaped = (
                search.lower()
                .replace("\\", "\\\\")
                .replace("%", "\\%")
                .replace("_", "\\_")
            )
            pattern = f"%{escaped}%"
            q = q.filter(
                or_(
                    func.lower(func.coalesce(CommunityPost.title, "")).like(pattern, escape="\\"),
                    func.lower(func.coalesce(CommunityPost.content, "")).like(pattern, escape="\\"),
                )
            )

        if sort == "popular":
            react_counts = (
                db.query(
                    CommunityReaction.post_id.label("post_id"),
                    func.count(CommunityReaction.id).label("react_cnt"),
                )
                .group_by(CommunityReaction.post_id)
                .subquery()
            )
            engagement = func.coalesce(react_counts.c.react_cnt, 0) + func.coalesce(
                CommunityPost.comments_count, 0
            )
            q = q.outerjoin(react_counts, CommunityPost.id == react_counts.c.post_id).order_by(
                desc(engagement),
                CommunityPost.created_at.desc(),
                CommunityPost.id.desc(),
            )
            if offset > 0:
                q = q.offset(offset)
            return q.limit(limit + 1).all()

        if cursor is not None:
            cursor_t, cursor_i = cursor
            cursor_t_cmp = cursor_t.replace(tzinfo=None) if cursor_t.tzinfo else cursor_t
            q = q.filter(
                or_(
                    CommunityPost.created_at < cursor_t_cmp,
                    and_(CommunityPost.created_at == cursor_t_cmp, CommunityPost.id < cursor_i),
                )
            )
        q = q.order_by(CommunityPost.created_at.desc(), CommunityPost.id.desc())
        if offset > 0 and cursor is None:
            q = q.offset(offset)
        return q.limit(limit + 1).all()

    @staticmethod
    def get_post(db: Session, post_id: str) -> Optional[CommunityPost]:
        return (
            db.query(CommunityPost)
            .options(
                joinedload(CommunityPost.author).joinedload(User.identity_vault),
                joinedload(CommunityPost.author).joinedload(User.profile),
                joinedload(CommunityPost.author).joinedload(User.professional_profile),
            )
            .filter(CommunityPost.id == post_id)
            .first()
        )

    @staticmethod
    def list_comments(db: Session, post_id: str) -> List[CommunityComment]:
        return (
            db.query(CommunityComment)
            .filter(CommunityComment.post_id == post_id)
            .order_by(CommunityComment.created_at.asc(), CommunityComment.id.asc())
            .all()
        )

    @staticmethod
    def create_post(
        db: Session,
        author_id: str,
        title: str,
        content: str,
        tags: List[str],
        is_anonymous: bool,
        topic_code: Optional[str] = None,
        reply_intent: Optional[str] = None,
    ) -> CommunityPost:
        post = CommunityPost(
            author_id=author_id,
            title=title,
            topic_code=topic_code,
            reply_intent=reply_intent,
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
        parent_id: Optional[str] = None,
        depth: int = 0,
    ) -> CommunityComment:
        comment = CommunityComment(
            post_id=post.id,
            author_id=author_id,
            parent_id=parent_id,
            depth=depth,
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

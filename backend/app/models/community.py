from sqlalchemy import Boolean, Column, DateTime, ForeignKey, Index, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import relationship

from app.models.base import Base, generate_uuid, utc_now


class CommunityPost(Base):
    __tablename__ = "community_posts"
    __table_args__ = (
        Index("ix_community_posts_flagged_created", "is_flagged", "created_at"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    author_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    title = Column(String(120), nullable=True)
    topic_code = Column(String(32), nullable=True)
    reply_intent = Column(String(32), nullable=True)
    image_path = Column(String(255), nullable=True)
    images_json = Column(Text, nullable=True)
    content = Column(Text, nullable=False)
    tags_json = Column(Text, nullable=True)
    is_anonymous = Column(Boolean, default=True)
    author_hash = Column(String(64), nullable=True)
    anonymous_label = Column(String(64), nullable=True)
    likes_count = Column(Integer, default=0)
    comments_count = Column(Integer, default=0)
    is_flagged = Column(Boolean, default=False)
    is_hidden = Column(Boolean, default=False, nullable=False)
    approval_status = Column(String(24), nullable=False, default="approved", server_default="approved")
    approved_by_id = Column(String(36), nullable=True)
    approved_at = Column(DateTime(timezone=True), nullable=True)
    approval_note = Column(Text, nullable=True)
    author_role_badge = Column(String(32), nullable=True)
    ai_safety_status = Column(String(24), nullable=False, default="unscanned", server_default="unscanned")
    ai_safety_score = Column(Integer, nullable=True)
    ai_safety_reason = Column(Text, nullable=True)
    ai_scanned_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), default=utc_now)
    updated_at = Column(DateTime(timezone=True), default=utc_now, onupdate=utc_now)

    author = relationship("User", back_populates="community_posts")
    comments = relationship("CommunityComment", back_populates="post", cascade="all, delete-orphan")
    reactions = relationship("CommunityReaction", back_populates="post", cascade="all, delete-orphan")
    saves = relationship("CommunitySave", back_populates="post", cascade="all, delete-orphan")
    reports = relationship("CommunityReport", back_populates="post", cascade="all, delete-orphan")


class CommunityComment(Base):
    __tablename__ = "community_comments"
    __table_args__ = (
        Index("ix_community_comments_post_created", "post_id", "created_at"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    post_id = Column(String(36), ForeignKey("community_posts.id", ondelete="CASCADE"), nullable=False)
    author_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    parent_id = Column(
        String(36),
        ForeignKey(
            "community_comments.id",
            ondelete="CASCADE",
            name="fk_community_comments_parent_id",
            use_alter=True,
        ),
        nullable=True,
    )
    depth = Column(Integer, nullable=False, default=0, server_default="0")
    content = Column(Text, nullable=False)
    is_anonymous = Column(Boolean, default=False)
    likes_count = Column(Integer, default=0)
    created_at = Column(DateTime(timezone=True), default=utc_now)

    post = relationship("CommunityPost", back_populates="comments")


class CommunityReaction(Base):
    __tablename__ = "community_reactions"
    __table_args__ = (
        UniqueConstraint("post_id", "user_id", "kind", name="uq_community_reaction_post_user_kind"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    post_id = Column(String(36), ForeignKey("community_posts.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    reaction_type = Column(String(20), default="empathy")
    kind = Column(String(20), nullable=False, default="empathy", server_default="empathy")
    created_at = Column(DateTime(timezone=True), default=utc_now)

    post = relationship("CommunityPost", back_populates="reactions")


class CommunitySave(Base):
    __tablename__ = "community_saves"
    __table_args__ = (
        UniqueConstraint("post_id", "user_id", name="uq_community_saves_post_user"),
        Index("ix_community_saves_user_created", "user_id", "created_at"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    post_id = Column(String(36), ForeignKey("community_posts.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

    post = relationship("CommunityPost", back_populates="saves")


class CommunityReport(Base):
    __tablename__ = "community_reports"

    id = Column(String(36), primary_key=True, default=generate_uuid)
    post_id = Column(String(36), ForeignKey("community_posts.id", ondelete="CASCADE"), nullable=False)
    reporter_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    reason = Column(String(255), nullable=False)
    details = Column(Text, nullable=True)
    status = Column(String(20), default="pending")  # pending, reviewed, dismissed
    created_at = Column(DateTime(timezone=True), default=utc_now)

    post = relationship("CommunityPost", back_populates="reports")


class CommunityHiddenPost(Base):
    """Lưu danh sách bài viết người dùng chủ động ẩn khỏi bảng tin cá nhân của họ."""

    __tablename__ = "community_hidden_posts"
    __table_args__ = (
        UniqueConstraint("post_id", "user_id", name="uq_community_hidden_post_user"),
        Index("ix_community_hidden_user_created", "user_id", "created_at"),
    )

    id = Column(String(36), primary_key=True, default=generate_uuid)
    post_id = Column(String(36), ForeignKey("community_posts.id", ondelete="CASCADE"), nullable=False)
    user_id = Column(String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    created_at = Column(DateTime(timezone=True), default=utc_now, nullable=False)

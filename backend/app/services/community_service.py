"""Service cộng đồng sử dụng CommunityRepository (joinedload chống N+1)."""

import hashlib
import hmac
import json
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from fastapi import HTTPException, status
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload

from app.core.community_topics import COMMUNITY_TOPICS, REACTION_KINDS
from app.core.config import settings
from app.core.cursor import decode_cursor, encode_cursor
from app.core.encryption import decrypt_field
from app.core.exceptions import AppException, ErrorCode
from app.models.community import (
    CommunityComment,
    CommunityHiddenPost,
    CommunityPost,
    CommunityReaction,
    CommunitySave,
)
from app.models.user import User
from app.repositories.community_repository import CommunityRepository
from app.schemas.schemas import CommentCreate, CommunityPostCreate, CommunityPostOut, ReportCreate
from app.services.crisis_service import CrisisService
from app.services.image_storage import get_image_storage
from app.services.notification_service import create_notification_from_template

MAX_IMAGE_BYTES = 10 * 1024 * 1024  # 10 MB (hỗ trợ ảnh gốc iPhone/Android độ phân giải cao)
MAX_COMMENT_DEPTH = 2
MAX_SEARCH_LEN = 100


def _compute_author_hash(user_id: str) -> str:
    raw_key = (settings.COMMUNITY_HMAC_KEY or "").strip()
    if not raw_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="COMMUNITY_HMAC_KEY chưa được cấu hình.",
        )
    key = raw_key.encode("utf-8")
    return hmac.new(key, user_id.encode("utf-8"), hashlib.sha256).hexdigest()


def _detect_image_magic(data: bytes) -> Optional[Tuple[str, str]]:
    """Kiểm magic bytes thực tế (không tin Content-Type hay đuôi file)."""
    if data.startswith(b"\xff\xd8\xff"):
        return ".jpg", "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return ".png", "image/png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return ".webp", "image/webp"
    if data.startswith(b"GIF87a") or data.startswith(b"GIF89a"):
        return ".gif", "image/gif"
    if len(data) >= 12 and data[4:8] == b"ftyp":
        brand = data[8:12].lower()
        if brand in (b"heic", b"heix", b"hevc", b"hevx", b"mif1", b"msf1"):
            return ".heic", "image/heic"
    return None


def _media_type_for_ext(filename: str) -> str:
    ext = Path(filename).suffix.lower()
    if ext == ".jpg":
        return "image/jpeg"
    if ext == ".png":
        return "image/png"
    if ext == ".webp":
        return "image/webp"
    if ext == ".gif":
        return "image/gif"
    if ext == ".heic":
        return "image/heic"
    return "application/octet-stream"


MAX_IMAGES_PER_POST = 6


def _get_post_image_refs(p: CommunityPost) -> List[str]:
    refs: List[str] = []
    if getattr(p, "images_json", None):
        try:
            parsed = json.loads(p.images_json)
            if isinstance(parsed, list):
                refs = [str(r) for r in parsed if isinstance(r, str) and r.strip()]
        except Exception:
            refs = []
    if not refs and p.image_path:
        refs = [p.image_path]
    return refs


def _build_post_image_urls(post_id: str, refs: List[str]) -> List[str]:
    urls: List[str] = []
    for idx in range(len(refs)):
        if idx == 0:
            urls.append(f"/api/v1/community/posts/{post_id}/image")
        else:
            urls.append(f"/api/v1/community/posts/{post_id}/image?index={idx}")
    return urls


def _safe_anonymous_label(p: CommunityPost) -> str:
    if p.anonymous_label:
        return p.anonymous_label
    if p.author_hash:
        return f"Người ẩn danh #{p.author_hash[:4].upper()}"
    if (settings.COMMUNITY_HMAC_KEY or "").strip():
        return f"Người ẩn danh #{_compute_author_hash(p.author_id)[:4].upper()}"
    return "Người ẩn danh"


def _build_knowledge_attribution(
    p: CommunityPost,
    author_name: str,
    author_role: Optional[str],
    pro_title: Optional[str],
) -> Optional[str]:
    if p.topic_code != "knowledge" or getattr(p, "approval_status", "approved") != "approved":
        return None
    role_badge = (getattr(p, "author_role_badge", None) or author_role or "").upper()
    if role_badge == "ADMIN":
        return f"Bài viết Kiến thức • Quản trị viên {author_name}"
    if role_badge == "PROFESSIONAL":
        display = pro_title or author_name
        return f"Bài viết Kiến thức • Chuyên gia {display}"
    return f"Bài viết Kiến thức đã duyệt • Tác giả {author_name}"


def _serialize_post(
    p: CommunityPost,
    current_user_id: Optional[str],
    reaction_total: int = 0,
    reaction_counts: Optional[Dict[str, int]] = None,
    my_reactions: Optional[List[str]] = None,
) -> Optional[CommunityPostOut]:
    title_str = p.title or ""
    is_crisis, _ = CrisisService.detect_crisis_signal(f"{title_str} {p.content}")
    if is_crisis and p.author_id != current_user_id:
        return None

    author_id: Optional[str] = None
    author_avatar_url: Optional[str] = None
    author_role: Optional[str] = None
    author_professional_id: Optional[str] = None
    pro_title: Optional[str] = None

    if p.is_anonymous:
        label = _safe_anonymous_label(p)
        author_name = label
    else:
        label = None
        author_id = p.author_id
        if p.author and p.author.identity_vault and p.author.identity_vault.full_name_encrypted:
            author_name = decrypt_field(p.author.identity_vault.full_name_encrypted) or "Người dùng"
        else:
            author_name = "Người dùng"
        if p.author and p.author.profile and p.author.profile.avatar_url:
            author_avatar_url = p.author.profile.avatar_url
        if p.author:
            author_role = str(p.author.role or "USER").upper()
            if p.author.professional_profile and p.author.professional_profile.is_verified:
                author_professional_id = p.author.professional_profile.id
                pro_title = p.author.professional_profile.title
                if author_role == "USER":
                    author_role = "PROFESSIONAL"

    tags = json.loads(p.tags_json) if p.tags_json else []
    refs = _get_post_image_refs(p)
    image_urls = _build_post_image_urls(p.id, refs)
    image_url = image_urls[0] if image_urls else None
    attribution = _build_knowledge_attribution(p, author_name, author_role, pro_title)

    return CommunityPostOut(
        id=p.id,
        author_profile_id=author_id,
        author_name=author_name,
        author_avatar_url=author_avatar_url,
        author_role=author_role,
        author_professional_id=author_professional_id,
        author_attribution=attribution,
        is_anonymous=p.is_anonymous,
        anonymous_label=label,
        title=title_str,
        topic_code=p.topic_code,
        reply_intent=p.reply_intent,
        image_url=image_url,
        image_urls=image_urls,
        content=p.content,
        tags=tags,
        likes_count=reaction_total,
        reaction_counts=reaction_counts or {k: 0 for k in sorted(REACTION_KINDS)},
        my_reactions=my_reactions or [],
        comments_count=p.comments_count,
        approval_status=getattr(p, "approval_status", "approved") or "approved",
        ai_safety_status=getattr(p, "ai_safety_status", None),
        created_at=p.created_at,
        content_warning=is_crisis,
    )


def _reaction_counts_for_posts(db: Session, post_ids: List[str]) -> Dict[str, Dict[str, int]]:
    """Đếm số lượng từng loại cảm xúc (empathy, listen, encourage) cho danh sách post_id trong 1 query."""
    if not post_ids:
        return {}
    result: Dict[str, Dict[str, int]] = {
        pid: {k: 0 for k in sorted(REACTION_KINDS)} for pid in post_ids
    }
    rows = (
        db.query(CommunityReaction.post_id, CommunityReaction.kind, func.count(CommunityReaction.id))
        .filter(CommunityReaction.post_id.in_(post_ids))
        .group_by(CommunityReaction.post_id, CommunityReaction.kind)
        .all()
    )
    for pid, kind, cnt in rows:
        if pid in result and kind in result[pid]:
            result[pid][kind] = int(cnt)
    return result


def _reaction_counts(db: Session, post_id: str) -> Dict[str, int]:
    counts = {k: 0 for k in sorted(REACTION_KINDS)}
    rows = (
        db.query(CommunityReaction.kind, func.count(CommunityReaction.id))
        .filter(CommunityReaction.post_id == post_id)
        .group_by(CommunityReaction.kind)
        .all()
    )
    for kind, cnt in rows:
        if kind in counts:
            counts[kind] = int(cnt)
    return counts


def _my_reactions_for_posts(
    db: Session,
    post_ids: List[str],
    user_id: Optional[str],
) -> Dict[str, List[str]]:
    """Trả danh sách cảm xúc mà người dùng hiện tại đã thả cho từng bài viết."""
    if not post_ids or not user_id:
        return {}
    rows = (
        db.query(CommunityReaction.post_id, CommunityReaction.kind)
        .filter(
            CommunityReaction.post_id.in_(post_ids),
            CommunityReaction.user_id == user_id,
        )
        .all()
    )
    out: Dict[str, set[str]] = {}
    for pid, kind in rows:
        if kind in REACTION_KINDS:
            out.setdefault(pid, set()).add(kind)
    return {pid: sorted(kinds) for pid, kinds in out.items()}


def _my_reactions(db: Session, post_id: str, user_id: Optional[str]) -> List[str]:
    return _my_reactions_for_posts(db, [post_id], user_id).get(post_id, [])


class CommunityService:
    @staticmethod
    def list_posts(
        db: Session,
        limit: int = 20,
        cursor: Optional[str] = None,
        current_user_id: Optional[str] = None,
        topic: Optional[str] = None,
        sort: str = "new",
        offset: int = 0,
        search: Optional[str] = None,
    ) -> Tuple[List[CommunityPostOut], Optional[str]]:
        if sort not in ("new", "popular"):
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Tham số sort chỉ chấp nhận 'new' hoặc 'popular'.",
            )
        normalized_topic: Optional[str] = None
        if topic is not None:
            t_clean = topic.strip()
            if t_clean and t_clean.lower() != "all":
                if t_clean not in COMMUNITY_TOPICS:
                    raise AppException(
                        status_code=422,
                        code=ErrorCode.VALIDATION_ERROR,
                        message="Mã chủ đề không hợp lệ.",
                    )
                normalized_topic = t_clean
        search_clean: Optional[str] = None
        if search is not None:
            if len(search) > MAX_SEARCH_LEN:
                raise AppException(
                    status_code=422,
                    code=ErrorCode.VALIDATION_ERROR,
                    message=f"Từ khóa tìm kiếm tối đa {MAX_SEARCH_LEN} ký tự.",
                )
            stripped = search.strip()
            if stripped:
                search_clean = stripped
        parsed_cursor = decode_cursor(cursor) if (cursor and sort == "new") else None
        rows = CommunityRepository.list_posts(
            db,
            limit=limit,
            cursor=parsed_cursor,
            topic=normalized_topic,
            sort=sort,
            offset=offset,
            search=search_clean,
            exclude_user_hidden_for=current_user_id,
        )
        has_more = len(rows) > limit
        page_rows = rows[:limit]
        next_cursor = (
            encode_cursor(page_rows[-1].created_at, page_rows[-1].id)
            if (has_more and page_rows and sort == "new")
            else None
        )

        page_ids = [p.id for p in page_rows]
        reaction_map = _reaction_counts_for_posts(db, page_ids)
        my_rx_map = _my_reactions_for_posts(db, page_ids, current_user_id)
        out: List[CommunityPostOut] = []
        for p in page_rows:
            counts = reaction_map.get(p.id) or {k: 0 for k in sorted(REACTION_KINDS)}
            item = _serialize_post(
                p,
                current_user_id=current_user_id,
                reaction_total=sum(counts.values()),
                reaction_counts=counts,
                my_reactions=my_rx_map.get(p.id, []),
            )
            if item is not None:
                out.append(item)
        return out, next_cursor

    @staticmethod
    def get_post_detail(
        db: Session,
        post_id: str,
        current_user_id: Optional[str] = None,
    ) -> CommunityPostOut:
        post = CommunityRepository.get_post(db, post_id)
        if not post or post.is_hidden or post.is_flagged:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy bài viết.",
            )
        if getattr(post, "approval_status", "approved") != "approved" and post.author_id != current_user_id:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy bài viết.",
            )
        if getattr(post, "approval_status", "approved") != "approved" and post.author_id != current_user_id:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Bài viết đang chờ quản trị viên phê duyệt.",
            )
        reaction_map = _reaction_counts_for_posts(db, [post.id])
        counts = reaction_map.get(post.id) or {k: 0 for k in sorted(REACTION_KINDS)}
        my_rx = _my_reactions(db, post.id, current_user_id)
        item = _serialize_post(
            post,
            current_user_id=current_user_id,
            reaction_total=sum(counts.values()),
            reaction_counts=counts,
            my_reactions=my_rx,
        )
        if item is None:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy bài viết.",
            )
        return item

    @staticmethod
    def list_post_comments(
        db: Session,
        post_id: str,
        current_user_id: Optional[str] = None,
    ) -> List[dict]:
        post = CommunityRepository.get_post(db, post_id)
        if not post or post.is_hidden or post.is_flagged:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy bài viết.",
            )
        if getattr(post, "approval_status", "approved") != "approved" and post.author_id != current_user_id:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy bài viết.",
            )
        title_str = post.title or ""
        is_crisis, _ = CrisisService.detect_crisis_signal(f"{title_str} {post.content}")
        if is_crisis and post.author_id != current_user_id:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy bài viết.",
            )

        rows = CommunityRepository.list_comments(db, post.id)
        non_anon_uids = {c.author_id for c in rows if not c.is_anonymous}
        names_by_uid: Dict[str, str] = {}
        if non_anon_uids:
            from app.models.user import IdentityVault

            vaults = (
                db.query(IdentityVault)
                .filter(IdentityVault.user_id.in_(list(non_anon_uids)))
                .all()
            )
            for v in vaults:
                if v.full_name_encrypted:
                    names_by_uid[v.user_id] = decrypt_field(v.full_name_encrypted) or "Thành viên"

        out: List[dict] = []
        for c in rows:
            if c.is_anonymous:
                author_label = f"Người ẩn danh #{_compute_author_hash(c.author_id)[:4].upper()}"
            else:
                author_label = names_by_uid.get(c.author_id, "Thành viên")
            out.append(
                {
                    "id": c.id,
                    "post_id": c.post_id,
                    "parent_id": c.parent_id,
                    "depth": int(c.depth or 0),
                    "author_label": author_label,
                    "is_anonymous": bool(c.is_anonymous),
                    "content": c.content,
                    "created_at": c.created_at.isoformat() if c.created_at else None,
                }
            )
        return out

    @staticmethod
    def create_post(db: Session, user_id: str, full_name: str, payload: CommunityPostCreate) -> CommunityPostOut:
        from datetime import datetime, timezone
        from app.models.professional import Professional
        from app.services.ai_content_safety_service import scan_post_content
        from app.services.notification_service import notify_users_with_roles
        from app.services.role_service import has_role

        user_obj = db.query(User).filter(User.id == user_id).first()
        user_role_upper = str(user_obj.role or "USER").upper() if user_obj else "USER"
        has_admin_role = user_role_upper == "ADMIN" or has_role(db, user_id, "ops_admin")
        verified_pro = (
            db.query(Professional)
            .filter(Professional.user_id == user_id, Professional.is_verified.is_(True))
            .first()
        )

        # Bài Kiến thức: Admin đăng -> tự động duyệt; Chuyên gia/Người dùng -> chờ Admin duyệt và luôn gắn định danh tác giả
        is_knowledge = payload.topic_code == "knowledge"
        effective_anonymous = False if is_knowledge else bool(payload.is_anonymous)

        label = None
        ahash = None
        if effective_anonymous:
            ahash = _compute_author_hash(user_id)
            label = f"Người ẩn danh #{ahash[:4].upper()}"

        post = CommunityRepository.create_post(
            db=db,
            author_id=user_id,
            title=payload.title,
            content=payload.content,
            tags=payload.tags,
            is_anonymous=effective_anonymous,
            topic_code=payload.topic_code,
            reply_intent=payload.reply_intent,
        )
        if effective_anonymous and ahash and label:
            post.author_hash = ahash
            post.anonymous_label = label

        if has_admin_role:
            post.author_role_badge = "ADMIN"
        elif verified_pro:
            post.author_role_badge = "PROFESSIONAL"
        else:
            post.author_role_badge = "USER"

        if is_knowledge:
            if has_admin_role:
                post.approval_status = "approved"
                post.approved_by_id = user_id
                post.approved_at = datetime.now(timezone.utc)
            else:
                post.approval_status = "pending_approval"
        else:
            post.approval_status = "approved"

        db.commit()
        db.refresh(post)

        # Thông báo Admin/Moderator nếu bài Kiến thức đang chờ duyệt
        if post.approval_status == "pending_approval":
            notify_users_with_roles(
                db,
                roles=("moderator", "ops_admin"),
                template_key="knowledge_post_pending",
                exclude_user_id=user_id,
            )
            db.commit()

        # Quét an toàn nội dung bằng AI (chỉ chạy khi Admin đã BẬT công tắc quét để tiết kiệm quota)
        scan_post_content(db, post, force=False, use_llm=True)

        is_crisis, _ = CrisisService.detect_crisis_signal(f"{post.title} {post.content}")
        support = (
            {"hotline": "115", "message": "Nếu bạn đang gặp khủng hoảng, hãy gọi 115 hoặc liên hệ hỗ trợ y tế ngay."}
            if is_crisis
            else None
        )
        author_name = label if post.is_anonymous and label else full_name
        author_role = post.author_role_badge if not post.is_anonymous else None
        pro_id = verified_pro.id if (verified_pro and not post.is_anonymous) else None
        pro_title = verified_pro.title if verified_pro else None
        attribution = _build_knowledge_attribution(post, author_name, author_role, pro_title)

        return CommunityPostOut(
            id=post.id,
            author_profile_id=None if post.is_anonymous else user_id,
            author_name=author_name,
            author_role=author_role,
            author_professional_id=pro_id,
            author_attribution=attribution,
            is_anonymous=post.is_anonymous,
            anonymous_label=label,
            title=post.title or "",
            topic_code=post.topic_code,
            reply_intent=post.reply_intent,
            image_url=None,
            image_urls=[],
            content=post.content,
            tags=payload.tags,
            likes_count=0,
            comments_count=post.comments_count,
            approval_status=post.approval_status or "approved",
            ai_safety_status=post.ai_safety_status,
            created_at=post.created_at,
            content_warning=is_crisis,
            support=support,
        )

    @staticmethod
    def upload_post_image(db: Session, post_id: str, user_id: str, data: bytes) -> dict:
        post = CommunityRepository.get_post(db, post_id)
        if not post or post.is_hidden:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy bài viết.",
            )
        if post.author_id != user_id:
            raise AppException(
                status_code=403,
                code=ErrorCode.AUTH_FORBIDDEN,
                message="Chỉ tác giả mới có quyền tải ảnh cho bài viết này.",
            )
        if len(data) > MAX_IMAGE_BYTES:
            raise AppException(
                status_code=413,
                code=ErrorCode.VALIDATION_ERROR,
                message="Ảnh vượt quá dung lượng tối đa 10 MB.",
            )
        detected = _detect_image_magic(data)
        if detected is None:
            raise AppException(
                status_code=415,
                code=ErrorCode.VALIDATION_ERROR,
                message="Định dạng ảnh không hợp lệ (hỗ trợ jpg, png, webp, gif, heic).",
            )
        ext, _media_type = detected
        existing_refs = _get_post_image_refs(post)
        if len(existing_refs) >= MAX_IMAGES_PER_POST:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message=f"Mỗi bài viết chỉ hỗ trợ tối đa {MAX_IMAGES_PER_POST} ảnh.",
            )
        storage = get_image_storage()
        ref = storage.save(data, ext)

        updated_refs = [*existing_refs, ref]
        post.image_path = updated_refs[0]
        post.images_json = json.dumps(updated_refs)
        db.commit()
        image_urls = _build_post_image_urls(post.id, updated_refs)
        new_idx = len(updated_refs) - 1
        return {
            "post_id": post.id,
            "image_index": new_idx,
            "image_url": image_urls[new_idx],
            "image_urls": image_urls,
        }

    @staticmethod
    def get_post_image(
        db: Session,
        post_id: str,
        index: int = 0,
        current_user_id: Optional[str] = None,
    ) -> Tuple[bytes, str]:
        post = CommunityRepository.get_post(db, post_id)
        if not post or post.is_hidden or post.is_flagged:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy ảnh bài viết.",
            )
        if getattr(post, "approval_status", "approved") != "approved" and post.author_id != current_user_id:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy ảnh bài viết.",
            )
        refs = _get_post_image_refs(post)
        if not refs or index < 0 or index >= len(refs):
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy ảnh bài viết.",
            )
        target_ref = refs[index]
        storage = get_image_storage()
        try:
            content = storage.read(target_ref)
        except FileNotFoundError:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy ảnh bài viết.",
            )
        return content, _media_type_for_ext(target_ref)

    @staticmethod
    def toggle_reaction(db: Session, post_id: str, user_id: str, kind: str) -> dict:
        if kind not in REACTION_KINDS:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Loại phản hồi không hợp lệ.",
            )
        post = CommunityRepository.get_post(db, post_id)
        if (
            not post
            or post.is_hidden
            or post.is_flagged
            or (getattr(post, "approval_status", "approved") != "approved" and post.author_id != user_id)
        ):
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy bài viết.",
            )
        existing = (
            db.query(CommunityReaction)
            .filter(
                CommunityReaction.post_id == post.id,
                CommunityReaction.user_id == user_id,
                CommunityReaction.kind == kind,
            )
            .first()
        )
        if existing is not None:
            db.delete(existing)
            active = False
        else:
            db.add(
                CommunityReaction(
                    post_id=post.id,
                    user_id=user_id,
                    reaction_type=kind,
                    kind=kind,
                )
            )
            active = True
        db.flush()
        counts = _reaction_counts(db, post.id)
        post.likes_count = sum(counts.values())
        db.commit()
        return {
            "post_id": post.id,
            "kind": kind,
            "active": active,
            "counts": counts,
            "my_reactions": _my_reactions(db, post.id, user_id),
        }

    @staticmethod
    def get_reactions(
        db: Session,
        post_id: str,
        current_user_id: Optional[str] = None,
    ) -> dict:
        post = CommunityRepository.get_post(db, post_id)
        if (
            not post
            or post.is_hidden
            or post.is_flagged
            or (getattr(post, "approval_status", "approved") != "approved" and post.author_id != current_user_id)
        ):
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy bài viết.",
            )
        return {
            "post_id": post.id,
            "counts": _reaction_counts(db, post.id),
            "my_reactions": _my_reactions(db, post.id, current_user_id),
        }

    @staticmethod
    def hide_post_for_user(db: Session, post_id: str, user_id: str) -> dict:
        """Ẩn bài viết khỏi bảng tin cá nhân của người dùng hiện tại (idempotent)."""
        post = CommunityRepository.get_post(db, post_id)
        if not post:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy bài viết.",
            )
        existing = (
            db.query(CommunityHiddenPost)
            .filter(
                CommunityHiddenPost.post_id == post.id,
                CommunityHiddenPost.user_id == user_id,
            )
            .first()
        )
        if not existing:
            db.add(CommunityHiddenPost(post_id=post.id, user_id=user_id))
            db.commit()
        return {"post_id": post.id, "hidden": True}

    @staticmethod
    def unhide_post_for_user(db: Session, post_id: str, user_id: str) -> dict:
        """Bỏ ẩn bài viết khỏi danh sách ẩn cá nhân của người dùng hiện tại."""
        existing = (
            db.query(CommunityHiddenPost)
            .filter(
                CommunityHiddenPost.post_id == post_id,
                CommunityHiddenPost.user_id == user_id,
            )
            .first()
        )
        if existing:
            db.delete(existing)
            db.commit()
        return {"post_id": post_id, "hidden": False}

    @staticmethod
    def save_post(db: Session, post_id: str, user_id: str) -> dict:
        post = CommunityRepository.get_post(db, post_id)
        if (
            not post
            or post.is_hidden
            or post.is_flagged
            or (getattr(post, "approval_status", "approved") != "approved" and post.author_id != user_id)
        ):
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy bài viết.",
            )
        existing = (
            db.query(CommunitySave)
            .filter(CommunitySave.post_id == post.id, CommunitySave.user_id == user_id)
            .first()
        )
        if existing is None:
            db.add(CommunitySave(post_id=post.id, user_id=user_id))
            db.commit()
        return {"post_id": post.id, "saved": True}

    @staticmethod
    def unsave_post(db: Session, post_id: str, user_id: str) -> dict:
        existing = (
            db.query(CommunitySave)
            .filter(CommunitySave.post_id == post_id, CommunitySave.user_id == user_id)
            .first()
        )
        if existing is not None:
            db.delete(existing)
            db.commit()
        return {"post_id": post_id, "saved": False}

    @staticmethod
    def list_saved_posts(db: Session, user_id: str, limit: int = 50, offset: int = 0) -> List[CommunityPostOut]:
        saves = (
            db.query(CommunitySave)
            .options(
                joinedload(CommunitySave.post)
                .joinedload(CommunityPost.author)
                .joinedload(User.identity_vault)
            )
            .filter(CommunitySave.user_id == user_id)
            .order_by(CommunitySave.created_at.desc(), CommunitySave.id.desc())
            .offset(offset)
            .limit(limit)
            .all()
        )
        visible_posts = [sv.post for sv in saves if sv.post is not None and not sv.post.is_hidden and not sv.post.is_flagged]
        saved_ids = [p.id for p in visible_posts]
        reaction_map = _reaction_counts_for_posts(db, saved_ids)
        my_rx_map = _my_reactions_for_posts(db, saved_ids, user_id)
        out: List[CommunityPostOut] = []
        for p in visible_posts:
            counts = reaction_map.get(p.id) or {k: 0 for k in sorted(REACTION_KINDS)}
            item = _serialize_post(
                p,
                current_user_id=user_id,
                reaction_total=sum(counts.values()),
                reaction_counts=counts,
                my_reactions=my_rx_map.get(p.id, []),
            )
            if item is not None:
                out.append(item)
        return out

    @staticmethod
    def delete_post(db: Session, post_id: str, user_id: str) -> dict:
        post = CommunityRepository.get_post(db, post_id)
        if not post:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy bài viết")
        if post.author_id != user_id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Không có quyền xóa bài viết này")
        db.delete(post)
        db.commit()
        return {"success": True, "data": {"id": post_id, "deleted": True}}

    @staticmethod
    def create_comment(db: Session, post_id: str, user_id: str, payload: CommentCreate) -> dict:
        post = CommunityRepository.get_post(db, post_id)
        if not post:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Bài viết không tồn tại.",
            )
        if post.is_hidden or post.is_flagged:
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Bài viết đã bị ẩn và không nhận bình luận mới.",
            )
        if getattr(post, "approval_status", "approved") != "approved" and post.author_id != user_id:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Bài viết đang chờ phê duyệt.",
            )

        depth = 0
        parent_id: Optional[str] = payload.parent_id
        if parent_id:
            parent = (
                db.query(CommunityComment)
                .filter(
                    CommunityComment.id == parent_id,
                    CommunityComment.post_id == post.id,
                )
                .first()
            )
            if parent is None:
                raise AppException(
                    status_code=404,
                    code=ErrorCode.RESOURCE_NOT_FOUND,
                    message="Không tìm thấy bình luận cha.",
                )
            depth = int(parent.depth or 0) + 1
            if depth > MAX_COMMENT_DEPTH:
                raise AppException(
                    status_code=422,
                    code=ErrorCode.VALIDATION_ERROR,
                    message="Bình luận chỉ hỗ trợ tối đa 3 cấp (depth 0–2).",
                )

        comment = CommunityRepository.create_comment(
            db=db,
            post=post,
            author_id=user_id,
            content=payload.content,
            is_anonymous=payload.is_anonymous,
            parent_id=parent_id,
            depth=depth,
        )

        # Thông báo cố định khi có bình luận trực tiếp vào bài của người khác
        if parent_id is None and post.author_id != user_id:
            create_notification_from_template(
                db,
                user_id=post.author_id,
                template_key="post_commented",
            )

        db.commit()
        db.refresh(comment)
        return {
            "message": "Bình luận đã được gửi thành công.",
            "comment_id": comment.id,
            "parent_id": comment.parent_id,
            "depth": comment.depth,
        }

    @staticmethod
    def report_post(db: Session, post_id: str, user_id: str, payload: ReportCreate) -> dict:
        post = CommunityRepository.get_post(db, post_id)
        if not post:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Bài viết không tồn tại.",
            )
        from app.services.notification_service import notify_users_with_roles

        CommunityRepository.create_report(
            db=db,
            post_id=post_id,
            reporter_id=user_id,
            reason=payload.reason,
            details=payload.details,
        )
        notify_users_with_roles(
            db,
            roles=("moderator", "ops_admin"),
            template_key="community_report_created",
            exclude_user_id=user_id,
        )
        db.commit()
        return {"message": "Báo cáo của bạn đã được ghi nhận. Cảm ơn bạn đã góp phần giữ cộng đồng an toàn."}

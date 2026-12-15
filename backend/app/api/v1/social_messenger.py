"""B5 — Social Messenger & Friends (tìm bạn, gửi/duyệt lời mời kết bạn, nhắn tin 1-1 mã hóa Fernet)."""

import json
from typing import Any, Dict, Literal, Optional

from fastapi import APIRouter, Depends, File, Form, Query, Response, UploadFile, status
from pydantic import BaseModel, Field
from sqlalchemy import and_, or_
from sqlalchemy.orm import Session, joinedload

from app.core.csrf import verify_web_csrf
from app.core.deps import get_current_user, get_db
from app.core.encryption import decrypt_field, encrypt_field
from app.core.exceptions import AppException, ErrorCode
from app.core.responses import ok
from app.models.community import CommunityPost
from app.models.professional import Professional
from app.models.social_vip import DirectMessage, FriendPrivacyOverride, FriendRequest, UserReport
from app.models.user import User, UserProfile
from app.services.chat_media_service import (
    MAX_CHAT_VIDEO_BYTES,
    WELLNESS_SHAREABLE_EXERCISES,
    read_chat_media,
    sanitize_chat_attachment,
    save_chat_media,
)
from app.services.community_service import _detect_image_magic
from app.services.wellness_library import list_library_dicts
from app.services.image_storage import get_image_storage
from app.services.notification_service import (
    create_notification_from_template,
    notify_users_with_roles,
)
from app.services.presence_service import (
    get_last_active_iso,
    get_thread_read_at,
    is_user_online,
    mark_thread_read,
)
from app.services.realtime_chat import realtime_chat_hub

router = APIRouter(prefix="/social", tags=["Social Messenger"])


def _user_display_name(u: Optional[User]) -> str:
    if not u:
        return "Người dùng"
    if u.identity_vault and u.identity_vault.full_name_encrypted:
        return decrypt_field(u.identity_vault.full_name_encrypted) or "Người dùng"
    return "Người dùng"


def _user_avatar(u: Optional[User]) -> Optional[str]:
    if not u or not u.profile:
        return None
    return u.profile.avatar_url


def _are_friends(db: Session, u1: str, u2: str) -> bool:
    return (
        db.query(FriendRequest)
        .filter(
            FriendRequest.status == "accepted",
            or_(
                and_(FriendRequest.sender_id == u1, FriendRequest.receiver_id == u2),
                and_(FriendRequest.sender_id == u2, FriendRequest.receiver_id == u1),
            ),
        )
        .first()
        is not None
    )


class FriendRequestCreate(BaseModel):
    receiver_id: str


class FriendRequestAction(BaseModel):
    action: Literal["accept", "decline"]


class DirectMessageCreate(BaseModel):
    content: str = Field("", max_length=1000)
    message_type: Literal["text", "share_post", "share_exercise", "share_expert"] = "text"
    attachment: Optional[Dict[str, Any]] = None


class ProfilePrivacyUpdateRequest(BaseModel):
    profile_visibility: Literal["public", "friends_only", "private"] = "public"
    show_bio: bool = True
    show_birth_date: bool = False
    show_gender: bool = True
    show_posts: bool = True
    show_role: bool = True


class FriendPrivacyOverrideRequest(BaseModel):
    can_view_profile: bool = True
    show_bio: bool = True
    show_birth_date: bool = False
    show_gender: bool = True
    show_posts: bool = True


DEFAULT_FIELD_PRIVACY: Dict[str, bool] = {
    "show_bio": True,
    "show_birth_date": False,
    "show_gender": True,
    "show_posts": True,
    "show_role": True,
}


def _parse_field_privacy(raw: Optional[str]) -> Dict[str, bool]:
    merged = dict(DEFAULT_FIELD_PRIVACY)
    if raw:
        try:
            parsed = json.loads(raw)
            if isinstance(parsed, dict):
                for k in DEFAULT_FIELD_PRIVACY:
                    if k in parsed:
                        merged[k] = bool(parsed[k])
        except Exception:
            pass
    return merged


def _serialize_direct_message(m: DirectMessage, viewer_id: str) -> dict:
    att = None
    if getattr(m, "attachment_json", None):
        try:
            att = json.loads(m.attachment_json)
        except Exception:
            att = None
    msg_type = getattr(m, "message_type", None) or "text"
    media_url = (
        f"/api/v1/social/messages/media/{m.id}"
        if msg_type in ("image", "video") and att and att.get("media_ref")
        else None
    )
    return {
        "id": m.id,
        "sender_id": m.sender_id,
        "receiver_id": m.receiver_id,
        "content": decrypt_field(m.content_encrypted) or "",
        "message_type": msg_type,
        "attachment": att,
        "media_url": media_url,
        "is_mine": m.sender_id == viewer_id,
        "created_at": m.created_at.isoformat() if m.created_at else None,
    }


def _user_bio(u: Optional[User]) -> str:
    if not u or not u.profile or not u.profile.bio:
        return ""
    return str(u.profile.bio).strip()[:160]


def _get_friend_ids(db: Session, user_id: str) -> set[str]:
    rows = (
        db.query(FriendRequest)
        .filter(
            FriendRequest.status == "accepted",
            or_(FriendRequest.sender_id == user_id, FriendRequest.receiver_id == user_id),
        )
        .all()
    )
    return {r.receiver_id if r.sender_id == user_id else r.sender_id for r in rows}


@router.get("/users/suggestions")
def get_friend_suggestions(
    limit: int = Query(12, ge=1, le=30),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Đề xuất kết bạn thông minh (dựa trên bạn chung, hoạt động cộng đồng và thành viên cùng nền tảng)."""
    users = (
        db.query(User)
        .options(joinedload(User.identity_vault), joinedload(User.profile))
        .filter(User.id != current_user.id, User.is_active.is_(True))
        .order_by(User.created_at.desc())
        .limit(200)
        .all()
    )
    all_reqs = (
        db.query(FriendRequest)
        .filter(
            or_(
                FriendRequest.sender_id == current_user.id,
                FriendRequest.receiver_id == current_user.id,
            )
        )
        .all()
    )
    rel_map: dict[str, str] = {}
    my_friends: set[str] = set()
    for r in all_reqs:
        other = r.receiver_id if r.sender_id == current_user.id else r.sender_id
        if r.status == "accepted":
            rel_map[other] = "friends"
            my_friends.add(other)
        elif r.status == "pending":
            rel_map[other] = "sent" if r.sender_id == current_user.id else "received"

    # Count public community posts per author
    post_rows = (
        db.query(CommunityPost.author_id)
        .filter(CommunityPost.is_hidden.is_(False), CommunityPost.is_anonymous.is_(False))
        .all()
    )
    posts_count_map: dict[str, int] = {}
    for (aid,) in post_rows:
        posts_count_map[aid] = posts_count_map.get(aid, 0) + 1

    # Mutual friends map
    mutual_map: dict[str, int] = {}
    if my_friends:
        accepted_edges = (
            db.query(FriendRequest)
            .filter(
                FriendRequest.status == "accepted",
                or_(
                    FriendRequest.sender_id.in_(my_friends),
                    FriendRequest.receiver_id.in_(my_friends),
                ),
            )
            .all()
        )
        for edge in accepted_edges:
            if edge.sender_id in my_friends and edge.receiver_id != current_user.id:
                mutual_map[edge.receiver_id] = mutual_map.get(edge.receiver_id, 0) + 1
            if edge.receiver_id in my_friends and edge.sender_id != current_user.id:
                mutual_map[edge.sender_id] = mutual_map.get(edge.sender_id, 0) + 1

    scored: list[tuple[int, dict]] = []
    for u in users:
        rel = rel_map.get(u.id, "none")
        if rel == "friends":
            continue
        prof = u.profile
        vis = (prof.profile_visibility if prof and prof.profile_visibility else "public")
        fields = _parse_field_privacy(prof.field_privacy_json if prof else None)
        can_see_public = vis == "public"

        mutual = mutual_map.get(u.id, 0)
        posts_cnt = posts_count_map.get(u.id, 0) if (can_see_public and fields.get("show_posts", True)) else 0
        bio = _user_bio(u) if (can_see_public and fields.get("show_bio", True)) else ""
        visible_role = u.role if (can_see_public and fields.get("show_role", True)) else None
        role_upper = str(visible_role or "USER").upper()

        if mutual > 0:
            reason = f"Có {mutual} bạn chung trên Mind Trace"
        elif role_upper == "PROFESSIONAL":
            reason = "Chuyên gia đồng hành đã xác minh"
        elif posts_cnt > 0:
            reason = f"Chia sẻ {posts_cnt} bài viết tại Cộng đồng"
        elif bio:
            reason = "Thành viên đang hoạt động trên Mind Trace"
        else:
            reason = "Gợi ý kết nối mới cùng hành trình"

        rank_score = mutual * 20 + posts_cnt * 5 + (10 if role_upper == "PROFESSIONAL" else 0) + (3 if bio else 0)
        scored.append(
            (
                rank_score,
                {
                    "id": u.id,
                    "display_name": _user_display_name(u),
                    "avatar_url": _user_avatar(u),
                    "role": visible_role,
                    "bio": bio,
                    "mutual_friends_count": mutual,
                    "community_posts_count": posts_cnt,
                    "suggestion_reason": reason,
                    "relation": rel,
                },
            )
        )

    scored.sort(key=lambda item: (-item[0], item[1]["display_name"].lower()))
    return ok([item for _, item in scored[:limit]])


@router.get("/users/search")
def search_social_users(
    q: str = Query("", max_length=80),
    limit: int = Query(20, ge=1, le=50),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Tìm người dùng khác theo tên hiển thị để kết bạn (không trả email)."""
    term = q.strip().lower()
    users = (
        db.query(User)
        .options(joinedload(User.identity_vault), joinedload(User.profile))
        .filter(User.id != current_user.id, User.is_active.is_(True))
        .order_by(User.created_at.desc())
        .limit(200)
        .all()
    )
    reqs = (
        db.query(FriendRequest)
        .filter(
            or_(
                FriendRequest.sender_id == current_user.id,
                FriendRequest.receiver_id == current_user.id,
            )
        )
        .all()
    )
    rel_map: dict[str, str] = {}
    for r in reqs:
        other = r.receiver_id if r.sender_id == current_user.id else r.sender_id
        if r.status == "accepted":
            rel_map[other] = "friends"
        elif r.status == "pending":
            rel_map[other] = "sent" if r.sender_id == current_user.id else "received"

    out = []
    for u in users:
        rel = rel_map.get(u.id, "none")
        is_friend = rel == "friends"
        prof = u.profile
        vis = (prof.profile_visibility if prof and prof.profile_visibility else "public")
        fields = _parse_field_privacy(prof.field_privacy_json if prof else None)
        can_view = vis == "public" or (vis == "friends_only" and is_friend)

        name = _user_display_name(u)
        visible_bio = _user_bio(u) if (can_view and fields.get("show_bio", True)) else ""
        visible_role = u.role if (can_view and fields.get("show_role", True)) else None
        if term and term not in name.lower() and term not in visible_bio.lower():
            continue
        out.append(
            {
                "id": u.id,
                "display_name": name,
                "avatar_url": _user_avatar(u),
                "role": visible_role,
                "bio": visible_bio,
                "relation": rel,
            }
        )
        if len(out) >= limit:
            break
    return ok(out)


@router.post("/friends/request", status_code=status.HTTP_201_CREATED)
def send_friend_request(
    payload: FriendRequestCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    if payload.receiver_id == current_user.id:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Không thể tự gửi lời mời kết bạn cho chính mình.",
        )
    target = db.query(User).filter(User.id == payload.receiver_id, User.is_active.is_(True)).first()
    if not target:
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy người dùng.",
        )

    existing = (
        db.query(FriendRequest)
        .filter(
            or_(
                and_(FriendRequest.sender_id == current_user.id, FriendRequest.receiver_id == target.id),
                and_(FriendRequest.sender_id == target.id, FriendRequest.receiver_id == current_user.id),
            )
        )
        .first()
    )
    if existing:
        if existing.status == "accepted":
            raise AppException(status_code=409, code=ErrorCode.IDEMPOTENCY_CONFLICT, message="Hai bạn đã là bạn bè.")
        if existing.status == "pending":
            return ok({"id": existing.id, "status": existing.status})
        existing.sender_id = current_user.id
        existing.receiver_id = target.id
        existing.status = "pending"
        create_notification_from_template(db, user_id=target.id, template_key="friend_request_received")
        db.commit()
        db.refresh(existing)
        realtime_chat_hub.publish_to_users(
            [current_user.id, target.id],
            "social_friend_update",
            {
                "request_id": existing.id,
                "status": existing.status,
                "sender_id": current_user.id,
                "receiver_id": target.id,
            },
        )
        return ok({"id": existing.id, "status": existing.status})

    req = FriendRequest(sender_id=current_user.id, receiver_id=target.id, status="pending")
    db.add(req)
    create_notification_from_template(db, user_id=target.id, template_key="friend_request_received")
    db.commit()
    db.refresh(req)
    realtime_chat_hub.publish_to_users(
        [current_user.id, target.id],
        "social_friend_update",
        {"request_id": req.id, "status": req.status, "sender_id": current_user.id, "receiver_id": target.id},
    )
    return ok({"id": req.id, "status": req.status})


@router.get("/friends/requests")
def list_friend_requests(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = (
        db.query(FriendRequest)
        .filter(
            FriendRequest.status == "pending",
            or_(
                FriendRequest.receiver_id == current_user.id,
                FriendRequest.sender_id == current_user.id,
            ),
        )
        .order_by(FriendRequest.created_at.desc())
        .all()
    )
    user_ids = {r.sender_id for r in rows} | {r.receiver_id for r in rows}
    users_by_id = {}
    if user_ids:
        for u in (
            db.query(User)
            .options(joinedload(User.identity_vault), joinedload(User.profile))
            .filter(User.id.in_(user_ids))
            .all()
        ):
            users_by_id[u.id] = u

    incoming = []
    outgoing = []
    for r in rows:
        if r.receiver_id == current_user.id:
            peer = users_by_id.get(r.sender_id)
            incoming.append(
                {
                    "id": r.id,
                    "user_id": r.sender_id,
                    "display_name": _user_display_name(peer),
                    "avatar_url": _user_avatar(peer),
                    "created_at": r.created_at.isoformat() if r.created_at else None,
                }
            )
        else:
            peer = users_by_id.get(r.receiver_id)
            outgoing.append(
                {
                    "id": r.id,
                    "user_id": r.receiver_id,
                    "display_name": _user_display_name(peer),
                    "avatar_url": _user_avatar(peer),
                    "created_at": r.created_at.isoformat() if r.created_at else None,
                }
            )
    return ok({"incoming": incoming, "outgoing": outgoing})


@router.patch("/friends/requests/{request_id}")
def respond_friend_request(
    request_id: str,
    payload: FriendRequestAction,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    req = (
        db.query(FriendRequest)
        .filter(FriendRequest.id == request_id, FriendRequest.receiver_id == current_user.id)
        .first()
    )
    if not req:
        raise AppException(status_code=404, code=ErrorCode.RESOURCE_NOT_FOUND, message="Không tìm thấy lời mời kết bạn.")
    if req.status != "pending":
        raise AppException(
            status_code=409,
            code=ErrorCode.IDEMPOTENCY_CONFLICT,
            message="Lời mời kết bạn này đã được xử lý trước đó.",
        )
    req.status = "accepted" if payload.action == "accept" else "declined"
    if req.status == "accepted":
        create_notification_from_template(db, user_id=req.sender_id, template_key="friend_request_accepted")
    db.commit()
    db.refresh(req)
    realtime_chat_hub.publish_to_users(
        [req.sender_id, req.receiver_id],
        "social_friend_update",
        {"request_id": req.id, "status": req.status, "sender_id": req.sender_id, "receiver_id": req.receiver_id},
    )
    return ok({"id": req.id, "status": req.status})


@router.get("/friends")
def list_my_friends(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = (
        db.query(FriendRequest)
        .filter(
            FriendRequest.status == "accepted",
            or_(
                FriendRequest.sender_id == current_user.id,
                FriendRequest.receiver_id == current_user.id,
            ),
        )
        .all()
    )
    friend_ids = [
        r.receiver_id if r.sender_id == current_user.id else r.sender_id
        for r in rows
    ]
    if not friend_ids:
        return ok([])

    users = (
        db.query(User)
        .options(joinedload(User.identity_vault), joinedload(User.profile))
        .filter(User.id.in_(friend_ids))
        .all()
    )
    from datetime import timezone as _tz

    def _as_utc(dt):
        if dt is None:
            return None
        return dt.replace(tzinfo=_tz.utc) if dt.tzinfo is None else dt.astimezone(_tz.utc)

    out = []
    for u in users:
        msgs = (
            db.query(DirectMessage)
            .filter(
                or_(
                    and_(DirectMessage.sender_id == current_user.id, DirectMessage.receiver_id == u.id),
                    and_(DirectMessage.sender_id == u.id, DirectMessage.receiver_id == current_user.id),
                )
            )
            .order_by(DirectMessage.created_at.desc())
            .limit(30)
            .all()
        )
        last_msg = msgs[0] if msgs else None
        read_at = get_thread_read_at(current_user.id, u.id)

        unread_count = 0
        for m in msgs:
            if m.sender_id == current_user.id:
                # Reached our own reply — earlier incoming messages were already seen
                break
            m_dt = _as_utc(m.created_at)
            if read_at is not None and m_dt is not None and m_dt <= read_at:
                break
            unread_count += 1

        last_dt = _as_utc(last_msg.created_at) if last_msg and last_msg.created_at else None
        online = is_user_online(u.id)
        display_name = _user_display_name(u)
        out.append(
            {
                "_sort_ts": last_dt.timestamp() if last_dt else 0.0,
                "user_id": u.id,
                "display_name": display_name,
                "avatar_url": _user_avatar(u),
                "is_online": online,
                "last_active_at": get_last_active_iso(u.id),
                "last_message": decrypt_field(last_msg.content_encrypted) if last_msg else None,
                "last_message_at": last_dt.isoformat() if last_dt else None,
                "last_message_is_mine": bool(last_msg and last_msg.sender_id == current_user.id),
                "last_message_type": (getattr(last_msg, "message_type", None) or "text") if last_msg else None,
                "unread_count": unread_count,
            }
        )

    # Messenger-style ordering: newest conversation ALWAYS pushed to the top!
    out.sort(key=lambda item: (-item["_sort_ts"], not item["is_online"], item["display_name"].lower()))
    for item in out:
        item.pop("_sort_ts", None)
    return ok(out)


@router.delete("/friends/{friend_user_id}")
def unfriend_user(
    friend_user_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    row = (
        db.query(FriendRequest)
        .filter(
            FriendRequest.status == "accepted",
            or_(
                and_(FriendRequest.sender_id == current_user.id, FriendRequest.receiver_id == friend_user_id),
                and_(FriendRequest.sender_id == friend_user_id, FriendRequest.receiver_id == current_user.id),
            ),
        )
        .first()
    )
    if not row:
        raise AppException(status_code=404, code=ErrorCode.RESOURCE_NOT_FOUND, message="Không tìm thấy quan hệ bạn bè.")
    db.delete(row)
    db.commit()
    return ok({"removed": True})


@router.get("/messages/{friend_user_id}")
def list_direct_messages(
    friend_user_id: str,
    limit: int = Query(50, ge=1, le=100),
    before_id: Optional[str] = Query(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not _are_friends(db, current_user.id, friend_user_id):
        raise AppException(status_code=403, code=ErrorCode.AUTH_FORBIDDEN, message="Chỉ có thể nhắn tin sau khi kết bạn.")
    q = db.query(DirectMessage).filter(
        or_(
            and_(DirectMessage.sender_id == current_user.id, DirectMessage.receiver_id == friend_user_id),
            and_(DirectMessage.sender_id == friend_user_id, DirectMessage.receiver_id == current_user.id),
        )
    )
    if before_id:
        anchor = db.query(DirectMessage).filter(DirectMessage.id == before_id).first()
        if anchor and anchor.created_at is not None:
            q = q.filter(DirectMessage.created_at < anchor.created_at)
    # Fetch newest `limit` messages then reverse to chronological ASC so new messages are NEVER hidden >50
    rows = list(
        reversed(
            q.order_by(DirectMessage.created_at.desc(), DirectMessage.id.desc())
            .limit(limit)
            .all()
        )
    )
    mark_thread_read(current_user.id, friend_user_id)
    return ok([_serialize_direct_message(m, current_user.id) for m in rows])


@router.post("/messages/{friend_user_id}", status_code=status.HTTP_201_CREATED)
def send_direct_message(
    friend_user_id: str,
    payload: DirectMessageCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    if not _are_friends(db, current_user.id, friend_user_id):
        raise AppException(status_code=403, code=ErrorCode.AUTH_FORBIDDEN, message="Chỉ có thể nhắn tin sau khi kết bạn.")
    msg_type = payload.message_type or "text"
    text = (payload.content or "").strip()
    attachment_data = payload.attachment

    if msg_type == "text":
        attachment_data = None
        if not text:
            raise AppException(status_code=422, code=ErrorCode.VALIDATION_ERROR, message="Nội dung tin nhắn không được trống.")
    elif msg_type in ("share_post", "share_exercise", "share_expert"):
        attachment_data = sanitize_chat_attachment(msg_type, attachment_data)
        if not text:
            if msg_type == "share_post":
                fallback_label = "Bài viết cộng đồng"
                label = (attachment_data or {}).get("title") or fallback_label
            elif msg_type == "share_expert":
                fallback_label = "Chuyên gia tham vấn"
                label = (attachment_data or {}).get("full_name") or (attachment_data or {}).get("title") or fallback_label
            else:
                fallback_label = "Bài tập chăm sóc tinh thần"
                label = (attachment_data or {}).get("title") or fallback_label
            text = f"Đã chia sẻ: {label}"
    else:
        raise AppException(status_code=422, code=ErrorCode.VALIDATION_ERROR, message="Loại tin nhắn không hợp lệ.")

    msg = DirectMessage(
        sender_id=current_user.id,
        receiver_id=friend_user_id,
        content_encrypted=encrypt_field(text),
        message_type=msg_type,
        attachment_json=json.dumps(attachment_data, ensure_ascii=False) if attachment_data else None,
    )
    db.add(msg)
    create_notification_from_template(db, user_id=friend_user_id, template_key="social_message_received")
    db.commit()
    db.refresh(msg)
    mark_thread_read(current_user.id, friend_user_id)
    serialized = _serialize_direct_message(msg, current_user.id)
    event_data = {
        **serialized,
        "sender_display_name": _user_display_name(current_user),
    }
    event_data.pop("is_mine", None)
    realtime_chat_hub.publish_to_users(
        [msg.sender_id, msg.receiver_id],
        "social_message",
        event_data,
    )
    return ok(serialized)


@router.post("/messages/{friend_user_id}/media", status_code=status.HTTP_201_CREATED)
async def send_direct_message_media(
    friend_user_id: str,
    file: UploadFile = File(...),
    caption: str = Form(""),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Gửi ảnh (≤5MB) hoặc video (≤20MB) trong đoạn chat bạn bè và đồng bộ realtime SSE."""
    if not _are_friends(db, current_user.id, friend_user_id):
        raise AppException(status_code=403, code=ErrorCode.AUTH_FORBIDDEN, message="Chỉ có thể gửi tệp sau khi kết bạn.")
    raw = await file.read(MAX_CHAT_VIDEO_BYTES + 1)
    media_ref, kind, mime = save_chat_media(raw)
    caption_clean = (caption or "").strip()[:500]
    fallback_text = caption_clean or ("Đã gửi một hình ảnh" if kind == "image" else "Đã gửi một video")
    att = {
        "media_ref": media_ref,
        "media_type": mime,
        "filename": (file.filename or "")[:120],
        "size_bytes": len(raw),
    }
    msg = DirectMessage(
        sender_id=current_user.id,
        receiver_id=friend_user_id,
        content_encrypted=encrypt_field(fallback_text),
        message_type=kind,
        attachment_json=json.dumps(att, ensure_ascii=False),
    )
    db.add(msg)
    create_notification_from_template(db, user_id=friend_user_id, template_key="social_message_received")
    db.commit()
    db.refresh(msg)
    mark_thread_read(current_user.id, friend_user_id)

    serialized = _serialize_direct_message(msg, current_user.id)
    event_data = {**serialized, "sender_display_name": _user_display_name(current_user)}
    event_data.pop("is_mine", None)
    realtime_chat_hub.publish_to_users([msg.sender_id, msg.receiver_id], "social_message", event_data)
    return ok(serialized)


@router.get("/messages/media/{message_id}")
def get_direct_message_media(
    message_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Tải ảnh/video của tin nhắn bạn bè (chỉ 2 bên tham gia mới xem được)."""
    msg = db.query(DirectMessage).filter(DirectMessage.id == message_id).first()
    if not msg or current_user.id not in (msg.sender_id, msg.receiver_id):
        raise AppException(status_code=404, code=ErrorCode.RESOURCE_NOT_FOUND, message="Không tìm thấy tệp phương tiện.")
    if msg.message_type not in ("image", "video"):
        raise AppException(status_code=404, code=ErrorCode.RESOURCE_NOT_FOUND, message="Tin nhắn này không phải tệp phương tiện.")
    att = json.loads(msg.attachment_json) if msg.attachment_json else {}
    media_ref = att.get("media_ref")
    if not media_ref:
        raise AppException(status_code=404, code=ErrorCode.RESOURCE_NOT_FOUND, message="Tin nhắn không có tệp đính kèm.")
    content, mime = read_chat_media(media_ref)
    return Response(content=content, media_type=mime)


@router.get("/shareable-items")
def list_shareable_chat_items(
    q: str = Query("", max_length=80),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Danh sách Bài tập tinh thần, Bài viết Cộng đồng/Kiến thức và Chuyên gia để chia sẻ nhanh vào đoạn chat."""
    term = q.strip().lower()
    raw_library = list_library_dicts(db) or WELLNESS_SHAREABLE_EXERCISES
    exercises = []
    for ex in raw_library:
        ex_id = str(ex.get("id") or "").strip()
        title = str(ex.get("title") or "Bài tập tinh thần").strip()
        category = str(ex.get("category") or "Thực hành").strip()
        short_desc = str(ex.get("short_description") or ex.get("description") or "").strip()
        if term and term not in title.lower() and term not in category.lower() and term not in short_desc.lower():
            continue
        exercises.append(
            {
                "id": ex_id,
                "exercise_id": ex_id,
                "title": title,
                "category": category,
                "duration_minutes": int(ex.get("duration_minutes") or 5),
                "short_description": short_desc[:160],
                "url": f"/wellness-plan?exercise={ex_id}&tab=library" if ex_id else "/wellness-plan?tab=library",
            }
        )
        if len(exercises) >= 24:
            break

    post_rows = (
        db.query(CommunityPost)
        .filter(
            CommunityPost.is_hidden.is_(False),
            CommunityPost.is_flagged.is_(False),
            CommunityPost.approval_status == "approved",
        )
        .order_by(CommunityPost.created_at.desc())
        .limit(30)
        .all()
    )
    posts = []
    for p in post_rows:
        title = p.title or "Bài chia sẻ cộng đồng"
        if term and term not in title.lower() and term not in (p.content or "").lower():
            continue
        posts.append(
            {
                "post_id": p.id,
                "title": title,
                "topic_code": p.topic_code or "talk",
                "excerpt": (p.content or "")[:140],
                "url": f"/community/{p.id}",
            }
        )
        if len(posts) >= 12:
            break

    pro_rows = (
        db.query(Professional)
        .options(joinedload(Professional.user).joinedload(User.identity_vault), joinedload(Professional.user).joinedload(User.profile))
        .filter(Professional.is_verified.is_(True))
        .order_by(Professional.rating.desc(), Professional.reviews_count.desc())
        .limit(30)
        .all()
    )
    experts = []
    for pro in pro_rows:
        full_name = _user_display_name(pro.user)
        if full_name == "Người dùng":
            full_name = pro.title or "Chuyên gia Mind Trace"
        pro_title = (pro.title or "Chuyên gia tham vấn").strip()
        specialty = (pro.specialization_text or "").strip()
        if not specialty and pro.specializations_json:
            try:
                specs = json.loads(pro.specializations_json)
                if isinstance(specs, list) and specs:
                    specialty = ", ".join(str(s) for s in specs[:3])
            except Exception:
                specialty = ""
        if term and term not in full_name.lower() and term not in pro_title.lower() and term not in specialty.lower():
            continue
        avatar_url = pro.user.profile.avatar_url if (pro.user and pro.user.profile) else None
        experts.append(
            {
                "expert_id": pro.id,
                "full_name": full_name,
                "title": pro_title,
                "specialty": specialty or "Tham vấn tâm lý",
                "hourly_rate": pro.hourly_rate or "Liên hệ",
                "avatar_url": avatar_url,
                "url": f"/experts/{pro.id}",
            }
        )
        if len(experts) >= 12:
            break

    return ok({"exercises": exercises, "posts": posts, "experts": experts})


@router.get("/privacy/profile")
def get_my_profile_privacy(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Lấy cài đặt quyền riêng tư trang cá nhân của tôi."""
    prof = db.query(UserProfile).filter(UserProfile.user_id == current_user.id).first()
    visibility = (prof.profile_visibility if prof and prof.profile_visibility else "public")
    fields = _parse_field_privacy(prof.field_privacy_json if prof else None)
    return ok({"profile_visibility": visibility, "fields": fields})


@router.put("/privacy/profile")
def update_my_profile_privacy(
    payload: ProfilePrivacyUpdateRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Cập nhật mức độ công khai và quyền ẩn/hiện từng mục thông tin trên trang cá nhân."""
    prof = db.query(UserProfile).filter(UserProfile.user_id == current_user.id).first()
    if not prof:
        prof = UserProfile(user_id=current_user.id)
        db.add(prof)
    prof.profile_visibility = payload.profile_visibility
    fields = {
        "show_bio": payload.show_bio,
        "show_birth_date": payload.show_birth_date,
        "show_gender": payload.show_gender,
        "show_posts": payload.show_posts,
        "show_role": payload.show_role,
    }
    prof.field_privacy_json = json.dumps(fields)
    db.commit()
    return ok({"profile_visibility": prof.profile_visibility, "fields": fields})


@router.get("/privacy/friends")
def list_friend_privacy_settings(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Lấy danh sách bạn bè kèm quyền xem trang cá nhân riêng cho từng người bạn."""
    friend_ids = list(_get_friend_ids(db, current_user.id))
    if not friend_ids:
        return ok([])
    prof = db.query(UserProfile).filter(UserProfile.user_id == current_user.id).first()
    defaults = _parse_field_privacy(prof.field_privacy_json if prof else None)
    overrides = {
        ov.friend_user_id: ov
        for ov in db.query(FriendPrivacyOverride)
        .filter(
            FriendPrivacyOverride.owner_user_id == current_user.id,
            FriendPrivacyOverride.friend_user_id.in_(friend_ids),
        )
        .all()
    }
    users = (
        db.query(User)
        .options(joinedload(User.identity_vault), joinedload(User.profile))
        .filter(User.id.in_(friend_ids))
        .all()
    )
    out = []
    for u in users:
        ov = overrides.get(u.id)
        out.append(
            {
                "friend_user_id": u.id,
                "display_name": _user_display_name(u),
                "avatar_url": _user_avatar(u),
                "has_custom_override": ov is not None,
                "can_view_profile": bool(ov.can_view_profile) if ov else True,
                "show_bio": bool(ov.show_bio) if ov else defaults["show_bio"],
                "show_birth_date": bool(ov.show_birth_date) if ov else defaults["show_birth_date"],
                "show_gender": bool(ov.show_gender) if ov else defaults["show_gender"],
                "show_posts": bool(ov.show_posts) if ov else defaults["show_posts"],
            }
        )
    return ok(out)


@router.put("/privacy/friends/{friend_user_id}")
def upsert_friend_privacy_override(
    friend_user_id: str,
    payload: FriendPrivacyOverrideRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Tùy chỉnh quyền xem trang cá nhân riêng cho một người bạn cụ thể."""
    if not _are_friends(db, current_user.id, friend_user_id):
        raise AppException(status_code=403, code=ErrorCode.AUTH_FORBIDDEN, message="Chỉ có thể thiết lập quyền riêng cho bạn bè.")
    ov = (
        db.query(FriendPrivacyOverride)
        .filter(
            FriendPrivacyOverride.owner_user_id == current_user.id,
            FriendPrivacyOverride.friend_user_id == friend_user_id,
        )
        .first()
    )
    if not ov:
        ov = FriendPrivacyOverride(owner_user_id=current_user.id, friend_user_id=friend_user_id)
        db.add(ov)
    ov.can_view_profile = payload.can_view_profile
    ov.show_bio = payload.show_bio
    ov.show_birth_date = payload.show_birth_date
    ov.show_gender = payload.show_gender
    ov.show_posts = payload.show_posts
    db.commit()
    return ok(
        {
            "friend_user_id": friend_user_id,
            "has_custom_override": True,
            "can_view_profile": bool(ov.can_view_profile),
            "show_bio": bool(ov.show_bio),
            "show_birth_date": bool(ov.show_birth_date),
            "show_gender": bool(ov.show_gender),
            "show_posts": bool(ov.show_posts),
        }
    )


@router.get("/users/{target_user_id}/profile")
def get_public_user_profile(
    target_user_id: str,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Trang cá nhân của một thành viên (tôn trọng quyền riêng tư tổng & tùy chỉnh riêng cho từng bạn bè)."""
    target = (
        db.query(User)
        .options(
            joinedload(User.identity_vault),
            joinedload(User.profile),
            joinedload(User.professional_profile),
        )
        .filter(User.id == target_user_id, User.is_active.is_(True))
        .first()
    )
    if not target:
        raise AppException(status_code=404, code=ErrorCode.RESOURCE_NOT_FOUND, message="Không tìm thấy trang cá nhân.")

    is_self = target.id == current_user.id
    relation = "self"
    if not is_self:
        req = (
            db.query(FriendRequest)
            .filter(
                or_(
                    and_(FriendRequest.sender_id == current_user.id, FriendRequest.receiver_id == target.id),
                    and_(FriendRequest.sender_id == target.id, FriendRequest.receiver_id == current_user.id),
                )
            )
            .first()
        )
        if req and req.status == "accepted":
            relation = "friends"
        elif req and req.status == "pending":
            relation = "sent" if req.sender_id == current_user.id else "received"
        else:
            relation = "none"

    prof = target.profile
    visibility = (prof.profile_visibility if prof and prof.profile_visibility else "public")
    defaults = _parse_field_privacy(prof.field_privacy_json if prof else None)

    override = None
    if relation == "friends":
        override = (
            db.query(FriendPrivacyOverride)
            .filter(
                FriendPrivacyOverride.owner_user_id == target.id,
                FriendPrivacyOverride.friend_user_id == current_user.id,
            )
            .first()
        )

    display_name = _user_display_name(target)
    avatar_url = _user_avatar(target)

    # Kiểm tra quyền xem toàn trang cá nhân
    if not is_self:
        if visibility == "private":
            return ok(
                {
                    "id": target.id,
                    "display_name": display_name,
                    "avatar_url": avatar_url,
                    "relation": relation,
                    "is_self": False,
                    "is_profile_hidden": True,
                    "hidden_reason": "Thành viên này đang đặt trang cá nhân ở chế độ riêng tư.",
                    "posts": [],
                }
            )
        if visibility == "friends_only" and relation != "friends":
            return ok(
                {
                    "id": target.id,
                    "display_name": display_name,
                    "avatar_url": avatar_url,
                    "relation": relation,
                    "is_self": False,
                    "is_profile_hidden": True,
                    "hidden_reason": "Trang cá nhân này chỉ hiển thị với bạn bè. Hãy gửi lời mời kết bạn để xem thêm.",
                    "posts": [],
                }
            )
        if override is not None and not override.can_view_profile:
            return ok(
                {
                    "id": target.id,
                    "display_name": display_name,
                    "avatar_url": avatar_url,
                    "relation": relation,
                    "is_self": False,
                    "is_profile_hidden": True,
                    "hidden_reason": "Thành viên này đã giới hạn quyền xem trang cá nhân đối với tài khoản của bạn.",
                    "posts": [],
                }
            )

    can_bio = True if is_self else (bool(override.show_bio) if override else defaults["show_bio"])
    can_birth = True if is_self else (bool(override.show_birth_date) if override else defaults["show_birth_date"])
    can_gender = True if is_self else (bool(override.show_gender) if override else defaults["show_gender"])
    can_posts = True if is_self else (bool(override.show_posts) if override else defaults["show_posts"])
    can_role = True if is_self else defaults["show_role"]

    birth_date_val = None
    if can_birth and target.identity_vault and target.identity_vault.date_of_birth_encrypted:
        birth_date_val = decrypt_field(target.identity_vault.date_of_birth_encrypted)

    posts_out = []
    if can_posts:
        post_rows = (
            db.query(CommunityPost)
            .filter(
                CommunityPost.author_id == target.id,
                CommunityPost.is_anonymous.is_(False),
                CommunityPost.is_hidden.is_(False),
                CommunityPost.is_flagged.is_(False),
                CommunityPost.approval_status == "approved",
            )
            .order_by(CommunityPost.created_at.desc())
            .limit(20)
            .all()
        )
        for p in post_rows:
            posts_out.append(
                {
                    "id": p.id,
                    "title": p.title or "",
                    "content": p.content,
                    "topic_code": p.topic_code,
                    "likes_count": int(p.likes_count or 0),
                    "comments_count": int(p.comments_count or 0),
                    "created_at": p.created_at.isoformat() if p.created_at else None,
                }
            )

    pro_id = (
        target.professional_profile.id
        if target.professional_profile and target.professional_profile.is_verified
        else None
    )
    pro_title = (
        target.professional_profile.title
        if target.professional_profile and target.professional_profile.is_verified
        else None
    )

    return ok(
        {
            "id": target.id,
            "display_name": display_name,
            "avatar_url": avatar_url,
            "relation": relation,
            "is_self": is_self,
            "is_profile_hidden": False,
            "profile_visibility": visibility if is_self else None,
            "role": target.role if can_role else None,
            "professional_id": pro_id if can_role else None,
            "professional_title": pro_title if can_role else None,
            "bio": (prof.bio if prof and can_bio else None),
            "gender": (prof.gender if prof and can_gender else None),
            "birth_date": birth_date_val,
            "joined_at": target.created_at.isoformat() if target.created_at else None,
            "posts_visible": can_posts,
            "posts": posts_out,
            "visible_fields": {
                "bio": can_bio,
                "birth_date": can_birth,
                "gender": can_gender,
                "posts": can_posts,
                "role": can_role,
            },
        }
    )


@router.post("/users/{target_user_id}/report", status_code=status.HTTP_201_CREATED)
async def report_social_user(
    target_user_id: str,
    reason: str = Form(..., min_length=2, max_length=120),
    details: str = Form(""),
    grant_chat_access: bool = Form(False),
    evidence_image: Optional[UploadFile] = File(None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    """Báo cáo người dùng kiểu Messenger kèm ảnh minh chứng và/hoặc cấp quyền Admin xem đoạn chat."""
    if target_user_id == current_user.id:
        raise AppException(status_code=422, code=ErrorCode.VALIDATION_ERROR, message="Không thể tự báo cáo chính mình.")
    target = db.query(User).filter(User.id == target_user_id).first()
    if not target:
        raise AppException(status_code=404, code=ErrorCode.RESOURCE_NOT_FOUND, message="Không tìm thấy người dùng cần báo cáo.")

    evidence_ref: Optional[str] = None
    if evidence_image is not None and evidence_image.filename:
        raw = await evidence_image.read(5 * 1024 * 1024 + 1)
        if len(raw) > 5 * 1024 * 1024:
            raise AppException(status_code=413, code=ErrorCode.VALIDATION_ERROR, message="Ảnh minh chứng tối đa 5 MB.")
        detected = _detect_image_magic(raw)
        if detected is None:
            raise AppException(status_code=415, code=ErrorCode.VALIDATION_ERROR, message="Ảnh minh chứng chỉ chấp nhận PNG, JPG hoặc WEBP.")
        ext, _ = detected
        storage = get_image_storage()
        evidence_ref = storage.save(raw, ext)

    if not evidence_ref and not grant_chat_access:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Vui lòng đính kèm ảnh minh chứng hoặc cấp quyền cho Quản trị viên xem đoạn chat để xử lý báo cáo.",
        )

    report = UserReport(
        reporter_id=current_user.id,
        reported_user_id=target_user_id,
        reason=reason.strip(),
        details=details.strip()[:1000] or None,
        evidence_image_ref=evidence_ref,
        grant_chat_access=bool(grant_chat_access),
        status="pending",
    )
    db.add(report)

    notify_users_with_roles(
        db,
        roles=("moderator", "ops_admin"),
        template_key="user_report_created",
        exclude_user_id=current_user.id,
    )

    db.commit()
    db.refresh(report)
    return ok(
        {
            "id": report.id,
            "reported_user_id": report.reported_user_id,
            "reason": report.reason,
            "has_evidence_image": bool(report.evidence_image_ref),
            "grant_chat_access": bool(report.grant_chat_access),
            "status": report.status,
            "created_at": report.created_at.isoformat() if report.created_at else None,
        }
    )

"""B5 — Social Messenger & Friends (tìm bạn, gửi/duyệt lời mời kết bạn, nhắn tin 1-1 mã hóa Fernet)."""

from typing import Literal, Optional

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import and_, or_
from sqlalchemy.orm import Session, joinedload

from app.core.csrf import verify_web_csrf
from app.core.deps import get_current_user, get_db
from app.core.encryption import decrypt_field, encrypt_field
from app.core.exceptions import AppException, ErrorCode
from app.core.responses import ok
from app.models.community import CommunityPost
from app.models.social_vip import DirectMessage, FriendRequest
from app.models.user import User
from app.services.notification_service import create_notification_from_template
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
    content: str = Field(..., min_length=1, max_length=1000)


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
        mutual = mutual_map.get(u.id, 0)
        posts_cnt = posts_count_map.get(u.id, 0)
        bio = _user_bio(u)
        role_upper = str(u.role or "USER").upper()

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
                    "role": u.role,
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
        name = _user_display_name(u)
        bio = _user_bio(u)
        if term and term not in name.lower() and term not in bio.lower():
            continue
        out.append(
            {
                "id": u.id,
                "display_name": name,
                "avatar_url": _user_avatar(u),
                "role": u.role,
                "bio": bio,
                "relation": rel_map.get(u.id, "none"),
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
        db.commit()
        db.refresh(existing)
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
    out = []
    for u in users:
        last_msg = (
            db.query(DirectMessage)
            .filter(
                or_(
                    and_(DirectMessage.sender_id == current_user.id, DirectMessage.receiver_id == u.id),
                    and_(DirectMessage.sender_id == u.id, DirectMessage.receiver_id == current_user.id),
                )
            )
            .order_by(DirectMessage.created_at.desc())
            .first()
        )
        out.append(
            {
                "user_id": u.id,
                "display_name": _user_display_name(u),
                "avatar_url": _user_avatar(u),
                "last_message": decrypt_field(last_msg.content_encrypted) if last_msg else None,
                "last_message_at": last_msg.created_at.isoformat() if last_msg and last_msg.created_at else None,
            }
        )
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
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if not _are_friends(db, current_user.id, friend_user_id):
        raise AppException(status_code=403, code=ErrorCode.AUTH_FORBIDDEN, message="Chỉ có thể nhắn tin sau khi kết bạn.")
    rows = (
        db.query(DirectMessage)
        .filter(
            or_(
                and_(DirectMessage.sender_id == current_user.id, DirectMessage.receiver_id == friend_user_id),
                and_(DirectMessage.sender_id == friend_user_id, DirectMessage.receiver_id == current_user.id),
            )
        )
        .order_by(DirectMessage.created_at.asc())
        .limit(limit)
        .all()
    )
    return ok(
        [
            {
                "id": m.id,
                "sender_id": m.sender_id,
                "receiver_id": m.receiver_id,
                "content": decrypt_field(m.content_encrypted) or "",
                "is_mine": m.sender_id == current_user.id,
                "created_at": m.created_at.isoformat() if m.created_at else None,
            }
            for m in rows
        ]
    )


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
    text = payload.content.strip()
    if not text:
        raise AppException(status_code=422, code=ErrorCode.VALIDATION_ERROR, message="Nội dung tin nhắn không được trống.")
    msg = DirectMessage(
        sender_id=current_user.id,
        receiver_id=friend_user_id,
        content_encrypted=encrypt_field(text),
    )
    db.add(msg)
    create_notification_from_template(db, user_id=friend_user_id, template_key="social_message_received")
    db.commit()
    db.refresh(msg)
    event_data = {
        "id": msg.id,
        "sender_id": msg.sender_id,
        "receiver_id": msg.receiver_id,
        "sender_display_name": _user_display_name(current_user),
        "content": text,
        "created_at": msg.created_at.isoformat() if msg.created_at else None,
    }
    realtime_chat_hub.publish_to_users(
        [msg.sender_id, msg.receiver_id],
        "social_message",
        event_data,
    )
    return ok(
        {
            **event_data,
            "is_mine": True,
        }
    )

"""Service quản lý phiên trò chuyện (`chat_sessions`: open/closed, không tự xóa)."""

import inspect
import json
import logging
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.core.encryption import decrypt_field, encrypt_field
from app.core.exceptions import AppException, ErrorCode
from app.core.redaction import redact, scan
from app.models.base import generate_uuid, utc_now
from app.models.companion import ChatSession, Conversation, Message, SessionInsight, UserMemory
from app.models.user import IdentityVault
from app.repositories.ai_audit_repository import AIAuditRepository
from app.services import ai_provider
from app.services.context_builder import build_context
from app.services.crisis_detector import CrisisDetector
from app.services.crisis_service import CrisisService
from app.services.mood_service import compute_daily_mood, to_utc_date
from app.services.privacy_gateway import (
    CRISIS_FIXED_REPLY_VI,
    NO_CONSENT_FIXED_REPLY_VI,
    RESIDUAL_PII_SAFE_REPLY_VI,
    PrivacyGateway,
    _has_ai_sharing_consent,
)
from app.services.session_analysis_service import analyze_session

logger = logging.getLogger(__name__)

VALID_MODES: frozenset[str] = frozenset({"counsel", "vent", "screening"})

WELLNESS_SHARE_MARKER = "\n\n__WELLNESS_SHARE__:"
COMPANION_META_MARKER = "\n\n__COMPANION_META__:"

_ROADMAP_PROMPT_EDIT_KEYWORDS: tuple[str, ...] = (
    "sửa lộ trình",
    "sua lo trinh",
    "chỉnh lộ trình",
    "chinh lo trinh",
    "đổi lộ trình",
    "doi lo trinh",
    "đổi bài buổi",
    "doi bai buoi",
    "đổi bài tập buổi",
    "doi bai tap buoi",
    "thêm bài buổi",
    "them bai buoi",
    "bớt bài buổi",
    "bot bai buoi",
    "giảm bài buổi",
    "giam bai buoi",
    "thay bài buổi",
    "thay bai buoi",
    "tùy chỉnh lộ trình",
    "tuy chinh lo trinh",
)

_VENT_INTENT_KEYWORDS: tuple[str, ...] = (
    "chỉ muốn xả",
    "chi muon xa",
    "muốn xả",
    "muon xa",
    "xả cảm xúc",
    "xa cam xuc",
    "trút bầu tâm sự",
    "trut bau tam su",
    "chỉ cần nghe",
    "chi can nghe",
    "đừng khuyên",
    "dung khuyen",
    "không cần lời khuyên",
    "khong can loi khuyen",
    "nghe mình nói",
    "nghe minh noi",
    "bực quá",
    "buc qua",
    "tức quá",
    "tuc qua",
    "ức chế quá",
    "uc che qua",
    "khó chịu quá",
    "kho chiu qua",
    "chán quá",
    "chan qua",
    "muốn khóc",
    "muon khoc",
    "nói ra cho nhẹ",
    "noi ra cho nhe",
    "chỉ muốn tâm sự thôi",
    "chi muon tam su thoi",
)

_COUNSEL_OVERRIDE_KEYWORDS: tuple[str, ...] = (
    "lộ trình",
    "lo trinh",
    "bài tập",
    "bai tap",
    "cách xử lý",
    "cach xu ly",
    "nên làm gì",
    "nen lam gi",
    "gợi ý",
    "goi y",
    "tư vấn",
    "tu van",
    "phân tích",
    "phan tich",
    "lên lịch",
    "len lich",
    "làm sao để",
    "lam sao de",
    "giúp mình cải thiện",
    "giup minh cai thien",
)


def detect_turn_tone_mode(content: str, session_mode: str = "counsel") -> str:
    """Tự động chuyển luồng Đồng hành gợi mở (counsel) ↔ Xả cảm xúc thuần túy (vent) theo nội dung người dùng nhắn."""
    lower = (content or "").lower()
    if any(kw in lower for kw in _ROADMAP_PROMPT_EDIT_KEYWORDS) or any(
        kw in lower for kw in _COUNSEL_OVERRIDE_KEYWORDS
    ):
        return "counsel"
    if any(kw in lower for kw in _VENT_INTENT_KEYWORDS):
        return "vent"
    return "vent" if session_mode == "vent" else "counsel"


def recover_legacy_conversations_for_user(db: Session, user_id: str) -> int:
    """Khôi phục các cuộc trò chuyện cũ trong bảng conversations chưa gắn chat_sessions / session_id."""
    existing_sids = {
        row[0]
        for row in db.query(ChatSession.id).filter(ChatSession.user_id == user_id).all()
    }
    has_open_counsel = (
        db.query(ChatSession.id)
        .filter(
            ChatSession.user_id == user_id,
            ChatSession.mode == "counsel",
            ChatSession.status == "open",
        )
        .first()
        is not None
    )
    orphan_convs = (
        db.query(Conversation)
        .filter(Conversation.user_id == user_id)
        .order_by(Conversation.created_at.desc())
        .all()
    )
    recovered = 0
    now = utc_now()
    for conv in orphan_convs:
        if conv.id not in existing_sids:
            msg_cnt = (
                db.query(Message.id)
                .filter(Message.conversation_id == conv.id)
                .count()
            )
            if msg_cnt > 0:
                use_status = "closed" if has_open_counsel else "open"
                db.add(
                    ChatSession(
                        id=conv.id,
                        user_id=user_id,
                        title=(conv.title or "Trò chuyện trước đây")[:60],
                        mode="counsel",
                        status=use_status,
                        started_at=conv.created_at or now,
                        closed_at=(conv.updated_at or conv.created_at or now) if use_status == "closed" else None,
                    )
                )
                db.flush()
                if use_status == "open":
                    has_open_counsel = True
                existing_sids.add(conv.id)
                recovered += 1
        # Gắn lại session_id cho mọi tin nhắn cũ còn bị NULL session_id (chỉ khi đã có ChatSession)
        if conv.id in existing_sids:
            updated = (
                db.query(Message)
                .filter(Message.conversation_id == conv.id, Message.session_id.is_(None))
                .update({"session_id": conv.id}, synchronize_session=False)
            )
            if updated:
                recovered += int(updated)
    if recovered > 0:
        try:
            db.commit()
        except Exception:
            db.rollback()
    return recovered


_ROADMAP_INTENT_KEYWORDS: tuple[str, ...] = (
    "lộ trình",
    "lo trinh",
    "kế hoạch",
    "ke hoach",
    "sắp xếp lịch",
    "sap xep lich",
    "lên lịch",
    "len lich",
    "cách xử lý",
    "cach xu ly",
    "xử lý thế nào",
    "xu ly the nao",
    "nên làm gì",
    "nen lam gi",
    "làm sao để vượt qua",
    "lam sao de vuot qua",
    "làm sao để cải thiện",
    "lam sao de cai thien",
    "giúp mình cải thiện",
    "giup minh cai thien",
    "tạo lộ trình",
    "tao lo trinh",
    "xếp lộ trình",
    "xep lo trinh",
    "sáng trưa tối",
    "sang trua toi",
)

_REFERENCE_INTENT_KEYWORDS: tuple[str, ...] = (
    "có ai giống mình",
    "co ai giong minh",
    "người khác",
    "nguoi khac",
    "cộng đồng",
    "cong dong",
    "bài viết",
    "bai viet",
    "tài liệu",
    "tai lieu",
    "kiến thức",
    "kien thuc",
    "tại sao lại",
    "tai sao lai",
    "nguyên nhân",
    "nguyen nhan",
    "đọc thêm",
    "doc them",
    "chuyên gia nói",
    "chuyen gia noi",
)

_STRESS_TRIGGER_KEYWORDS: tuple[str, ...] = (
    "căng thẳng",
    "stress",
    "áp lực",
    "lo âu",
    "lo lắng",
    "mất ngủ",
    "khó ngủ",
    "kiệt sức",
    "quá tải",
    "mệt mỏi",
    "rất mệt",
    "buồn",
    "bất an",
    "hồi hộp",
    "cô đơn",
    "trống rỗng",
    "deadline",
    "thi cử",
    "chán nản",
    "bế tắc",
    "cang thang",
    "ap luc",
    "lo au",
    "mat ngu",
    "met moi",
)


_EXPLICIT_EXERCISE_REQUEST_KEYWORDS: tuple[str, ...] = (
    "bài tập",
    "bai tap",
    "gợi ý bài",
    "goi y bai",
    "hướng dẫn thở",
    "huong dan tho",
    "cách giảm stress",
    "cach giam stress",
    "cách giảm căng thẳng",
    "cách bình tĩnh",
    "cach binh tinh",
    "cách thư giãn",
    "cach thu gian",
    "cách dễ ngủ",
    "cach de ngu",
    "giúp mình thư giãn",
    "làm sao để đỡ",
    "làm gì để đỡ",
    "làm sao để bình tĩnh",
    "làm sao để ngủ",
    "lộ trình chăm sóc",
    "cho mình bài tập",
)

_HIGH_DISTRESS_KEYWORDS: tuple[str, ...] = (
    "mất ngủ",
    "mat ngu",
    "kiệt sức",
    "kiet suc",
    "quá tải",
    "qua tai",
    "hoảng loạn",
    "hoang loan",
    "bế tắc",
    "be tac",
    "căng thẳng quá",
    "áp lực quá",
    "stress quá",
    "mệt mỏi quá",
    "lo âu quá",
)

_RELIEF_NEGATION_KEYWORDS: tuple[str, ...] = (
    "đỡ căng thẳng",
    "hết căng thẳng",
    "không còn căng thẳng",
    "đỡ lo",
    "hết lo",
    "ổn hơn rồi",
    "thấy ổn rồi",
    "thoải mái rồi",
    "nhẹ nhõm hơn",
    "do cang thang",
    "het cang thang",
    "on hon roi",
)

_EXERCISE_COOLDOWN_ASSISTANT_TURNS = 4


def _inspect_session_exercise_history(
    db: Session, session_id: str
) -> Tuple[int, Optional[int], List[str]]:
    """Trả về (tổng lượt trợ lý trước đó, số lượt từ lần gợi ý gần nhất hoặc None, danh sách exercise_id đã gợi ý)."""
    rows = (
        db.query(Message)
        .filter(Message.session_id == session_id, Message.sender_type == "companion")
        .order_by(Message.created_at.asc(), Message.id.asc())
        .all()
    )
    assistant_count = len(rows)
    turns_since_last: Optional[int] = None
    seen_ids: List[str] = []
    for idx, row in enumerate(rows):
        raw = decrypt_field(row.content) or ""
        _, ex_list = _split_wellness_share(raw)
        if ex_list:
            turns_since_last = assistant_count - idx
            for item in ex_list:
                eid = item.get("id")
                if eid and eid not in seen_ids:
                    seen_ids.append(eid)
    return assistant_count, turns_since_last, seen_ids


def _detect_stress_and_suggest_exercises(
    db: Session,
    content: str,
    daily_moods: List[Dict[str, Any]],
    *,
    session_id: Optional[str] = None,
) -> Tuple[bool, List[Dict[str, Any]], List[str]]:
    """Tiết chế gợi ý bài tập tự nhiên:
    - Nếu người dùng chủ động hỏi bài tập/cách thư giãn -> luôn gợi ý 1-2 bài phù hợp.
    - Nếu người dùng báo đã đỡ/ổn hơn hoặc tin nhắn bình thường -> không gợi ý.
    - Nếu đang trong thời gian giãn cách (4 lượt trợ lý gần nhất đã gợi ý) -> không lặp lại.
    - Lượt đầu tiên của phiên: chỉ gợi ý 1 bài nếu mức căng thẳng rõ rệt/cấp tính; nếu chỉ chia sẻ nhẹ thì lắng nghe trước.
    """
    from app.services.deep_questions_service import detect_topics_from_text
    from app.services.wellness_library import recommend_exercises_for_topics

    lower = (content or "").lower()
    topics = detect_topics_from_text(content)

    explicit_request = any(kw in lower for kw in _EXPLICIT_EXERCISE_REQUEST_KEYWORDS)
    relief_signal = any(kw in lower for kw in _RELIEF_NEGATION_KEYWORDS)

    if relief_signal and not explicit_request:
        return False, [], topics

    stress_hits = sum(1 for kw in _STRESS_TRIGGER_KEYWORDS if kw in lower)
    high_distress = any(kw in lower for kw in _HIGH_DISTRESS_KEYWORDS) or stress_hits >= 2

    assistant_count = 0
    turns_since_last: Optional[int] = None
    seen_ids: List[str] = []
    if session_id:
        assistant_count, turns_since_last, seen_ids = _inspect_session_exercise_history(
            db, session_id
        )

    should_suggest = False
    limit = 1
    if explicit_request:
        should_suggest = True
        limit = 2
    elif stress_hits > 0:
        # Tôn trọng giãn cách tự nhiên giữa các lần gợi ý bài tập trong cùng 1 phiên
        if turns_since_last is not None and turns_since_last < _EXERCISE_COOLDOWN_ASSISTANT_TURNS:
            should_suggest = False
        elif assistant_count == 0:
            # Lượt đầu tiên: chỉ đính kèm 1 bài tập nếu người dùng thể hiện căng thẳng rõ rệt/mất ngủ/quá tải
            should_suggest = high_distress
        else:
            should_suggest = True

    if not should_suggest:
        return False, [], topics

    seed_topics = list(topics)
    if not seed_topics:
        seed_topics = ["anxiety"]
    raw_ex = recommend_exercises_for_topics(db, topics=seed_topics, limit=max(limit + len(seen_ids), 4))
    # Ưu tiên bài tập mới chưa từng gợi ý trong phiên này
    fresh = [ex for ex in raw_ex if ex.get("id") not in seen_ids]
    chosen = (fresh if len(fresh) >= limit else fresh + [ex for ex in raw_ex if ex not in fresh])[:limit]
    cards = [
        {
            "id": ex["id"],
            "title": ex["title"],
            "category": ex["category"],
            "duration_minutes": ex["duration_minutes"],
            "short_description": ex["short_description"],
            "video_url": ex.get("video_url"),
            "guide_steps": ex.get("guide_steps") or [],
            "target_audiences": ex.get("target_audiences") or [],
        }
        for ex in chosen
    ]
    return bool(cards), cards, topics


def _build_empathetic_local_reply(
    topics: List[str],
    suggested_exercises: List[Dict[str, Any]],
) -> str:
    """Phản hồi đồng cảm bám sát chủ đề khi Gemini tạm hết hạn mức (không dùng 1 câu rập khuôn)."""
    topic_lead = {
        "work": "Mình nghe thấy áp lực công việc đang đè nặng lên bạn khá nhiều lúc này.",
        "study": "Mình hiểu cảm giác căng thẳng khi phải xoay xở với bài vở và kỳ vọng học tập.",
        "sleep": "Nằm trằn trọc không ngủ được thật sự rất bào mòn sức lực cả cơ thể lẫn tâm trí.",
        "romance": "Những xáo trộn trong chuyện tình cảm luôn chạm rất sâu và khiến lòng mình chênh vênh.",
        "family": "Những áp lực từ chuyện gia đình thường khiến mình vừa thương vừa thấy khó thở.",
        "loneliness": "Cảm giác cô đơn, trống trải khi không biết chia sẻ cùng ai thật sự không hề dễ chịu chút nào.",
        "finance": "Nỗi lo về tài chính luôn âm ỉ khiến đầu óc rất khó thật sự thả lỏng.",
    }
    first_topic = topics[0] if topics else ""
    lead = topic_lead.get(
        first_topic,
        "Cảm ơn bạn đã tin tưởng mở lòng với mình — mình đang ở đây lắng nghe bạn thật trọn vẹn.",
    )
    if suggested_exercises:
        ex_title = suggested_exercises[0]["title"]
        ex_mins = suggested_exercises[0]["duration_minutes"]
        return (
            f"{lead} Bạn không cần phải giải quyết mọi thứ ngay lúc này đâu. "
            f"Nếu bạn thấy căng hoặc mệt, mình có chia sẻ kèm bài tập nhẹ '{ex_title}' ({ex_mins} phút) ngay bên dưới — "
            "bạn có thể thử tập chậm rãi hoặc kể thêm cho mình nghe điều gì đang làm bạn bận tâm nhất nhé."
        )
    return (
        f"{lead} Bạn cứ thong thả kể thêm chi tiết điều khiến bạn bận lòng nhất lúc này nhé, "
        "mình luôn ở đây lắng nghe bạn."
    )


def _split_wellness_share(raw_content: str) -> Tuple[str, List[Dict[str, Any]]]:
    text, ex_list, _ = _split_companion_payload(raw_content)
    return text, ex_list


def _split_companion_payload(
    raw_content: str,
) -> Tuple[str, List[Dict[str, Any]], Dict[str, Any]]:
    """Tách nội dung văn bản sạch, danh sách bài tập đính kèm và metadata hành động/tham khảo."""
    text = raw_content or ""
    meta: Dict[str, Any] = {}
    exercises: List[Dict[str, Any]] = []

    if COMPANION_META_MARKER in text:
        text, meta_part = text.split(COMPANION_META_MARKER, 1)
        try:
            parsed_meta = json.loads(meta_part.strip())
            if isinstance(parsed_meta, dict):
                meta = parsed_meta
        except Exception:
            meta = {}

    if WELLNESS_SHARE_MARKER in text:
        text, json_part = text.split(WELLNESS_SHARE_MARKER, 1)
        try:
            parsed = json.loads(json_part.strip())
            if isinstance(parsed, list):
                exercises = parsed
        except Exception:
            exercises = []

    return text.strip(), exercises, meta


def _inspect_session_meta_history(
    db: Session, session_id: str
) -> Tuple[int, bool, Optional[int]]:
    """Trả về (số lượt trợ lý, đã từng đề xuất lộ trình trong phiên chưa, số lượt kể từ lần gửi thẻ tham khảo gần nhất)."""
    rows = (
        db.query(Message)
        .filter(Message.session_id == session_id, Message.sender_type == "companion")
        .order_by(Message.created_at.asc(), Message.id.asc())
        .all()
    )
    total = len(rows)
    roadmap_offered = False
    turns_since_ref: Optional[int] = None
    for idx, row in enumerate(rows):
        raw = decrypt_field(row.content) or ""
        _, _, meta = _split_companion_payload(raw)
        if meta.get("roadmap_updated") or meta.get("suggested_actions"):
            roadmap_offered = True
        if meta.get("suggested_references"):
            turns_since_ref = total - idx
    return total, roadmap_offered, turns_since_ref


def _orchestrate_companion_cards(
    db: Session,
    user_id: str,
    session_id: str,
    content: str,
    ctx: Dict[str, Any],
    detected_topics: List[str],
    is_stressed: bool,
) -> Tuple[Dict[str, Any], List[str]]:
    """Âm thầm thu thập ngữ cảnh và quyết định đúng thời điểm đính kèm:
    1) Thẻ chuyển hướng bổ sung dữ liệu nếu chưa đủ điểm tạo lộ trình (< 40 điểm).
    2) Tự động sắp xếp Lộ trình Sáng · Trưa · Tối + thẻ mở lộ trình nếu đủ điểm và đúng thời điểm.
    3) Thẻ đọc bài Cộng đồng an toàn / Kiến thức chuyên gia / Tài liệu 50 bài khi phù hợp.
    """
    from app.services.wellness_roadmap_service import evaluate_roadmap_readiness
    from app.services.wellness_service import AdaptiveWellnessService

    lower = (content or "").lower()
    asks_roadmap = any(kw in lower for kw in _ROADMAP_INTENT_KEYWORDS)
    asks_reference = any(kw in lower for kw in _REFERENCE_INTENT_KEYWORDS)
    assistant_turns, roadmap_already_offered, turns_since_ref = _inspect_session_meta_history(
        db, session_id
    )

    meta: Dict[str, Any] = {}
    prompt_blocks: List[str] = []

    # A. Chỉ sắp xếp lộ trình hoặc gợi ý hoàn thiện dữ liệu đúng thời điểm (hỏi lộ trình/cách xử lý HOẶC sau >=3 lượt tâm sự có căng thẳng)
    should_evaluate_roadmap = asks_roadmap or (
        not roadmap_already_offered and assistant_turns >= 3 and (is_stressed or bool(detected_topics))
    )
    if should_evaluate_roadmap:
        readiness = evaluate_roadmap_readiness(db, user_id)
        meta["readiness_score"] = readiness["score"]
        meta["min_required_score"] = readiness["min_required_score"]
        if not readiness["is_ready"]:
            actions = (readiness.get("missing_steps") or [])[:3]
            if actions:
                meta["suggested_actions"] = actions
                action_lines = [f"- {a['title']} ({a['subtitle']})" for a in actions]
                prompt_blocks.append(
                    "[Ngưỡng tạo lộ trình chưa đủ dữ liệu]\n"
                    f"Hiện người dùng mới có {readiness['score']}/{readiness['min_required_score']} điểm dữ liệu nền. "
                    "Hãy phản hồi ấm áp và mời họ bấm vào các thẻ chuyển hướng bên dưới để bổ sung nhanh dữ liệu tối thiểu:\n"
                    + "\n".join(action_lines)
                )
        else:
            try:
                AdaptiveWellnessService.sync_roadmap_from_companion(
                    db,
                    user_id,
                    topics=detected_topics,
                    summary_vi="Lộ trình Sáng · Trưa · Tối được AI Tâm sự cá nhân hóa từ cuộc trò chuyện gần nhất.",
                )
                meta["roadmap_updated"] = True
                meta["suggested_actions"] = [
                    {
                        "id": "open_wellness_roadmap",
                        "action_type": "wellness_roadmap",
                        "title": "Lộ trình Sáng · Trưa · Tối mới của bạn đã sẵn sàng",
                        "subtitle": "Bao gồm bài tập hướng dẫn xen kẽ hoạt động đời thường theo Ngày / Tuần / Tháng",
                        "cta_label": "Mở Lộ trình ngay",
                        "web_route": "/wellness-plan",
                        "mobile_route": "/(user)/explore?segment=wellness&sub=my_plan",
                    }
                ]
                prompt_blocks.append(
                    "[Lộ trình Sáng · Trưa · Tối vừa được AI sắp xếp]\n"
                    "Hệ thống đã tự động cập nhật lộ trình chăm sóc Sáng – Trưa – Tối dựa trên điểm tổng thể và những gì người dùng vừa chia sẻ. "
                    "Hãy thông báo ngắn gọn, tự nhiên và nhắc họ bấm thẻ mở lộ trình ngay bên dưới."
                )
            except Exception as exc:
                logger.warning("companion_sync_roadmap_failed user_id=%s err=%s", user_id, exc)

    # B. Thẻ tham khảo đa nguồn an toàn (Bài kiến thức chuyên gia / Cộng đồng an toàn / Tài liệu RAG)
    can_attach_ref = asks_reference or (
        len((content or "").strip()) >= 20
        and (turns_since_ref is None or turns_since_ref >= 2)
    )
    if can_attach_ref:
        refs: List[Dict[str, Any]] = []
        seen_routes: set[str] = set()
        for cm in (ctx.get("community_snippets") or [])[:2]:
            route = cm.get("web_route") or ""
            if route and route not in seen_routes:
                seen_routes.add(route)
                refs.append(
                    {
                        "id": cm["id"],
                        "ref_type": cm.get("ref_type") or "community_peer",
                        "title": cm["title"],
                        "excerpt": cm.get("excerpt") or "",
                        "badge": cm.get("badge") or "Chia sẻ Cộng đồng",
                        "web_route": route,
                        "mobile_route": cm.get("mobile_route") or f"/features/community-post?id={cm['id']}",
                    }
                )
        for kb in (ctx.get("knowledge_snippets") or [])[:2]:
            slug = kb.get("slug") or ""
            route = f"/knowledge/{slug}" if slug else "/knowledge"
            if len(refs) >= 2:
                break
            if route not in seen_routes:
                seen_routes.add(route)
                refs.append(
                    {
                        "id": kb.get("id") or slug,
                        "ref_type": "knowledge_article",
                        "title": kb.get("title") or "Tài liệu tham khảo",
                        "excerpt": kb.get("excerpt") or "",
                        "badge": "Tài liệu & Kiến thức",
                        "web_route": route,
                        "mobile_route": f"/features/knowledge?slug={slug}" if slug else "/features/knowledge",
                    }
                )
        if refs:
            meta["suggested_references"] = refs

    return meta, prompt_blocks


def enqueue_session_analysis(session_id: str) -> None:
    """Kích hoạt đồng bộ phân tích phiên và tính lại daily_mood sau khi đóng phiên."""
    logger.info("enqueue_session_analysis session_id=%s", session_id)
    analysis_db = SessionLocal()
    try:
        analyze_session(analysis_db, session_id)
    finally:
        analysis_db.close()


def auto_title_from_message(text: str) -> str:
    """Sinh tiêu đề tối đa 60 ký tự từ câu đầu đã làm sạch khoảng trắng."""
    cleaned = " ".join((text or "").split())
    return cleaned[:60]


def get_user_session_or_404(db: Session, user_id: str, session_id: str) -> ChatSession:
    session = (
        db.query(ChatSession)
        .filter(ChatSession.id == session_id, ChatSession.user_id == user_id)
        .first()
    )
    if not session:
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy phiên trò chuyện.",
        )
    return session


def create_session(db: Session, user_id: str, mode: str) -> ChatSession:
    """Tạo phiên mới; tự động đóng phiên open cùng mode (nếu có) trong cùng transaction."""
    if mode not in VALID_MODES:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Chế độ phiên không hợp lệ.",
        )

    now = utc_now()
    open_existing = (
        db.query(ChatSession)
        .filter(
            ChatSession.user_id == user_id,
            ChatSession.mode == mode,
            ChatSession.status == "open",
        )
        .all()
    )
    auto_closed_with_messages: list[str] = []
    for old in open_existing:
        old.status = "closed"
        old.closed_at = now
        has_msg = (
            db.query(Message.id)
            .filter(Message.session_id == old.id, Message.sender_type == "user")
            .first()
            is not None
        )
        if has_msg:
            auto_closed_with_messages.append(old.id)
    db.flush()

    sid = generate_uuid()
    session = ChatSession(
        id=sid,
        user_id=user_id,
        title="",
        mode=mode,
        status="open",
        started_at=now,
        closed_at=None,
    )
    conv = Conversation(
        id=sid,
        user_id=user_id,
        title="Phiên trò chuyện",
    )
    db.add(session)
    db.add(conv)
    db.commit()
    db.refresh(session)
    for closed_sid in auto_closed_with_messages:
        try:
            enqueue_session_analysis(closed_sid)
        except Exception:
            logger.warning("auto_close_session_analysis_failed session_id=%s", closed_sid)
    return session


def close_session(db: Session, session: ChatSession) -> ChatSession:
    """Đóng phiên đang mở và kích hoạt hook phân tích đúng một lần."""
    if session.status == "closed":
        raise AppException(
            status_code=409,
            code=ErrorCode.IDEMPOTENCY_CONFLICT,
            message="Phiên trò chuyện đã đóng trước đó.",
        )
    session.status = "closed"
    session.closed_at = utc_now()
    db.commit()
    db.refresh(session)
    enqueue_session_analysis(session.id)
    return session


def send_session_message(
    db: Session,
    session: ChatSession,
    user_id: str,
    content: str,
    request_id: str,
) -> Tuple[Message, Message, bool]:
    """Gửi tin nhắn vào phiên đang mở; tự sinh tiêu đề nếu rỗng; mã hóa nội dung lưu DB."""
    if session.status != "open":
        raise AppException(
            status_code=409,
            code=ErrorCode.IDEMPOTENCY_CONFLICT,
            message="Phiên trò chuyện đã đóng. Vui lòng tạo phiên mới để tiếp tục.",
        )

    if not (session.title or "").strip():
        session.title = auto_title_from_message(content)

    if session.mode in ("counsel", "vent"):
        effective_tone = detect_turn_tone_mode(content, session.mode)
        is_vent_mode = effective_tone == "vent"
        # (1) Kiểm khủng hoảng cục bộ TRƯỚC cổng consent ai_sharing (100% nội bộ, không gửi dữ liệu ra ngoài)
        crisis_svc_hit, crisis_contacts = CrisisService.detect_crisis_signal(content, db=db)
        crisis_det = CrisisDetector.detect(content, db=db)
        is_crisis = bool(crisis_svc_hit or crisis_det.is_crisis)
        if is_crisis:
            contacts = crisis_contacts or crisis_det.emergency_contacts or {}
            phone = contacts.get("phone") or contacts.get("hotline") or "115"
            emergency = contacts.get("emergency_phone") or "115"
            if phone == emergency:
                reply_text = f"{CRISIS_FIXED_REPLY_VI} Đường dây hỗ trợ khẩn cấp: {phone}."
            else:
                reply_text = (
                    f"{CRISIS_FIXED_REPLY_VI} "
                    f"Đường dây hỗ trợ: {phone} (Cấp cứu: {emergency})."
                )
            try:
                AIAuditRepository.record_audit(
                    db,
                    request_id=request_id,
                    user_id=user_id,
                    task_type="chat",
                    provider="none",
                    status="crisis_local",
                )
            except Exception:
                logger.warning("counsel_audit_record_failed session_id=%s", session.id)
        elif not _has_ai_sharing_consent(db, user_id):
            # (2) Cổng consent ai_sharing: không gọi AI nếu người dùng chưa bật quyền
            is_crisis = False
            reply_text = NO_CONSENT_FIXED_REPLY_VI
            try:
                AIAuditRepository.record_audit(
                    db,
                    request_id=request_id,
                    user_id=user_id,
                    task_type="chat",
                    provider="none",
                    status="blocked_no_consent",
                )
            except Exception:
                logger.warning("counsel_audit_record_failed session_id=%s", session.id)
        else:
            ctx = build_context(
                db=db,
                user_id=user_id,
                session_id=session.id,
                query_text=content,
            )
            vault = db.query(IdentityVault).filter(IdentityVault.user_id == user_id).first()
            known_names: list[str] = []
            if vault and vault.full_name_encrypted:
                try:
                    plain_name = decrypt_field(vault.full_name_encrypted)
                    if plain_name and plain_name.strip():
                        known_names = [plain_name.strip()]
                except Exception:
                    known_names = []
            detected_types = list(scan(content, known_names=known_names))
            redacted_content = redact(content, known_names=known_names)
            redacted_background = redact(ctx.get("background_text", ctx["text"]), known_names=known_names)
            redacted_turns = [
                {
                    "role": "user" if t["sender_type"] == "user" else "model",
                    "text": redact(_split_wellness_share(t["content"])[0], known_names=known_names),
                }
                for t in (ctx.get("turns") or [])
            ]

            residual = list(scan(redacted_content, known_names=known_names))
            for item_type in scan(redacted_background, known_names=known_names):
                if item_type not in residual:
                    residual.append(item_type)
            for turn in redacted_turns:
                for item_type in scan(turn["text"], known_names=known_names):
                    if item_type not in residual:
                        residual.append(item_type)

            if residual:
                reply_text = RESIDUAL_PII_SAFE_REPLY_VI
                try:
                    AIAuditRepository.record_audit(
                        db,
                        request_id=request_id,
                        user_id=user_id,
                        task_type="chat",
                        provider="none",
                        status="blocked_residual_pii",
                        detected_types=residual,
                        sent_fields=["message"],
                    )
                except Exception:
                    logger.warning("counsel_audit_record_failed session_id=%s", session.id)
            else:
                companion_meta: Dict[str, Any] = {"detected_tone": effective_tone}
                extra_prompt_blocks: List[str] = []
                lower_content = (content or "").lower()
                is_roadmap_edit_prompt = any(kw in lower_content for kw in _ROADMAP_PROMPT_EDIT_KEYWORDS)

                if is_vent_mode:
                    # Tự động chuyển sang chế độ Xả cảm xúc (Vent): lắng nghe sâu & công nhận cảm xúc, không ép bài tập
                    is_stressed = False
                    suggested_exercises = []
                    detected_topics: list[str] = []
                elif is_roadmap_edit_prompt:
                    is_stressed = False
                    suggested_exercises = []
                    detected_topics = []
                    try:
                        from app.services.wellness_service import AdaptiveWellnessService

                        cust_res = AdaptiveWellnessService.customize_roadmap_by_prompt(
                            db, user_id, prompt=content
                        )
                        companion_meta["roadmap_updated"] = True
                        companion_meta["suggested_actions"] = [
                            {
                                "id": "open_wellness_roadmap",
                                "action_type": "wellness_roadmap",
                                "title": "Lộ trình Sáng · Trưa · Tối đã được cập nhật theo yêu cầu",
                                "subtitle": cust_res.get("explanation_vi")
                                or "Các buổi Sáng, Trưa – Chiều và Tối đã được sắp xếp lại phù hợp nhất cho bạn.",
                                "cta_label": "Xem Lộ trình mới",
                                "web_route": "/wellness-plan",
                                "mobile_route": "/(user)/explore?segment=wellness&sub=my_plan",
                            }
                        ]
                        extra_prompt_blocks.append(
                            "[Lộ trình vừa được AI sửa trực tiếp theo prompt của người dùng]\n"
                            f"{cust_res.get('explanation_vi') or 'Đã cập nhật lại lộ trình Sáng – Trưa – Tối.'}\n"
                            "Hãy xác nhận ngắn gọn, ấm áp rằng bạn đã sửa lộ trình xong và mời người dùng bấm thẻ mở lộ trình ngay bên dưới."
                        )
                    except Exception as exc:
                        logger.warning("companion_prompt_customize_failed user_id=%s err=%s", user_id, exc)
                else:
                    is_stressed, suggested_exercises, detected_topics = _detect_stress_and_suggest_exercises(
                        db,
                        content,
                        ctx.get("daily_moods") or [],
                        session_id=session.id,
                    )
                    orch_meta, extra_prompt_blocks = _orchestrate_companion_cards(
                        db,
                        user_id=user_id,
                        session_id=session.id,
                        content=content,
                        ctx=ctx,
                        detected_topics=detected_topics,
                        is_stressed=is_stressed,
                    )
                    companion_meta.update(orch_meta)
                bg_with_exercises = redacted_background
                if is_stressed and suggested_exercises:
                    ex_lines = [
                        f"- {ex['title']} ({ex['duration_minutes']} phút): {ex['short_description']}"
                        for ex in suggested_exercises
                    ]
                    ex_block = (
                        "[Bài tập Lộ trình chăm sóc được đính kèm cho lượt này]\n"
                        + "\n".join(ex_lines)
                    )
                    bg_with_exercises = (
                        f"{bg_with_exercises}\n\n{ex_block}" if bg_with_exercises else ex_block
                    )
                for block in extra_prompt_blocks:
                    bg_with_exercises = (
                        f"{bg_with_exercises}\n\n{block}" if bg_with_exercises else block
                    )

                active_system_prompt = (
                    ai_provider.VENT_SYSTEM_PROMPT if is_vent_mode else ai_provider.COUNSEL_SYSTEM_PROMPT
                )
                provider = ai_provider.get_ai_provider()
                provider_name = "mock" if isinstance(provider, ai_provider.MockProvider) else "gemini"
                sig = inspect.signature(provider.generate)
                if "history" in sig.parameters:
                    raw_reply = provider.generate(
                        system_prompt=active_system_prompt,
                        context=bg_with_exercises,
                        user_message=redacted_content,
                        history=redacted_turns,
                    )
                else:
                    redacted_context = redact(ctx["text"], known_names=known_names)
                    raw_reply = provider.generate(
                        system_prompt=active_system_prompt,
                        context=redacted_context,
                        user_message=redacted_content,
                    )
                used_fallback = ai_provider.is_safe_fallback_reply(raw_reply)
                if used_fallback:
                    companion_meta["is_fallback"] = True
                    if is_vent_mode:
                        raw_reply = (
                            "Mình đang ở đây lắng nghe bạn thật chậm và trọn vẹn. "
                            "Cảm xúc lúc này của bạn hoàn toàn xứng đáng được tôn trọng — bạn cứ trút ra bất cứ điều gì đang đè nặng trong lòng nhé."
                        )
                    else:
                        raw_reply = _build_empathetic_local_reply(detected_topics, suggested_exercises)
                reply_text = redact(raw_reply, known_names=known_names)
                if is_stressed and suggested_exercises:
                    reply_text = f"{reply_text}{WELLNESS_SHARE_MARKER}{json.dumps(suggested_exercises, ensure_ascii=False)}"
                if companion_meta:
                    reply_text = f"{reply_text}{COMPANION_META_MARKER}{json.dumps(companion_meta, ensure_ascii=False)}"
                try:
                    AIAuditRepository.record_audit(
                        db,
                        request_id=request_id,
                        user_id=user_id,
                        task_type="chat",
                        provider=provider_name,
                        status="fallback_provider_error" if used_fallback else "ok",
                        detected_types=detected_types or None,
                        sent_fields=["message"],
                    )
                except Exception:
                    logger.warning("counsel_audit_record_failed session_id=%s", session.id)
    else:
        gateway_res = PrivacyGateway.process_chat(
            db=db,
            user_id=user_id,
            message=content,
            request_id=request_id,
        )
        is_crisis = bool(gateway_res.is_crisis_signal)
        reply_text = gateway_res.reply

    conv = db.query(Conversation).filter(Conversation.id == session.id).first()
    if conv is None:
        conv = Conversation(id=session.id, user_id=user_id, title=session.title or "Phiên trò chuyện")
        db.add(conv)
        db.flush()

    user_msg = Message(
        conversation_id=conv.id,
        session_id=session.id,
        sender_type="user",
        content=encrypt_field(content),
        is_crisis_flag=is_crisis,
    )
    companion_msg = Message(
        conversation_id=conv.id,
        session_id=session.id,
        sender_type="companion",
        content=encrypt_field(reply_text),
        is_crisis_flag=is_crisis,
    )
    db.add(user_msg)
    db.add(companion_msg)
    try:
        from app.services.stress_topic_service import StressTopicService

        StressTopicService.record_text_signals(
            db,
            user_id=user_id,
            text=content,
            source_type="companion_chat",
            commit=False,
        )
    except Exception:
        logger.warning("stress_topic_record_failed session_id=%s", session.id)
    db.commit()
    db.refresh(session)
    db.refresh(user_msg)
    db.refresh(companion_msg)
    return user_msg, companion_msg, bool(is_crisis)


def delete_session(db: Session, session: ChatSession) -> None:
    """Xóa phiên, tin nhắn, insight của phiên và tính lại daily_mood cho ngày đó."""
    user_id = session.user_id
    closed_day = to_utc_date(session.closed_at) if session.closed_at is not None else None
    conv = db.query(Conversation).filter(Conversation.id == session.id).first()
    db.query(UserMemory).filter(UserMemory.source_session_id == session.id).update(
        {"source_session_id": None}, synchronize_session=False
    )
    db.query(SessionInsight).filter(SessionInsight.session_id == session.id).delete(synchronize_session=False)
    db.query(Message).filter(Message.session_id == session.id).delete(synchronize_session=False)
    db.delete(session)
    if conv is not None:
        db.delete(conv)
    db.flush()
    if closed_day is not None:
        compute_daily_mood(db, user_id, closed_day)
    db.commit()


def serialize_session(session: ChatSession, *, message_count: Optional[int] = None) -> dict:
    data = {
        "id": session.id,
        "title": session.title or "",
        "mode": session.mode,
        "status": session.status,
        "started_at": session.started_at.isoformat() if session.started_at else None,
        "closed_at": session.closed_at.isoformat() if session.closed_at else None,
    }
    if message_count is not None:
        data["message_count"] = int(message_count)
    return data


def serialize_message(msg: Message) -> dict:
    raw = decrypt_field(msg.content) or ""
    clean_text, suggested_exercises, companion_meta = _split_companion_payload(raw)
    out: Dict[str, Any] = {
        "id": msg.id,
        "sender_type": msg.sender_type,
        "content": clean_text,
        "is_crisis_flag": bool(msg.is_crisis_flag),
        "created_at": msg.created_at.isoformat() if msg.created_at else None,
    }
    if suggested_exercises:
        out["suggested_exercises"] = suggested_exercises
    if companion_meta.get("suggested_actions"):
        out["suggested_actions"] = companion_meta["suggested_actions"]
    if companion_meta.get("suggested_references"):
        out["suggested_references"] = companion_meta["suggested_references"]
    if companion_meta.get("roadmap_updated"):
        out["roadmap_updated"] = True
    if companion_meta.get("readiness_score") is not None:
        out["readiness_score"] = companion_meta["readiness_score"]
    if companion_meta.get("detected_tone"):
        out["detected_tone"] = companion_meta["detected_tone"]
    if companion_meta.get("is_fallback"):
        out["is_fallback"] = True
    return out

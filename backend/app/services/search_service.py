"""Unified Global Search Service across Mind Trace AI.

Privacy & Security guarantees (Decree 13/2023):
- Requires authenticated user.
- Personal `JournalEntry` records are decrypted strictly in-memory ONLY for `user_id == current_user.id`.
- `CommunityPost` only returns approved, non-hidden posts (never exposes author PII for anonymous posts).
- `KnowledgeArticle` only returns `status == 'published'`.
- `Professional` only returns verified professionals (never exposes private credentials/licenses).
- Vietnamese diacritic-insensitive & case-insensitive matching ("tram cam" matches "Trầm cảm").
"""

from __future__ import annotations

import json
import re
import unicodedata
from typing import Any, Dict, List, Optional, Set

from sqlalchemy.orm import Session, joinedload

from app.core.encryption import decrypt_field
from app.models.community import CommunityPost
from app.models.knowledge import KnowledgeArticle
from app.models.professional import Professional
from app.models.user import User
from app.models.wellness import JournalEntry, WellnessExercise

VALID_SEARCH_TYPES = frozenset(
    {"features", "experts", "exercises", "knowledge", "community", "journals"}
)

FEATURE_CATALOG: List[Dict[str, Any]] = [
    {
        "id": "feat-companion",
        "title": "Trợ lý AI Tâm sự",
        "subtitle": "Trò chuyện đồng cảm, lắng nghe và gợi ý bài tập thư giãn tức thì",
        "keywords": "ai tam su tro ly chat bot dong cam cang thang lo au buon",
        "badge": "AI",
        "web_route": "/companion",
        "mobile_route": "/(user)/companion",
        "roles": None,
    },
    {
        "id": "feat-ai-analysis",
        "title": "Phân tích cảm xúc chuyên sâu AI",
        "subtitle": "AI hỏi sâu theo chủ đề & tự động thiết kế lộ trình chăm sóc phù hợp",
        "keywords": "phan tich cam xuc ai hoi sau stress cang thang lo trinh",
        "badge": "AI",
        "web_route": "/ai-analysis",
        "mobile_route": "/features/ai-analysis",
        "roles": None,
    },
    {
        "id": "feat-screening",
        "title": "Kiểm tra tâm lý chuẩn hóa (PHQ-4, DASS-21)",
        "subtitle": "Đánh giá nhanh mức độ căng thẳng, lo âu, trầm cảm theo thang chuẩn",
        "keywords": "trac nghiem sang loc tam ly phq4 phq-4 dass21 dass-21 phq9 gad7 test stress lo au tram cam",
        "badge": "Sàng lọc",
        "web_route": "/screening",
        "mobile_route": "/features/screening",
        "roles": None,
    },
    {
        "id": "feat-wellness",
        "title": "Lộ trình chăm sóc & Kho bài tập",
        "subtitle": "Hít thở, thiền, thư giãn kèm video hướng dẫn thích ứng theo buổi trong ngày",
        "keywords": "lo trinh cham soc bai tap hit tho thien thu gian giac ngu wellness video",
        "badge": "Lộ trình",
        "web_route": "/wellness-plan",
        "mobile_route": "/(user)/explore?segment=wellness",
        "roles": None,
    },
    {
        "id": "feat-journal",
        "title": "Nhật ký cảm xúc riêng tư",
        "subtitle": "Ghi chép nội tâm được mã hóa bảo mật, chỉ riêng bạn đọc được",
        "keywords": "nhat ky cam xuc viet ghi chep rieng tu journal mood",
        "badge": "Riêng tư",
        "web_route": "/journal",
        "mobile_route": "/features/journal",
        "roles": None,
    },
    {
        "id": "feat-experts",
        "title": "Danh bạ Chuyên gia Tâm lý",
        "subtitle": "Tìm chuyên gia đã xác minh, xem đánh giá sao và đặt lịch tham vấn 1-1",
        "keywords": "chuyen gia tam ly bac si tham van dat lich online offline",
        "badge": "Chuyên gia",
        "web_route": "/experts",
        "mobile_route": "/(user)/experts",
        "roles": None,
    },
    {
        "id": "feat-appointments",
        "title": "Lịch hẹn & Thanh toán Escrow",
        "subtitle": "Quản lý lịch đã đặt, trạng thái giữ tiền an toàn và xác nhận tham gia",
        "keywords": "lich hen dat lich thanh toan escrow qr chuyen khoan hoa don",
        "badge": "Lịch hẹn",
        "web_route": "/appointments",
        "mobile_route": "/(user)/experts",
        "roles": None,
    },
    {
        "id": "feat-sessions",
        "title": "Tổng quan Phiên tham vấn",
        "subtitle": "Xem chi tiết thời lượng thực tế, đánh giá chuyên gia và lịch sử tham vấn",
        "keywords": "tong quan phien tham van dong ho danh gia sao lich su",
        "badge": "Phiên",
        "web_route": "/sessions",
        "mobile_route": "/features/sessions",
        "roles": None,
    },
    {
        "id": "feat-consultation-chat",
        "title": "Phòng nhắn tin 1-1 cùng Chuyên gia",
        "subtitle": "Nhắn tin mã hóa, gửi ảnh/video, chia sẻ bài tập và đồng hồ phiên trực tiếp",
        "keywords": "nhan tin chat chuyen gia 1-1 phong tham van",
        "badge": "Tin nhắn",
        "web_route": "/consultation-chat",
        "mobile_route": "/(user)/messages",
        "roles": None,
    },
    {
        "id": "feat-community",
        "title": "Cộng đồng chia sẻ tích cực",
        "subtitle": "Đọc bài viết đồng cảm, bài kiến thức đã duyệt và kết nối bạn bè",
        "keywords": "cong dong chia se bai viet hashtag kien thuc mang xa hoi",
        "badge": "Cộng đồng",
        "web_route": "/community",
        "mobile_route": "/(user)/explore?segment=community",
        "roles": None,
    },
    {
        "id": "feat-messages",
        "title": "Tin nhắn & Bạn bè cộng đồng",
        "subtitle": "Nhắn tin realtime, tìm & gợi ý bạn bè mới",
        "keywords": "tin nhan ban be ket ban messenger goi y ban",
        "badge": "Bạn bè",
        "web_route": "/messages",
        "mobile_route": "/(user)/messages",
        "roles": None,
    },
    {
        "id": "feat-knowledge",
        "title": "Thư viện Kiến thức Sức khỏe Tinh thần",
        "subtitle": "Bài viết chuyên môn chuẩn hóa về giấc ngủ, CBT, lo âu và cân bằng cảm xúc",
        "keywords": "thu vien kien thuc bai viet chuyen mon cbt giac ngu lo au",
        "badge": "Kiến thức",
        "web_route": "/knowledge",
        "mobile_route": "/features/knowledge",
        "roles": None,
    },
    {
        "id": "feat-support",
        "title": "Hỗ trợ khẩn cấp & Cơ sở y tế 24/7",
        "subtitle": "Đường dây nóng hỗ trợ 24/7 và danh sách trung tâm hỗ trợ tâm lý",
        "keywords": "khan cap 115 hotline co so y te ho tro khung hoang cap cuu",
        "badge": "Khẩn cấp",
        "web_route": "/support-centers",
        "mobile_route": "/features/support",
        "roles": None,
    },
    {
        "id": "feat-tarot",
        "title": "Tarot chiêm nghiệm nội tâm",
        "subtitle": "Góc nhìn nhẹ nhàng để suy ngẫm cảm xúc hiện tại",
        "keywords": "tarot la bai chiem nghiem",
        "badge": "Khám phá",
        "web_route": "/tarot",
        "mobile_route": "/features/tarot",
        "roles": None,
    },
    {
        "id": "feat-numerology",
        "title": "Thần số học & Khám phá bản thân",
        "subtitle": "Khám phá chỉ số đường đời và đặc điểm tính cách",
        "keywords": "than so hoc numerology ngay sinh",
        "badge": "Khám phá",
        "web_route": "/numerology",
        "mobile_route": "/features/numerology",
        "roles": None,
    },
    {
        "id": "feat-pro-portal",
        "title": "Cổng Chuyên gia & Lịch làm việc",
        "subtitle": "Quản lý khung giờ rảnh, lịch hẹn khách hàng và phân tích chỉ số",
        "keywords": "cong chuyen gia lich ranh lich lam viec khach hang vi escrow",
        "badge": "Chuyên gia",
        "web_route": "/professional",
        "mobile_route": "/(pro)",
        "roles": {"professional"},
    },
    {
        "id": "feat-admin",
        "title": "Bảng điều khiển Quản trị (Admin)",
        "subtitle": "Duyệt chuyên gia, quản lý Escrow, kiểm duyệt và thư viện kiến thức",
        "keywords": "admin quan tri duyet chuyen gia escrow audit log kien thuc",
        "badge": "Admin",
        "web_route": "/admin",
        "mobile_route": None,
        "roles": {"admin"},
    },
]

CATEGORY_LABELS_VI: Dict[str, str] = {
    "breathing": "Hít thở",
    "mindfulness": "Chánh niệm",
    "grounding": "Neo cảm xúc",
    "movement": "Vận động nhẹ",
    "sleep": "Giấc ngủ",
    "journaling": "Viết suy ngẫm",
    "cbt": "Nhận thức hành vi",
    "relaxation": "Thư giãn",
}


def normalize_vi(text: Optional[str]) -> str:
    """Lowercase & strip Vietnamese diacritics so 'tram cam' matches 'Trầm cảm'."""
    if not text:
        return ""
    s = str(text).replace("đ", "d").replace("Đ", "d")
    decomposed = unicodedata.normalize("NFD", s)
    stripped = "".join(ch for ch in decomposed if unicodedata.category(ch) != "Mn")
    return " ".join(stripped.lower().split())


def _score_match(query_norm: str, tokens: List[str], primary: str, secondary: str = "") -> int:
    """Return relevance score (0 if no match). Higher score = better match."""
    if not query_norm:
        return 1
    p_norm = normalize_vi(primary)
    s_norm = normalize_vi(secondary)
    combined = f"{p_norm} {s_norm}".strip()
    if not combined:
        return 0

    score = 0
    if query_norm == p_norm:
        score += 120
    elif p_norm.startswith(query_norm):
        score += 90
    elif query_norm in p_norm:
        score += 70
    elif query_norm in s_norm:
        score += 45
    else:
        # Token-based AND match (all tokens must appear somewhere)
        if not tokens or not all(tok in combined for tok in tokens):
            return 0
        primary_hits = sum(1 for tok in tokens if tok in p_norm)
        score += 25 + primary_hits * 15
    return score


def _snippet(text: str, max_len: int = 120) -> str:
    no_md = re.sub(r"(^|\s)[#>*`-]+\s*", " ", text or "")
    no_md = no_md.replace("**", "").replace("*", "")
    clean = " ".join(no_md.split())
    if len(clean) <= max_len:
        return clean
    return clean[: max_len - 1].rstrip() + "…"


class GlobalSearchService:
    @staticmethod
    def search(
        db: Session,
        current_user: User,
        *,
        q: str = "",
        types: Optional[Set[str]] = None,
        limit_per_group: int = 5,
    ) -> Dict[str, Any]:
        raw_q = (q or "").strip()[:120]
        query_norm = normalize_vi(raw_q)
        tokens = [t for t in query_norm.split(" ") if t]
        active_types = (types & VALID_SEARCH_TYPES) if types else set(VALID_SEARCH_TYPES)
        cap = max(1, min(20, int(limit_per_group or 5)))

        user_role = (current_user.role or "user").lower()
        has_pro_profile = (
            db.query(Professional.id)
            .filter(Professional.user_id == current_user.id)
            .first()
            is not None
        )

        # Quick suggestions mode when query is empty AND no specific category filter was selected
        if not query_norm and not types:
            quick_features = []
            for f in FEATURE_CATALOG:
                allowed = f["roles"]
                if allowed is not None:
                    if "admin" in allowed and user_role != "admin":
                        continue
                    if "professional" in allowed and not (user_role == "professional" or has_pro_profile):
                        continue
                quick_features.append(
                    {
                        "id": f["id"],
                        "type": "features",
                        "title": f["title"],
                        "subtitle": f["subtitle"],
                        "badge": f["badge"],
                        "web_route": f["web_route"],
                        "mobile_route": f["mobile_route"],
                    }
                )
            quick_features = quick_features[:6]
            return {
                "query": raw_q,
                "total": len(quick_features),
                "is_suggestions": True,
                "groups": {
                    "features": quick_features,
                    "experts": [],
                    "exercises": [],
                    "knowledge": [],
                    "community": [],
                    "journals": [],
                },
                "items": quick_features,
            }

        groups: Dict[str, List[Dict[str, Any]]] = {
            "features": [],
            "experts": [],
            "exercises": [],
            "knowledge": [],
            "community": [],
            "journals": [],
        }
        ranked_all: List[tuple[int, Dict[str, Any]]] = []

        # 1. Features / Tools in project
        if "features" in active_types:
            feat_hits: List[tuple[int, Dict[str, Any]]] = []
            for f in FEATURE_CATALOG:
                allowed = f["roles"]
                if allowed is not None:
                    if "admin" in allowed and user_role != "admin":
                        continue
                    if "professional" in allowed and not (user_role == "professional" or has_pro_profile):
                        continue
                sc = _score_match(query_norm, tokens, f["title"], f"{f['subtitle']} {f['keywords']}")
                if sc > 0:
                    item = {
                        "id": f["id"],
                        "type": "features",
                        "title": f["title"],
                        "subtitle": f["subtitle"],
                        "badge": f["badge"],
                        "web_route": f["web_route"],
                        "mobile_route": f["mobile_route"],
                    }
                    feat_hits.append((sc, item))
            feat_hits.sort(key=lambda x: -x[0])
            groups["features"] = [it for _, it in feat_hits[:cap]]
            ranked_all.extend(feat_hits[:cap])

        # 2. Verified Experts
        if "experts" in active_types:
            pros = (
                db.query(Professional)
                .options(
                    joinedload(Professional.user).joinedload(User.identity_vault),
                    joinedload(Professional.user).joinedload(User.profile),
                )
                .filter(Professional.is_verified.is_(True))
                .limit(120)
                .all()
            )
            pro_hits: List[tuple[int, Dict[str, Any]]] = []
            for pro in pros:
                display_name = pro.title or "Chuyên gia"
                if pro.user and pro.user.identity_vault and pro.user.identity_vault.full_name_encrypted:
                    dec_name = (decrypt_field(pro.user.identity_vault.full_name_encrypted) or "").strip()
                    if dec_name:
                        display_name = dec_name
                specs = ""
                if pro.specializations_json:
                    try:
                        parsed = json.loads(pro.specializations_json)
                        if isinstance(parsed, list):
                            specs = ", ".join(str(x) for x in parsed)
                    except Exception:
                        specs = str(pro.specializations_json)
                primary = f"{display_name} {pro.title or ''}"
                secondary = f"{specs} {pro.specialization_text or ''} {pro.workplace or ''} {pro.bio or ''}"
                sc = _score_match(query_norm, tokens, primary, secondary)
                if sc > 0:
                    rate_vnd = int(getattr(pro, "hourly_rate_vnd", 0) or 0)
                    badge = (
                        f"{rate_vnd:,}đ/giờ"
                        if rate_vnd > 0
                        else (pro.hourly_rate or "Chuyên gia")
                    )
                    sub_parts = [p for p in [pro.title, specs or pro.workplace] if p]
                    item = {
                        "id": pro.id,
                        "type": "experts",
                        "title": display_name,
                        "subtitle": _snippet(" • ".join(sub_parts) or (pro.bio or ""), 110),
                        "badge": badge,
                        "web_route": f"/experts/{pro.id}",
                        "mobile_route": f"/expert/{pro.id}",
                    }
                    pro_hits.append((sc, item))
            pro_hits.sort(key=lambda x: -x[0])
            groups["experts"] = [it for _, it in pro_hits[:cap]]
            ranked_all.extend(pro_hits[:cap])

        # 3. Wellness Exercises
        if "exercises" in active_types:
            exs = (
                db.query(WellnessExercise)
                .filter(WellnessExercise.is_active.is_(True))
                .order_by(WellnessExercise.sort_order.asc())
                .limit(150)
                .all()
            )
            ex_hits: List[tuple[int, Dict[str, Any]]] = []
            for ex in exs:
                tags_str = " ".join(
                    str(x)
                    for x in (
                        (ex.needs_tags_json or [])
                        + (ex.target_audiences_json or [])
                    )
                )
                cat_vi = CATEGORY_LABELS_VI.get(ex.category, ex.category)
                sc = _score_match(
                    query_norm,
                    tokens,
                    ex.title,
                    f"{cat_vi} {ex.short_description or ''} {tags_str}",
                )
                if sc > 0:
                    item = {
                        "id": ex.id,
                        "type": "exercises",
                        "title": ex.title,
                        "subtitle": _snippet(ex.short_description or cat_vi, 110),
                        "badge": f"{cat_vi} • {ex.duration_minutes} phút",
                        "web_route": f"/wellness-plan?exercise={ex.id}",
                        "mobile_route": f"/(user)/explore?segment=wellness&exerciseId={ex.id}",
                    }
                    ex_hits.append((sc, item))
            ex_hits.sort(key=lambda x: -x[0])
            groups["exercises"] = [it for _, it in ex_hits[:cap]]
            ranked_all.extend(ex_hits[:cap])

        # 4. Published Knowledge Articles
        if "knowledge" in active_types:
            articles = (
                db.query(KnowledgeArticle)
                .filter(KnowledgeArticle.status == "published")
                .order_by(KnowledgeArticle.published_at.desc(), KnowledgeArticle.created_at.desc())
                .limit(120)
                .all()
            )
            art_hits: List[tuple[int, Dict[str, Any]]] = []
            for art in articles:
                sc = _score_match(query_norm, tokens, art.title, f"{art.slug} {art.body or ''}")
                if sc > 0:
                    item = {
                        "id": art.id,
                        "type": "knowledge",
                        "title": art.title,
                        "subtitle": _snippet((getattr(art, "summary", None) or art.body or ""), 115),
                        "badge": "Kiến thức",
                        "web_route": f"/knowledge/{art.slug}",
                        "mobile_route": f"/features/knowledge?slug={art.slug}",
                    }
                    art_hits.append((sc, item))
            art_hits.sort(key=lambda x: -x[0])
            groups["knowledge"] = [it for _, it in art_hits[:cap]]
            ranked_all.extend(art_hits[:cap])

        # 5. Approved Public Community Posts (exclude hidden, moderator-flagged, and others' crisis posts)
        if "community" in active_types:
            from app.services.crisis_service import CrisisService

            posts = (
                db.query(CommunityPost)
                .filter(
                    CommunityPost.is_hidden.is_(False),
                    CommunityPost.is_flagged.is_(False),
                    CommunityPost.approval_status == "approved",
                )
                .order_by(CommunityPost.created_at.desc())
                .limit(150)
                .all()
            )
            post_hits: List[tuple[int, Dict[str, Any]]] = []
            for p in posts:
                if p.author_id != current_user.id:
                    is_crisis, _ = CrisisService.detect_crisis_signal(f"{p.title or ''} {p.content or ''}")
                    if is_crisis:
                        continue
                title = (p.title or "").strip() or _snippet(p.content or "", 64)
                tags_txt = f"{p.topic_code or ''} {p.tags_json or ''}"
                sc = _score_match(query_norm, tokens, title, f"{p.content or ''} {tags_txt}")
                if sc > 0:
                    item = {
                        "id": p.id,
                        "type": "community",
                        "title": title,
                        "subtitle": _snippet(p.content or "", 110),
                        "badge": f"#{p.topic_code}" if p.topic_code else "Cộng đồng",
                        "web_route": f"/community/{p.id}",
                        "mobile_route": f"/features/community-post?id={p.id}",
                    }
                    post_hits.append((sc, item))
            post_hits.sort(key=lambda x: -x[0])
            groups["community"] = [it for _, it in post_hits[:cap]]
            ranked_all.extend(post_hits[:cap])

        # 6. Private Journals (STRICTLY current_user.id ONLY, decrypted in-memory)
        if "journals" in active_types:
            entries = (
                db.query(JournalEntry)
                .filter(JournalEntry.user_id == current_user.id)
                .order_by(JournalEntry.created_at.desc())
                .limit(100)
                .all()
            )
            j_hits: List[tuple[int, Dict[str, Any]]] = []
            for j in entries:
                plain_content = decrypt_field(j.content) or ""
                sc = _score_match(
                    query_norm,
                    tokens,
                    j.title or "",
                    f"{plain_content} {j.mood_tag or ''} {j.tags_json or ''}",
                )
                if sc > 0:
                    item = {
                        "id": j.id,
                        "type": "journals",
                        "title": j.title or "Nhật ký cảm xúc",
                        "subtitle": _snippet(plain_content, 110),
                        "badge": j.mood_tag or "Nhật ký",
                        "web_route": f"/journal?entry={j.id}",
                        "mobile_route": f"/features/journal?entry={j.id}",
                    }
                    j_hits.append((sc, item))
            j_hits.sort(key=lambda x: -x[0])
            groups["journals"] = [it for _, it in j_hits[:cap]]
            ranked_all.extend(j_hits[:cap])

        ranked_all.sort(key=lambda x: -x[0])
        flat_items = [it for _, it in ranked_all]

        return {
            "query": raw_q,
            "total": len(flat_items),
            "is_suggestions": False,
            "groups": groups,
            "items": flat_items,
        }

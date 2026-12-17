"""B1 — Daily Tarot 5-card interactive draw (3 free/day VN time, unlimited VIP) + Reading & History."""

from datetime import datetime, timedelta, timezone
import hashlib
import json
from pathlib import Path
import random
from typing import Optional

from fastapi import APIRouter, Depends, Query, Request
from sqlalchemy.orm import Session

from app.core.csrf import verify_web_csrf
from app.core.deps import get_current_user, get_db
from app.core.exceptions import AppException, ErrorCode
from app.core.responses import ok
from app.core.security import decode_access_token
from app.models.models import TarotReading, User
from app.models.social_vip import TarotDailyDraw, VipOrder
from app.schemas.schemas import TarotReadingRequest, TarotReadingResponse

router = APIRouter(prefix="/tarot", tags=["Tarot Self-Reflection"])

DAILY_FREE_LIMIT = 3
TAROT_DISCLAIMER = (
    "Nội dung Tarot mang tính chất giải trí và gợi mở chiêm nghiệm cá nhân, "
    "KHÔNG PHẢI là chẩn đoán y khoa hay tiên tri."
)

_TAROT_DECK_PATH = Path(__file__).resolve().parents[2] / "data" / "tarot_78_cards.json"

_FALLBACK_TAROT_CARDS = [
    {
        "id": 0,
        "code": "major_00_the_fool",
        "name_en": "The Fool",
        "name_vi": "Kẻ Khờ (The Fool)",
        "short_name_vi": "Kẻ Khờ",
        "arcana_type": "MAJOR",
        "suit": None,
        "rank_number": 0,
        "rank_label": "0",
        "element": "Khí",
        "keywords": ["Khởi đầu", "Tự do", "Niềm tin"],
        "meaning_upright": "Khởi đầu mới đầy hứng khởi, bước đi với tâm thế cởi mở và tin tưởng vào hành trình phía trước.",
        "meaning_reversed": "Do dự, thiếu chuẩn bị hoặc hành động vội vàng chưa cân nhắc kỹ rủi ro.",
        "reflection_prompt": "Nếu tạm gác nỗi sợ sai sót, bước thử nghiệm nhỏ an toàn nào bạn muốn bắt đầu hôm nay?",
    },
]


def _load_tarot_deck() -> list[dict]:
    if _TAROT_DECK_PATH.exists():
        try:
            loaded = json.loads(_TAROT_DECK_PATH.read_text(encoding="utf-8"))
            if isinstance(loaded, list) and len(loaded) >= 22:
                return loaded
        except Exception:
            pass
    return list(_FALLBACK_TAROT_CARDS)


TAROT_CARDS = _load_tarot_deck()

# Các lá bài mang sắc thái tiêu cực / nặng nề được loại trừ khỏi chế độ chọn 1 lá
# (Lá bài trong ngày & Trải bài 1 lá) để luôn giữ trải nghiệm trung lập, tích cực, nâng đỡ tinh thần.
NEGATIVE_TAROT_CODES = frozenset(
    {
        "major_13_death",
        "major_15_the_devil",
        "major_16_the_tower",
        "minor_cups_05_five",
        "minor_pentacles_05_five",
        "minor_swords_03_three",
        "minor_swords_05_five",
        "minor_swords_07_seven",
        "minor_swords_08_eight",
        "minor_swords_09_nine",
        "minor_swords_10_ten",
        "minor_wands_05_five",
        "minor_wands_10_ten",
    }
)

POSITIVE_NEUTRAL_TAROT_CARDS = [
    c for c in TAROT_CARDS if c.get("code") not in NEGATIVE_TAROT_CODES
] or TAROT_CARDS


def _vn_today_and_reset() -> tuple[str, str]:
    now_vn = datetime.now(timezone.utc) + timedelta(hours=7)
    date_vn = now_vn.strftime("%Y-%m-%d")
    next_midnight = (now_vn.replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(days=1))
    reset_utc = (next_midnight - timedelta(hours=7)).replace(tzinfo=timezone.utc)
    return date_vn, reset_utc.isoformat()


def _resolve_optional_user(request: Request, db: Session) -> Optional[User]:
    auth_header = request.headers.get("Authorization", "")
    token_str = ""
    if auth_header.startswith("Bearer "):
        token_str = auth_header[7:].strip()
    elif request.cookies.get("access_token"):
        token_str = (request.cookies.get("access_token") or "").strip()
    if token_str:
        payload = decode_access_token(token_str)
        if payload and payload.get("sub"):
            return db.query(User).filter(User.id == str(payload["sub"])).first()
        raise AppException(
            status_code=401,
            code=ErrorCode.AUTH_UNAUTHORIZED,
            message="Phiên đăng nhập đã hết hạn, vui lòng làm mới.",
        )
    if request.cookies.get("refresh_token"):
        raise AppException(
            status_code=401,
            code=ErrorCode.AUTH_UNAUTHORIZED,
            message="Phiên đăng nhập cần làm mới.",
        )
    return None


def _is_user_vip(db: Session, user: Optional[User]) -> bool:
    if not user:
        return False
    now = datetime.now(timezone.utc)
    orders = (
        db.query(VipOrder)
        .filter(VipOrder.user_id == user.id, VipOrder.status == "paid")
        .all()
    )
    for o in orders:
        if o.expires_at is None:
            return True
        exp = o.expires_at if o.expires_at.tzinfo else o.expires_at.replace(tzinfo=timezone.utc)
        if exp > now:
            return True
    return False


def _subject_key(request: Request, user: Optional[User]) -> str:
    if user:
        return f"user:{user.id}"
    client_ip = (request.client.host if request.client else "guest") or "guest"
    ua = request.headers.get("User-Agent", "")[:64]
    digest = hashlib.sha256(f"{client_ip}|{ua}".encode("utf-8")).hexdigest()[:24]
    return f"guest:{digest}"


@router.get("/deck")
def list_tarot_deck():
    """Trả toàn bộ bộ bài 78 lá Tarot chiêm nghiệm tâm lý (Rider-Waite-Smith Standard)."""
    return ok({"deck_code": "rws_standard_78", "count": len(TAROT_CARDS), "cards": TAROT_CARDS})


@router.get("/daily/status")
def get_daily_tarot_status(
    request: Request,
    db: Session = Depends(get_db),
):
    """Kiểm tra trạng thái lượt rút Tarot hàng ngày (3 lượt miễn phí/ngày giờ VN, VIP không giới hạn)."""
    user = _resolve_optional_user(request, db)
    is_vip = _is_user_vip(db, user)
    subj = _subject_key(request, user)
    date_vn, reset_at = _vn_today_and_reset()

    draws = (
        db.query(TarotDailyDraw)
        .filter(TarotDailyDraw.subject_key == subj, TarotDailyDraw.date_vn == date_vn)
        .order_by(TarotDailyDraw.created_at.desc())
        .all()
    )
    used = len(draws)
    limit = None if is_vip else DAILY_FREE_LIMIT
    remaining = None if is_vip else max(0, DAILY_FREE_LIMIT - used)
    last_card = None
    if draws:
        try:
            last_card = json.loads(draws[0].card_json)
        except Exception:
            last_card = None

    return ok(
        {
            "is_authenticated": user is not None,
            "is_vip": is_vip,
            "daily_limit": limit,
            "draws_used": used,
            "remaining_draws": remaining,
            "date_vn": date_vn,
            "timezone": "Asia/Ho_Chi_Minh",
            "reset_at": reset_at,
            "last_card": last_card,
            "disclaimer": TAROT_DISCLAIMER,
        }
    )


@router.post("/daily/draw")
def draw_daily_tarot_card(
    request: Request,
    db: Session = Depends(get_db),
):
    """Rút 1 lá bài Tarot chiêm nghiệm hàng ngày (giới hạn 3 lượt miễn phí/ngày theo giờ VN)."""
    user = _resolve_optional_user(request, db)
    is_vip = _is_user_vip(db, user)
    subj = _subject_key(request, user)
    date_vn, reset_at = _vn_today_and_reset()

    draws = (
        db.query(TarotDailyDraw)
        .filter(TarotDailyDraw.subject_key == subj, TarotDailyDraw.date_vn == date_vn)
        .all()
    )
    used = len(draws)
    if not is_vip and used >= DAILY_FREE_LIMIT:
        raise AppException(
            status_code=429,
            code=ErrorCode.RATE_LIMIT_EXCEEDED if hasattr(ErrorCode, "RATE_LIMIT_EXCEEDED") else "DAILY_LIMIT_REACHED",
            message="Bạn đã sử dụng hết 3 lượt rút Tarot miễn phí hôm nay. Quay lại vào ngày mai hoặc nâng cấp VIP nhé!",
        )

    drawn_ids = {d.card_id for d in draws}
    candidates = [
        c for c in POSITIVE_NEUTRAL_TAROT_CARDS if c["id"] not in drawn_ids
    ] or POSITIVE_NEUTRAL_TAROT_CARDS
    picked = dict(random.choice(candidates))
    picked["is_reversed"] = False
    picked["drawn_at"] = datetime.now(timezone.utc).isoformat()

    row = TarotDailyDraw(
        subject_key=subj,
        date_vn=date_vn,
        card_id=picked["id"],
        card_json=json.dumps(picked, ensure_ascii=False),
    )
    db.add(row)
    if user:
        db.add(
            TarotReading(
                user_id=user.id,
                reading_type="daily",
                question="Chiêm nghiệm hàng ngày",
                cards_drawn_json=json.dumps([picked], ensure_ascii=False),
                reflection_guidance=picked["reflection_prompt"],
                disclaimer=TAROT_DISCLAIMER,
            )
        )
    db.commit()

    new_used = used + 1
    return ok(
        {
            "card": picked,
            "is_authenticated": user is not None,
            "is_vip": is_vip,
            "daily_limit": None if is_vip else DAILY_FREE_LIMIT,
            "draws_used": new_used,
            "remaining_draws": None if is_vip else max(0, DAILY_FREE_LIMIT - new_used),
            "date_vn": date_vn,
            "timezone": "Asia/Ho_Chi_Minh",
            "reset_at": reset_at,
            "disclaimer": TAROT_DISCLAIMER,
        }
    )


@router.get("/history")
def get_tarot_history(
    limit: int = Query(20, ge=1, le=50),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    rows = (
        db.query(TarotReading)
        .filter(TarotReading.user_id == current_user.id)
        .order_by(TarotReading.created_at.desc())
        .limit(limit)
        .all()
    )
    out = []
    for r in rows:
        try:
            cards = json.loads(r.cards_drawn_json)
        except Exception:
            cards = []
        out.append(
            {
                "id": r.id,
                "reading_type": r.reading_type,
                "question": r.question,
                "cards": cards,
                "reflection_guidance": r.reflection_guidance,
                "disclaimer": r.disclaimer,
                "created_at": r.created_at.isoformat() if r.created_at else None,
            }
        )
    return ok(out)


@router.post("/reading", response_model=TarotReadingResponse)
def draw_reading(
    req: TarotReadingRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    _csrf: None = Depends(verify_web_csrf),
):
    is_single_draw = req.reading_type in ["daily", "single"]
    count = 1 if is_single_draw else 3
    pool = POSITIVE_NEUTRAL_TAROT_CARDS if is_single_draw else TAROT_CARDS
    sampled = random.sample(pool, min(count, len(pool)))
    cards_sample = [
        {**dict(c), "is_reversed": False if is_single_draw else (random.random() < 0.25)}
        for c in sampled
    ]

    reading = TarotReading(
        user_id=current_user.id,
        reading_type=req.reading_type,
        question=req.question,
        cards_drawn_json=json.dumps(cards_sample, ensure_ascii=False),
        reflection_guidance="Bạn có thể dùng biểu tượng của lá bài như một tấm gương gợi mở cảm xúc hiện tại để viết nhật ký hoặc điều chỉnh nhịp sinh hoạt — tuyệt đối không phải tiên tri hay chẩn đoán y khoa.",
        disclaimer=TAROT_DISCLAIMER,
    )
    db.add(reading)
    db.commit()
    db.refresh(reading)

    return TarotReadingResponse(
        id=reading.id,
        reading_type=reading.reading_type,
        cards=cards_sample,
        reflection_guidance=reading.reflection_guidance,
        disclaimer=reading.disclaimer,
        created_at=reading.created_at,
    )

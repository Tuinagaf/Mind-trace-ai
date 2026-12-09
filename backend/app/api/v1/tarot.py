"""B1 — Daily Tarot 5-card interactive draw (3 free/day VN time, unlimited VIP) + Reading & History."""

from datetime import datetime, timedelta, timezone
import hashlib
import json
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

TAROT_CARDS = [
    {
        "id": 0,
        "name_en": "The Fool",
        "name_vi": "Kẻ Khờ Khạo (The Fool)",
        "element": "Khí",
        "keywords": ["Khởi đầu mới", "Tự do", "Tiềm năng vô hạn"],
        "meaning_upright": "Bước nhảy niềm tin vào một chương mới. Tin tưởng vào hành trình phía trước với tâm thế cởi mở.",
        "reflection_prompt": "Nếu không sợ thất bại, quyết định can đảm nhất bạn muốn thực hiện hôm nay là gì?",
    },
    {
        "id": 1,
        "name_en": "The Magician",
        "name_vi": "Nhà Ảo Thuật (The Magician)",
        "element": "Khí",
        "keywords": ["Ý chí", "Chủ động", "Sáng tạo"],
        "meaning_upright": "Bạn đang sở hữu đầy đủ nguồn lực và sự tỉnh táo để biến ý định thành hành động cụ thể.",
        "reflection_prompt": "Điểm mạnh nào của bạn đang cần được khai thác trọn vẹn trong tuần này?",
    },
    {
        "id": 2,
        "name_en": "The High Priestess",
        "name_vi": "Nữ Đại Tư Tế (The High Priestess)",
        "element": "Nước",
        "keywords": ["Trực giác", "Tĩnh lặng", "Nội tâm"],
        "meaning_upright": "Lắng nghe tiếng nói dịu nhẹ bên trong bạn trong khoảng lặng thay vì vội vàng phản ứng.",
        "reflection_prompt": "Trực giác mách bảo bạn điều gì mà lý trí đang cố gắng phớt lờ?",
    },
    {
        "id": 3,
        "name_en": "The Empress",
        "name_vi": "Nữ Hoàng (The Empress)",
        "element": "Đất",
        "keywords": ["Nuôi dưỡng", "Tự chăm sóc", "Dịu dàng"],
        "meaning_upright": "Thời điểm để đối xử với bản thân thật dịu dàng, chăm sóc giấc ngủ, cơ thể và cảm xúc.",
        "reflection_prompt": "Hôm nay bạn có thể làm điều nhỏ bé nào để vỗ về chính mình?",
    },
    {
        "id": 6,
        "name_en": "The Lovers",
        "name_vi": "Đôi Tình Nhân (The Lovers)",
        "element": "Khí",
        "keywords": ["Hài hòa", "Lựa chọn", "Kết nối"],
        "meaning_upright": "Sự đồng điệu giữa giá trị cá nhân và những mối quan hệ lành mạnh xung quanh bạn.",
        "reflection_prompt": "Lựa chọn nào hiện tại đang thật sự phù hợp với giá trị cốt lõi của bạn?",
    },
    {
        "id": 8,
        "name_en": "Strength",
        "name_vi": "Sức Mạnh (Strength)",
        "element": "Lửa",
        "keywords": ["Kiên cường", "Bao dung", "Bình tĩnh"],
        "meaning_upright": "Sức mạnh thật sự đến từ sự điềm tĩnh và lòng trắc ẩn với chính những phần yếu đuối của mình.",
        "reflection_prompt": "Bạn đã vượt qua thử thách nào trong quá khứ bằng sự kiên nhẫn đáng tự hào?",
    },
    {
        "id": 9,
        "name_en": "The Hermit",
        "name_vi": "Ẩn Sĩ (The Hermit)",
        "element": "Đất",
        "keywords": ["Chiêm nghiệm", "Tạm dừng", "Sáng suốt"],
        "meaning_upright": "Một khoảng lùi yên tĩnh giúp bạn tách khỏi ồn ào và nhìn rõ điều thực sự quan trọng.",
        "reflection_prompt": "Nếu dành 15 phút hoàn toàn yên tĩnh hôm nay, bạn muốn suy ngẫm về điều gì?",
    },
    {
        "id": 14,
        "name_en": "Temperance",
        "name_vi": "Sự Điều Độ (Temperance)",
        "element": "Lửa",
        "keywords": ["Cân bằng", "Nhịp điệu", "Chữa lành"],
        "meaning_upright": "Mọi thứ đang dần đi vào nhịp điệu hài hòa. Không cần vội vã — từng bước nhỏ đều có giá trị.",
        "reflection_prompt": "Góc nào trong lịch sinh hoạt của bạn đang cần được điều chỉnh cho nhẹ nhàng hơn?",
    },
    {
        "id": 17,
        "name_en": "The Star",
        "name_vi": "Ngôi Sao (The Star)",
        "element": "Khí",
        "keywords": ["Hy vọng", "Chữa lành", "Niềm tin"],
        "meaning_upright": "Ánh sáng êm dịu khôi phục niềm tin và niềm hy vọng chữa lành sau những ngày căng thẳng.",
        "reflection_prompt": "Điều gì đang đem lại cho bạn nguồn cảm hứng và hy vọng lúc này?",
    },
    {
        "id": 19,
        "name_en": "The Sun",
        "name_vi": "Mặt Trời (The Sun)",
        "element": "Lửa",
        "keywords": ["Ấm áp", "Rạng rỡ", "Biết ơn"],
        "meaning_upright": "Nguồn năng lượng tích cực, rõ ràng và ấm áp. Hãy ghi nhận những niềm vui giản dị quanh bạn.",
        "reflection_prompt": "Có 3 điều nhỏ bé nào hôm nay khiến bạn cảm thấy biết ơn?",
    },
]


def _vn_today_and_reset() -> tuple[str, str]:
    now_vn = datetime.now(timezone.utc) + timedelta(hours=7)
    date_vn = now_vn.strftime("%Y-%m-%d")
    next_midnight = (now_vn.replace(hour=0, minute=0, second=0, microsecond=0) + timedelta(days=1))
    reset_utc = (next_midnight - timedelta(hours=7)).replace(tzinfo=timezone.utc)
    return date_vn, reset_utc.isoformat()


def _resolve_optional_user(request: Request, db: Session) -> Optional[User]:
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        payload = decode_access_token(auth_header[7:].strip())
        if payload and payload.get("sub"):
            return db.query(User).filter(User.id == str(payload["sub"])).first()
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
    candidates = [c for c in TAROT_CARDS if c["id"] not in drawn_ids] or TAROT_CARDS
    picked = dict(random.choice(candidates))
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
    cards_sample = random.sample(TAROT_CARDS, 1 if req.reading_type in ["daily", "single"] else 3)

    reading = TarotReading(
        user_id=current_user.id,
        reading_type=req.reading_type,
        question=req.question,
        cards_drawn_json=json.dumps(cards_sample, ensure_ascii=False),
        reflection_guidance="Bạn có thể dùng thông điệp của lá bài như một lời gợi mở để suy nghĩ về cảm xúc và lựa chọn của mình.",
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

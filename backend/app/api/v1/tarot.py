import json
import random
from datetime import datetime
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.csrf import verify_web_csrf
from app.core.deps import get_db, get_current_user
from app.models.models import TarotReading, User
from app.schemas.schemas import TarotReadingRequest, TarotReadingResponse

router = APIRouter(prefix="/tarot", tags=["Tarot Self-Reflection"])

TAROT_CARDS = [
    {
        "id": 0,
        "name_en": "The Fool",
        "name_vi": "Kẻ Khờ Khạo (The Fool)",
        "keywords": ["Khởi đầu mới", "Tự do", "Tiềm năng vô hạn"],
        "meaning_upright": "Bước nhảy niềm tin vào một chương mới. Tin tưởng vào hành trình phía trước.",
        "reflection_prompt": "Nếu không sợ thất bại, quyết định can đảm nhất bạn muốn thực hiện là gì?",
    },
    {
        "id": 1,
        "name_en": "The Magician",
        "name_vi": "Nhà Ảo Thuật (The Magician)",
        "keywords": ["Ý chí", "Năng lực biểu hiện", "Hành động"],
        "meaning_upright": "Bạn sở hữu đầy đủ công cụ để biến suy nghĩ thành hiện thực.",
        "reflection_prompt": "Điểm mạnh nào của bạn đang cần được khai thác trọn vẹn?",
    },
    {
        "id": 2,
        "name_en": "The High Priestess",
        "name_vi": "Nữ Đại Tư Tế (The High Priestess)",
        "keywords": ["Trực giác", "Tĩnh lặng", "Trí tuệ tiềm thức"],
        "meaning_upright": "Lắng nghe tiếng nói nhỏ nhẹ bên trong bạn trong sự tĩnh lặng.",
        "reflection_prompt": "Trực giác mách bảo bạn điều gì mà lý trí đang cố gắng phớt lờ?",
    },
    {
        "id": 17,
        "name_en": "The Star",
        "name_vi": "Ngôi Sao (The Star)",
        "keywords": ["Hy vọng", "Chữa lành", "Niềm tin"],
        "meaning_upright": "Ánh sáng êm dịu khôi phục niềm tin và niềm hy vọng chữa lành sau giông bão.",
        "reflection_prompt": "Điều gì đang đem lại cho bạn nguồn cảm hứng và hy vọng lúc này?",
    },
]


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
        cards_drawn_json=json.dumps(cards_sample),
        reflection_guidance="Bạn có thể dùng thông điệp của lá bài như một lời gợi mở để suy nghĩ về cảm xúc và lựa chọn của mình.",
        disclaimer="Nội dung Tarot mang tính chất giải trí và gợi mở chiêm nghiệm cá nhân, KHÔNG PHẢI là chẩn đoán y khoa hay tiên tri.",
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


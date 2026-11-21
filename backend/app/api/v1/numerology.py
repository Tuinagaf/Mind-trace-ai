from fastapi import APIRouter, Depends
from app.core.csrf import verify_web_csrf
from app.schemas.schemas import NumerologyCalculateRequest, NumerologyCalculateResponse

router = APIRouter(prefix="/numerology", tags=["Numerology Self-Exploration"])


@router.post("/calculate", response_model=NumerologyCalculateResponse)
def calculate_numerology(
    req: NumerologyCalculateRequest,
    _csrf: None = Depends(verify_web_csrf),
):
    digits = [int(c) for c in req.birth_date if c.isdigit()]
    total = sum(digits)

    def reduce_num(n: int) -> int:
        if n in [11, 22, 33] or n < 10:
            return n
        return reduce_num(sum(int(c) for c in str(n)))

    life_path = reduce_num(total)

    meanings = {
        1: {
            "meaning": "Người tiên phong, tính tự chủ cao, quyết đoán và ý chí kiến tạo.",
            "strengths": ["Quyết đoán", "Độc lập", "Sáng tạo"],
            "growths": ["Học cách kiên nhẫn lắng nghe", "Tránh bảo thủ"],
            "questions": ["Dự định can đảm nào bạn đang ấp ủ bắt đầu?"],
        },
        7: {
            "meaning": "Nhà tư tưởng, người tìm kiếm chiều sâu nội tâm, chân lý và sự thật.",
            "strengths": ["Phân tích sâu sắc", "Trực giác", "Trí tuệ"],
            "growths": ["Mở lòng kết nối cảm xúc", "Tránh cô lập"],
            "questions": ["Khoảng lặng gần đây đã đem lại cho bạn nhận thức gì về bản thân?"],
        },
    }

    info = meanings.get(life_path, meanings[7])

    return NumerologyCalculateResponse(
        birth_date=req.birth_date,
        full_name=req.full_name,
        life_path_number=life_path,
        life_path_meaning_vi=info["meaning"],
        strengths_vi=info["strengths"],
        growth_areas_vi=info["growths"],
        reflection_questions_vi=info["questions"],
        disclaimer="Thần số học là công cụ tự khám phá mang tính biểu trưng và giải trí, không phải là đánh giá tâm lý hay chẩn đoán y khoa dựa trên bằng chứng.",
    )


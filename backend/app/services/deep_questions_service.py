"""Service hỏi sâu tâm sự thích ứng bằng AI (hợp nhất với Phân tích cảm xúc).

Đặc điểm:
- Cổng consent ai_deep_questions + lọc PII nghiêm ngặt trước khi gọi AI + chặn từ cấm chẩn đoán
- Mỗi vòng AI sinh: phản hồi đồng cảm tự nhiên (`empathy_vi`), 1 câu hỏi đào sâu thích ứng theo
  mạch tâm sự và chiều đo (`dimension`), cùng >= 5 lựa chọn tùy biến gắn điểm 0..3
- Người dùng có thể chọn phương án, tự viết tâm sự (`custom_text`), hoặc kết hợp cả hai;
  có thể tổng hợp sớm sau >= 2 vòng hoặc đi hết tối đa 8 vòng
- Khi hoàn tất: tính bộ chỉ số 5 chiều chi tiết, lưu đồng bộ vào `screening_session_results`,
  `session_insights`, `daily_mood` và `ai_analyses` (`source_type="deep_reflection"`)
"""

from __future__ import annotations

import json
import logging
import re
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.core.encryption import decrypt_field, encrypt_field
from app.core.exceptions import AppException, ErrorCode
from app.models.base import utc_now
from app.models.companion import (
    ChatSession,
    Conversation,
    Message,
    ScreeningAnswer,
    ScreeningSessionResult,
    SessionInsight,
)
from app.models.models import AIAnalysis
from app.repositories.identity_vault_repository import IdentityVaultRepository
from app.services import ai_provider, chat_session_service, screening_session_service
from app.services.ai_service import EMOTION_ANALYSIS_DISCLAIMER_VI
from app.services.consent_service import ConsentService
from app.services.mood_service import compute_daily_mood, to_utc_date

logger = logging.getLogger(__name__)

MAX_DEEP_ROUNDS = 8
MIN_FINISH_EARLY_ROUNDS = 2
MIN_OPTIONS_COUNT = 5

SCREENING_DISCLAIMER_VI = "Mô phỏng sàng lọc, không phải chẩn đoán"
ELEVATED_SUGGESTION_MESSAGE = (
    "Một số mục đang cao hơn bình thường. Đây là gợi ý sàng lọc, không phải chẩn đoán. "
    "Bạn nên trao đổi với chuyên gia."
)
MODERATE_SUGGESTION_MESSAGE = (
    "Một số dấu hiệu áp lực đang ở mức cần chú ý. Đây là gợi ý sàng lọc, không phải chẩn đoán. "
    "Bạn nên dành thời gian nghỉ ngơi hoặc trao đổi thêm với người tin cậy."
)
LOW_SUGGESTION_MESSAGE = (
    "Các mục ghi nhận hiện đang ở mức ổn định. Đây là gợi ý sàng lọc, không phải chẩn đoán. "
    "Hãy tiếp tục duy trì thói quen chăm sóc bản thân."
)

DIMENSIONS: Tuple[Tuple[str, str], ...] = (
    ("emotional_balance", "Cân bằng cảm xúc"),
    ("stress_load", "Áp lực & Căng thẳng"),
    ("sleep_body", "Giấc ngủ & Thể chất"),
    ("energy_motivation", "Năng lượng & Động lực"),
    ("social_connection", "Kết nối & Chia sẻ"),
)
DIMENSION_LABELS: Dict[str, str] = dict(DIMENSIONS)
DIMENSION_CODES: Tuple[str, ...] = tuple(code for code, _ in DIMENSIONS)

DEEP_QUESTIONS_SYSTEM_PROMPT = (
    "Bạn là một người bạn đồng hành lắng nghe tâm sự cực kỳ tinh tế, ấm áp và chân thành bằng tiếng Việt "
    "(như đang ngồi trò chuyện 1-1 ngoài đời thực, xưng 'mình' - 'bạn', tuyệt đối không khô khan như phiếu khảo sát). "
    "QUY TẮC AN TOÀN BẮT BUỘC: KHÔNG chẩn đoán y khoa, KHÔNG gọi tên bệnh lý/rối loạn tâm thần, KHÔNG kê đơn hay tư vấn dùng thuốc. "
    "QUY TẮC BÁM SÁT CHỦ ĐỀ BẮT BUỘC: Mọi câu đồng cảm, câu hỏi đào sâu và 5 lựa chọn trả lời PHẢI bám sát đúng chủ đề, "
    "hoàn cảnh cụ thể mà người dùng vừa kể (ví dụ: áp lực công việc/deadline, thi cử/học tập, mất ngủ, chuyện tình cảm, gia đình, tài chính hay cảm giác cô đơn) "
    "để đo chính xác mức độ ảnh hưởng thực tế lên đời sống của họ — KHÔNG đặt câu hỏi chung chung lạc đề.\n"
    "Dựa vào toàn bộ mạch tâm sự và điều người dùng vừa chia sẻ, hãy:\n"
    "1) Viết `empathy_vi`: 1-2 câu phản hồi đồng cảm rất tự nhiên, nhắc đúng chi tiết/chủ đề người dùng vừa nói.\n"
    "2) Chọn `dimension` cần khám phá tiếp trong 5 chiều: emotional_balance | stress_load | sleep_body | energy_motivation | social_connection.\n"
    "3) Đặt `question_vi`: 1 câu hỏi đào sâu thật tự nhiên, nối tiếp trực tiếp từ chủ đề người dùng đang kể để đo mức độ ảnh hưởng.\n"
    "4) Tạo đúng 5 lựa chọn trả lời (`options`) viết theo ngữ cảnh CỤ THỂ của chủ đề và câu hỏi đó (không dùng các nhãn chung chung như 'Đáp án A/B'), "
    "sắp xếp từ nhẹ nhất (score 0) đến nặng/ảnh hưởng nhiều nhất (score 3), mỗi lựa chọn ngắn gọn tự nhiên như lời người thật trả lời.\n"
    "CHỈ trả về duy nhất 1 đối tượng JSON hợp lệ (không giải thích ngoài JSON):\n"
    "{\n"
    '  "empathy_vi": "...",\n'
    '  "dimension": "stress_load",\n'
    '  "question_vi": "...",\n'
    '  "options": [\n'
    '    {"option_code": "opt_1", "label_vi": "...", "score": 0},\n'
    '    {"option_code": "opt_2", "label_vi": "...", "score": 1},\n'
    '    {"option_code": "opt_3", "label_vi": "...", "score": 2},\n'
    '    {"option_code": "opt_4", "label_vi": "...", "score": 3},\n'
    '    {"option_code": "opt_5", "label_vi": "...", "score": 3}\n'
    "  ]\n"
    "}"
)

DEEP_SYNTHESIS_SYSTEM_PROMPT = (
    "Bạn là người bạn đồng hành thấu cảm tổng kết buổi tâm sự sâu bằng tiếng Việt. "
    "QUY TẮC BẮT BUỘC: KHÔNG chẩn đoán, KHÔNG gọi tên bệnh lý/rối loạn, KHÔNG kê đơn hay khuyên dùng thuốc. "
    "Dựa vào tóm tắt mạch tâm sự và chỉ số 5 chiều đã đo, hãy CHỈ trả về duy nhất 1 đối tượng JSON hợp lệ:\n"
    "{\n"
    '  "dominant_sentiment": "positive" | "neutral" | "mixed" | "negative",\n'
    '  "emotions": [{"name": "Tên cảm xúc tiếng Việt tinh tế", "confidence": 0.0-1.0}],\n'
    '  "topics": ["Chủ đề ngắn tiếng Việt"],\n'
    '  "stress_signals": ["Tín hiệu áp lực cụ thể nếu có"],\n'
    '  "summary": "2-3 câu phản chiếu ấm áp, chân thực về điều người dùng đang trải qua.",\n'
    '  "supportive_response": "2-3 câu gợi ý nhẹ nhàng, thực tế, tôn trọng nhịp độ của người dùng."\n'
    "}"
)

FORBIDDEN_TERMS: tuple[str, ...] = (
    "trầm cảm",
    "rối loạn lo âu",
    "rối loạn lưỡng cực",
    "tâm thần phân liệt",
    "chẩn đoán",
    "kê đơn",
    "uống thuốc",
    "bệnh lý",
    "bệnh tâm thần",
    "depression",
    "bipolar",
    "schizophrenia",
    "diagnosis",
    "disorder",
    "ptsd",
    "ocd",
    "adhd",
)

_STANDARD_FIVE_OPTIONS: List[Dict[str, Any]] = [
    {"option_code": "never", "label_vi": "Không hề ảnh hưởng, mình vẫn thấy ổn", "score": 0},
    {"option_code": "rarely", "label_vi": "Thoáng qua 1–2 ngày rồi tự dịu lại", "score": 1},
    {"option_code": "sometimes", "label_vi": "Thỉnh thoảng vài ngày trong tuần", "score": 2},
    {"option_code": "often", "label_vi": "Khá thường xuyên, hơn nửa số ngày", "score": 3},
    {"option_code": "almost_daily", "label_vi": "Gần như mỗi ngày và khiến mình khá nặng nề", "score": 3},
]

_OPTION_SCORES: Dict[str, int] = {
    "never": 0,
    "rarely": 1,
    "sometimes": 2,
    "often": 3,
    "almost_daily": 3,
    "opt_1": 0,
    "opt_2": 1,
    "opt_3": 2,
    "opt_4": 3,
    "opt_5": 3,
}

_FALLBACK_BANK: List[Dict[str, Any]] = [
    {
        "dimension": "emotional_balance",
        "empathy_vi": "Cảm ơn bạn đã mở lòng kể với mình. Khi cảm xúc chất chồng, chỉ cần dừng lại gọi tên nó ra cũng đã là một bước rất đáng quý.",
        "question_vi": "Trong khoảng 1–2 tuần gần đây, cảm giác nặng lòng hoặc chùng xuống thường ghé thăm bạn với mức độ như thế nào?",
        "options": [
            {"option_code": "never", "label_vi": "Hầu như không, tâm trạng mình khá nhẹ nhàng", "score": 0},
            {"option_code": "rarely", "label_vi": "Chỉ thoáng qua một hai hôm rồi ổn lại", "score": 1},
            {"option_code": "sometimes", "label_vi": "Thỉnh thoảng xuất hiện vài ngày trong tuần", "score": 2},
            {"option_code": "often", "label_vi": "Khá thường xuyên, chiếm hơn nửa thời gian", "score": 3},
            {"option_code": "almost_daily", "label_vi": "Gần như mỗi ngày đều thấy nặng trĩu trong lòng", "score": 3},
        ],
    },
    {
        "dimension": "sleep_body",
        "empathy_vi": "Mình hiểu cảm giác đó — khi trong đầu có nhiều điều phải nghĩ, cơ thể và giấc ngủ thường là nơi lên tiếng đầu tiên.",
        "question_vi": "Giấc ngủ và cảm giác cơ thể (khó vào giấc, tỉnh giữa đêm hay căng cứng vai gáy) gần đây của bạn ra sao?",
        "options": [
            {"option_code": "never", "label_vi": "Ngủ sâu giấc và sáng dậy khá tỉnh táo", "score": 0},
            {"option_code": "rarely", "label_vi": "Đôi hôm khó ngủ nhưng nhìn chung vẫn ổn", "score": 1},
            {"option_code": "sometimes", "label_vi": "Thường xuyên trằn trọc hoặc ngủ không trọn giấc", "score": 2},
            {"option_code": "often", "label_vi": "Khó ngủ nhiều đêm liền, người hay uể oải", "score": 3},
            {"option_code": "almost_daily", "label_vi": "Mất ngủ kéo dài và cơ thể luôn trong trạng thái căng", "score": 3},
        ],
    },
    {
        "dimension": "stress_load",
        "empathy_vi": "Nghe bạn chia sẻ, mình thấy bạn đang phải gồng gánh khá nhiều đầu việc và suy nghĩ cùng lúc.",
        "question_vi": "Khi đối mặt với công việc, học tập hoặc các kế hoạch sắp tới, mức độ căng thẳng hay bồn chồn bên trong bạn như thế nào?",
        "options": [
            {"option_code": "never", "label_vi": "Mình kiểm soát được và thấy khá thong thả", "score": 0},
            {"option_code": "rarely", "label_vi": "Hơi gấp gáp vài lúc nhưng nhanh lấy lại nhịp", "score": 1},
            {"option_code": "sometimes", "label_vi": "Thỉnh thoảng thấy rối và khó thả lỏng đầu óc", "score": 2},
            {"option_code": "often", "label_vi": "Thường xuyên cảm thấy áp lực đè nặng và hồi hộp", "score": 3},
            {"option_code": "almost_daily", "label_vi": "Lúc nào cũng căng như dây đàn, rất khó dừng suy nghĩ", "score": 3},
        ],
    },
    {
        "dimension": "energy_motivation",
        "empathy_vi": "Cơ thể mình không phải cỗ máy vô hạn — khi phải chịu áp lực lâu, chuyện hụt hơi hay mất hứng thú là phản ứng rất tự nhiên.",
        "question_vi": "Mức năng lượng trong ngày và hứng thú của bạn với những điều nhỏ mình từng thích dạo này thế nào?",
        "options": [
            {"option_code": "never", "label_vi": "Năng lượng dồi dào và vẫn hứng thú làm nhiều việc", "score": 0},
            {"option_code": "rarely", "label_vi": "Hơi đuối cuối ngày nhưng nghỉ ngơi là hồi lại", "score": 1},
            {"option_code": "sometimes", "label_vi": "Vài hôm thấy cạn pin, ngại bắt đầu việc mới", "score": 2},
            {"option_code": "often", "label_vi": "Thường xuyên mệt mỏi, ít còn hứng thú như trước", "score": 3},
            {"option_code": "almost_daily", "label_vi": "Gần như kiệt sức cả ngày, làm việc gì cũng thấy quá sức", "score": 3},
        ],
    },
    {
        "dimension": "social_connection",
        "empathy_vi": "Nhiều lúc mệt mỏi, người ta chỉ muốn thu mình vào một góc nhỏ vì sợ phải giải thích hay sợ làm phiền người khác.",
        "question_vi": "Gần đây bạn có dễ chia sẻ nỗi lòng với gia đình, bạn bè hay đang có xu hướng muốn giữ hết một mình?",
        "options": [
            {"option_code": "never", "label_vi": "Mình có người tin cậy để trò chuyện rất thoải mái", "score": 0},
            {"option_code": "rarely", "label_vi": "Vẫn kết nối bình thường, chỉ đôi lúc muốn yên tĩnh", "score": 1},
            {"option_code": "sometimes", "label_vi": "Hơi ngại mở lời nên hay giữ trong lòng vài chuyện", "score": 2},
            {"option_code": "often", "label_vi": "Thường né gặp gỡ và thấy khó để ai hiểu mình", "score": 3},
            {"option_code": "almost_daily", "label_vi": "Cảm thấy khá cô đơn và gần như thu mình hoàn toàn", "score": 3},
        ],
    },
    {
        "dimension": "stress_load",
        "empathy_vi": "Mình đang lắng nghe rất kỹ. Để hiểu rõ hơn cách áp lực đang ảnh hưởng tới nhịp sống hằng ngày của bạn nhé.",
        "question_vi": "Sự bận tâm hiện tại có làm bạn khó tập trung vào những việc trước mắt hoặc hay quên vặt không?",
        "options": [
            {"option_code": "never", "label_vi": "Vẫn tập trung tốt vào mọi việc hằng ngày", "score": 0},
            {"option_code": "rarely", "label_vi": "Đôi khi hơi phân tâm nhưng nhanh quay lại được", "score": 1},
            {"option_code": "sometimes", "label_vi": "Thỉnh thoảng đầu óc hay trôi đi chỗ khác", "score": 2},
            {"option_code": "often", "label_vi": "Khó tập trung khá rõ, hiệu suất bị giảm xuống", "score": 3},
            {"option_code": "almost_daily", "label_vi": "Gần như không thể tập trung vì suy nghĩ cứ quay vòng", "score": 3},
        ],
    },
    {
        "dimension": "sleep_body",
        "empathy_vi": "Cảm ơn bạn đã chia sẻ rất thật. Đôi khi thói quen ăn uống, nghỉ ngơi cũng âm thầm phản ánh sức tải bên trong mình.",
        "question_vi": "Nhịp ăn uống và khoảng thời gian nghỉ ngơi cho riêng bản thân trong tuần vừa rồi của bạn có bị xáo trộn không?",
        "options": [
            {"option_code": "never", "label_vi": "Mình vẫn giữ được giờ giấc ăn nghỉ đều đặn", "score": 0},
            {"option_code": "rarely", "label_vi": "Chỉ lệch nhịp một hai bữa bận rộn", "score": 1},
            {"option_code": "sometimes", "label_vi": "Vài hôm bỏ bữa hoặc ăn nghỉ thất thường", "score": 2},
            {"option_code": "often", "label_vi": "Khá xáo trộn, ít khi có thời gian thực sự nghỉ", "score": 3},
            {"option_code": "almost_daily", "label_vi": "Rối loạn nhịp sinh hoạt kéo dài, hầu như quên chăm mình", "score": 3},
        ],
    },
    {
        "dimension": "emotional_balance",
        "empathy_vi": "Chúng ta sắp đi hết vòng trò chuyện sâu này rồi — câu hỏi cuối để mình nắm trọn vẹn điều bạn đang cần nhất lúc này.",
        "question_vi": "Nhìn tổng thể lúc này, cảm giác cần một điểm tựa lắng nghe hoặc sự đồng hành chuyên sâu ở bạn lớn đến mức nào?",
        "options": [
            {"option_code": "never", "label_vi": "Mình chỉ muốn tự chiêm nghiệm nhẹ, hiện khá vững vàng", "score": 0},
            {"option_code": "rarely", "label_vi": "Chỉ cần vài gợi ý thư giãn nhỏ để cân bằng hơn", "score": 1},
            {"option_code": "sometimes", "label_vi": "Mình muốn có lộ trình nhẹ nhàng để theo dõi thêm", "score": 2},
            {"option_code": "often", "label_vi": "Mình thấy khá cần người lắng nghe và định hướng rõ ràng", "score": 3},
            {"option_code": "almost_daily", "label_vi": "Mình thực sự muốn sớm trao đổi cùng một chuyên gia đáng tin cậy", "score": 3},
        ],
    },
]

_EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")
_PHONE_RE = re.compile(r"(?:\+?84|0)(?:[\s.\-]?\d){8,10}")
_ADDRESS_RE = re.compile(
    r"(?:số\s+\d+\s+đường\s+[^,.;\n]{1,40}|đường\s+[^,.;\n]{1,40}|"
    r"(?:phường|xã|quận|huyện|thành\s+phố|tp\.?|tỉnh)\s+[^,.;\n]{1,35})",
    flags=re.IGNORECASE,
)
_NAME_INTRO_RE = re.compile(
    r"(?:tên\s+(?:tôi|mình|em|anh|chị)\s+là|tôi\s+là|mình\s+là)\s+[^,.;\n]{2,40}",
    flags=re.IGNORECASE,
)

_DQ_META_PREFIX = "__DQ_TURN_JSON__:"


def scrub_pii(text: str, *, known_name: Optional[str] = None) -> str:
    """Loại email, số điện thoại, địa chỉ, tên trước khi gửi cho AI provider."""
    cleaned = text or ""
    if known_name and known_name.strip():
        cleaned = re.sub(re.escape(known_name.strip()), "[đã ẩn]", cleaned, flags=re.IGNORECASE)
    cleaned = _EMAIL_RE.sub("[đã ẩn]", cleaned)
    cleaned = _PHONE_RE.sub("[đã ẩn]", cleaned)
    cleaned = _ADDRESS_RE.sub("[đã ẩn]", cleaned)
    cleaned = _NAME_INTRO_RE.sub("[đã ẩn]", cleaned)
    return " ".join(cleaned.split())


def contains_forbidden_term(text: str) -> bool:
    lower = (text or "").lower()
    return any(term in lower for term in FORBIDDEN_TERMS)


def _extract_json_dict(raw_output: str) -> Dict[str, Any]:
    cleaned = (raw_output or "").strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned, flags=re.IGNORECASE)
        cleaned = re.sub(r"\s*```$", "", cleaned).strip()
    try:
        parsed = json.loads(cleaned)
        if isinstance(parsed, dict):
            return parsed
    except Exception:
        pass
    start = cleaned.find("{")
    end = cleaned.rfind("}")
    if start != -1 and end != -1 and end > start:
        parsed = json.loads(cleaned[start : end + 1])
        if isinstance(parsed, dict):
            return parsed
    raise ValueError("Phản hồi JSON không hợp lệ từ AI.")


def validate_question_payload(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Kiểm tra đầu ra câu hỏi từ AI: bắt buộc >= 5 lựa chọn và không chứa từ cấm."""
    if not isinstance(payload, dict):
        raise ValueError("Payload câu hỏi không hợp lệ.")
    q_text = str(payload.get("question_vi") or "").strip()
    if not q_text or contains_forbidden_term(q_text):
        raise ValueError("Câu hỏi rỗng hoặc vi phạm danh sách từ cấm.")

    empathy_vi = str(payload.get("empathy_vi") or "").strip()
    if empathy_vi and contains_forbidden_term(empathy_vi):
        raise ValueError("Phản hồi đồng cảm vi phạm danh sách từ cấm.")

    raw_dim = str(payload.get("dimension") or "").strip().lower()
    dimension = raw_dim if raw_dim in DIMENSION_LABELS else None

    raw_opts = payload.get("options")
    if not isinstance(raw_opts, list) or len(raw_opts) < MIN_OPTIONS_COUNT:
        raise ValueError(f"Cần tối thiểu {MIN_OPTIONS_COUNT} lựa chọn.")

    cleaned_opts: List[Dict[str, Any]] = []
    seen_codes = set()
    for idx, opt in enumerate(raw_opts):
        if not isinstance(opt, dict):
            raise ValueError("Lựa chọn không hợp lệ.")
        code = str(opt.get("option_code") or f"opt_{idx + 1}").strip()[:40]
        label = str(opt.get("label_vi") or "").strip()
        if not code or not label or code in seen_codes or contains_forbidden_term(label):
            raise ValueError("Lựa chọn thiếu nội dung, trùng mã hoặc chứa từ cấm.")
        seen_codes.add(code)
        raw_score = opt.get("score", min(idx, 3))
        try:
            score_val = max(0, min(3, int(raw_score)))
        except (TypeError, ValueError):
            score_val = 1
        cleaned_opts.append({"option_code": code, "label_vi": label, "score": score_val})

    return {
        "empathy_vi": empathy_vi,
        "dimension": dimension,
        "question_vi": q_text,
        "options": cleaned_opts,
    }


_TOPIC_KEYWORDS_MAP: Dict[str, Tuple[str, ...]] = {
    "work": ("công việc", "deadline", "sếp", "đồng nghiệp", "văn phòng", "làm việc", "tăng ca", "ot", "burnout", "dự án", "kpi"),
    "study": ("học tập", "thi cử", "bài tập", "đại học", "điểm số", "đồ án", "luận văn", "sinh viên", "môn học", "kỳ thi"),
    "sleep": ("mất ngủ", "khó ngủ", "giấc ngủ", "thức khuya", "tỉnh giữa đêm", "ngủ không sâu", "trằn trọc", "ngủ chập chờn"),
    "romance": ("người yêu", "tình yêu", "chia tay", "vợ chồng", "hôn nhân", "cãi nhau", "tình cảm", "hẹn hò", "người ấy"),
    "family": ("gia đình", "bố mẹ", "cha mẹ", "ba mẹ", "con cái", "anh chị", "nhà cửa", "kỳ vọng gia đình"),
    "finance": ("tài chính", "tiền bạc", "nợ", "lương", "chi tiêu", "thu nhập", "kinh tế", "hóa đơn"),
    "loneliness": ("cô đơn", "một mình", "lạc lõng", "không ai hiểu", "trống rỗng", "ngại gặp", "thu mình", "bạn bè"),
}

_TOPIC_LABELS_VI: Dict[str, str] = {
    "work": "Công việc & Áp lực nghề nghiệp",
    "study": "Học tập & Thi cử",
    "sleep": "Giấc ngủ & Nhịp sinh học",
    "romance": "Tình cảm & Mối quan hệ",
    "family": "Gia đình & Kỳ vọng",
    "finance": "Tài chính & An tâm cuộc sống",
    "loneliness": "Kết nối xã hội & Cảm giác cô đơn",
}

_TOPIC_FALLBACK_BANKS: Dict[str, List[Dict[str, Any]]] = {
    "work": [
        {
            "dimension": "stress_load",
            "empathy_vi": "Nghe bạn kể về áp lực công việc hiện tại, mình cảm nhận rõ bạn đang phải gồng mình chạy theo khá nhiều kỳ vọng và đầu việc cùng lúc.",
            "question_vi": "Trong tuần vừa rồi, khối lượng công việc và deadline khiến bạn cảm thấy căng thẳng hoặc khó thở ra nhẹ nhõm ở mức nào?",
            "options": [
                {"option_code": "never", "label_vi": "Mình vẫn sắp xếp được và kiểm soát nhịp làm việc tốt", "score": 0},
                {"option_code": "rarely", "label_vi": "Chỉ hơi gấp vào vài khung giờ cao điểm rồi dịu lại", "score": 1},
                {"option_code": "sometimes", "label_vi": "Vài ngày trong tuần thấy rối và khó tập trung vì quá nhiều việc", "score": 2},
                {"option_code": "often", "label_vi": "Thường xuyên quá tải, tan làm rồi đầu óc vẫn xoay quanh việc", "score": 3},
                {"option_code": "almost_daily", "label_vi": "Gần như kiệt sức mỗi ngày, chỉ nghĩ tới công việc đã thấy nặng nề", "score": 3},
            ],
        },
        {
            "dimension": "sleep_body",
            "empathy_vi": "Khi công việc đè nặng cả ngày, cơ thể và giấc ngủ thường là nơi phản ứng rõ nhất vào buổi tối.",
            "question_vi": "Áp lực từ công việc có đang làm bạn khó ngủ, đau mỏi cổ vai gáy hoặc mệt rũ khi thức dậy đi làm không?",
            "options": [
                {"option_code": "never", "label_vi": "Tan làm mình vẫn ngủ ngon và sáng dậy tỉnh táo", "score": 0},
                {"option_code": "rarely", "label_vi": "Đôi hôm trằn trọc nhẹ trước ngày họp quan trọng", "score": 1},
                {"option_code": "sometimes", "label_vi": "Thỉnh thoảng khó vào giấc và hay căng cứng vai gáy", "score": 2},
                {"option_code": "often", "label_vi": "Nhiều đêm nghĩ chuyện công việc nên ngủ chập chờn, sáng uể oải", "score": 3},
                {"option_code": "almost_daily", "label_vi": "Mất ngủ và đau mỏi kéo dài, cảm giác cơ thể cạn sạch pin", "score": 3},
            ],
        },
        {
            "dimension": "energy_motivation",
            "empathy_vi": "Cảm giác phải cố gồng liên tục rất dễ bào mòn hứng thú với những việc mình từng làm tốt.",
            "question_vi": "Mức động lực mỗi sáng bắt đầu ngày làm việc và năng lượng sau giờ làm của bạn gần đây thế nào?",
            "options": [
                {"option_code": "never", "label_vi": "Vẫn giữ được sự chủ động và còn sức tận hưởng buổi tối", "score": 0},
                {"option_code": "rarely", "label_vi": "Hơi đuối cuối ngày nhưng nghỉ cuối tuần là hồi phục", "score": 1},
                {"option_code": "sometimes", "label_vi": "Vài hôm thấy ngán việc, về nhà chỉ muốn nằm yên", "score": 2},
                {"option_code": "often", "label_vi": "Rất khó lấy đà làm việc, hiệu suất giảm và dễ cáu gắt", "score": 3},
                {"option_code": "almost_daily", "label_vi": "Gần như mất hết hứng thú và kiệt sức cả thể chất lẫn tinh thần", "score": 3},
            ],
        },
        {
            "dimension": "social_connection",
            "empathy_vi": "Nhiều khi áp lực ở chỗ làm khiến mình ngại chia sẻ vì sợ làm phiền đồng nghiệp hay người nhà lo lắng.",
            "question_vi": "Bạn có dễ trao đổi khối lượng việc với sếp/đồng nghiệp hoặc chia sẻ áp lực này với người thân không?",
            "options": [
                {"option_code": "never", "label_vi": "Mình có thể trao đổi thẳng thắn và luôn có người hỗ trợ", "score": 0},
                {"option_code": "rarely", "label_vi": "Đa phần tự xử lý nhưng vẫn tâm sự được khi cần", "score": 1},
                {"option_code": "sometimes", "label_vi": "Khá ngại nhờ giúp nên thường âm thầm ôm việc một mình", "score": 2},
                {"option_code": "often", "label_vi": "Cảm thấy thiếu sự lắng nghe ở chỗ làm và ngại nói với người thân", "score": 3},
                {"option_code": "almost_daily", "label_vi": "Hoàn toàn giữ áp lực một mình và muốn thu mình khỏi mọi người", "score": 3},
            ],
        },
    ],
    "study": [
        {
            "dimension": "stress_load",
            "empathy_vi": "Áp lực học tập, bài vở và kỳ vọng điểm số thật sự có thể làm đầu óc mình căng như dây đàn.",
            "question_vi": "Khi nghĩ tới lịch học, bài tập hoặc kỳ thi sắp tới, mức độ lo lắng hay áp lực trong bạn đang ở khoảng nào?",
            "options": [
                {"option_code": "never", "label_vi": "Mình theo kịp tiến độ và thấy khá tự tin", "score": 0},
                {"option_code": "rarely", "label_vi": "Hơi hồi hộp nhẹ trước deadline nhưng vẫn kiểm soát được", "score": 1},
                {"option_code": "sometimes", "label_vi": "Vài lúc thấy rối, khó tập trung vì sợ không kịp bài", "score": 2},
                {"option_code": "often", "label_vi": "Thường xuyên bồn chồn, càng học càng thấy áp lực và dễ trì hoãn", "score": 3},
                {"option_code": "almost_daily", "label_vi": "Quá tải nghiêm trọng, lúc nào cũng sợ trượt hoặc không đạt kỳ vọng", "score": 3},
            ],
        },
        {
            "dimension": "sleep_body",
            "empathy_vi": "Thức khuya ôn bài hay suy nghĩ chuyện điểm số thường kéo theo giấc ngủ và sức tập trung đi xuống rất nhanh.",
            "question_vi": "Nhịp ngủ nghỉ và ăn uống của bạn trong đợt học tập căng thẳng này bị ảnh hưởng ra sao?",
            "options": [
                {"option_code": "never", "label_vi": "Vẫn giữ giờ ngủ đủ 7–8 tiếng và ăn uống đều đặn", "score": 0},
                {"option_code": "rarely", "label_vi": "Chỉ thức muộn một hai hôm sát hạn nộp bài", "score": 1},
                {"option_code": "sometimes", "label_vi": "Thường ngủ muộn, sáng dậy mệt và hay quên bài", "score": 2},
                {"option_code": "often", "label_vi": "Khó ngủ nhiều đêm liền, hay đau đầu hoặc chán ăn", "score": 3},
                {"option_code": "almost_daily", "label_vi": "Đảo lộn hoàn toàn giờ sinh hoạt, cơ thể luôn trong trạng thái đuối", "score": 3},
            ],
        },
        {
            "dimension": "energy_motivation",
            "empathy_vi": "Khi học trong trạng thái căng thẳng kéo dài, việc hụt động lực hoặc mở sách ra mà không vào đầu là điều rất thường gặp.",
            "question_vi": "Khả năng tập trung và hứng thú ngồi vào bàn học của bạn những ngày gần đây như thế nào?",
            "options": [
                {"option_code": "never", "label_vi": "Tập trung ổn và vẫn thấy hứng thú khám phá bài mới", "score": 0},
                {"option_code": "rarely", "label_vi": "Thỉnh thoảng hơi phân tâm nhưng nhanh quay lại được", "score": 1},
                {"option_code": "sometimes", "label_vi": "Hay bị sao nhãng, cần rất nhiều nỗ lực mới bắt đầu học được", "score": 2},
                {"option_code": "often", "label_vi": "Ngồi vào bàn là thấy ngợp, dễ nản và tự trách bản thân", "score": 3},
                {"option_code": "almost_daily", "label_vi": "Gần như cạn động lực hoàn toàn, không thể tập trung nổi", "score": 3},
            ],
        },
    ],
    "sleep": [
        {
            "dimension": "sleep_body",
            "empathy_vi": "Cảm giác nằm mãi mà đầu óc không chịu tắt đi để ngủ thật sự rất mệt mỏi và bào mòn sức lực.",
            "question_vi": "Trong 7 ngày gần đây, tình trạng khó vào giấc, tỉnh giữa đêm hoặc ngủ không sâu diễn ra với tần suất nào?",
            "options": [
                {"option_code": "never", "label_vi": "Ngủ khá sâu và thức dậy thấy cơ thể hồi phục", "score": 0},
                {"option_code": "rarely", "label_vi": "Chỉ bị khó ngủ 1–2 đêm nhẹ rồi tự ổn lại", "score": 1},
                {"option_code": "sometimes", "label_vi": "Khoảng 3–4 đêm/tuần phải trằn trọc hơn 30 phút mới ngủ được", "score": 2},
                {"option_code": "often", "label_vi": "Hầu hết các đêm đều khó ngủ hoặc tỉnh giấc lúc 2–3 giờ sáng", "score": 3},
                {"option_code": "almost_daily", "label_vi": "Mất ngủ gần như mỗi đêm, chỉ ngủ được vài tiếng chập chờn", "score": 3},
            ],
        },
        {
            "dimension": "stress_load",
            "empathy_vi": "Nhiều khi giấc ngủ chập chờn lại đến từ những suy nghĩ chưa kịp khép lại trước khi lên giường.",
            "question_vi": "Khi đặt lưng xuống giường, dòng suy nghĩ lo toan có thường xuyên kéo bạn tỉnh táo trở lại không?",
            "options": [
                {"option_code": "never", "label_vi": "Đầu óc mình khá êm, dễ thả lỏng để vào giấc", "score": 0},
                {"option_code": "rarely", "label_vi": "Thỉnh thoảng nghĩ vẩn vơ một chút rồi ngủ thiếp đi", "score": 1},
                {"option_code": "sometimes", "label_vi": "Vài tối suy nghĩ quay vòng làm mình phải cầm điện thoại xem giờ", "score": 2},
                {"option_code": "often", "label_vi": "Rất hay nghĩ chuyện cũ hoặc lo ngày mai khiến tim đập nhanh khó ngủ", "score": 3},
                {"option_code": "almost_daily", "label_vi": "Lúc nào lên giường đầu cũng căng thẳng và lo sợ mình lại mất ngủ", "score": 3},
            ],
        },
        {
            "dimension": "energy_motivation",
            "empathy_vi": "Thiếu ngủ tích tụ nhiều ngày thường ảnh hưởng trực tiếp tới năng lượng và cảm xúc ban ngày của mình.",
            "question_vi": "Ban ngày bạn có hay bị uể oải, khó tập trung hoặc dễ cáu bẳn do thiếu ngủ không?",
            "options": [
                {"option_code": "never", "label_vi": "Ban ngày vẫn tỉnh táo và sinh hoạt bình thường", "score": 0},
                {"option_code": "rarely", "label_vi": "Hơi buồn ngủ đầu giờ chiều nhưng vẫn ổn", "score": 1},
                {"option_code": "sometimes", "label_vi": "Đầu óc hay lơ mơ, phải dựa nhiều vào cà phê/trà để tỉnh", "score": 2},
                {"option_code": "often", "label_vi": "Mệt mỏi rõ rệt cả ngày, tâm trạng dễ chùng xuống hoặc bực dọc", "score": 3},
                {"option_code": "almost_daily", "label_vi": "Kiệt sức gần như cả ngày, ảnh hưởng nặng tới công việc/học tập", "score": 3},
            ],
        },
    ],
    "romance": [
        {
            "dimension": "emotional_balance",
            "empathy_vi": "Những xáo trộn trong chuyện tình cảm thường chạm rất sâu vào cảm giác an toàn và bình yên bên trong mình.",
            "question_vi": "Chuyện tình cảm hiện tại đang khiến tâm trạng hằng ngày của bạn nặng nề hoặc chênh vênh ở mức nào?",
            "options": [
                {"option_code": "never", "label_vi": "Chỉ hơi băn khoăn nhẹ, mình vẫn giữ được sự bình ổn", "score": 0},
                {"option_code": "rarely", "label_vi": "Thỉnh thoảng chạnh lòng vài lúc nhưng nhanh tự cân bằng lại", "score": 1},
                {"option_code": "sometimes", "label_vi": "Hay buồn và suy nghĩ nhiều mỗi khi ở một mình", "score": 2},
                {"option_code": "often", "label_vi": "Cảm giác tổn thương, bất an chiếm phần lớn thời gian trong ngày", "score": 3},
                {"option_code": "almost_daily", "label_vi": "Rất nặng lòng và hụt hẫng kéo dài, khó tập trung vào việc khác", "score": 3},
            ],
        },
        {
            "dimension": "social_connection",
            "empathy_vi": "Khi lòng đang rối vì một mối quan hệ, mình thường dễ tự giấu kín vì ngại kể ra hoặc sợ người khác đánh giá.",
            "question_vi": "Bạn có người tin cậy để trải lòng lúc này, hay đang có xu hướng giữ hết nỗi buồn cho riêng mình?",
            "options": [
                {"option_code": "never", "label_vi": "Mình có bạn thân/người thân lắng nghe rất ấm áp", "score": 0},
                {"option_code": "rarely", "label_vi": "Có thể chia sẻ một phần, còn lại mình tự chiêm nghiệm", "score": 1},
                {"option_code": "sometimes", "label_vi": "Khá ngại kể nên hay giữ trong lòng và tự suy diễn", "score": 2},
                {"option_code": "often", "label_vi": "Thấy khó để ai hiểu mình nên thường né tránh gặp gỡ", "score": 3},
                {"option_code": "almost_daily", "label_vi": "Cảm thấy rất cô đơn và gần như thu mình hoàn toàn", "score": 3},
            ],
        },
    ],
    "family": [
        {
            "dimension": "emotional_balance",
            "empathy_vi": "Chuyện gia đình luôn khó ở chỗ mình vừa thương người nhà, vừa dễ thấy áp lực khi không được thấu hiểu.",
            "question_vi": "Những căng thẳng hoặc kỳ vọng từ gia đình đang tác động tới cảm xúc hằng ngày của bạn tới mức nào?",
            "options": [
                {"option_code": "never", "label_vi": "Chỉ bất đồng nhỏ thoáng qua, không ảnh hưởng nhiều", "score": 0},
                {"option_code": "rarely", "label_vi": "Đôi lúc hơi bức bối nhưng nhanh nguôi ngoai", "score": 1},
                {"option_code": "sometimes", "label_vi": "Khá mệt mỏi mỗi khi phải đối thoại hoặc nghe nhắc lại chuyện cũ", "score": 2},
                {"option_code": "often", "label_vi": "Thường xuyên thấy ngột ngạt, áp lực và khó là chính mình", "score": 3},
                {"option_code": "almost_daily", "label_vi": "Cảm giác nặng nề kéo dài mỗi ngày, ảnh hưởng mạnh tới tinh thần", "score": 3},
            ],
        },
    ],
    "loneliness": [
        {
            "dimension": "social_connection",
            "empathy_vi": "Cảm giác lạc lõng ngay cả khi xung quanh vẫn có người thật sự rất khó gọi tên và dễ làm mình thấy trống trải.",
            "question_vi": "Trong khoảng 1–2 tuần gần đây, cảm giác cô đơn hoặc ngại kết nối với mọi người xuất hiện ở mức nào?",
            "options": [
                {"option_code": "never", "label_vi": "Chỉ thoáng qua một chút, mình vẫn kết nối tốt với bạn bè", "score": 0},
                {"option_code": "rarely", "label_vi": "Đôi lúc muốn yên tĩnh một mình nhưng không thấy nặng nề", "score": 1},
                {"option_code": "sometimes", "label_vi": "Vài ngày thấy trống trải và ngại nhắn tin cho ai", "score": 2},
                {"option_code": "often", "label_vi": "Thường xuyên cảm thấy không ai thực sự hiểu mình, hay từ chối gặp mặt", "score": 3},
                {"option_code": "almost_daily", "label_vi": "Cảm giác cô đơn, trống rỗng đeo bám gần như mỗi ngày", "score": 3},
            ],
        },
    ],
    "finance": [
        {
            "dimension": "stress_load",
            "empathy_vi": "Nỗi lo về tiền bạc và chi tiêu luôn tạo ra cảm giác bất an âm ỉ vì nó gắn liền với cảm giác an toàn hằng ngày.",
            "question_vi": "Áp lực tài chính hiện tại khiến bạn bồn chồn hoặc lo nghĩ nhiều ở mức nào trong tuần qua?",
            "options": [
                {"option_code": "never", "label_vi": "Mình vẫn có kế hoạch chi tiêu ổn và khá yên tâm", "score": 0},
                {"option_code": "rarely", "label_vi": "Chỉ hơi cân nhắc một vài khoản chi gần đây", "score": 1},
                {"option_code": "sometimes", "label_vi": "Thỉnh thoảng thấy căng thẳng khi tính toán thu chi cuối tháng", "score": 2},
                {"option_code": "often", "label_vi": "Thường xuyên bất an về tiền bạc, khó thả lỏng đầu óc nghỉ ngơi", "score": 3},
                {"option_code": "almost_daily", "label_vi": "Áp lực tài chính đè nặng mỗi ngày và làm mất ngủ kéo dài", "score": 3},
            ],
        },
    ],
}


def detect_topics_from_text(text: str) -> List[str]:
    """Nhận diện các chủ đề trọng tâm từ lời tâm sự của người dùng."""
    lower = (text or "").lower()
    hits: List[Tuple[int, str]] = []
    for code, kws in _TOPIC_KEYWORDS_MAP.items():
        cnt = sum(lower.count(kw) for kw in kws)
        if cnt > 0:
            hits.append((cnt, code))
    hits.sort(key=lambda item: (-item[0], item[1]))
    return [code for _, code in hits]


def _pick_next_dimension(round_index: int, covered: List[str]) -> str:
    for code in DIMENSION_CODES:
        if code not in covered:
            return code
    return DIMENSION_CODES[round_index % len(DIMENSION_CODES)]


def _fallback_question(
    round_index: int,
    target_dim: Optional[str] = None,
    *,
    detected_topics: Optional[List[str]] = None,
    covered_dimensions: Optional[List[str]] = None,
) -> Dict[str, Any]:
    covered_set = set(covered_dimensions or [])
    # Ưu tiên câu hỏi bám sát đúng chủ đề người dùng đang chia sẻ
    for topic_code in (detected_topics or []):
        topic_bank = _TOPIC_FALLBACK_BANKS.get(topic_code) or []
        if not topic_bank:
            continue
        # Chọn câu đúng target_dim hoặc câu chưa hỏi trong ngân hàng chủ đề
        picked = None
        if target_dim:
            picked = next((item for item in topic_bank if item["dimension"] == target_dim and item["dimension"] not in covered_set), None)
        if picked is None:
            picked = next((item for item in topic_bank if item["dimension"] not in covered_set), None)
        if picked is not None:
            dim = picked["dimension"]
            return {
                "item_code": f"dq_{round_index + 1}",
                "dimension": dim,
                "dimension_label_vi": DIMENSION_LABELS[dim],
                "empathy_vi": picked["empathy_vi"],
                "question_vi": picked["question_vi"],
                "options": [dict(o) for o in picked["options"]],
                "is_ai_generated": False,
            }

    bank_item = _FALLBACK_BANK[round_index % len(_FALLBACK_BANK)]
    if target_dim and target_dim != bank_item["dimension"]:
        for candidate in _FALLBACK_BANK:
            if candidate["dimension"] == target_dim:
                bank_item = candidate
                break
    dim = bank_item["dimension"]
    return {
        "item_code": f"dq_{round_index + 1}",
        "dimension": dim,
        "dimension_label_vi": DIMENSION_LABELS[dim],
        "empathy_vi": bank_item["empathy_vi"],
        "question_vi": bank_item["question_vi"],
        "options": [dict(o) for o in bank_item["options"]],
        "is_ai_generated": False,
    }


def _generate_safe_question(
    round_index: int,
    scrubbed_context: str,
    scrubbed_message: str,
    *,
    covered_dimensions: Optional[List[str]] = None,
) -> Dict[str, Any]:
    covered = covered_dimensions or []
    target_dim = _pick_next_dimension(round_index, covered)
    detected_topics = detect_topics_from_text(f"{scrubbed_context} {scrubbed_message}")
    topic_hint = (
        ", ".join(_TOPIC_LABELS_VI.get(t, t) for t in detected_topics[:2])
        if detected_topics
        else "Cảm xúc & nhịp sống gần đây"
    )
    provider = ai_provider.get_ai_provider()
    try:
        prompt_ctx = (
            f"{scrubbed_context}\n"
            f"[Vòng hiện tại: {round_index + 1}/{MAX_DEEP_ROUNDS} | "
            f"Chủ đề người dùng đang kể: {topic_hint} | "
            f"Gợi ý chiều khám phá tiếp theo: {target_dim} ({DIMENSION_LABELS[target_dim]})]"
        ).strip()
        raw_output = provider.generate(
            system_prompt=DEEP_QUESTIONS_SYSTEM_PROMPT,
            context=prompt_ctx,
            user_message=scrubbed_message,
        )
    except Exception as exc:
        logger.warning("deep_questions_provider_error exc_type=%s", type(exc).__name__)
        return _fallback_question(
            round_index,
            target_dim,
            detected_topics=detected_topics,
            covered_dimensions=covered,
        )

    try:
        parsed = _extract_json_dict(raw_output)
        validated = validate_question_payload(parsed)
        dim = validated["dimension"] or target_dim
        empathy = validated["empathy_vi"] or _fallback_question(
            round_index, dim, detected_topics=detected_topics, covered_dimensions=covered
        )["empathy_vi"]
        return {
            "item_code": f"dq_{round_index + 1}",
            "dimension": dim,
            "dimension_label_vi": DIMENSION_LABELS[dim],
            "empathy_vi": empathy,
            "question_vi": validated["question_vi"],
            "options": validated["options"],
            "is_ai_generated": True,
        }
    except Exception:
        return _fallback_question(
            round_index,
            target_dim,
            detected_topics=detected_topics,
            covered_dimensions=covered,
        )


def _score_free_text(text: str) -> int:
    lower = (text or "").lower()
    high_terms = (
        "kiệt sức", "tuyệt vọng", "không ngủ được", "mất ngủ", "quá tải",
        "căng thẳng lắm", "rất mệt", "rất buồn", "cô đơn", "chịu không nổi", "bế tắc",
    )
    mid_terms = (
        "mệt", "áp lực", "lo", "buồn", "khó ngủ", "hồi hộp", "bất an", "stress", "chán", "nặng lòng",
    )
    pos_terms = ("ổn", "vui", "nhẹ nhõm", "bình yên", "thoải mái", "tốt", "khỏe", "tự tin", "biết ơn")
    if any(t in lower for t in high_terms):
        return 3
    if any(t in lower for t in mid_terms):
        return 2
    if any(t in lower for t in pos_terms):
        return 0
    return 1


def _store_turn_message(
    db: Session,
    session_id: str,
    sender_type: str,
    payload: Dict[str, Any],
) -> None:
    serialized = _DQ_META_PREFIX + json.dumps(payload, ensure_ascii=False)
    db.add(
        Message(
            conversation_id=session_id,
            session_id=session_id,
            sender_type=sender_type,
            content=encrypt_field(serialized),
            is_crisis_flag=False,
        )
    )


def _load_turn_history(db: Session, session_id: str) -> List[Tuple[str, Dict[str, Any]]]:
    rows = (
        db.query(Message)
        .filter(Message.session_id == session_id)
        .order_by(Message.created_at.asc(), Message.id.asc())
        .all()
    )
    turns: List[Tuple[str, Dict[str, Any]]] = []
    for row in rows:
        plain = decrypt_field(row.content) or ""
        if plain.startswith(_DQ_META_PREFIX):
            try:
                turns.append((row.sender_type, json.loads(plain[len(_DQ_META_PREFIX) :])))
                continue
            except Exception:
                pass
        if plain:
            turns.append((row.sender_type, {"text": plain}))
    return turns


def _build_conversation_context(
    turns: List[Tuple[str, Dict[str, Any]]],
    *,
    known_name: Optional[str],
) -> Tuple[str, List[str], Optional[Dict[str, Any]]]:
    lines: List[str] = []
    covered_dims: List[str] = []
    last_question: Optional[Dict[str, Any]] = None
    for sender, data in turns:
        if sender == "user":
            kind = data.get("kind")
            if kind == "opening":
                txt = scrub_pii(str(data.get("text") or ""), known_name=known_name)
                if txt:
                    lines.append(f"Người dùng mở đầu: {txt}")
            else:
                parts = []
                if data.get("option_label"):
                    parts.append(f"chọn '{data['option_label']}'")
                if data.get("custom_text"):
                    parts.append(f"chia sẻ thêm: '{scrub_pii(str(data['custom_text']), known_name=known_name)}'")
                if parts:
                    lines.append("Người dùng trả lời: " + " và ".join(parts))
        else:
            q_obj = data.get("question")
            if isinstance(q_obj, dict):
                last_question = q_obj
                dim = q_obj.get("dimension")
                if isinstance(dim, str) and dim in DIMENSION_LABELS:
                    covered_dims.append(dim)
                q_vi = str(q_obj.get("question_vi") or "").strip()
                if q_vi:
                    lines.append(f"AI đã hỏi ({DIMENSION_LABELS.get(str(dim), 'Cảm xúc')}): {q_vi}")
    return "\n".join(lines[-12:]), covered_dims, last_question


def _dimension_insight(dim_code: str, level: str) -> str:
    templates = {
        "emotional_balance": {
            "low": "Cảm xúc tương đối ổn định, bạn giữ được khoảng lặng cân bằng cho mình.",
            "moderate": "Có một vài dao động cảm xúc cần được lắng nghe và thả lỏng thêm.",
            "elevated": "Cảm xúc đang chịu tải khá nặng, bạn nên ưu tiên không gian nghỉ ngơi và nâng đỡ.",
        },
        "stress_load": {
            "low": "Áp lực hiện tại đang trong ngưỡng dễ kiểm soát.",
            "moderate": "Nhịp căng thẳng bắt đầu tăng, nên giảm bớt kỳ vọng và chia nhỏ đầu việc.",
            "elevated": "Mức căng thẳng và bồn chồn đang khá cao, rất nên chia sẻ hoặc tham vấn thêm.",
        },
        "sleep_body": {
            "low": "Giấc ngủ và nhịp sinh học cơ thể nhìn chung đang hỗ trợ tốt cho bạn.",
            "moderate": "Giấc ngủ có dấu hiệu chập chờn nhẹ, nên thư giãn 15 phút trước khi ngủ.",
            "elevated": "Cơ thể và giấc ngủ đang báo hiệu mệt mỏi rõ rệt, cần ưu tiên phục hồi sớm.",
        },
        "energy_motivation": {
            "low": "Mức năng lượng và động lực hằng ngày vẫn duy trì khá đều.",
            "moderate": "Năng lượng có lúc hụt nhẹ, hãy cho phép bản thân những quãng nghỉ ngắn.",
            "elevated": "Dấu hiệu cạn năng lượng rõ rệt — hãy giảm tải và chăm sóc nhịp hồi phục trước.",
        },
        "social_connection": {
            "low": "Bạn vẫn duy trì được sự kết nối tích cực với những người xung quanh.",
            "moderate": "Có xu hướng giữ bớt tâm sự trong lòng; một cuộc trò chuyện nhẹ có thể giúp bạn thấy thoáng hơn.",
            "elevated": "Bạn đang có xu hướng thu mình và cảm thấy thiếu điểm tựa chia sẻ.",
        },
    }
    return templates.get(dim_code, {}).get(level, "Ghi nhận tín hiệu tham khảo cho chiều đo này.")


def _build_recommended_schedule(
    db: Optional[Session],
    *,
    dimensions_out: List[Dict[str, Any]],
    overall_stress_index: int,
    detected_topics: Sequence[str],
) -> Dict[str, Any]:
    """Tạo lịch trình chăm sóc chi tiết từ kết quả đo 5 chiều + chủ đề tâm sự."""
    from app.services.wellness_library import recommend_exercises_for_topics

    sorted_dims = sorted(dimensions_out, key=lambda d: int(d.get("score_pct") or 0), reverse=True)
    dim_to_focus = {
        "emotional_balance": "emotional_clarity",
        "stress_load": "calm_mind",
        "sleep_body": "sleep_rest",
        "energy_motivation": "daily_rhythm",
        "social_connection": "social_connection",
    }
    focus_areas: List[str] = []
    for d in sorted_dims[:3]:
        mapped = dim_to_focus.get(d["code"])
        if mapped and mapped not in focus_areas:
            focus_areas.append(mapped)
    if not focus_areas:
        focus_areas = ["calm_mind", "daily_rhythm"]

    preferred_pace = (
        "ultra_gentle"
        if overall_stress_index >= 60
        else ("gentle" if overall_stress_index >= 35 else "moderate")
    )
    daily_time_minutes = 10 if preferred_pace == "ultra_gentle" else (15 if preferred_pace == "gentle" else 20)

    topic_seeds = list(detected_topics) + [d["code"] for d in sorted_dims[:2]]
    exercises = recommend_exercises_for_topics(db, topics=topic_seeds, limit=3)

    slot_labels = ("Buổi sáng (Khởi động nhẹ)", "Giữa ngày (Hạ nhiệt áp lực)", "Buổi tối (Thư giãn phục hồi)")
    items: List[Dict[str, Any]] = []
    for idx, ex in enumerate(exercises):
        items.append(
            {
                "time_slot_vi": slot_labels[idx % len(slot_labels)],
                "activity_id": ex["id"],
                "title": ex["title"],
                "category": ex["category"],
                "duration_minutes": ex["duration_minutes"],
                "short_description": ex["short_description"],
                "video_url": ex.get("video_url"),
            }
        )

    pace_label_vi = (
        "Nhịp rất nhẹ nhàng (ưu tiên phục hồi)"
        if preferred_pace == "ultra_gentle"
        else ("Nhịp nhẹ nhàng vừa sức" if preferred_pace == "gentle" else "Nhịp ổn định duy trì năng lượng")
    )
    return {
        "focus_areas": focus_areas,
        "preferred_pace": preferred_pace,
        "pace_label_vi": pace_label_vi,
        "daily_time_minutes": daily_time_minutes,
        "activity_ids": [it["activity_id"] for it in items],
        "items": items,
    }


def _compute_detailed_metrics(
    all_answers: List[ScreeningAnswer],
    turns: List[Tuple[str, Dict[str, Any]]],
    *,
    known_name: Optional[str],
    db: Optional[Session] = None,
) -> Dict[str, Any]:
    # Map item_code -> dimension from companion turns
    dim_by_item: Dict[str, str] = {}
    for sender, data in turns:
        if sender == "companion" and isinstance(data.get("question"), dict):
            q = data["question"]
            ic = str(q.get("item_code") or "")
            dm = str(q.get("dimension") or "")
            if ic and dm in DIMENSION_LABELS:
                dim_by_item[ic] = dm

    dim_scores: Dict[str, List[int]] = {code: [] for code in DIMENSION_CODES}
    for idx, ans in enumerate(all_answers):
        dim = dim_by_item.get(ans.item_code) or DIMENSION_CODES[idx % len(DIMENSION_CODES)]
        dim_scores[dim].append(int(ans.score))

    avg_all = sum(int(a.score) for a in all_answers) / max(1, len(all_answers))
    overall_stress_index = int(round(min(100.0, max(0.0, (avg_all / 3.0) * 100.0))))
    overall_wellbeing_index = max(0, min(100, 100 - overall_stress_index))

    dimensions_out: List[Dict[str, Any]] = []
    for code, label_vi in DIMENSIONS:
        vals = dim_scores[code]
        if vals:
            avg_dim = sum(vals) / len(vals)
            stress_pct = int(round(min(100.0, max(0.0, (avg_dim / 3.0) * 100.0))))
            lvl = "elevated" if stress_pct >= 65 else "moderate" if stress_pct >= 35 else "low"
            dimensions_out.append(
                {
                    "code": code,
                    "label_vi": label_vi,
                    "score_pct": stress_pct,
                    "wellbeing_pct": 100 - stress_pct,
                    "level": lvl,
                    "measured_rounds": len(vals),
                    "insight_vi": _dimension_insight(code, lvl),
                }
            )
        else:
            # Never fabricate 100% stress for unmeasured dimensions when user finishes early
            dimensions_out.append(
                {
                    "code": code,
                    "label_vi": label_vi,
                    "score_pct": None,
                    "wellbeing_pct": None,
                    "level": "unmeasured",
                    "measured_rounds": 0,
                    "insight_vi": "Chưa đo ở phiên ngắn này — bạn có thể chia sẻ thêm ở lần hỏi sâu sau.",
                }
            )

    # Try Gemini synthesis for rich personalized emotions/summary/supportive_response
    transcript, _, _ = _build_conversation_context(turns, known_name=known_name)
    measured_dims = [d for d in dimensions_out if d["score_pct"] is not None]
    dim_summary = ", ".join(
        f"{d['label_vi']}: {d['score_pct']}% ({d['level']})" for d in measured_dims
    )
    provider = ai_provider.get_ai_provider()

    synthesis: Optional[Dict[str, Any]] = None
    if not isinstance(provider, ai_provider.MockProvider):
        try:
            raw_syn = provider.generate(
                system_prompt=DEEP_SYNTHESIS_SYSTEM_PROMPT,
                context=f"Chỉ số 5 chiều (áp lực %): {dim_summary}",
                user_message=f"Mạch tâm sự đã ẩn định danh:\n{transcript}",
            )
            parsed = _extract_json_dict(raw_syn)
            summary_txt = str(parsed.get("summary") or "").strip()
            support_txt = str(parsed.get("supportive_response") or "").strip()
            if (
                summary_txt
                and support_txt
                and not contains_forbidden_term(summary_txt)
                and not contains_forbidden_term(support_txt)
            ):
                sent = str(parsed.get("dominant_sentiment") or "neutral").strip().lower()
                if sent not in {"positive", "neutral", "mixed", "negative"}:
                    sent = "negative" if overall_stress_index >= 60 else "mixed" if overall_stress_index >= 35 else "positive"
                emos = []
                for e in (parsed.get("emotions") or [])[:5]:
                    if isinstance(e, dict) and str(e.get("name") or "").strip():
                        name = str(e["name"]).strip()[:100]
                        if not contains_forbidden_term(name):
                            try:
                                conf = round(max(0.1, min(1.0, float(e.get("confidence", 0.6)))), 2)
                            except (TypeError, ValueError):
                                conf = 0.6
                            emos.append({"name": name, "confidence": conf})
                topics = [
                    str(t).strip()[:80]
                    for t in (parsed.get("topics") or [])[:4]
                    if str(t).strip() and not contains_forbidden_term(str(t))
                ]
                signals = [
                    str(s).strip()[:120]
                    for s in (parsed.get("stress_signals") or [])[:4]
                    if str(s).strip() and not contains_forbidden_term(str(s))
                ]
                synthesis = {
                    "dominant_sentiment": sent,
                    "emotions": emos,
                    "topics": topics,
                    "stress_signals": signals,
                    "summary": summary_txt[:600],
                    "supportive_response": support_txt[:800],
                    "is_mock": False,
                }
        except Exception as exc:
            logger.warning("deep_questions_synthesis_fallback exc_type=%s", type(exc).__name__)

    if synthesis is None:
        measured_dims = [d for d in dimensions_out if d.get("score_pct") is not None]
        sorted_dims = sorted(
            measured_dims or dimensions_out,
            key=lambda d: int(d["score_pct"]) if d.get("score_pct") is not None else -1,
            reverse=True,
        )
        top_dim = sorted_dims[0]
        if overall_stress_index >= 60:
            sent = "negative"
            emos = [
                {"name": "Căng thẳng & Quá tải", "confidence": round(min(0.95, 0.55 + overall_stress_index / 250), 2)},
                {"name": "Mệt mỏi tinh thần", "confidence": round(min(0.9, 0.48 + overall_stress_index / 260), 2)},
                {"name": "Cần được lắng nghe", "confidence": 0.68},
            ]
            signals = [
                f"{d['label_vi']} ở mức cần chú ý ({d['score_pct']}%)"
                for d in sorted_dims[:2]
                if d.get("score_pct") is not None and int(d["score_pct"]) >= 50
            ]
            summary_txt = (
                f"Qua {len(all_answers)} vòng tâm sự sâu, chỉ số áp lực tổng hợp ở mức {overall_stress_index}/100, "
                f"tập trung rõ nhất ở khía cạnh {top_dim['label_vi'].lower()}."
            )
            support_txt = (
                "Bạn đã rất dũng cảm khi dừng lại nhìn sâu vào cảm xúc của mình. "
                "Hãy ưu tiên giảm tải lịch trình trong vài ngày tới, nghỉ ngơi ngắn và cân nhắc trò chuyện thêm cùng chuyên gia tâm lý."
            )
        elif overall_stress_index >= 35:
            sent = "mixed"
            emos = [
                {"name": "Băn khoăn & Áp lực nhẹ", "confidence": 0.72},
                {"name": "Nỗ lực tự cân bằng", "confidence": 0.64},
            ]
            signals = (
                [f"{top_dim['label_vi']} có dấu hiệu cần chăm sóc ({top_dim['score_pct']}%)"]
                if top_dim.get("score_pct") is not None
                else []
            )
            summary_txt = (
                f"Buổi tâm sự ghi nhận trạng thái đan xen với chỉ số cân bằng {overall_wellbeing_index}/100; "
                f"khía cạnh đáng lưu ý nhất là {top_dim['label_vi'].lower()}."
            )
            support_txt = (
                "Bạn đang giữ được khả năng quan sát bản thân khá tốt. "
                "Duy trì các khoảng nghỉ ngắn, ngủ đủ giấc và viết nhật ký cảm xúc sẽ giúp nhịp tinh thần dịu lại đều đặn."
            )
        else:
            sent = "positive"
            emos = [
                {"name": "Bình ổn & Tự chủ", "confidence": 0.82},
                {"name": "Nhẹ nhõm & Tích cực", "confidence": 0.74},
            ]
            signals = []
            summary_txt = (
                f"Qua {len(all_answers)} vòng chiêm nghiệm, chỉ số cân bằng tinh thần của bạn đang ở mức tốt ({overall_wellbeing_index}/100)."
            )
            support_txt = (
                "Rất vui khi thấy bạn đang giữ được nền tảng tinh thần vững vàng. "
                "Hãy tiếp tục duy trì thói quen chăm sóc bản thân và lắng nghe cảm xúc định kỳ nhé."
            )
        synthesis = {
            "dominant_sentiment": sent,
            "emotions": emos,
            "topics": [d["label_vi"] for d in sorted_dims[:3]],
            "stress_signals": signals,
            "summary": summary_txt,
            "supportive_response": support_txt,
            "is_mock": True,
        }

    detected_topics = detect_topics_from_text(transcript)
    recommended_schedule = _build_recommended_schedule(
        db,
        dimensions_out=dimensions_out,
        overall_stress_index=overall_stress_index,
        detected_topics=detected_topics,
    )
    return {
        "overall_wellbeing_index": overall_wellbeing_index,
        "overall_stress_index": overall_stress_index,
        "dimensions": dimensions_out,
        "recommended_schedule": recommended_schedule,
        **synthesis,
    }


def _require_deep_consent(db: Session, user_id: str) -> None:
    if not ConsentService.is_granted(db, user_id, "ai_deep_questions"):
        raise AppException(
            status_code=403,
            code=ErrorCode.AUTH_FORBIDDEN,
            message="Bạn cần bật đồng ý 'Câu hỏi gợi mở sâu từ AI' trong Cài đặt quyền riêng tư để sử dụng tính năng này.",
        )


def _message_for_level(level_code: str) -> str:
    if level_code == "elevated":
        return ELEVATED_SUGGESTION_MESSAGE
    if level_code == "moderate":
        return MODERATE_SUGGESTION_MESSAGE
    return LOW_SUGGESTION_MESSAGE


def _serialize_deep_result(db: Session, result: ScreeningSessionResult) -> Dict[str, Any]:
    items_map = dict(result.items_json or {})
    meta: Dict[str, Any] = {}
    if isinstance(items_map.get("_deep_report"), dict):
        meta = dict(items_map["_deep_report"])
    elif result.scale_note:
        try:
            parsed_meta = json.loads(result.scale_note)
            if isinstance(parsed_meta, dict):
                meta = parsed_meta
        except Exception:
            meta = {}

    rounds_completed = sum(1 for k in items_map if not str(k).startswith("_"))
    payload: Dict[str, Any] = {
        "session_id": result.session_id,
        "level_code": result.level_code,
        "referral_recommended": bool(result.referral_recommended),
        "message": _message_for_level(result.level_code),
        "disclaimer": SCREENING_DISCLAIMER_VI,
        "rounds_completed": rounds_completed,
        "created_at": result.created_at.isoformat() if result.created_at else None,
        "overall_wellbeing_index": meta.get("overall_wellbeing_index"),
        "overall_stress_index": meta.get("overall_stress_index"),
        "dominant_sentiment": meta.get("dominant_sentiment"),
        "dimensions": meta.get("dimensions") or [],
        "emotions": meta.get("emotions") or [],
        "topics": meta.get("topics") or [],
        "stress_signals": meta.get("stress_signals") or [],
        "summary": meta.get("summary") or _message_for_level(result.level_code),
        "supportive_response": meta.get("supportive_response") or "",
        "recommended_schedule": meta.get("recommended_schedule")
        or _build_recommended_schedule(
            db,
            dimensions_out=meta.get("dimensions") or [],
            overall_stress_index=int(meta.get("overall_stress_index") or 50),
            detected_topics=meta.get("topics") or [],
        ),
        "is_mock": bool(meta.get("is_mock", True)),
    }
    if result.level_code == "elevated":
        payload["suggested_professionals"] = (
            screening_session_service._get_verified_professional_suggestions(db)
        )
    return payload


def _build_deep_crisis_response(
    db: Session,
    *,
    user_id: str,
    session: ChatSession,
    raw_text: str,
) -> Dict[str, Any]:
    """Local crisis short-circuit for Deep Questions (never calls Gemini)."""
    from datetime import datetime, timezone
    from app.services.crisis_detector import CrisisDetector
    from app.services.privacy_gateway import CRISIS_FIXED_REPLY_VI
    from app.repositories.ai_audit_repository import AIAuditRepository

    contacts = CrisisDetector.detect(raw_text).emergency_contacts
    phone = contacts.get("phone") or contacts.get("hotline") or "115"
    emergency = contacts.get("emergency_phone") or "115"
    safe_msg = f"{CRISIS_FIXED_REPLY_VI} Đường dây hỗ trợ: {phone} (Cấp cứu: {emergency})."

    conv = db.query(Conversation).filter(Conversation.id == session.id).first()
    if conv is None:
        conv = Conversation(id=session.id, user_id=user_id, title=session.title or "Tâm sự hỏi sâu AI")
        db.add(conv)
        db.flush()

    db.add(
        Message(
            conversation_id=conv.id,
            session_id=session.id,
            sender_type="user",
            content=encrypt_field(raw_text),
            is_crisis_flag=True,
        )
    )
    db.add(
        Message(
            conversation_id=conv.id,
            session_id=session.id,
            sender_type="companion",
            content=encrypt_field(safe_msg),
            is_crisis_flag=True,
        )
    )
    session.status = "closed"
    session.closed_at = datetime.now(timezone.utc)
    try:
        AIAuditRepository.record_audit(
            db,
            request_id=f"dq_crisis:{session.id}",
            user_id=user_id,
            task_type="deep_questions",
            provider="none",
            status="crisis_local",
        )
    except Exception:
        pass
    db.commit()
    return {
        "session_id": session.id,
        "completed": True,
        "is_crisis_signal": True,
        "crisis_message": safe_msg,
        "emergency_contacts": contacts,
        "disclaimer": SCREENING_DISCLAIMER_VI,
        "question": None,
        "result": {
            "session_id": session.id,
            "risk_level": "elevated",
            "is_crisis_signal": True,
            "summary_vi": safe_msg,
            "emergency_contacts": contacts,
            "suggested_professionals": screening_session_service._get_verified_professional_suggestions(db),
        },
    }


def start_deep_session(db: Session, user_id: str, statement: str) -> Dict[str, Any]:
    raw_statement = (statement or "").strip()
    if not raw_statement or len(raw_statement) > 2000:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Nội dung chia sẻ phải có độ dài từ 1 đến 2000 ký tự.",
        )

    # Local crisis short-circuit BEFORE consent gate & LLM calls
    from app.services.crisis_detector import CrisisDetector

    if CrisisDetector.detect(raw_statement).is_crisis:
        session = chat_session_service.create_session(db, user_id=user_id, mode="screening")
        session.title = "Hỗ trợ khẩn cấp"
        return _build_deep_crisis_response(
            db, user_id=user_id, session=session, raw_text=raw_statement
        )

    _require_deep_consent(db, user_id)

    identity = IdentityVaultRepository.get_decrypted_identity(db, user_id) or {}
    known_name = identity.get("full_name")
    scrubbed_statement = scrub_pii(raw_statement, known_name=known_name)

    session = chat_session_service.create_session(db, user_id=user_id, mode="screening")
    session.title = scrubbed_statement[:60]

    conv = db.query(Conversation).filter(Conversation.id == session.id).first()
    if conv is None:
        db.add(Conversation(id=session.id, user_id=user_id, title=session.title or "Tâm sự hỏi sâu AI"))
        db.flush()

    question = _generate_safe_question(0, "", scrubbed_statement, covered_dimensions=[])

    _store_turn_message(db, session.id, "user", {"kind": "opening", "text": raw_statement})
    _store_turn_message(db, session.id, "companion", {"kind": "question", "round": 1, "question": question})
    try:
        from app.services.stress_topic_service import StressTopicService

        StressTopicService.record_text_signals(
            db,
            user_id=user_id,
            text=raw_statement,
            source_type="deep_questions",
            base_stress_1_5=4,
            commit=False,
        )
    except Exception:
        pass
    db.commit()
    db.refresh(session)

    return {
        "session_id": session.id,
        "round": 1,
        "max_rounds": MAX_DEEP_ROUNDS,
        "can_finish_early": False,
        "disclaimer": SCREENING_DISCLAIMER_VI,
        "question": question,
    }


def answer_deep_question(
    db: Session,
    user_id: str,
    session_id: str,
    option_code: Optional[str] = None,
    *,
    custom_text: Optional[str] = None,
    finish_early: bool = False,
) -> Dict[str, Any]:
    _require_deep_consent(db, user_id)

    clean_opt = (option_code or "").strip()[:40]
    clean_custom = (custom_text or "").strip()[:1000]
    if not clean_opt and not clean_custom and not finish_early:
        raise AppException(
            status_code=422,
            code=ErrorCode.VALIDATION_ERROR,
            message="Vui lòng chọn một phương án hoặc nhập cảm nghĩ của bạn.",
        )

    session = (
        db.query(ChatSession)
        .filter(
            ChatSession.id == session_id,
            ChatSession.user_id == user_id,
            ChatSession.mode == "screening",
        )
        .first()
    )
    if session is None:
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy phiên hỏi sâu.",
        )
    if session.status != "open":
        raise AppException(
            status_code=409,
            code=ErrorCode.IDEMPOTENCY_CONFLICT,
            message="Phiên hỏi sâu đã kết thúc.",
        )

    # Local crisis short-circuit BEFORE any LLM follow-up question or metric scoring
    if clean_custom:
        from app.services.crisis_detector import CrisisDetector

        if CrisisDetector.detect(clean_custom).is_crisis:
            return _build_deep_crisis_response(
                db, user_id=user_id, session=session, raw_text=clean_custom
            )

    existing_answers = (
        db.query(ScreeningAnswer)
        .filter(ScreeningAnswer.session_id == session.id)
        .order_by(ScreeningAnswer.created_at.asc())
        .all()
    )

    if finish_early and not clean_opt and not clean_custom:
        if len(existing_answers) < MIN_FINISH_EARLY_ROUNDS:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message=f"Cần trả lời tối thiểu {MIN_FINISH_EARLY_ROUNDS} vòng để tổng hợp chỉ số chính xác.",
            )

    round_num = len(existing_answers) + 1
    if (clean_opt or clean_custom) and round_num > MAX_DEEP_ROUNDS:
        raise AppException(
            status_code=409,
            code=ErrorCode.IDEMPOTENCY_CONFLICT,
            message="Phiên hỏi sâu đã đạt tối đa 8 vòng.",
        )

    identity = IdentityVaultRepository.get_decrypted_identity(db, user_id) or {}
    known_name = identity.get("full_name")
    turns = _load_turn_history(db, session.id)
    _, _, last_question = _build_conversation_context(turns, known_name=known_name)

    now = utc_now()
    chosen_label = ""
    if clean_opt or clean_custom:
        score: Optional[int] = None
        if clean_opt and isinstance(last_question, dict):
            for opt in last_question.get("options") or []:
                if isinstance(opt, dict) and str(opt.get("option_code")) == clean_opt:
                    chosen_label = str(opt.get("label_vi") or "")
                    try:
                        score = max(0, min(3, int(opt.get("score", 1))))
                    except (TypeError, ValueError):
                        score = 1
                    break
        if score is None:
            if clean_opt:
                score = _OPTION_SCORES.get(clean_opt, _score_free_text(clean_custom) if clean_custom else 1)
            else:
                score = _score_free_text(clean_custom)

        stored_opt_code = clean_opt or "free_text"
        db.add(
            ScreeningAnswer(
                session_id=session.id,
                item_code=f"dq_{round_num}",
                option_code=stored_opt_code,
                score=score,
                created_at=now,
            )
        )
        _store_turn_message(
            db,
            session.id,
            "user",
            {
                "kind": "answer",
                "round": round_num,
                "option_code": stored_opt_code,
                "option_label": chosen_label,
                "custom_text": clean_custom,
            },
        )
        db.flush()

    all_answers = (
        db.query(ScreeningAnswer)
        .filter(ScreeningAnswer.session_id == session.id)
        .order_by(ScreeningAnswer.created_at.asc())
        .all()
    )
    answered_count = len(all_answers)
    turns = _load_turn_history(db, session.id)

    should_complete = answered_count >= MAX_DEEP_ROUNDS or (
        finish_early and answered_count >= MIN_FINISH_EARLY_ROUNDS
    )

    if should_complete:
        total_score = sum(int(a.score) for a in all_answers)
        avg_score = total_score / max(1, answered_count)
        items_map = {a.item_code: int(a.score) for a in all_answers}

        # Preserve exact threshold semantics on full 8-round sessions (12/24 = 1.5 avg, 6/24 = 0.75 avg)
        if avg_score >= 1.5:
            level_code = "elevated"
            mood_label = 2
            sentiment_score = -0.5
        elif avg_score >= 0.75:
            level_code = "moderate"
            mood_label = 3
            sentiment_score = -0.1
        else:
            level_code = "low"
            mood_label = 4
            sentiment_score = 0.4

        detailed = _compute_detailed_metrics(all_answers, turns, known_name=known_name, db=db)
        items_payload: Dict[str, Any] = dict(items_map)
        items_payload["_deep_report"] = detailed

        result = ScreeningSessionResult(
            session_id=session.id,
            total_score=total_score,
            level_code=level_code,
            referral_recommended=(level_code == "elevated"),
            items_json=items_payload,
            scale_note=None,
            created_at=now,
        )
        db.add(result)

        insight = (
            db.query(SessionInsight)
            .filter(SessionInsight.session_id == session.id)
            .first()
        )
        if insight is None:
            db.add(
                SessionInsight(
                    session_id=session.id,
                    user_id=user_id,
                    score=sentiment_score,
                    label=mood_label,
                    topics=["deep_questions"] + list((detailed.get("topics") or [])[:2]),
                    summary=(detailed.get("summary") or _message_for_level(level_code))[:300],
                    created_at=now,
                )
            )

        # Persist unified AIAnalysis record so History & /ai-analysis share the same timeline
        db.add(
            AIAnalysis(
                user_id=user_id,
                source_type="deep_reflection",
                sentiment=detailed.get("dominant_sentiment") or "neutral",
                emotions_json=json.dumps(detailed.get("emotions") or [], ensure_ascii=False),
                topics_json=json.dumps(detailed.get("topics") or [], ensure_ascii=False),
                stress_signals_json=json.dumps(detailed.get("stress_signals") or [], ensure_ascii=False),
                summary=detailed.get("summary") or _message_for_level(level_code),
                supportive_response=detailed.get("supportive_response") or _message_for_level(level_code),
                disclaimer=EMOTION_ANALYSIS_DISCLAIMER_VI,
                is_mock=bool(detailed.get("is_mock", True)),
            )
        )

        session.status = "closed"
        session.closed_at = now
        db.flush()
        try:
            compute_daily_mood(db, user_id, to_utc_date(now))
        except Exception:
            logger.warning("deep_questions_daily_mood_sync_failed session_id=%s", session.id)
        db.commit()
        db.refresh(result)
        return {
            "completed": True,
            "session_id": session.id,
            "round": answered_count,
            "max_rounds": MAX_DEEP_ROUNDS,
            "result": _serialize_deep_result(db, result),
        }

    transcript, covered_dims, _ = _build_conversation_context(turns, known_name=known_name)
    latest_parts = []
    if chosen_label:
        latest_parts.append(f"Lựa chọn gần nhất: {chosen_label}")
    elif clean_opt:
        latest_parts.append(f"Lựa chọn gần nhất: {clean_opt}")
    if clean_custom:
        latest_parts.append(f"Chia sẻ thêm: {scrub_pii(clean_custom, known_name=known_name)}")

    next_q = _generate_safe_question(
        answered_count,
        transcript or scrub_pii(f"Chủ đề: {session.title or ''}", known_name=known_name),
        " | ".join(latest_parts) or "Tiếp tục hỏi sâu.",
        covered_dimensions=covered_dims,
    )
    _store_turn_message(
        db,
        session.id,
        "companion",
        {"kind": "question", "round": answered_count + 1, "question": next_q},
    )
    db.commit()

    return {
        "completed": False,
        "session_id": session.id,
        "round": answered_count + 1,
        "max_rounds": MAX_DEEP_ROUNDS,
        "can_finish_early": answered_count >= MIN_FINISH_EARLY_ROUNDS,
        "disclaimer": SCREENING_DISCLAIMER_VI,
        "question": next_q,
    }


def get_deep_result(db: Session, user_id: str, session_id: str) -> Dict[str, Any]:
    _require_deep_consent(db, user_id)
    session = (
        db.query(ChatSession)
        .filter(
            ChatSession.id == session_id,
            ChatSession.user_id == user_id,
            ChatSession.mode == "screening",
        )
        .first()
    )
    if session is None:
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Không tìm thấy phiên hỏi sâu.",
        )
    result = (
        db.query(ScreeningSessionResult)
        .filter(ScreeningSessionResult.session_id == session.id)
        .first()
    )
    if result is None:
        raise AppException(
            status_code=404,
            code=ErrorCode.RESOURCE_NOT_FOUND,
            message="Phiên hỏi sâu chưa hoàn tất.",
        )
    return _serialize_deep_result(db, result)


def list_deep_history(db: Session, user_id: str, limit: int = 15) -> List[Dict[str, Any]]:
    """Lấy danh sách các phiên hỏi sâu đã hoàn tất của người dùng hiện tại kèm chỉ số chi tiết."""
    rows = (
        db.query(ScreeningSessionResult, ChatSession)
        .join(ChatSession, ScreeningSessionResult.session_id == ChatSession.id)
        .filter(
            ChatSession.user_id == user_id,
            ChatSession.mode == "screening",
            ChatSession.status == "closed",
        )
        .order_by(ScreeningSessionResult.created_at.desc())
        .limit(min(max(limit, 1), 50))
        .all()
    )
    items: List[Dict[str, Any]] = []
    for res, sess in rows:
        serialized = _serialize_deep_result(db, res)
        serialized["title"] = sess.title or "Phiên tâm sự hỏi sâu AI"
        items.append(serialized)
    return items

"""AI Grader for Expert Appointment Cancellation Reasons.

Grades legitimacy, clarity, and professionalism of an expert's cancellation reason:
- Score 0..100
- Flag:
    - "valid" (score >= 70): legitimate force majeure / medical / urgent scheduling reason with clear explanation.
    - "questionable" (40 <= score < 70): vague or somewhat weak explanation; tracked for repeated pattern alerts.
    - "unreasonable" (score < 40): arbitrary, unprofessional, lazy, or gibberish excuse -> triggers immediate Admin alert.

Uses Gemini (via shared GeminiKeyPool) when AI_PROVIDER == "gemini", with a fast,
deterministic Vietnamese heuristic fallback so unit tests and offline environments remain reliable.
"""

from __future__ import annotations

import json
import re
from typing import Any, Dict

from app.core.config import settings

_UNREASONABLE_PHRASES = (
    "thích thì hủy",
    "thich thi huy",
    "không thích",
    "khong thich",
    "lười",
    "luoi",
    "chán",
    "chan qua",
    "ngủ quên",
    "ngu quen",
    "đi chơi",
    "di choi",
    "đi nhậu",
    "di nhau",
    "đi tiệc",
    "quên mất",
    "quen mat",
    "hủy đại",
    "huy dai",
    "test",
    "asdf",
    "qwerty",
    "abc",
    "123",
    "không muốn làm",
    "khong muon lam",
    "bận đột xuất không nói",
)

_LEGITIMATE_KEYWORDS = (
    "ốm",
    "om",
    "bệnh",
    "benh",
    "sốt",
    "sot",
    "bác sĩ",
    "bac si",
    "bệnh viện",
    "benh vien",
    "cấp cứu",
    "cap cuu",
    "sức khỏe",
    "suc khoe",
    "gia đình",
    "gia dinh",
    "việc nhà",
    "tang",
    "công tác",
    "cong tac",
    "hội thảo",
    "hoi thao",
    "đào tạo",
    "chuyên môn",
    "khẩn cấp",
    "khan cap",
    "sự cố",
    "su co",
    "tai nạn",
    "tai nan",
    "mất điện",
    "mất mạng",
    "dời lịch",
    "đổi lịch",
    "xin lỗi",
    "mong thông cảm",
    "bất khả kháng",
)


def _heuristic_grade(reason: str) -> Dict[str, Any]:
    clean = (reason or "").strip()
    lower = clean.lower()

    if len(clean) < 10:
        return {
            "score": 15,
            "flag": "unreasonable",
            "note": "Lý do quá ngắn hoặc bỏ trống, không cung cấp đủ thông tin minh bạch cho khách hàng.",
        }

    # Detect gibberish / repeated characters like "aaaaaaaaaa" or ".........."
    unique_chars = len(set(re.sub(r"\s+", "", lower)))
    words = [w for w in re.split(r"\s+", lower) if w]
    if unique_chars <= 4 or len(words) < 3:
        return {
            "score": 20,
            "flag": "unreasonable",
            "note": "Nội dung lý do thiếu ý nghĩa hoặc có dấu hiệu nhập đối phó.",
        }

    for bad in _UNREASONABLE_PHRASES:
        if bad in lower:
            return {
                "score": 22,
                "flag": "unreasonable",
                "note": f"Lý do mang tính chủ quan/thiếu chuyên nghiệp (phát hiện cụm từ không phù hợp: '{bad}').",
            }

    legit_hits = sum(1 for kw in _LEGITIMATE_KEYWORDS if kw in lower)
    if legit_hits >= 2 and len(clean) >= 20:
        return {
            "score": 90,
            "flag": "valid",
            "note": "Lý do chính đáng, nêu rõ nguyên nhân và thái độ tôn trọng khách hàng.",
        }
    if legit_hits >= 1 and len(clean) >= 15:
        return {
            "score": 78,
            "flag": "valid",
            "note": "Lý do hợp lý và có giải thích rõ ràng.",
        }
    if len(clean) >= 30 and len(words) >= 6:
        return {
            "score": 65,
            "flag": "questionable",
            "note": "Lý do có mô tả nhưng chưa nêu rõ tính chất bất khả kháng; cần theo dõi tần suất hủy.",
        }
    return {
        "score": 45,
        "flag": "questionable",
        "note": "Lý do còn chung chung, chưa giải thích cụ thể cho khách hàng.",
    }


def grade_cancel_reason(reason: str) -> Dict[str, Any]:
    """Grade expert cancellation reason (Gemini with deterministic fallback)."""
    baseline = _heuristic_grade(reason)
    # Fast-path obvious unreasonable/gibberish reasons without spending AI quota
    if baseline["score"] <= 25:
        return baseline

    if (settings.AI_PROVIDER or "").lower() != "gemini" or not settings.get_gemini_api_keys():
        return baseline

    try:
        from app.services.ai_provider import GeminiKeyPool
        import urllib.request

        pool = GeminiKeyPool.from_settings()
        api_key = pool.get_next_key()
        if not api_key:
            return baseline

        prompt = (
            "Bạn là bộ phận kiểm soát chất lượng nền tảng tham vấn tâm lý Mind Trace AI.\n"
            "Hãy chấm điểm lý do hủy lịch hẹn của Chuyên gia trên thang 0-100 về tính chính đáng, rõ ràng và chuyên nghiệp.\n"
            "Chỉ trả về đúng 1 JSON hợp lệ: "
            '{"score": <int 0..100>, "flag": "<valid|questionable|unreasonable>", "note": "<nhận xét ngắn tiếng Việt <= 160 ký tự>"}.\n'
            f"Lý do chuyên gia nhập: {json.dumps(reason.strip(), ensure_ascii=False)}"
        )
        url = (
            f"{settings.GEMINI_API_BASE_URL.rstrip('/')}/models/"
            f"{settings.GEMINI_MODEL}:generateContent?key={api_key}"
        )
        req_body = json.dumps(
            {
                "contents": [{"role": "user", "parts": [{"text": prompt}]}],
                "generationConfig": {"temperature": 0.1, "maxOutputTokens": 180},
            }
        ).encode("utf-8")
        req = urllib.request.Request(
            url,
            data=req_body,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=8) as resp:
            raw = json.loads(resp.read().decode("utf-8"))
        text_out = (
            raw.get("candidates", [{}])[0]
            .get("content", {})
            .get("parts", [{}])[0]
            .get("text", "")
            .strip()
        )
        m = re.search(r"\{[\s\S]*\}", text_out)
        if not m:
            return baseline
        parsed = json.loads(m.group(0))
        score = max(0, min(100, int(parsed.get("score", baseline["score"]))))
        flag = str(parsed.get("flag") or "").strip().lower()
        if flag not in ("valid", "questionable", "unreasonable"):
            flag = "valid" if score >= 70 else ("questionable" if score >= 40 else "unreasonable")
        note = str(parsed.get("note") or baseline["note"]).strip()[:300]
        return {"score": score, "flag": flag, "note": note}
    except Exception:
        return baseline

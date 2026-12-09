"""TDD tests for AI deep questions with consent gate, PII scrubbing, >=5 options, max 8 rounds, and forbidden-word filter."""

from __future__ import annotations

import json
import uuid

import pytest
from fastapi.testclient import TestClient

from app.core.database import SessionLocal
from app.core.rate_limit import get_rate_limiter
from app.main import app
from app.models.companion import ChatSession, ScreeningSessionResult, SessionInsight
from app.services import ai_provider

client = TestClient(app)


def _reset_rl() -> None:
    rl = get_rate_limiter()
    if hasattr(rl, "_buckets"):
        rl._buckets.clear()


def _make_user(prefix: str, *, full_name: str = "Nguyễn Văn Minh", grant_deep: bool = False) -> tuple[str, dict]:
    _reset_rl()
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    pw = "DeepQPass123!"
    r_reg = client.post(
        "/api/v1/auth/register",
        headers={"X-Client-Platform": "ios"},
        json={"email": email, "password": pw, "full_name": full_name},
    )
    assert r_reg.status_code in (200, 201), r_reg.text
    r_log = client.post(
        "/api/v1/auth/login",
        headers={"X-Client-Platform": "ios"},
        json={"email": email, "password": pw},
    )
    assert r_log.status_code == 200, r_log.text
    token = r_log.json()["data"]["access_token"]
    headers = {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}
    uid = client.get("/api/v1/auth/me", headers=headers).json()["data"]["id"]

    if grant_deep:
        r_c = client.put(
            "/api/v1/me/consents/ai_deep_questions",
            headers=headers,
            json={"granted": True},
        )
        assert r_c.status_code == 200, r_c.text

    return uid, headers


def test_deep_questions_requires_consent_returns_403_envelope():
    """Không có consent ai_deep_questions -> POST /api/v1/chat/deep-questions/start trả 403 error envelope."""
    _uid, headers = _make_user("dq_noconsent", grant_deep=False)

    r = client.post(
        "/api/v1/chat/deep-questions/start",
        headers=headers,
        json={"statement": "Mấy hôm nay mình thấy rất nặng lòng và khó ngủ."},
    )
    assert r.status_code == 403, r.text
    body = r.json()
    assert body["success"] is False
    assert body["error"]["code"] == "AUTH_FORBIDDEN"


def test_deep_questions_rejects_less_than_five_options_and_scrubs_pii(monkeypatch):
    """Payload gửi provider không chứa email/SĐT/tên/địa chỉ; đầu ra < 5 lựa chọn bị từ chối và thay bằng câu an toàn >=5 lựa chọn."""
    _uid, headers = _make_user("dq_pii", full_name="Trần Minh Quân", grant_deep=True)

    captured_calls = []

    class CapturingShortOptionsProvider(ai_provider.AIProvider):
        def generate(self, system_prompt: str, context: str, user_message: str) -> str:
            captured_calls.append(
                {
                    "system_prompt": system_prompt,
                    "context": context,
                    "user_message": user_message,
                }
            )
            # Cố tình trả về chỉ 3 lựa chọn (< 5) -> phải bị từ chối bởi validator
            return json.dumps(
                {
                    "question_vi": "Bạn cảm thấy thế nào?",
                    "options": [
                        {"option_code": "a", "label_vi": "Ít", "score": 0},
                        {"option_code": "b", "label_vi": "Vừa", "score": 1},
                        {"option_code": "c", "label_vi": "Nhiều", "score": 2},
                    ],
                },
                ensure_ascii=False,
            )

    monkeypatch.setattr(ai_provider, "get_ai_provider", lambda: CapturingShortOptionsProvider())

    # Validator trực tiếp phải từ chối < 5 lựa chọn
    from app.services.deep_questions_service import validate_question_payload

    with pytest.raises(ValueError):
        validate_question_payload(
            {
                "question_vi": "Câu hỏi thiếu lựa chọn",
                "options": [
                    {"option_code": "a", "label_vi": "Một", "score": 0},
                    {"option_code": "b", "label_vi": "Hai", "score": 1},
                ],
            }
        )

    r = client.post(
        "/api/v1/chat/deep-questions/start",
        headers=headers,
        json={
            "statement": (
                "Tôi là Trần Minh Quân, email quan.test@gmail.com, số điện thoại 0912345678, "
                "ở số 123 đường Lê Lợi, quận 1. Dạo này tôi rất mệt mỏi."
            )
        },
    )
    assert r.status_code == 201, r.text
    data = r.json()["data"]
    assert len(data["question"]["options"]) >= 5

    # Kiểm payload gửi cho provider hoàn toàn sạch PII
    assert len(captured_calls) == 1
    sent_all = f"{captured_calls[0]['context']} {captured_calls[0]['user_message']}"
    assert "quan.test@gmail.com" not in sent_all
    assert "0912345678" not in sent_all
    assert "Trần Minh Quân" not in sent_all
    assert "123 đường Lê Lợi" not in sent_all


def test_deep_questions_forbidden_words_replaced_and_max_8_rounds_persists_result(monkeypatch):
    """Đầu ra có từ cấm (chẩn đoán/tên bệnh) bị thay bằng câu mặc định; tối đa 8 vòng; lưu kết quả vào screening & session_insights."""
    _uid, headers = _make_user("dq_max8", grant_deep=True)

    class ForbiddenWordProvider(ai_provider.AIProvider):
        def generate(self, system_prompt: str, context: str, user_message: str) -> str:
            return json.dumps(
                {
                    "question_vi": "Có phải bạn đang bị trầm cảm nặng và cần chẩn đoán không?",
                    "options": [
                        {"option_code": "never", "label_vi": "Không hề", "score": 0},
                        {"option_code": "rarely", "label_vi": "Hiếm khi", "score": 1},
                        {"option_code": "sometimes", "label_vi": "Thỉnh thoảng", "score": 2},
                        {"option_code": "often", "label_vi": "Thường xuyên", "score": 3},
                        {"option_code": "almost_daily", "label_vi": "Gần như mỗi ngày", "score": 3},
                    ],
                },
                ensure_ascii=False,
            )

    monkeypatch.setattr(ai_provider, "get_ai_provider", lambda: ForbiddenWordProvider())

    r_start = client.post(
        "/api/v1/chat/deep-questions/start",
        headers=headers,
        json={"statement": "Mình thấy mất ngủ và áp lực công việc nhiều tuần nay."},
    )
    assert r_start.status_code == 201, r_start.text
    start_data = r_start.json()["data"]
    sid = start_data["session_id"]
    assert start_data["max_rounds"] == 8

    # Từ cấm "trầm cảm" và "chẩn đoán" phải bị thay thế
    q_text = start_data["question"]["question_vi"].lower()
    assert "trầm cảm" not in q_text
    assert "chẩn đoán" not in q_text

    # Trả lời tối đa 8 vòng -> phải hoàn tất đúng vòng <= 8
    completed = False
    rounds = 0
    for _ in range(8):
        rounds += 1
        r_ans = client.post(
            f"/api/v1/chat/deep-questions/{sid}/answer",
            headers=headers,
            json={"option_code": "almost_daily"},
        )
        assert r_ans.status_code == 200, r_ans.text
        ans_data = r_ans.json()["data"]
        if ans_data["completed"]:
            completed = True
            break
        assert len(ans_data["question"]["options"]) >= 5
        assert "trầm cảm" not in ans_data["question"]["question_vi"].lower()

    assert completed is True
    assert rounds <= 8

    # Vòng thứ 9 (sau khi đã đóng) phải trả 409
    r_extra = client.post(
        f"/api/v1/chat/deep-questions/{sid}/answer",
        headers=headers,
        json={"option_code": "never"},
    )
    assert r_extra.status_code == 409

    # GET result trả gợi ý sàng lọc chuẩn, không tên bệnh
    r_res = client.get(f"/api/v1/chat/deep-questions/{sid}/result", headers=headers)
    assert r_res.status_code == 200, r_res.text
    res_data = r_res.json()["data"]
    assert res_data["level_code"] == "elevated"
    assert (
        "Một số mục đang cao hơn bình thường. Đây là gợi ý sàng lọc, không phải chẩn đoán. "
        "Bạn nên trao đổi với chuyên gia."
    ) in res_data["message"]

    # Kiểm lưu trong bảng chat_sessions (mode='screening'), screening_session_results và session_insights
    db = SessionLocal()
    try:
        sess = db.query(ChatSession).filter(ChatSession.id == sid).first()
        assert sess is not None and sess.mode == "screening" and sess.status == "closed"
        scr_res = db.query(ScreeningSessionResult).filter(ScreeningSessionResult.session_id == sid).first()
        assert scr_res is not None
        insight = db.query(SessionInsight).filter(SessionInsight.session_id == sid).first()
        assert insight is not None
    finally:
        db.close()


def test_conversational_adaptive_deep_questions_custom_text_early_finish_and_unified_history(monkeypatch):
    """Hỏi sâu tâm sự: nhận JSON bọc markdown có empathy_vi + dimension, ghi nhớ mạch hội thoại & custom_text,
    tổng hợp sớm sau >=2 vòng với bộ chỉ số 5 chiều và lưu đồng bộ vào deep-questions/history + ai/user/results."""
    _uid, headers = _make_user("dq_adaptive", grant_deep=True)

    captured_prompts: list[str] = []

    class ConversationalAdaptiveProvider(ai_provider.AIProvider):
        def __init__(self):
            self.turn = 0

        def generate(self, system_prompt: str, context: str, user_message: str) -> str:
            captured_prompts.append(f"{context}\n---\n{user_message}")
            if "tổng kết buổi tâm sự sâu" in system_prompt:
                return (
                    "```json\n"
                    + json.dumps(
                        {
                            "dominant_sentiment": "negative",
                            "emotions": [
                                {"name": "Áp lực kéo dài", "confidence": 0.85},
                                {"name": "Mệt mỏi giấc ngủ", "confidence": 0.74},
                            ],
                            "topics": ["Công việc", "Giấc ngủ"],
                            "stress_signals": ["Thức giấc giữa đêm vì lo deadline"],
                            "summary": "Bạn đang gánh áp lực công việc kéo dài ảnh hưởng trực tiếp tới giấc ngủ.",
                            "supportive_response": "Hãy thử ngắt công việc trước giờ ngủ 30 phút và trao đổi cùng chuyên gia nếu tình trạng kéo dài.",
                        },
                        ensure_ascii=False,
                    )
                    + "\n```"
                )
            self.turn += 1
            dim = "sleep_body" if self.turn == 2 else "stress_load"
            return (
                "```json\n"
                + json.dumps(
                    {
                        "empathy_vi": f"Mình nghe thấy bạn đang phải chịu nhiều áp lực ở vòng {self.turn}.",
                        "dimension": dim,
                        "question_vi": f"Cụ thể hơn ở vòng {self.turn}, điều đó ảnh hưởng thế nào đến nhịp sinh hoạt của bạn?",
                        "options": [
                            {"option_code": "c_0", "label_vi": "Chưa ảnh hưởng gì đáng kể", "score": 0},
                            {"option_code": "c_1", "label_vi": "Hơi bận tâm nhẹ vào buổi tối", "score": 1},
                            {"option_code": "c_2", "label_vi": "Thỉnh thoảng mất tập trung và khó ngủ", "score": 2},
                            {"option_code": "c_3", "label_vi": "Thường xuyên căng thẳng và tỉnh giấc", "score": 3},
                            {"option_code": "c_4", "label_vi": "Ảnh hưởng nặng mỗi ngày, cảm thấy quá tải", "score": 3},
                        ],
                    },
                    ensure_ascii=False,
                )
                + "\n```"
            )

    monkeypatch.setattr(ai_provider, "get_ai_provider", lambda: ConversationalAdaptiveProvider())

    r_start = client.post(
        "/api/v1/chat/deep-questions/start",
        headers=headers,
        json={"statement": "Mấy hôm nay deadline dí liên tục khiến mình rất căng thẳng."},
    )
    assert r_start.status_code == 201, r_start.text
    start_data = r_start.json()["data"]
    sid = start_data["session_id"]
    assert start_data["question"]["is_ai_generated"] is True
    assert "empathy_vi" in start_data["question"]
    assert start_data["question"]["dimension"] == "stress_load"

    # Vòng 1: chọn option tùy biến + viết thêm tâm sự custom_text
    r_a1 = client.post(
        f"/api/v1/chat/deep-questions/{sid}/answer",
        headers=headers,
        json={
            "option_code": "c_3",
            "custom_text": "Đêm nào mình cũng thức giấc lúc 3h sáng nghĩ về báo cáo.",
        },
    )
    assert r_a1.status_code == 200, r_a1.text
    a1_data = r_a1.json()["data"]
    assert a1_data["completed"] is False
    assert a1_data["round"] == 2
    assert "3h sáng" in captured_prompts[1]

    # Vòng 2: trả lời hoàn toàn bằng custom_text + finish_early=True -> tổng hợp 5 chỉ số chi tiết
    r_a2 = client.post(
        f"/api/v1/chat/deep-questions/{sid}/answer",
        headers=headers,
        json={
            "custom_text": "Mình thấy rất mệt mỏi và kiệt sức vì mất ngủ nhiều đêm.",
            "finish_early": True,
        },
    )
    assert r_a2.status_code == 200, r_a2.text
    a2_data = r_a2.json()["data"]
    assert a2_data["completed"] is True
    res = a2_data["result"]
    assert res["level_code"] == "elevated"
    assert len(res["dimensions"]) == 5
    assert 0 <= res["overall_stress_index"] <= 100
    assert 0 <= res["overall_wellbeing_index"] <= 100
    assert res["is_mock"] is False
    assert "áp lực công việc" in res["summary"].lower()

    # Kiểm lịch sử hợp nhất: có trong cả /chat/deep-questions/history lẫn /ai/user/results
    r_hist = client.get("/api/v1/chat/deep-questions/history", headers=headers)
    assert r_hist.status_code == 200
    hist_items = r_hist.json()["data"]
    assert any(it["session_id"] == sid and len(it["dimensions"]) == 5 for it in hist_items)

    r_ai_res = client.get("/api/v1/ai/user/results", headers=headers)
    assert r_ai_res.status_code == 200
    ai_items = r_ai_res.json()["data"]
    assert any(it["source_type"] == "deep_reflection" for it in ai_items)

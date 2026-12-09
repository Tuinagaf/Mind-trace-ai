import json
import logging
import re
from typing import Dict, Any, List, Optional

from app.services import ai_provider
from app.services.crisis_service import CrisisService

logger = logging.getLogger(__name__)

EMOTION_ANALYSIS_DISCLAIMER_VI = (
    "Đây là phân tích ngôn ngữ tự nhiên hỗ trợ nhận diện cảm xúc cá nhân, không phải chẩn đoán y khoa."
)

EMOTION_ANALYSIS_SYSTEM_PROMPT = (
    "Bạn là chuyên gia phân tích sắc thái cảm xúc tiếng Việt cho ứng dụng chăm sóc sức khỏe tinh thần Mind Trace AI. "
    "NGUYÊN TẮC BẮT BUỘC: KHÔNG chẩn đoán y khoa, KHÔNG gọi tên rối loạn hay bệnh lý tâm thần, KHÔNG kê đơn hay tư vấn dùng thuốc. "
    "Hãy phân tích đoạn chia sẻ của người dùng và CHỈ trả về duy nhất một đối tượng JSON hợp lệ (không thêm giải thích ngoài JSON) theo đúng cấu trúc:\n"
    "{\n"
    '  "sentiment": "positive" | "neutral" | "negative" | "mixed",\n'
    '  "emotions": [{"name": "Tên cảm xúc tiếng Việt rõ ràng", "confidence": 0.0-1.0}],\n'
    '  "topics": ["Chủ đề ngắn tiếng Việt"],\n'
    '  "stress_signals": ["Tín hiệu áp lực cụ thể nếu có, để mảng rỗng [] nếu không có"],\n'
    '  "summary": "Tóm tắt 1-2 câu sắc thái cảm xúc chính bằng tiếng Việt.",\n'
    '  "supportive_response": "Phản hồi thấu cảm 2-3 câu bằng tiếng Việt kèm 1-2 gợi ý tự chăm sóc nhẹ nhàng."\n'
    "}\n"
    "Yêu cầu: emotions có từ 2 đến 4 phần tử sắp xếp giảm dần theo confidence; topics từ 1 đến 4 phần tử."
)

_ALLOWED_SENTIMENTS = {"positive", "neutral", "negative", "mixed"}


def _extract_json_object(raw_text: str) -> Dict[str, Any]:
    cleaned = (raw_text or "").strip()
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
    raise ValueError("Invalid JSON object from LLM emotion analysis")


class AIService:
    @classmethod
    def analyze_emotion(cls, text: str) -> Dict[str, Any]:
        """
        Analyze Vietnamese text for sentiment, emotions, topics, and stress signals.
        Uses unified ai_provider gate (Gemini with 429 key rotation); falls back to explicitly labeled mock mode.
        """
        provider = ai_provider.get_ai_provider()
        if not isinstance(provider, ai_provider.MockProvider):
            try:
                result = cls._call_external_llm_for_analysis(text)
                result["is_mock"] = False
                return result
            except Exception as e:
                logger.warning("External LLM analysis fallback to mock exc_type=%s", type(e).__name__)

        # Explicit Mock Mode
        return cls._generate_mock_analysis(text)

    @classmethod
    def chat_companion(
        cls, message: str, conversation_history: Optional[List[Dict[str, str]]] = None
    ) -> Dict[str, Any]:
        """
        Conversational chat for Mind Trace AI Companion with safety workflow.
        """
        # Step 1: Explicit Crisis Signal Detection
        is_crisis, contacts = CrisisService.detect_crisis_signal(message)
        if is_crisis:
            return {
                "reply": (
                    f"Mình nhận thấy bạn đang trải qua cảm giác vô cùng đau đớn và bế tắc. "
                    f"Xin hãy nhớ rằng tính mạng và sự hiện diện của bạn vô cùng quý giá. "
                    f"Mình là hệ thống AI hỗ trợ và không thể thay thế can thiệp y tế khẩn cấp.\n\n"
                    f"Xin vui lòng liên hệ ngay Đường dây nóng Hỗ trợ Tâm lý Quốc gia: "
                    f"{contacts['phone']} hoặc Cấp cứu Y tế {contacts['emergency_phone']} "
                    f"để có người đồng hành trực tiếp cùng bạn lúc này."
                ),
                "is_crisis_signal": True,
                "emergency_contacts": contacts,
            }

        # Step 2: Unified ai_provider gate
        provider = ai_provider.get_ai_provider()
        if not isinstance(provider, ai_provider.MockProvider):
            try:
                reply = provider.generate(
                    system_prompt=ai_provider.COUNSEL_SYSTEM_PROMPT,
                    context="",
                    user_message=message,
                )
                return {
                    "reply": reply,
                    "is_crisis_signal": False,
                }
            except Exception as e:
                logger.warning("External LLM chat fallback to mock exc_type=%s", type(e).__name__)

        # Step 3: Mock Empathetic Vietnamese Response
        reply = cls._generate_mock_chat_reply(message)
        return {
            "reply": reply,
            "is_crisis_signal": False,
        }

    @classmethod
    def _generate_mock_analysis(cls, text: str) -> Dict[str, Any]:
        text_lower = text.lower()

        neg_terms = [
            "mệt", "áp lực", "buồn", "chán", "lo", "sợ", "stress", "kiệt sức",
            "bất an", "hồi hộp", "mất ngủ", "khó ngủ", "quá tải", "cô đơn", "căng thẳng",
        ]
        pos_terms = [
            "vui", "hạnh phúc", "bình yên", "thư giãn", "tốt", "biết ơn",
            "tuyệt vời", "nhẹ nhõm", "tự tin", "an tâm", "hài lòng", "lạc quan",
        ]
        neg_hits = sum(1 for w in neg_terms if w in text_lower)
        pos_hits = sum(1 for w in pos_terms if w in text_lower)

        # Detect concrete topics
        detected_topics: List[str] = []
        topic_rules = [
            ("Công việc & Hiệu suất", ["công việc", "deadline", "sếp", "đồng nghiệp", "email", "thuyết trình"]),
            ("Học tập & Thi cử", ["học", "thi", "điểm", "bài tập", "đại học"]),
            ("Giấc ngủ & Thể chất", ["ngủ", "mất ngủ", "tim đập", "đau đầu", "kiệt sức", "mệt"]),
            ("Kết nối xã hội", ["bạn bè", "cô đơn", "gặp gỡ", "một mình", "gia đình", "người yêu"]),
        ]
        for label, kws in topic_rules:
            if any(kw in text_lower for kw in kws):
                detected_topics.append(label)

        if neg_hits > 0 and pos_hits > 0:
            sentiment = "mixed"
            emotions = [
                {"name": "Đan xen giữa hy vọng & áp lực (Mixed)", "confidence": 0.78},
                {"name": "Lo lắng nhẹ (Mild Anxiety)", "confidence": 0.64},
                {"name": "Nỗ lực cân bằng (Resilience)", "confidence": 0.60},
            ]
            topics = detected_topics or ["Cân bằng cảm xúc", "Nhịp sống hằng ngày"]
            stress_signals = ["Cảm xúc đan xen cần thời gian lắng đọng"]
            summary = "Nội dung phản ánh trạng thái cảm xúc đan xen: bên cạnh những điểm sáng tích cực vẫn còn một phần áp lực hoặc băn khoăn."
            supportive_response = (
                "Việc vừa ghi nhận điều tích cực vừa nhận ra phần áp lực cho thấy bạn đang quan sát nội tâm khá rõ ràng. "
                "Hãy giữ nhịp độ nhẹ nhàng và dành cho mình vài phút nghỉ ngơi ngắn trong ngày nhé."
            )
        elif neg_hits > 0:
            sentiment = "negative"
            emotions = [
                {"name": "Mệt mỏi & Buồn bã (Sadness/Fatigue)", "confidence": 0.82},
                {"name": "Lo âu & Căng thẳng (Anxiety)", "confidence": 0.74},
                {"name": "Quá tải (Overwhelmed)", "confidence": 0.65},
            ]
            topics = detected_topics or ["Áp lực công việc / Đời sống", "Thu mình xã hội"]
            stress_signals = ["Cảm giác áp lực kéo dài", "Mệt mỏi suy giảm năng lượng"]
            if any(w in text_lower for w in ["tim đập", "hồi hộp", "bồn chồn"]):
                stress_signals.append("Phản ứng căng thẳng cơ thể (hồi hộp / bồn chồn)")
            if any(w in text_lower for w in ["mất ngủ", "khó ngủ"]):
                stress_signals.append("Ảnh hưởng chất lượng giấc ngủ")
            summary = "Nội dung phản ánh cảm giác kiệt sức và căng thẳng rõ rệt cần được lắng nghe và giảm tải kịp thời."
            supportive_response = (
                "Bạn có thể cân nhắc nghỉ ngơi ngắn hạn, giảm bớt kỳ vọng đối với bản thân hôm nay "
                "và chia sẻ với người đáng tin cậy. Nếu tình trạng kiệt sức kéo dài, đừng ngần ngại kết nối với chuyên gia tâm lý."
            )
        elif pos_hits > 0:
            sentiment = "positive"
            emotions = [
                {"name": "Thanh thản & Bình yên (Peace/Calm)", "confidence": 0.88},
                {"name": "Hào hứng & Lạc quan (Joy/Optimism)", "confidence": 0.78},
            ]
            topics = detected_topics or ["Chăm sóc bản thân", "Cân bằng cuộc sống"]
            stress_signals = []
            summary = "Nội dung phản ánh năng lượng tích cực, sự nhẹ nhõm và trạng thái hồi phục tinh thần tốt."
            supportive_response = (
                "Thật tuyệt vời khi bạn có những khoảnh khắc dịu êm và tích cực này! Hãy ghi nhận và trân trọng cảm xúc này để tiếp thêm năng lượng cho tuần mới."
            )
        else:
            sentiment = "neutral"
            emotions = [
                {"name": "Bình ổn (Equanimity)", "confidence": 0.72},
                {"name": "Suy ngẫm (Reflective)", "confidence": 0.62},
            ]
            topics = detected_topics or ["Sinh hoạt thường ngày"]
            stress_signals = []
            summary = "Nội dung thể hiện dòng suy nghĩ và quan sát thường nhật ở trạng thái tương đối bình ổn."
            supportive_response = (
                "Cảm ơn bạn đã ghi lại suy nghĩ. Duy trì thói quen viết nhật ký sẽ giúp bạn thấu hiểu rõ hơn tiến trình nội tâm của chính mình."
            )

        return {
            "sentiment": sentiment,
            "emotions": emotions,
            "topics": topics,
            "stress_signals": stress_signals,
            "summary": summary,
            "supportive_response": supportive_response,
            "disclaimer": EMOTION_ANALYSIS_DISCLAIMER_VI,
            "is_mock": True,
        }

    @classmethod
    def _generate_mock_chat_reply(cls, message: str) -> str:
        msg_lower = message.lower()
        if any(w in msg_lower for w in ["mệt", "áp lực", "stress", "kiệt sức"]):
            return (
                "Mình rất thấu hiểu cảm giác kiệt sức bạn đang trải qua. Khi khối lượng công việc và trách nhiệm dồn dập, "
                "cơ thể và tâm trí chúng ta rất dễ phát tín hiệu quá tải. Hôm nay bạn đã có thời gian dành riêng cho một ly trà ấm, "
                "hoặc bước ra ngoài hít thở không khí trong lành 5 phút chưa?"
            )
        if any(w in msg_lower for w in ["lo", "sợ", "bồn chồn", "hồi hộp"]):
            return (
                "Cảm giác lo âu thường xuất hiện khi tâm trí chúng ta cố gắng dự đoán trước những điều chưa chắc đã xảy ra. "
                "Bạn có muốn thử cùng mình bài tập thở 4-4: Hít vào chậm trong 4 giây, giữ lại 4 giây và thở ra nhẹ nhàng trong 4 giây không?"
            )
        return (
            "Cảm ơn bạn đã tin tưởng chia sẻ cùng Mind Trace AI. Mình luôn ở đây để lắng nghe mà không phán xét bất kỳ điều gì. "
            "Có điều gì cụ thể hơn đang diễn ra mà bạn muốn kể thêm cùng mình không?"
        )

    @classmethod
    def _call_external_llm_for_analysis(cls, text: str) -> Dict[str, Any]:
        provider = ai_provider.get_ai_provider()
        if isinstance(provider, ai_provider.MockProvider):
            raise RuntimeError("MockProvider active")

        raw = provider.generate(
            system_prompt=EMOTION_ANALYSIS_SYSTEM_PROMPT,
            context="",
            user_message=f"Đoạn chia sẻ cần phân tích:\n{text}",
        )
        if not raw or raw.strip() == ai_provider._SAFE_FALLBACK_REPLY:
            raise RuntimeError("External LLM returned safe fallback")

        parsed = _extract_json_object(raw)

        sentiment_raw = str(parsed.get("sentiment") or "neutral").strip().lower()
        sentiment = sentiment_raw if sentiment_raw in _ALLOWED_SENTIMENTS else "neutral"

        raw_emotions = parsed.get("emotions")
        emotions: List[Dict[str, Any]] = []
        if isinstance(raw_emotions, list):
            for item in raw_emotions[:5]:
                if not isinstance(item, dict):
                    continue
                name = str(item.get("name") or "").strip()
                if not name:
                    continue
                try:
                    conf = float(item.get("confidence", 0.5))
                except (TypeError, ValueError):
                    conf = 0.5
                conf = round(max(0.05, min(1.0, conf)), 2)
                emotions.append({"name": name[:120], "confidence": conf})
        if not emotions:
            raise ValueError("LLM emotion analysis returned empty emotions")

        raw_topics = parsed.get("topics")
        topics = [
            str(t).strip()[:80]
            for t in (raw_topics if isinstance(raw_topics, list) else [])
            if str(t).strip()
        ][:5]
        if not topics:
            topics = ["Nhật ký cảm xúc"]

        raw_signals = parsed.get("stress_signals")
        stress_signals = [
            str(s).strip()[:140]
            for s in (raw_signals if isinstance(raw_signals, list) else [])
            if str(s).strip()
        ][:5]

        summary = str(parsed.get("summary") or "").strip()[:600]
        supportive_response = str(parsed.get("supportive_response") or "").strip()[:1000]
        if not summary or not supportive_response:
            raise ValueError("LLM emotion analysis missing summary or supportive_response")

        return {
            "sentiment": sentiment,
            "emotions": emotions,
            "topics": topics,
            "stress_signals": stress_signals,
            "summary": summary,
            "supportive_response": supportive_response,
            "disclaimer": EMOTION_ANALYSIS_DISCLAIMER_VI,
            "is_mock": False,
        }

    @classmethod
    def _call_external_llm_for_chat(cls, message: str, history: Optional[List] = None) -> str:
        provider = ai_provider.get_ai_provider()
        if isinstance(provider, ai_provider.MockProvider):
            raise RuntimeError("MockProvider active")
        ctx_lines: List[str] = []
        for turn in (history or [])[-6:]:
            role = turn.get("role") or turn.get("sender_type") or "user"
            content = str(turn.get("content") or "").strip()
            if content:
                ctx_lines.append(f"[{role}]: {content}")
        return provider.generate(
            system_prompt=ai_provider.COUNSEL_SYSTEM_PROMPT,
            context="\n".join(ctx_lines),
            user_message=message,
        )

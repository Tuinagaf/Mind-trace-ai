import json
import logging
from typing import Dict, Any, List, Optional
import httpx

from app.services import ai_provider
from app.services.crisis_service import CrisisService

logger = logging.getLogger(__name__)


class AIService:
    @classmethod
    def analyze_emotion(cls, text: str) -> Dict[str, Any]:
        """
        Analyze Vietnamese text for sentiment, emotions, topics, and stress signals.
        Uses unified ai_provider gate; falls back to explicitly labeled mock mode.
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

        is_negative = any(
            w in text_lower
            for w in ["mệt", "áp lực", "buồn", "chán", "lo", "sợ", "stress", "kiệt sức", "bất an"]
        )
        is_positive = any(
            w in text_lower
            for w in ["vui", "hạnh phúc", "bình yên", "thư giãn", "tốt", "biết ơn", "tuyệt vời"]
        )

        if is_negative:
            sentiment = "negative"
            emotions = [
                {"name": "Mệt mỏi & Buồn bã (Sadness/Fatigue)", "confidence": 0.82},
                {"name": "Lo âu & Căng thẳng (Anxiety)", "confidence": 0.71},
                {"name": "Quá tải (Overwhelmed)", "confidence": 0.65},
            ]
            topics = ["Áp lực công việc / Đời sống", "Thu mình xã hội"]
            stress_signals = ["Cảm giác áp lực kéo dài", "Mệt mỏi suy giảm năng lượng"]
            summary = "Nội dung phản ánh cảm giác kiệt sức và căng thẳng rõ rệt kèm xu hướng thu mình lại khỏi giao tiếp xã hội."
            supportive_response = (
                "Bạn có thể cân nhắc nghỉ ngơi ngắn hạn, giảm bớt kỳ vọng đối với bản thân hôm nay "
                "và chia sẻ với người đáng tin cậy. Nếu tình trạng kiệt sức kéo dài, đừng ngần ngại kết nối với chuyên gia tâm lý."
            )
        elif is_positive:
            sentiment = "positive"
            emotions = [
                {"name": "Thanh thản & Bình yên (Peace/Calm)", "confidence": 0.88},
                {"name": "Hào hứng & Lạc quan (Joy/Optimism)", "confidence": 0.75},
            ]
            topics = ["Chăm sóc bản thân", "Cân bằng cuộc sống"]
            stress_signals = []
            summary = "Nội dung phản ánh năng lượng tích cực, sự nhẹ nhõm và trạng thái hồi phục tinh thần tốt."
            supportive_response = (
                "Thật tuyệt vời khi bạn có những khoảnh khắc dịu êm này! Hãy ghi nhận và trân trọng cảm xúc này để tiếp thêm năng lượng cho tuần mới."
            )
        else:
            sentiment = "neutral"
            emotions = [
                {"name": "Bình ổn (Equanimity)", "confidence": 0.70},
                {"name": "Suy ngẫm (Reflective)", "confidence": 0.60},
            ]
            topics = ["Sinh hoạt thường ngày"]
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
            "disclaimer": "Đây là phân tích ngôn ngữ tự nhiên, không phải chẩn đoán y khoa.",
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
        raise NotImplementedError("Configured for external LLM when API key is provided.")

    @classmethod
    def _call_external_llm_for_chat(cls, message: str, history: Optional[List] = None) -> str:
        raise NotImplementedError("Configured for external LLM when API key is provided.")

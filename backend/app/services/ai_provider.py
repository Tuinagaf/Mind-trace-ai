"""AI provider abstraction (MockProvider default + gated GeminiProvider via httpx)."""

from abc import ABC, abstractmethod
import logging

import httpx

from app.core.config import settings
from app.services.crisis_service import CrisisService

logger = logging.getLogger(__name__)

COUNSEL_SYSTEM_PROMPT = (
    "Bạn là trợ lý AI tâm sự và lắng nghe thấu cảm bằng tiếng Việt. "
    "Nguyên tắc bắt buộc: không chẩn đoán, không gọi tên bệnh lý, không kê đơn hay tư vấn dùng thuốc. "
    "Chỉ lắng nghe, phản hồi nhẹ nhàng, và gợi ý hoạt động thư giãn nhẹ (như hít thở sâu, nghỉ ngơi, viết nhật ký). "
    "Khi người dùng có dấu hiệu nguy hiểm hoặc tự làm hại, hãy ưu tiên phản hồi an toàn và cung cấp đường dây hỗ trợ khẩn cấp."
)

_SAFE_FALLBACK_REPLY = (
    "Mình đang ở đây lắng nghe bạn. Hiện tại hệ thống đang phản hồi ở chế độ an toàn, "
    "bạn có thể thử hít thở chậm vài nhịp hoặc nghỉ ngơi một chút nhé."
)


def _crisis_reply_text(user_message: str) -> str | None:
    has_signal, contacts = CrisisService.detect_crisis_signal(user_message)
    if not has_signal:
        return None
    phone = contacts.get("phone") or settings.EMERGENCY_AMBULANCE_PHONE
    emergency = contacts.get("emergency_phone") or settings.EMERGENCY_AMBULANCE_PHONE
    return (
        f"{contacts['message']} "
        f"Đường dây hỗ trợ: {phone} (Cấp cứu: {emergency})."
    )


class AIProvider(ABC):
    @abstractmethod
    def generate(self, system_prompt: str, context: str, user_message: str) -> str:
        """Sinh phản hồi văn bản từ system_prompt, ngữ cảnh và tin nhắn người dùng."""


class MockProvider(AIProvider):
    """Provider mặc định deterministic, không gọi mạng."""

    def generate(self, system_prompt: str, context: str, user_message: str) -> str:
        crisis_text = _crisis_reply_text(user_message)
        if crisis_text is not None:
            return crisis_text
        return (
            "Cảm ơn bạn đã chia sẻ. Mình đang lắng nghe và đồng hành cùng bạn — "
            "bạn có thể thử hít thở chậm vài nhịp hoặc kể thêm điều khiến bạn bận tâm lúc này nhé."
        )


class GeminiProvider(AIProvider):
    """Provider gọi Gemini REST trực tiếp qua httpx (timeout 20s, không retry, không log key/nội dung)."""

    def __init__(self, api_key: str, model: str, base_url: str, read_timeout: float = 20.0) -> None:
        self._api_key = api_key
        self._model = model
        self._base_url = base_url.rstrip("/")
        self._read_timeout = read_timeout

    def generate(self, system_prompt: str, context: str, user_message: str) -> str:
        crisis_text = _crisis_reply_text(user_message)
        if crisis_text is not None:
            return crisis_text

        url = f"{self._base_url}/models/{self._model}:generateContent"
        combined_user_text = f"{context}\n\n[Tin nhắn mới]\n{user_message}" if context else user_message
        body = {
            "systemInstruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": combined_user_text}]}],
            "generationConfig": {"maxOutputTokens": settings.GEMINI_MAX_OUTPUT_TOKENS},
        }
        timeout = httpx.Timeout(
            connect=settings.GEMINI_CONNECT_TIMEOUT,
            read=self._read_timeout,
            write=10.0,
            pool=5.0,
        )
        try:
            with httpx.Client(timeout=timeout) as http_client:
                resp = http_client.post(
                    url,
                    headers={
                        "Content-Type": "application/json",
                        "x-goog-api-key": self._api_key,
                    },
                    json=body,
                )
            if resp.status_code != 200:
                logger.warning("GeminiProvider non-200 status=%s; returning safe fallback", resp.status_code)
                return _SAFE_FALLBACK_REPLY
            data = resp.json()
            candidates = data.get("candidates") or []
            if candidates:
                parts = (candidates[0].get("content") or {}).get("parts") or []
                text = "".join(str(p.get("text", "")) for p in parts).strip()
                if text:
                    return text
            return _SAFE_FALLBACK_REPLY
        except Exception as exc:
            logger.warning("GeminiProvider request failed exc_type=%s; returning safe fallback", type(exc).__name__)
            return _SAFE_FALLBACK_REPLY


def get_ai_provider() -> AIProvider:
    """Chọn GeminiProvider chỉ khi đủ cả 3 điều kiện; thiếu bất kỳ điều kiện nào thì fallback MockProvider."""
    enabled = bool(settings.GEMINI_ENABLED)
    d04_approved = bool(settings.GEMINI_D04_APPROVED)
    api_key = (settings.GEMINI_API_KEY or "").strip()
    has_key = bool(api_key)

    if enabled and d04_approved and has_key:
        return GeminiProvider(
            api_key=api_key,
            model=settings.GEMINI_MODEL,
            base_url=settings.GEMINI_API_BASE_URL,
            read_timeout=settings.GEMINI_READ_TIMEOUT,
        )

    if enabled or (settings.AI_PROVIDER or "").lower() == "gemini":
        logger.warning(
            "GeminiProvider not selected (enabled=%s, d04_approved=%s, has_key=%s); using MockProvider.",
            enabled,
            d04_approved,
            has_key,
        )
    return MockProvider()

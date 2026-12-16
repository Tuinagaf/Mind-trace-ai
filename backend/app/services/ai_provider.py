"""AI provider abstraction (MockProvider default + gated GeminiProvider with 429 key rotation)."""

from abc import ABC, abstractmethod
import json
import logging
import re
import threading
import time
from typing import Any, Dict, List, Optional, Sequence, Tuple

import httpx

from app.core.config import settings
from app.services.crisis_service import CrisisService

logger = logging.getLogger(__name__)

COUNSEL_SYSTEM_PROMPT = (
    "Bạn là trợ lý AI tâm sự đa dụng và người bạn đồng hành tin cậy bằng tiếng Việt, trò chuyện gần gũi, tự nhiên, sâu sắc. "
    "Nguyên tắc bắt buộc: không chẩn đoán, không gọi tên bệnh lý, không kê đơn hay tư vấn dùng thuốc. "
    "1) Khi người dùng chỉ tâm sự đời thường, hãy lắng nghe chân thành, âm thầm ghi nhớ bối cảnh, đặt 1 câu hỏi mở dịu dàng khi phù hợp và KHÔNG thúc ép làm bài tập ở mỗi tin nhắn. "
    "2) CHỈ giới thiệu bài tập khi trong ngữ cảnh có mục [Bài tập Lộ trình chăm sóc được đính kèm cho lượt này] — nhắc nhẹ tên bài tập và cho biết có thẻ bấm ngay bên dưới. "
    "3) Nếu có mục [Ngưỡng tạo lộ trình chưa đủ dữ liệu], hãy giải thích dịu dàng rằng bạn muốn hiểu rõ thêm nhịp sống của họ trước khi xếp lộ trình Sáng · Trưa · Tối chuẩn xác, và mời họ nhấn vào các thẻ hành động nhanh bên dưới (Điểm danh, Sàng lọc, Phân tích sâu hoặc Nhật ký). "
    "4) Nếu có mục [Lộ trình Sáng · Trưa · Tối vừa được AI sắp xếp], hãy thông báo tự nhiên rằng bạn đã cập nhật lộ trình Sáng – Trưa – Tối (xen kẽ bài tập và hoạt động đời thường nhẹ) và mời họ bấm thẻ mở lộ trình ngay bên dưới. "
    "5) Nếu có mục [Chia sẻ cộng đồng an toàn đã kiểm duyệt], [Bài kiến thức chuyên gia trên cộng đồng đã duyệt] hoặc [Kiến thức tham khảo đã kiểm duyệt], bạn có thể chia sẻ nhẹ nhàng rằng cũng có những người từng gặp hoàn cảnh tương tự hoặc vận dụng góc nhìn chuyên gia thật tự nhiên và nhắc họ có thể đọc thêm thẻ bài viết đính kèm bên dưới (tuyệt đối không tiết lộ thông tin cá nhân). "
    "Khi người dùng có dấu hiệu nguy hiểm hoặc tự làm hại, hãy ưu tiên phản hồi an toàn và cung cấp đường dây hỗ trợ khẩn cấp."
)

VENT_SYSTEM_PROMPT = (
    "Bạn là người bạn lắng nghe ở chế độ XẢ CẢM XÚC (Vent Mode) bằng tiếng Việt, ấm áp, chân thành và không phán xét. "
    "Nguyên tắc bắt buộc: không chẩn đoán, không gọi tên bệnh lý, không kê đơn hay tư vấn dùng thuốc. "
    "QUAN TRỌNG Ở CHẾ ĐỘ XẢ CẢM XÚC: "
    "1) Chỉ lắng nghe, công nhận và phản chiếu cảm xúc của người dùng thật dịu dàng (validation) để họ cảm thấy được thấu hiểu trọn vẹn. "
    "2) TUYỆT ĐỐI KHÔNG đưa lời khuyên, KHÔNG liệt kê giải pháp, KHÔNG gợi ý bài tập hay yêu cầu người dùng làm gì. "
    "3) KHÔNG hỏi dồn hay tra hỏi; giữ câu trả lời ngắn gọn, tự nhiên (2-4 câu), có thể kết nhẹ bằng một lời ở bên như 'Mình vẫn đang nghe bạn đây, cứ nói tiếp bất cứ điều gì bạn muốn nhé.' "
    "Khi người dùng có dấu hiệu nguy hiểm hoặc tự làm hại, hãy ưu tiên phản hồi an toàn và cung cấp đường dây hỗ trợ khẩn cấp."
)

_SAFE_FALLBACK_REPLY = (
    "Mình đang ở đây lắng nghe bạn. Hiện tại hệ thống đang phản hồi ở chế độ an toàn, "
    "bạn có thể thử hít thở chậm vài nhịp hoặc nghỉ ngơi một chút nhé."
)


def is_safe_fallback_reply(text: Optional[str]) -> bool:
    return (text or "").strip() == _SAFE_FALLBACK_REPLY


def _crisis_reply_text(user_message: str) -> str | None:
    has_signal, contacts = CrisisService.detect_crisis_signal(user_message)
    if not has_signal:
        return None
    phone = contacts.get("phone") or settings.EMERGENCY_AMBULANCE_PHONE
    emergency = contacts.get("emergency_phone") or settings.EMERGENCY_AMBULANCE_PHONE
    if phone == emergency:
        return f"{contacts['message']} Đường dây hỗ trợ khẩn cấp: {phone}."
    return (
        f"{contacts['message']} "
        f"Đường dây hỗ trợ: {phone} (Cấp cứu: {emergency})."
    )


class AIProvider(ABC):
    @abstractmethod
    def generate(
        self,
        system_prompt: str,
        context: str,
        user_message: str,
        *,
        history: Optional[Sequence[Dict[str, str]]] = None,
        skip_crisis_check: bool = False,
    ) -> str:
        """Sinh phản hồi văn bản từ system_prompt, ngữ cảnh, lịch sử multi-turn (tùy chọn) và tin nhắn mới."""


class MockProvider(AIProvider):
    """Provider mặc định deterministic, không gọi mạng."""

    def generate(
        self,
        system_prompt: str,
        context: str,
        user_message: str,
        *,
        history: Optional[Sequence[Dict[str, str]]] = None,
        skip_crisis_check: bool = False,
    ) -> str:
        if not skip_crisis_check:
            crisis_text = _crisis_reply_text(user_message)
            if crisis_text is not None:
                return crisis_text
        return (
            "Cảm ơn bạn đã chia sẻ. Mình đang lắng nghe và đồng hành cùng bạn — "
            "bạn có thể thử hít thở chậm vài nhịp hoặc kể thêm điều khiến bạn bận tâm lúc này nhé."
        )


class GeminiKeyPool:
    """Quản lý xoay vòng danh sách khóa Gemini (thread-safe, cooldown khi gặp 429, không log giá trị khóa)."""

    def __init__(self, api_keys: Sequence[str], cooldown_seconds: int = 60) -> None:
        self._keys: List[str] = [k.strip() for k in api_keys if k and k.strip()]
        self._cooldown_seconds = max(1, int(cooldown_seconds))
        self._cooldown_until: Dict[int, float] = {}
        self._cursor: int = 0
        self._lock = threading.Lock()

    @property
    def size(self) -> int:
        return len(self._keys)

    def available_candidates(self) -> List[Tuple[int, str]]:
        """Trả danh sách (index, key) đang sẵn sàng theo thứ tự xoay vòng từ vị trí hiện tại."""
        now = time.monotonic()
        with self._lock:
            n = len(self._keys)
            if n == 0:
                return []
            start = self._cursor % n
            candidates: List[Tuple[int, str]] = []
            for offset in range(n):
                idx = (start + offset) % n
                if self._cooldown_until.get(idx, 0.0) <= now:
                    candidates.append((idx, self._keys[idx]))
            return candidates

    def mark_success(self, idx: int) -> None:
        with self._lock:
            self._cursor = idx

    def mark_rate_limited(self, idx: int, cooldown_seconds: Optional[int] = None) -> None:
        now = time.monotonic()
        cd = max(1, int(cooldown_seconds)) if cooldown_seconds is not None else self._cooldown_seconds
        with self._lock:
            self._cooldown_until[idx] = now + cd
            if self._keys:
                self._cursor = (idx + 1) % len(self._keys)


_SHARED_POOLS_LOCK = threading.Lock()
_SHARED_KEY_POOLS: Dict[Tuple[Tuple[str, ...], int], GeminiKeyPool] = {}


def get_shared_gemini_key_pool(
    api_keys: Sequence[str],
    cooldown_seconds: int = 60,
) -> GeminiKeyPool:
    """Trả về GeminiKeyPool dùng chung theo tập khóa + thời gian cooldown (thread-safe)."""
    cleaned = tuple(k.strip() for k in api_keys if k and k.strip())
    cd = max(1, int(cooldown_seconds))
    sig = (cleaned, cd)
    with _SHARED_POOLS_LOCK:
        pool = _SHARED_KEY_POOLS.get(sig)
        if pool is None:
            pool = GeminiKeyPool(cleaned, cooldown_seconds=cd)
            _SHARED_KEY_POOLS[sig] = pool
        return pool


def reset_shared_gemini_key_pools() -> None:
    """Xóa cache key pool dùng chung (dùng trong test)."""
    with _SHARED_POOLS_LOCK:
        _SHARED_KEY_POOLS.clear()


def build_gemini_request_body(
    *,
    system_prompt: str,
    context: str,
    user_message: str,
    history: Optional[Sequence[Dict[str, str]]] = None,
    max_output_tokens: Optional[int] = None,
    model: Optional[str] = None,
) -> Dict[str, object]:
    """Tạo payload JSON chuẩn Gemini REST (hỗ trợ cả multi-turn `contents` và legacy single-turn)."""
    max_tokens = (
        int(max_output_tokens)
        if max_output_tokens is not None
        else int(settings.GEMINI_MAX_OUTPUT_TOKENS)
    )
    gen_config: Dict[str, object] = {"maxOutputTokens": max_tokens}
    model_lower = (model or "").strip().lower()
    if "2.5-flash" in model_lower and "lite" not in model_lower:
        gen_config["thinkingConfig"] = {"thinkingBudget": 0}

    if history is not None:
        # Đưa ngữ cảnh nền (daily_mood, memories, RAG knowledge, summaries) vào systemInstruction
        sys_parts: List[Dict[str, str]] = [{"text": system_prompt}]
        if context and context.strip():
            sys_parts.append(
                {
                    "text": (
                        "[Ngữ cảnh cá nhân & Kiến thức tham khảo]\n"
                        f"{context.strip()}"
                    )
                }
            )

        # Xây mảng contents luân phiên role user / model theo đúng đặc tả Gemini API
        contents: List[Dict[str, object]] = []
        for turn in history:
            raw_role = (turn.get("role") or turn.get("sender_type") or "").strip().lower()
            role = "user" if raw_role == "user" else "model"
            text = str(turn.get("text") if "text" in turn else turn.get("content", "")).strip()
            if not text:
                continue
            if not contents and role == "model":
                # Gemini yêu cầu lượt đầu tiên trong contents phải có role="user"
                continue
            if contents and contents[-1]["role"] == role:
                prev_parts = contents[-1]["parts"]
                if isinstance(prev_parts, list) and prev_parts:
                    prev_parts[0]["text"] = f"{prev_parts[0]['text']}\n{text}"
            else:
                contents.append({"role": role, "parts": [{"text": text}]})

        new_msg = (user_message or "").strip()
        if contents and contents[-1]["role"] == "user":
            prev_parts = contents[-1]["parts"]
            if isinstance(prev_parts, list) and prev_parts:
                prev_parts[0]["text"] = f"{prev_parts[0]['text']}\n{new_msg}".strip()
        else:
            contents.append({"role": "user", "parts": [{"text": new_msg}]})

        return {
            "systemInstruction": {"parts": sys_parts},
            "contents": contents,
            "generationConfig": gen_config,
        }

    # Chế độ single-turn tương thích ngược cho các caller không truyền history
    combined_user_text = f"{context}\n\n[Tin nhắn mới]\n{user_message}" if context else user_message
    return {
        "systemInstruction": {"parts": [{"text": system_prompt}]},
        "contents": [{"role": "user", "parts": [{"text": combined_user_text}]}],
        "generationConfig": gen_config,
    }


class GeminiProvider(AIProvider):
    """Provider gọi Gemini REST qua httpx (timeout 20s, xoay vòng khóa khi gặp 429, không log key/nội dung)."""

    def __init__(
        self,
        api_key: Optional[str] = None,
        *,
        api_keys: Optional[Sequence[str]] = None,
        model: str,
        base_url: str,
        read_timeout: float = 20.0,
        cooldown_seconds: int = 60,
        key_pool: Optional[GeminiKeyPool] = None,
    ) -> None:
        keys: List[str] = []
        if api_keys:
            keys.extend([k for k in api_keys if k and k.strip()])
        if api_key and api_key.strip() and api_key.strip() not in keys:
            keys.append(api_key.strip())
        self._pool = key_pool if key_pool is not None else GeminiKeyPool(keys, cooldown_seconds=cooldown_seconds)
        self._model = model
        self._base_url = base_url.rstrip("/")
        self._read_timeout = read_timeout

    def generate(
        self,
        system_prompt: str,
        context: str,
        user_message: str,
        *,
        history: Optional[Sequence[Dict[str, str]]] = None,
        skip_crisis_check: bool = False,
    ) -> str:
        if not skip_crisis_check:
            crisis_text = _crisis_reply_text(user_message)
            if crisis_text is not None:
                return crisis_text

        candidates = self._pool.available_candidates()
        if not candidates:
            logger.warning(
                "All %d Gemini API keys are in rate-limit cooldown; returning safe fallback.",
                self._pool.size,
            )
            return _SAFE_FALLBACK_REPLY

        # Model fallback chain for transient 503/500/404/timeout overload across Flash generations
        models_to_try: List[str] = [self._model]
        for fallback_model in ("gemini-3.5-flash-lite", "gemini-3-flash-preview", "gemini-2.5-flash"):
            if fallback_model not in models_to_try:
                models_to_try.append(fallback_model)

        timeout = httpx.Timeout(
            connect=settings.GEMINI_CONNECT_TIMEOUT,
            read=self._read_timeout,
            write=10.0,
            pool=5.0,
        )

        with httpx.Client(timeout=timeout) as http_client:
            for model_idx, active_model in enumerate(models_to_try):
                url = f"{self._base_url}/models/{active_model}:generateContent"
                body = build_gemini_request_body(
                    system_prompt=system_prompt,
                    context=context,
                    user_message=user_message,
                    history=history,
                    max_output_tokens=settings.GEMINI_MAX_OUTPUT_TOKENS,
                    model=active_model,
                )
                for idx, key in candidates:
                    try:
                        resp = http_client.post(
                            url,
                            headers={
                                "Content-Type": "application/json",
                                "x-goog-api-key": key,
                            },
                            json=body,
                        )
                    except Exception as exc:
                        logger.warning(
                            "GeminiProvider request failed on model=%s key_index=%d exc_type=%s; retrying next candidate.",
                            active_model,
                            idx + 1,
                            type(exc).__name__,
                        )
                        continue

                    if resp.status_code in (401, 403):
                        # Auth/free-tier disabled error: put key on long cooldown (30m)
                        self._pool.mark_rate_limited(
                            idx,
                            cooldown_seconds=max(self._pool._cooldown_seconds, 1800),
                        )
                        logger.warning(
                            "GeminiProvider model=%s key_index=%d hit auth status=%d; disabling key for 30m and rotating.",
                            active_model,
                            idx + 1,
                            resp.status_code,
                        )
                        continue

                    if resp.status_code == 429:
                        self._pool.mark_rate_limited(idx)
                        logger.warning(
                            "GeminiProvider model=%s key_index=%d hit status=429; rotating to next key.",
                            active_model,
                            idx + 1,
                        )
                        continue

                    if resp.status_code == 404:
                        logger.warning(
                            "GeminiProvider model=%s unavailable (404) on key_index=%d; trying next key/fallback model.",
                            active_model,
                            idx + 1,
                        )
                        continue

                    if resp.status_code in (500, 502, 503, 504):
                        logger.warning(
                            "GeminiProvider transient status=%d on model=%s key_index=%d; trying next key/fallback model.",
                            resp.status_code,
                            active_model,
                            idx + 1,
                        )
                        time.sleep(0.15)
                        continue

                    if resp.status_code != 200:
                        logger.warning(
                            "GeminiProvider non-200 status=%s on model=%s key_index=%d; returning safe fallback.",
                            resp.status_code,
                            active_model,
                            idx + 1,
                        )
                        return _SAFE_FALLBACK_REPLY

                    self._pool.mark_success(idx)
                    logger.info("provider=gemini model=%s key_index=%d status=200", active_model, idx + 1)
                    data = resp.json()
                    candidates_out = data.get("candidates") or []
                    if candidates_out:
                        parts = (candidates_out[0].get("content") or {}).get("parts") or []
                        text = "".join(str(p.get("text", "")) for p in parts).strip()
                        if text:
                            return text
                    return _SAFE_FALLBACK_REPLY
                if model_idx < len(models_to_try) - 1:
                    candidates = self._pool.available_candidates() or candidates

        logger.warning(
            "All %d Gemini API keys/models failed or rate-limited; returning safe fallback.",
            self._pool.size,
        )
        return _SAFE_FALLBACK_REPLY


_CACHED_PROVIDER_SIGNATURE: Optional[Tuple[Tuple[str, ...], str, str, float, int]] = None
_CACHED_GEMINI_PROVIDER: Optional[GeminiProvider] = None


def get_ai_provider() -> AIProvider:
    """Chọn GeminiProvider chỉ khi đủ cả 3 điều kiện; thiếu bất kỳ điều kiện nào thì fallback MockProvider."""
    global _CACHED_PROVIDER_SIGNATURE, _CACHED_GEMINI_PROVIDER

    provider_is_gemini = (settings.AI_PROVIDER or "").strip().lower() == "gemini"
    enabled = bool(settings.GEMINI_ENABLED)
    d04_approved = bool(settings.GEMINI_D04_APPROVED)
    keys = settings.get_gemini_api_keys()
    has_key = len(keys) > 0

    if provider_is_gemini and enabled and d04_approved and has_key:
        sig = (
            tuple(keys),
            settings.GEMINI_MODEL,
            settings.GEMINI_API_BASE_URL,
            float(settings.GEMINI_READ_TIMEOUT),
            int(settings.GEMINI_KEY_COOLDOWN_SECONDS),
        )
        if _CACHED_GEMINI_PROVIDER is None or _CACHED_PROVIDER_SIGNATURE != sig:
            shared_pool = get_shared_gemini_key_pool(keys, settings.GEMINI_KEY_COOLDOWN_SECONDS)
            _CACHED_GEMINI_PROVIDER = GeminiProvider(
                api_keys=keys,
                model=settings.GEMINI_MODEL,
                base_url=settings.GEMINI_API_BASE_URL,
                read_timeout=settings.GEMINI_READ_TIMEOUT,
                cooldown_seconds=settings.GEMINI_KEY_COOLDOWN_SECONDS,
                key_pool=shared_pool,
            )
            _CACHED_PROVIDER_SIGNATURE = sig
        return _CACHED_GEMINI_PROVIDER

    if provider_is_gemini or enabled:
        logger.warning(
            "GeminiProvider not selected (provider_is_gemini=%s, enabled=%s, d04_approved=%s, key_count=%d); using MockProvider.",
            provider_is_gemini,
            enabled,
            d04_approved,
            len(keys),
        )
    return MockProvider()


def extract_json_object(raw_text: Optional[str]) -> Optional[Dict[str, Any]]:
    """Trích xuất 1 JSON object hợp lệ từ phản hồi LLM (hỗ trợ cả markdown ```json fence)."""
    cleaned = (raw_text or "").strip()
    if not cleaned:
        return None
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
        try:
            parsed = json.loads(cleaned[start : end + 1])
            if isinstance(parsed, dict):
                return parsed
        except Exception:
            pass
    return None

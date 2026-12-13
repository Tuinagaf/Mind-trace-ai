"""Privacy Gateway 8 bước cho mọi lời gọi AI (Phase 2)."""

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
import logging
from typing import Any, Dict, List, Optional, Sequence

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.encryption import decrypt_field
from app.core.redaction import redact, scan
from app.models.models import IdentityVault, UserConsent
from app.repositories.ai_audit_repository import AIAuditRepository
from app.services.ai_providers import AIProvider, GeminiProviderError, create_ai_provider
from app.services.crisis_detector import CrisisDetector

logger = logging.getLogger(__name__)

NO_CONSENT_FIXED_REPLY_VI = (
    "Hiện bạn chưa bật quyền chia sẻ dữ liệu với trợ lý AI (ai_sharing). "
    "Bạn vẫn có thể sử dụng nhật ký, điểm danh cảm xúc hoặc bật lại quyền này trong phần Cài đặt bất cứ lúc nào."
)
CRISIS_FIXED_REPLY_VI = (
    "Mình nhận thấy bạn đang trải qua giai đoạn rất khó khăn và có thể đang không an toàn. "
    "Xin hãy liên hệ ngay với đường dây nóng hỗ trợ khẩn cấp hoặc người thân đáng tin cậy bên dưới."
)
RESIDUAL_PII_SAFE_REPLY_VI = (
    "Để bảo vệ quyền riêng tư của bạn, tin nhắn chứa thông tin định danh cá nhân chưa thể xử lý an toàn. "
    "Bạn vui lòng bỏ thông tin liên hệ/định danh và chia sẻ lại cảm xúc của mình nhé."
)
PROVIDER_ERROR_SAFE_REPLY_VI = (
    "Hiện hệ thống trợ lý AI đang tạm bận. Bạn vui lòng thử lại sau ít phút nhé."
)
PROVIDER_QUOTA_SAFE_REPLY_VI = (
    "Hệ thống trợ lý AI hiện đang tạm hết hạn mức xử lý. Bạn vui lòng thử lại sau nhé."
)


@dataclass(frozen=True)
class GatewayChatResult:
    reply: str
    status: str
    http_status: int = 200
    is_crisis_signal: bool = False
    emergency_contacts: Optional[Dict[str, str]] = None
    provider_name: str = "none"


def _get_known_names(db: Session, user_id: str) -> List[str]:
    vault = db.query(IdentityVault).filter(IdentityVault.user_id == user_id).first()
    if not vault or not vault.full_name_encrypted:
        return []
    try:
        full_name = decrypt_field(vault.full_name_encrypted)
        return [full_name] if full_name and full_name.strip() else []
    except Exception:
        return []


def _has_ai_sharing_consent(db: Session, user_id: str) -> bool:
    consent = (
        db.query(UserConsent)
        .filter(
            UserConsent.user_id == user_id,
            UserConsent.consent_type == "ai_sharing",
        )
        .first()
    )
    return bool(consent and consent.accepted)


def _select_minimal_context(
    context_records: Optional[Sequence[Any]],
    *,
    max_records: int,
    window_days: int,
) -> List[str]:
    if not context_records:
        return []
    cutoff = datetime.now(timezone.utc) - timedelta(days=window_days)
    eligible: List[tuple[datetime, str]] = []
    for rec in context_records:
        created_at = getattr(rec, "created_at", None)
        content = getattr(rec, "content", None)
        if not isinstance(content, str) or not content.strip() or created_at is None:
            continue
        dt = created_at if created_at.tzinfo is not None else created_at.replace(tzinfo=timezone.utc)
        if dt >= cutoff:
            eligible.append((dt, content))
    eligible.sort(key=lambda item: item[0], reverse=True)
    return [content for _dt, content in eligible[:max_records]]


class PrivacyGateway:
    """Cổng kiểm soát quyền riêng tư 8 bước trước khi gọi AI provider."""

    @staticmethod
    def process_chat(
        *,
        db: Session,
        user_id: str,
        message: str,
        context_records: Optional[Sequence[Any]] = None,
        request_id: Optional[str] = None,
        provider: Optional[AIProvider] = None,
    ) -> GatewayChatResult:
        # (1) Kiểm khủng hoảng cục bộ TRƯỚC cổng consent (100% nội bộ, không chia sẻ dữ liệu ra ngoài)
        crisis = CrisisDetector.detect(message)
        if crisis.is_crisis:
            AIAuditRepository.record_audit(
                db,
                request_id=request_id,
                user_id=user_id,
                task_type="chat",
                provider="none",
                status="crisis_local",
            )
            return GatewayChatResult(
                reply=CRISIS_FIXED_REPLY_VI,
                status="crisis_local",
                http_status=200,
                is_crisis_signal=True,
                emergency_contacts=crisis.emergency_contacts,
            )

        # (2) Kiểm consent ai_sharing
        if not _has_ai_sharing_consent(db, user_id):
            AIAuditRepository.record_audit(
                db,
                request_id=request_id,
                user_id=user_id,
                task_type="chat",
                provider="none",
                status="blocked_no_consent",
            )
            return GatewayChatResult(
                reply=NO_CONSENT_FIXED_REPLY_VI,
                status="blocked_no_consent",
                http_status=200,
            )

        # (3) Chọn ngữ cảnh tối thiểu (mặc định 5 bản ghi trong 14 ngày)
        selected_context = _select_minimal_context(
            context_records,
            max_records=settings.AI_GATEWAY_MAX_CONTEXT_RECORDS,
            window_days=settings.AI_GATEWAY_CONTEXT_WINDOW_DAYS,
        )
        sent_fields = ["message"]

        # (4) Ẩn định danh (quét gốc trước để ghi nhận detected_types, không dùng để chặn)
        known_names = _get_known_names(db, user_id)
        original_detected: List[str] = list(scan(message, known_names=known_names))
        for ctx_item in selected_context:
            for item_type in scan(ctx_item, known_names=known_names):
                if item_type not in original_detected:
                    original_detected.append(item_type)

        redacted_message = redact(message, known_names=known_names)
        redacted_context = [redact(item, known_names=known_names) for item in selected_context]

        # (5) Kiểm lại bằng bộ quét
        findings = scan(redacted_message, known_names=known_names)
        for ctx_item in redacted_context:
            for item_type in scan(ctx_item, known_names=known_names):
                if item_type not in findings:
                    findings.append(item_type)

        if findings:
            AIAuditRepository.record_audit(
                db,
                request_id=request_id,
                user_id=user_id,
                task_type="chat",
                provider="none",
                status="blocked_residual_pii",
                detected_types=findings,
                sent_fields=sent_fields,
            )
            return GatewayChatResult(
                reply=RESIDUAL_PII_SAFE_REPLY_VI,
                status="blocked_residual_pii",
                http_status=200,
            )

        # (6) Gọi provider
        provider_name = provider.name if provider is not None else settings.AI_PROVIDER
        try:
            active_provider = provider or create_ai_provider(
                ai_provider=settings.AI_PROVIDER,
                gemini_enabled=settings.GEMINI_ENABLED,
            )
            provider_name = active_provider.name
            raw_reply = active_provider.generate(
                task_type="chat",
                prompt=redacted_message,
                context=redacted_context,
            )
        except Exception as exc:
            is_quota = isinstance(exc, GeminiProviderError) and exc.is_quota
            audit_status = "provider_quota" if is_quota else "provider_error"
            safe_err_reply = (
                PROVIDER_QUOTA_SAFE_REPLY_VI if is_quota else PROVIDER_ERROR_SAFE_REPLY_VI
            )
            logger.error(
                "ai_gateway_provider_error request_id=%s provider=%s status=%s exc_type=%s",
                request_id or "unknown",
                provider_name,
                audit_status,
                type(exc).__name__,
            )
            AIAuditRepository.record_audit(
                db,
                request_id=request_id,
                user_id=user_id,
                task_type="chat",
                provider=provider_name,
                status=audit_status,
                detected_types=original_detected or None,
                sent_fields=sent_fields,
            )
            return GatewayChatResult(
                reply=safe_err_reply,
                status=audit_status,
                http_status=200,
                provider_name=provider_name,
            )

        # (7) Hậu xử lý: loại định danh bị lặp lại
        safe_reply = redact(raw_reply, known_names=known_names)

        # (8) Ghi audit không chứa nội dung
        AIAuditRepository.record_audit(
            db,
            request_id=request_id,
            user_id=user_id,
            task_type="chat",
            provider=active_provider.name,
            status="ok",
            detected_types=original_detected or None,
            sent_fields=sent_fields,
        )
        return GatewayChatResult(
            reply=safe_reply,
            status="ok",
            http_status=200,
            provider_name=active_provider.name,
        )

    @staticmethod
    def process_emotion_analysis(
        *,
        db: Session,
        user_id: Optional[str],
        text: str,
        request_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        from app.services.ai_service import AIService

        crisis = CrisisDetector.detect(text)
        if crisis.is_crisis:
            AIAuditRepository.record_audit(
                db,
                request_id=request_id,
                user_id=user_id,
                task_type="analyze_emotion",
                provider="none",
                status="crisis_local",
            )
            return {
                "sentiment": "negative",
                "emotions": [],
                "topics": [],
                "stress_signals": ["crisis_signal"],
                "summary": CRISIS_FIXED_REPLY_VI,
                "supportive_response": CRISIS_FIXED_REPLY_VI,
                "is_crisis_signal": True,
                "emergency_contacts": crisis.emergency_contacts,
                "disclaimer": "Đây là phản hồi an toàn khẩn cấp, không phải chẩn đoán y khoa.",
                "is_mock": True,
            }

        if not user_id or not _has_ai_sharing_consent(db, user_id):
            AIAuditRepository.record_audit(
                db,
                request_id=request_id,
                user_id=user_id,
                task_type="analyze_emotion",
                provider="none",
                status="blocked_no_consent",
            )
            return {
                "sentiment": "neutral",
                "emotions": [],
                "topics": [],
                "stress_signals": [],
                "summary": NO_CONSENT_FIXED_REPLY_VI,
                "supportive_response": NO_CONSENT_FIXED_REPLY_VI,
                "disclaimer": "Đây là phản hồi an toàn mặc định, không phải chẩn đoán y khoa.",
                "is_mock": True,
            }

        known_names = _get_known_names(db, user_id)
        redacted_text = redact(text, known_names=known_names)
        findings = scan(redacted_text, known_names=known_names)
        if findings:
            AIAuditRepository.record_audit(
                db,
                request_id=request_id,
                user_id=user_id,
                task_type="analyze_emotion",
                provider="none",
                status="blocked_residual_pii",
                detected_types=findings,
                sent_fields=["text"],
            )
            return {
                "sentiment": "neutral",
                "emotions": [],
                "topics": [],
                "stress_signals": [],
                "summary": RESIDUAL_PII_SAFE_REPLY_VI,
                "supportive_response": RESIDUAL_PII_SAFE_REPLY_VI,
                "disclaimer": "Đây là phản hồi an toàn mặc định, không phải chẩn đoán y khoa.",
                "is_mock": True,
            }

        result = AIService.analyze_emotion(redacted_text)
        result["summary"] = redact(result.get("summary", ""), known_names=known_names)
        result["supportive_response"] = redact(
            result.get("supportive_response", ""), known_names=known_names
        )
        AIAuditRepository.record_audit(
            db,
            request_id=request_id,
            user_id=user_id,
            task_type="analyze_emotion",
            provider=settings.AI_PROVIDER,
            status="ok",
            sent_fields=["text"],
        )
        return result

"""PR 1 Escrow, PaymentGatewayAdapter, 2-Way Check-In, No-Show Settlement, Overdue Guard,
Booking Disputes, Dynamic Billing Policy & Ops Admin Governance Service.

Design guarantees:
- All timestamps stored and compared in UTC.
- Every money movement creates an immutable `EscrowTransaction` guarded by a unique `idempotency_key`.
- All Ops Admin overrides require a non-empty `reason` (>= 10 chars) and write an `AdminAuditLog`.
- Compatible with both SQLite (CI unit tests) and PostgreSQL 16 (Docker & production).
"""

from __future__ import annotations

import json
import uuid
from abc import ABC, abstractmethod
from datetime import datetime, timedelta, timezone
from typing import Any, Dict, List, Optional, Sequence

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.exceptions import AppException, ErrorCode
from app.models.admin_role import AdminAuditLog, UserRole
from app.models.professional import (
    Appointment,
    BookingDispute,
    EscrowTransaction,
    ExpertSlot,
    OvertimeInvoice,
    PlatformBillingPolicy,
    Professional,
)
from app.models.user import User
from app.services.notification_service import create_notification_from_template

VALID_SESSION_TYPES = frozenset({"CHAT_FREE", "CALL_PAID", "OFFLINE_PAID"})
VALID_PAYMENT_METHODS = frozenset({"DEMO_WALLET", "VIETQR_DEMO", "CARD_DEMO", "BANK_QR_ADMIN", "SEPAY_BANK_QR"})
VALID_DISPUTE_TYPES = frozenset({"CHECKIN_NO_SHOW", "ESCROW_SETTLEMENT", "OVERTIME_DISPUTE", "SESSION_QUALITY"})
VALID_DISPUTE_ACTIONS = frozenset(
    {
        "FORCE_RELEASE_TO_EXPERT",
        "FORCE_REFUND_TO_USER",
        "PARTIAL_SPLIT",
        "WAIVE_OVERTIME",
        "ADJUST_OVERTIME",
        "REJECT_DISPUTE",
    }
)


from app.models.base import to_utc as _to_utc, utc_iso as _utc_iso


def _utc_now(now: Optional[datetime] = None) -> datetime:
    return _to_utc(now) if now is not None else datetime.now(timezone.utc)


# ---------------------------------------------------------------------------
# Payment Gateway Adapter (Swap in VNPay / MoMo / Stripe in future phase)
# ---------------------------------------------------------------------------
class PaymentGatewayAdapter(ABC):
    @abstractmethod
    def charge(
        self,
        *,
        amount_vnd: int,
        payment_method: str,
        reference_id: str,
        idempotency_key: str,
    ) -> Dict[str, Any]:
        raise NotImplementedError

    @abstractmethod
    def refund(
        self,
        *,
        amount_vnd: int,
        reference_id: str,
        idempotency_key: str,
    ) -> Dict[str, Any]:
        raise NotImplementedError


class DemoEscrowGatewayAdapter(PaymentGatewayAdapter):
    """Deterministic demo checkout adapter mirroring full production escrow lifecycle."""

    def charge(
        self,
        *,
        amount_vnd: int,
        payment_method: str,
        reference_id: str,
        idempotency_key: str,
    ) -> Dict[str, Any]:
        return {
            "provider": "demo_escrow",
            "payment_method": payment_method,
            "gateway_ref": f"DEMO-CHG-{uuid.uuid5(uuid.NAMESPACE_URL, idempotency_key).hex[:12].upper()}",
            "reference_id": reference_id,
            "amount_vnd": int(amount_vnd),
            "status": "SUCCEEDED",
        }

    def refund(
        self,
        *,
        amount_vnd: int,
        reference_id: str,
        idempotency_key: str,
    ) -> Dict[str, Any]:
        return {
            "provider": "demo_escrow",
            "gateway_ref": f"DEMO-RFD-{uuid.uuid5(uuid.NAMESPACE_URL, idempotency_key).hex[:12].upper()}",
            "reference_id": reference_id,
            "amount_vnd": int(amount_vnd),
            "status": "REFUNDED",
        }


_DEFAULT_GATEWAY: PaymentGatewayAdapter = DemoEscrowGatewayAdapter()


# ---------------------------------------------------------------------------
# Serializers
# ---------------------------------------------------------------------------
def build_payment_reference_code(entity_id: str, prefix: str = "MT") -> str:
    compact = (entity_id or "").replace("-", "").upper()[:8]
    return f"{prefix}{compact}"


def build_vietqr_url(
    *,
    bank_bin: str,
    account_number: str,
    amount_vnd: int,
    add_info: str,
    account_name: str,
) -> str:
    from urllib.parse import quote

    clean_bin = (bank_bin or "970422").strip()
    clean_acct = (account_number or "0909888666888").strip()
    qs = f"amount={max(0, int(amount_vnd))}&addInfo={quote(add_info or '')}&accountName={quote(account_name or '')}"
    return f"https://img.vietqr.io/image/{clean_bin}-{clean_acct}-compact2.png?{qs}"


def build_escrow_bank_payload(
    policy: PlatformBillingPolicy,
    *,
    amount_vnd: int = 0,
    transfer_content: str = "",
) -> Dict[str, Any]:
    bank_name = (policy.escrow_bank_name or "").strip() or "MB Bank (Ngân hàng TMCP Quân Đội)"
    bank_bin = (policy.escrow_bank_bin or "").strip() or "970422"
    account_number = (policy.escrow_bank_account_number or "").strip() or "0909888666888"
    account_holder = (policy.escrow_bank_account_holder or "").strip() or "MIND TRACE AI ESCROW"
    custom_qr = (policy.escrow_qr_url or "").strip() or None
    fallback_qr = build_vietqr_url(
        bank_bin=bank_bin,
        account_number=account_number,
        amount_vnd=amount_vnd,
        add_info=transfer_content,
        account_name=account_holder,
    )
    return {
        "bank_name": bank_name,
        "bank_bin": bank_bin,
        "account_number": account_number,
        "account_holder": account_holder,
        "qr_url": custom_qr or fallback_qr,
        "custom_qr_url": custom_qr,
        "vietqr_fallback_url": fallback_qr,
        "transfer_content": transfer_content,
        "amount_vnd": int(amount_vnd or 0),
        "sepay_enabled": bool(getattr(policy, "sepay_enabled", False)),
    }


def serialize_policy(policy: PlatformBillingPolicy) -> Dict[str, Any]:
    return {
        "id": policy.id,
        "checkin_open_before_minutes": int(policy.checkin_open_before_minutes),
        "checkin_grace_after_minutes": int(policy.checkin_grace_after_minutes),
        "free_cancel_hours_before": int(policy.free_cancel_hours_before),
        "payment_hold_minutes": int(policy.payment_hold_minutes),
        "user_no_show_expert_share_pct": int(policy.user_no_show_expert_share_pct),
        "platform_fee_pct": int(policy.platform_fee_pct),
        "overtime_grace_minutes": int(policy.overtime_grace_minutes),
        "overtime_block_minutes": int(policy.overtime_block_minutes),
        "chat_auto_pause_hours": int(policy.chat_auto_pause_hours),
        "max_overtime_alert_minutes": int(policy.max_overtime_alert_minutes),
        "escrow_bank_name": policy.escrow_bank_name,
        "escrow_bank_bin": policy.escrow_bank_bin,
        "escrow_bank_account_number": policy.escrow_bank_account_number,
        "escrow_bank_account_holder": policy.escrow_bank_account_holder,
        "escrow_qr_url": policy.escrow_qr_url,
        "sepay_enabled": bool(getattr(policy, "sepay_enabled", False)),
        "updated_by_admin_id": policy.updated_by_admin_id,
        "updated_at": _utc_iso(policy.updated_at),
    }


def serialize_escrow_tx(tx: EscrowTransaction) -> Dict[str, Any]:
    return {
        "id": tx.id,
        "appointment_id": tx.appointment_id,
        "user_id": tx.user_id,
        "professional_id": tx.professional_id,
        "tx_type": tx.tx_type,
        "amount_vnd": int(tx.amount_vnd or 0),
        "payment_method": tx.payment_method,
        "idempotency_key": tx.idempotency_key,
        "note": tx.note,
        "created_at": _utc_iso(tx.created_at),
    }


def serialize_overtime_invoice(inv: OvertimeInvoice) -> Dict[str, Any]:
    return {
        "id": inv.id,
        "appointment_id": inv.appointment_id,
        "user_id": inv.user_id,
        "professional_id": inv.professional_id,
        "overtime_seconds": int(inv.overtime_seconds or 0),
        "billable_minutes": int(inv.billable_minutes or 0),
        "suggested_amount_vnd": int(inv.suggested_amount_vnd or 0),
        "final_amount_vnd": int(inv.final_amount_vnd or 0),
        "status": inv.status,
        "booking_unlock_override": bool(inv.booking_unlock_override),
        "due_at": _utc_iso(inv.due_at),
        "paid_at": _utc_iso(inv.paid_at),
        "admin_note": inv.admin_note,
        "created_at": _utc_iso(inv.created_at),
        "updated_at": _utc_iso(inv.updated_at),
    }


def serialize_dispute(d: BookingDispute) -> Dict[str, Any]:
    evidence: List[str] = []
    if d.evidence_urls_json:
        try:
            parsed = json.loads(d.evidence_urls_json)
            if isinstance(parsed, list):
                evidence = [str(x) for x in parsed if str(x).strip()]
        except Exception:
            evidence = []
    return {
        "id": d.id,
        "appointment_id": d.appointment_id,
        "overtime_invoice_id": d.overtime_invoice_id,
        "opened_by_user_id": d.opened_by_user_id,
        "opened_by_role": d.opened_by_role,
        "dispute_type": d.dispute_type,
        "reason": d.reason,
        "evidence_urls": evidence,
        "status": d.status,
        "resolution_action": d.resolution_action,
        "refund_amount_vnd": int(d.refund_amount_vnd or 0),
        "release_amount_vnd": int(d.release_amount_vnd or 0),
        "resolved_by_admin_id": d.resolved_by_admin_id,
        "admin_note": d.admin_note,
        "resolved_at": _utc_iso(d.resolved_at),
        "created_at": _utc_iso(d.created_at),
    }


def _release_slots_for_appointment(db: Session, apt: Appointment) -> None:
    slots = db.query(ExpertSlot).filter(ExpertSlot.appointment_id == apt.id).all()
    seen = set()
    for s in slots:
        s.status = "open"
        s.appointment_id = None
        seen.add(s.id)
    if apt.slot_id and apt.slot_id not in seen:
        primary = db.query(ExpertSlot).filter(ExpertSlot.id == apt.slot_id).first()
        if primary is not None:
            primary.status = "open"
            primary.appointment_id = None


def _notify_ops_admins(db: Session, template_key: str) -> None:
    admin_ids = {
        r[0]
        for r in db.query(UserRole.user_id)
        .filter(UserRole.role == "ops_admin", UserRole.revoked_at.is_(None))
        .all()
    }
    legacy_admins = {
        r[0] for r in db.query(User.id).filter(User.role == "admin").all()
    }
    for uid in admin_ids | legacy_admins:
        create_notification_from_template(db, user_id=uid, template_key=template_key)


class EscrowService:
    # ------------------------------------------------------------------
    # Dynamic Policy
    # ------------------------------------------------------------------
    @staticmethod
    def get_or_create_policy(db: Session) -> PlatformBillingPolicy:
        policy = (
            db.query(PlatformBillingPolicy)
            .filter(PlatformBillingPolicy.id == "default")
            .first()
        )
        if policy is None:
            policy = PlatformBillingPolicy(
                id="default",
                checkin_open_before_minutes=15,
                checkin_grace_after_minutes=15,
                free_cancel_hours_before=4,
                payment_hold_minutes=10,
                user_no_show_expert_share_pct=100,
                platform_fee_pct=0,
                overtime_grace_minutes=3,
                overtime_block_minutes=5,
                chat_auto_pause_hours=8,
                max_overtime_alert_minutes=60,
                updated_at=_utc_now(),
            )
            db.add(policy)
            db.commit()
            db.refresh(policy)
        return policy

    @staticmethod
    def update_policy(
        db: Session,
        admin_user: User,
        *,
        updates: Dict[str, Any],
        reason: str,
    ) -> Dict[str, Any]:
        clean_reason = (reason or "").strip()
        if len(clean_reason) < 10:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Vui lòng nhập lý do thay đổi chính sách tối thiểu 10 ký tự để ghi Audit Log.",
            )
        policy = EscrowService.get_or_create_policy(db)
        before = serialize_policy(policy)

        bounds = {
            "checkin_open_before_minutes": (5, 60),
            "checkin_grace_after_minutes": (5, 60),
            "free_cancel_hours_before": (1, 48),
            "payment_hold_minutes": (5, 60),
            "user_no_show_expert_share_pct": (0, 100),
            "platform_fee_pct": (0, 30),
            "overtime_grace_minutes": (0, 15),
            "overtime_block_minutes": (1, 30),
            "chat_auto_pause_hours": (1, 24),
            "max_overtime_alert_minutes": (15, 240),
        }
        for key, (lo, hi) in bounds.items():
            if key in updates and updates[key] is not None:
                val = int(updates[key])
                if val < lo or val > hi:
                    raise AppException(
                        status_code=422,
                        code=ErrorCode.VALIDATION_ERROR,
                        message=f"Tham số {key} phải nằm trong khoảng [{lo}, {hi}].",
                    )
                setattr(policy, key, val)

        str_fields = {
            "escrow_bank_name": 120,
            "escrow_bank_bin": 32,
            "escrow_bank_account_number": 64,
            "escrow_bank_account_holder": 120,
            "escrow_qr_url": 500,
        }
        for key, max_len in str_fields.items():
            if key in updates:
                raw_val = updates[key]
                clean_val = (str(raw_val).strip()[:max_len] or None) if raw_val is not None else None
                setattr(policy, key, clean_val)
        if "sepay_enabled" in updates and updates["sepay_enabled"] is not None:
            policy.sepay_enabled = bool(updates["sepay_enabled"])

        policy.updated_by_admin_id = admin_user.id
        policy.updated_at = _utc_now()
        after = serialize_policy(policy)

        db.add(
            AdminAuditLog(
                actor_user_id=admin_user.id,
                action="billing_policy_updated",
                target_user_id=None,
                role="ops_admin",
                detail={"reason": clean_reason, "before": before, "after": after},
            )
        )
        db.commit()
        db.refresh(policy)
        return serialize_policy(policy)

    # ------------------------------------------------------------------
    # Overdue Debt Guard & User Billing Status
    # ------------------------------------------------------------------
    @staticmethod
    def get_user_billing_status(db: Session, user_id: str) -> Dict[str, Any]:
        unpaid_rows = (
            db.query(OvertimeInvoice)
            .filter(
                OvertimeInvoice.user_id == user_id,
                OvertimeInvoice.status == "UNPAID_OVERTIME",
            )
            .order_by(OvertimeInvoice.created_at.desc())
            .all()
        )
        blocking_rows = [r for r in unpaid_rows if not bool(r.booking_unlock_override)]
        total_overdue = sum(int(r.final_amount_vnd or 0) for r in blocking_rows)

        recent_txs = (
            db.query(EscrowTransaction)
            .filter(EscrowTransaction.user_id == user_id)
            .order_by(EscrowTransaction.created_at.desc())
            .limit(30)
            .all()
        )
        pending_payments = (
            db.query(Appointment)
            .filter(
                Appointment.user_id == user_id,
                Appointment.payment_status == "PENDING_PAYMENT",
            )
            .order_by(Appointment.created_at.desc())
            .all()
        )

        policy = EscrowService.get_or_create_policy(db)
        return {
            "has_overdue_overtime": len(blocking_rows) > 0,
            "total_overdue_vnd": total_overdue,
            "unpaid_invoices": [
                {
                    **serialize_overtime_invoice(r),
                    "payment_reference_code": build_payment_reference_code(r.id, prefix="MTOT"),
                }
                for r in unpaid_rows
            ],
            "blocking_invoices": [
                {
                    **serialize_overtime_invoice(r),
                    "payment_reference_code": build_payment_reference_code(r.id, prefix="MTOT"),
                }
                for r in blocking_rows
            ],
            "pending_payment_count": len(pending_payments),
            "pending_payment_appointment_ids": [a.id for a in pending_payments],
            "recent_transactions": [serialize_escrow_tx(t) for t in recent_txs],
            "escrow_bank": build_escrow_bank_payload(
                policy,
                amount_vnd=total_overdue,
                transfer_content=(
                    build_payment_reference_code(blocking_rows[0].id, prefix="MTOT")
                    if blocking_rows
                    else "MINDTRACE"
                ),
            ),
        }

    @staticmethod
    def assert_user_has_no_overdue_debt(db: Session, user_id: str) -> None:
        blocking_rows = (
            db.query(OvertimeInvoice)
            .filter(
                OvertimeInvoice.user_id == user_id,
                OvertimeInvoice.status == "UNPAID_OVERTIME",
                OvertimeInvoice.booking_unlock_override.is_(False),
            )
            .order_by(OvertimeInvoice.created_at.desc())
            .all()
        )
        if blocking_rows:
            total_vnd = sum(int(r.final_amount_vnd or 0) for r in blocking_rows)
            raise AppException(
                status_code=402,
                code=ErrorCode.OVERDUE_OVERTIME,
                message=(
                    f"Tài khoản của bạn đang có khoản dư nợ quá giờ {total_vnd:,} VNĐ chưa thanh toán. "
                    "Vui lòng tất toán trước khi đặt lịch hẹn mới."
                ),
                details={
                    "total_overdue_vnd": total_vnd,
                    "unpaid_invoices": [serialize_overtime_invoice(r) for r in blocking_rows],
                },
            )

    # ------------------------------------------------------------------
    # Internal Idempotent Ledger Helpers
    # ------------------------------------------------------------------
    @staticmethod
    def _record_ledger_once(
        db: Session,
        *,
        idempotency_key: str,
        tx_type: str,
        amount_vnd: int,
        appointment_id: Optional[str],
        user_id: Optional[str],
        professional_id: Optional[str],
        payment_method: Optional[str] = "SYSTEM",
        note: Optional[str] = None,
    ) -> tuple[EscrowTransaction, bool]:
        """Return (tx, created_bool). Never duplicates a ledger row with the same idempotency_key."""
        existing = (
            db.query(EscrowTransaction)
            .filter(EscrowTransaction.idempotency_key == idempotency_key)
            .first()
        )
        if existing is not None:
            return existing, False
        tx = EscrowTransaction(
            appointment_id=appointment_id,
            user_id=user_id,
            professional_id=professional_id,
            tx_type=tx_type,
            amount_vnd=int(amount_vnd),
            payment_method=payment_method,
            idempotency_key=idempotency_key,
            note=note,
            created_at=_utc_now(),
        )
        db.add(tx)
        db.flush()
        return tx, True

    @staticmethod
    def _release_escrow_internal(
        db: Session,
        apt: Appointment,
        pro: Optional[Professional],
        *,
        amount_vnd: int,
        idempotency_key: str,
        note: str,
        now: datetime,
        notify_expert: bool = True,
    ) -> bool:
        tx, created = EscrowService._record_ledger_once(
            db,
            idempotency_key=idempotency_key,
            tx_type="ESCROW_RELEASE",
            amount_vnd=amount_vnd,
            appointment_id=apt.id,
            user_id=apt.user_id,
            professional_id=apt.professional_id,
            payment_method="SYSTEM",
            note=note,
        )
        if not created:
            return False
        if pro is not None:
            pro.wallet_held_vnd = max(0, int(pro.wallet_held_vnd or 0) - int(amount_vnd))
            pro.wallet_available_vnd = int(pro.wallet_available_vnd or 0) + int(amount_vnd)
            if notify_expert:
                create_notification_from_template(
                    db, user_id=pro.user_id, template_key="escrow_released_expert"
                )
        apt.payment_status = "RELEASED_TO_EXPERT"
        apt.escrow_settled_at = now
        return True

    @staticmethod
    def _refund_escrow_internal(
        db: Session,
        apt: Appointment,
        pro: Optional[Professional],
        *,
        amount_vnd: int,
        idempotency_key: str,
        note: str,
        now: datetime,
        gateway: PaymentGatewayAdapter = _DEFAULT_GATEWAY,
        notify_user: bool = True,
        update_payment_status: bool = True,
    ) -> bool:
        tx, created = EscrowService._record_ledger_once(
            db,
            idempotency_key=idempotency_key,
            tx_type="ESCROW_REFUND",
            amount_vnd=amount_vnd,
            appointment_id=apt.id,
            user_id=apt.user_id,
            professional_id=apt.professional_id,
            payment_method="SYSTEM",
            note=note,
        )
        if not created:
            return False
        gateway.refund(amount_vnd=amount_vnd, reference_id=apt.id, idempotency_key=idempotency_key)
        if pro is not None:
            pro.wallet_held_vnd = max(0, int(pro.wallet_held_vnd or 0) - int(amount_vnd))
        if update_payment_status:
            apt.payment_status = "REFUNDED_TO_USER"
            apt.escrow_settled_at = now
        if notify_user:
            create_notification_from_template(
                db, user_id=apt.user_id, template_key="escrow_refunded_user"
            )
        return True

    # ------------------------------------------------------------------
    # Checkout & Pay into Escrow (Idempotent)
    # ------------------------------------------------------------------
    @staticmethod
    def pay_appointment_escrow(
        db: Session,
        user: User,
        appointment_id: str,
        *,
        payment_method: str = "DEMO_WALLET",
        idempotency_key: Optional[str] = None,
        now: Optional[datetime] = None,
        gateway: PaymentGatewayAdapter = _DEFAULT_GATEWAY,
        trusted_webhook: bool = False,
    ) -> Dict[str, Any]:
        from app.core.config import settings

        current = _utc_now(now)
        method = (payment_method or "DEMO_WALLET").strip().upper()
        if method not in VALID_PAYMENT_METHODS:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Phương thức thanh toán không hợp lệ (DEMO_WALLET, VIETQR_DEMO, CARD_DEMO).",
            )
        if not trusted_webhook and (settings.ENV or "").lower() == "production":
            raise AppException(
                status_code=403,
                code=ErrorCode.AUTH_FORBIDDEN,
                message="Thanh toán mô phỏng trực tiếp không khả dụng trên production; vui lòng hoàn tất qua cổng thanh toán/webhook hợp lệ.",
            )

        apt = (
            db.query(Appointment)
            .filter(Appointment.id == appointment_id, Appointment.user_id == user.id)
            .first()
        )
        if not apt:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy lịch hẹn để thanh toán.",
            )

        if apt.session_type == "CHAT_FREE" or int(apt.price_vnd or 0) <= 0:
            return EscrowService.get_appointment_escrow_detail(db, user, appointment_id, now=current)

        # Idempotent replay: already paid/held/released
        if apt.payment_status in ("HELD_IN_ESCROW", "RELEASED_TO_EXPERT"):
            return EscrowService.get_appointment_escrow_detail(db, user, appointment_id, now=current)

        if apt.status in ("cancelled", "declined"):
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Lịch hẹn đã bị hủy hoặc từ chối, không thể thanh toán.",
            )

        # Expire check
        if apt.payment_expires_at and current > _to_utc(apt.payment_expires_at):
            apt.status = "cancelled"
            apt.payment_status = "NOT_REQUIRED"
            _release_slots_for_appointment(db, apt)
            db.commit()
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Đã quá thời gian giữ chỗ thanh toán. Khung giờ đã được mở lại, vui lòng đặt lại.",
            )

        pro = db.query(Professional).filter(Professional.id == apt.professional_id).first()
        hold_key = f"escrow_hold:{apt.id}"
        gw_res = gateway.charge(
            amount_vnd=int(apt.price_vnd),
            payment_method=method,
            reference_id=apt.id,
            idempotency_key=idempotency_key or hold_key,
        )
        _, created = EscrowService._record_ledger_once(
            db,
            idempotency_key=hold_key,
            tx_type="ESCROW_HOLD",
            amount_vnd=int(apt.price_vnd),
            appointment_id=apt.id,
            user_id=apt.user_id,
            professional_id=apt.professional_id,
            payment_method=method,
            note=f"Tạm giữ Escrow qua {method} ({gw_res['gateway_ref']})",
        )
        if created:
            if pro is not None:
                pro.wallet_held_vnd = int(pro.wallet_held_vnd or 0) + int(apt.price_vnd)
            apt.payment_status = "HELD_IN_ESCROW"
            if apt.format == "offline" and not (apt.location_text or "").strip() and pro is not None:
                default_loc = (getattr(pro, "workplace", None) or "").strip()
                if default_loc:
                    apt.location_text = default_loc[:255]
            if apt.status in ("requested", "pending"):
                apt.status = "accepted"
                apt.confirmed_at = current
            # Ensure persistent consultation thread is ACTIVE and points to this paid appointment
            from app.services.session_timer_service import SessionTimerService

            SessionTimerService.get_or_create_thread(
                db,
                user_id=apt.user_id,
                professional_id=apt.professional_id,
                appointment=apt,
                reopen_if_paused=True,
            )
            create_notification_from_template(db, user_id=apt.user_id, template_key="escrow_held")
            if pro is not None:
                create_notification_from_template(db, user_id=pro.user_id, template_key="appointment_accepted")
            db.commit()
            db.refresh(apt)

        return EscrowService.get_appointment_escrow_detail(db, user, appointment_id, now=current)

    # ------------------------------------------------------------------
    # 2-Way Check-In ("Tôi đã tham gia") -> Atomic Release to Expert
    # ------------------------------------------------------------------
    @staticmethod
    def check_in_appointment(
        db: Session,
        actor_user: User,
        appointment_id: str,
        *,
        now: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        current = _utc_now(now)
        apt = db.query(Appointment).filter(Appointment.id == appointment_id).first()
        if not apt:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy lịch hẹn.",
            )

        pro = db.query(Professional).filter(Professional.id == apt.professional_id).first()
        is_client = apt.user_id == actor_user.id
        is_expert = pro is not None and pro.user_id == actor_user.id and bool(pro.is_verified)
        if not (is_client or is_expert):
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy lịch hẹn.",
            )

        # Lazy settle if no-show window already elapsed
        EscrowService.settle_appointment_no_show_if_due(db, apt, now=current)
        db.refresh(apt)

        if apt.status in ("cancelled", "declined", "expert_no_show", "user_no_show", "expired_no_show"):
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message=f"Lịch hẹn đang ở trạng thái '{apt.status}', không thể xác nhận tham gia.",
            )

        if apt.session_type != "CHAT_FREE" and apt.payment_status == "PENDING_PAYMENT":
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message="Lịch hẹn có phí chưa được thanh toán tạm giữ Escrow.",
            )

        policy = EscrowService.get_or_create_policy(db)
        sched_utc = _to_utc(apt.scheduled_at)
        if sched_utc is not None:
            open_at = sched_utc - timedelta(minutes=int(policy.checkin_open_before_minutes))
            close_at = sched_utc + timedelta(minutes=int(policy.checkin_grace_after_minutes))
            if current < open_at:
                mins_left = max(1, int((open_at - current).total_seconds() // 60))
                raise AppException(
                    status_code=409,
                    code=ErrorCode.IDEMPOTENCY_CONFLICT,
                    message=(
                        f"Chưa đến cửa sổ xác nhận tham gia. "
                        f"Nút 'Tôi đã tham gia' sẽ mở trước giờ hẹn {policy.checkin_open_before_minutes} phút "
                        f"(còn khoảng {mins_left} phút)."
                    ),
                )
            if current > close_at:
                raise AppException(
                    status_code=409,
                    code=ErrorCode.IDEMPOTENCY_CONFLICT,
                    message="Đã hết cửa sổ xác nhận tham gia cho lịch hẹn này.",
                )

        changed = False
        if is_client:
            if apt.user_checked_in_at is None:
                apt.user_checked_in_at = current
                changed = True
            if getattr(apt, "user_joined_session_at", None) is None:
                apt.user_joined_session_at = current
                changed = True
        if is_expert:
            if apt.expert_checked_in_at is None:
                apt.expert_checked_in_at = current
                changed = True
            if getattr(apt, "expert_joined_session_at", None) is None:
                apt.expert_joined_session_at = current
                changed = True

        # Reconcile legacy check-in / join timestamps so /check-in and /session/start never deadlock
        if apt.user_checked_in_at is not None and getattr(apt, "user_joined_session_at", None) is None:
            apt.user_joined_session_at = apt.user_checked_in_at
            changed = True
        if apt.expert_checked_in_at is not None and getattr(apt, "expert_joined_session_at", None) is None:
            apt.expert_joined_session_at = apt.expert_checked_in_at
            changed = True

        both_in = bool(
            (apt.user_checked_in_at or getattr(apt, "user_joined_session_at", None))
            and (apt.expert_checked_in_at or getattr(apt, "expert_joined_session_at", None))
        )

        # Both sides checked in -> start session timer & release HELD_IN_ESCROW atomically & idempotently!
        if both_in:
            if getattr(apt, "session_started_at", None) is None:
                apt.session_started_at = current
                changed = True
            if apt.status in ("requested", "pending", "accepted", "confirmed"):
                apt.status = "in_progress"
                changed = True
            if apt.payment_status == "HELD_IN_ESCROW" and int(apt.price_vnd or 0) > 0:
                EscrowService._release_escrow_internal(
                    db,
                    apt,
                    pro,
                    amount_vnd=int(apt.price_vnd or 0),
                    idempotency_key=f"escrow_release:{apt.id}",
                    note="Giải ngân tự động sau khi cả Người dùng và Chuyên gia xác nhận 'Tôi đã tham gia'.",
                    now=current,
                )
                changed = True

        if changed:
            apt.last_heartbeat_at = current
            db.commit()
            db.refresh(apt)
            from app.services.realtime_chat import realtime_chat_hub

            recipients = [apt.user_id]
            if pro and pro.user_id:
                recipients.append(pro.user_id)
            realtime_chat_hub.publish_to_users(
                recipients,
                "session_state_updated",
                {
                    "appointment_id": apt.id,
                    "status": apt.status,
                    "is_started": bool(apt.session_started_at is not None),
                    "both_joined": both_in,
                    "connection_state": "ACTIVE" if both_in else "WAITING_PEER",
                    "server_now_utc": _utc_iso(current),
                },
            )

        return EscrowService.get_appointment_escrow_detail(db, actor_user, appointment_id, now=current)

    # ------------------------------------------------------------------
    # No-Show & Payment Timeout Settlement (Worker + Lazy Trigger)
    # ------------------------------------------------------------------
    @staticmethod
    def settle_appointment_no_show_if_due(
        db: Session,
        apt: Appointment,
        *,
        now: Optional[datetime] = None,
    ) -> Optional[str]:
        """Idempotently settle expired pending payments or no-show appointments."""
        current = _utc_now(now)
        policy = EscrowService.get_or_create_policy(db)

        # Case 1: Pending payment expired (> payment_hold_minutes)
        if (
            apt.payment_status == "PENDING_PAYMENT"
            and apt.payment_expires_at is not None
            and current > _to_utc(apt.payment_expires_at)
            and apt.status not in ("cancelled", "declined", "completed")
        ):
            apt.status = "cancelled"
            apt.payment_status = "NOT_REQUIRED"
            _release_slots_for_appointment(db, apt)
            db.commit()
            return "PAYMENT_EXPIRED"

        # Case 2: No-show past grace window for paid or non-CHAT_FREE appointments never started
        if (
            apt.session_type != "CHAT_FREE"
            and apt.payment_status in ("HELD_IN_ESCROW", "NOT_REQUIRED")
            and apt.scheduled_at is not None
            and apt.session_started_at is None
            and apt.status in ("accepted", "confirmed", "requested", "pending")
        ):
            grace_end = _to_utc(apt.scheduled_at) + timedelta(minutes=int(policy.checkin_grace_after_minutes))
            if current <= grace_end:
                return None

            user_in = bool(apt.user_checked_in_at or getattr(apt, "user_joined_session_at", None))
            expert_in = bool(apt.expert_checked_in_at or getattr(apt, "expert_joined_session_at", None))
            if user_in and expert_in:
                return None

            pro = db.query(Professional).filter(Professional.id == apt.professional_id).first()
            has_escrow = apt.payment_status == "HELD_IN_ESCROW" and int(apt.price_vnd or 0) > 0
            amount = int(apt.price_vnd or 0)

            from app.services.expert_slot_service import ExpertSlotService

            if user_in and not expert_in:
                apt.no_show_outcome = "EXPERT_NO_SHOW"
                apt.status = "expert_no_show"
                if has_escrow:
                    EscrowService._refund_escrow_internal(
                        db,
                        apt,
                        pro,
                        amount_vnd=amount,
                        idempotency_key=f"escrow_refund:{apt.id}",
                        note="Hoàn tiền 100% do Chuyên gia vắng mặt quá thời gian chờ (EXPERT_NO_SHOW).",
                        now=current,
                    )
                ExpertSlotService._pause_thread_if_no_other_active(db, apt, paused_by_role="system")
                db.commit()
                return "EXPERT_NO_SHOW"

            if expert_in and not user_in:
                apt.no_show_outcome = "USER_NO_SHOW"
                apt.status = "user_no_show"
                if has_escrow:
                    share_pct = max(0, min(100, int(policy.user_no_show_expert_share_pct)))
                    expert_amt = (amount * share_pct) // 100
                    refund_amt = amount - expert_amt
                    if expert_amt > 0:
                        EscrowService._release_escrow_internal(
                            db,
                            apt,
                            pro,
                            amount_vnd=expert_amt,
                            idempotency_key=f"escrow_release:{apt.id}",
                            note=f"Giải ngân {share_pct}% cho Chuyên gia do Người dùng vắng mặt (USER_NO_SHOW).",
                            now=current,
                        )
                    if refund_amt > 0:
                        EscrowService._refund_escrow_internal(
                            db,
                            apt,
                            pro,
                            amount_vnd=refund_amt,
                            idempotency_key=f"escrow_refund_partial:{apt.id}",
                            note=f"Hoàn phần còn lại ({100 - share_pct}%) sau khi trừ tỷ lệ USER_NO_SHOW.",
                            now=current,
                            update_payment_status=(expert_amt == 0),
                        )
                ExpertSlotService._pause_thread_if_no_other_active(db, apt, paused_by_role="system")
                db.commit()
                return "USER_NO_SHOW"

            # Neither side checked in
            apt.no_show_outcome = "EXPIRED_NO_SHOW"
            apt.status = "expired_no_show"
            if has_escrow:
                EscrowService._refund_escrow_internal(
                    db,
                    apt,
                    pro,
                    amount_vnd=amount,
                    idempotency_key=f"escrow_refund:{apt.id}",
                    note="Hoàn tiền 100% do cả hai bên không xác nhận tham gia (EXPIRED_NO_SHOW).",
                    now=current,
                )
            ExpertSlotService._pause_thread_if_no_other_active(db, apt, paused_by_role="system")
            db.commit()
            return "EXPIRED_NO_SHOW"

        return None

    @staticmethod
    def settle_all_due_appointments(db: Session, *, now: Optional[datetime] = None) -> Dict[str, int]:
        current = _utc_now(now)
        counts = {"PAYMENT_EXPIRED": 0, "EXPERT_NO_SHOW": 0, "USER_NO_SHOW": 0, "EXPIRED_NO_SHOW": 0}
        candidates = (
            db.query(Appointment)
            .filter(
                Appointment.payment_status.in_(("PENDING_PAYMENT", "HELD_IN_ESCROW", "NOT_REQUIRED")),
                Appointment.status.in_(("requested", "pending", "accepted", "confirmed")),
            )
            .all()
        )
        for apt in candidates:
            outcome = EscrowService.settle_appointment_no_show_if_due(db, apt, now=current)
            if outcome in counts:
                counts[outcome] += 1
        return counts

    # ------------------------------------------------------------------
    # Cancellation Refund Handler
    # ------------------------------------------------------------------
    @staticmethod
    def handle_cancellation_refund(
        db: Session,
        apt: Appointment,
        *,
        cancelled_by: str,  # "user" | "professional"
        now: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        current = _utc_now(now)
        if apt.payment_status != "HELD_IN_ESCROW":
            return {"refunded": False, "refund_amount_vnd": 0, "policy_note": None}

        policy = EscrowService.get_or_create_policy(db)
        sched_utc = _to_utc(apt.scheduled_at)
        pro = db.query(Professional).filter(Professional.id == apt.professional_id).first()
        amount = int(apt.price_vnd or 0)

        eligible_free_cancel = (
            cancelled_by == "professional"
            or sched_utc is None
            or current <= (sched_utc - timedelta(hours=int(policy.free_cancel_hours_before)))
        )

        if eligible_free_cancel:
            EscrowService._refund_escrow_internal(
                db,
                apt,
                pro,
                amount_vnd=amount,
                idempotency_key=f"escrow_refund:{apt.id}",
                note=(
                    "Hoàn tiền 100% do Chuyên gia hủy/từ chối lịch."
                    if cancelled_by == "professional"
                    else f"Hoàn tiền 100% do hủy lịch trước mốc {policy.free_cancel_hours_before} giờ."
                ),
                now=current,
            )
            return {
                "refunded": True,
                "refund_amount_vnd": amount,
                "policy_note": "Đã tự động hoàn 100% tiền tạm giữ Escrow.",
            }

        # Late user cancellation (< free_cancel_hours_before): settle HELD_IN_ESCROW immediately
        # according to policy so funds are NEVER stranded forever in wallet_held_vnd.
        share_pct = max(0, min(100, int(policy.user_no_show_expert_share_pct)))
        expert_amt = (amount * share_pct) // 100
        refund_amt = amount - expert_amt
        if expert_amt > 0:
            EscrowService._release_escrow_internal(
                db,
                apt,
                pro,
                amount_vnd=expert_amt,
                idempotency_key=f"escrow_release:{apt.id}",
                note=(
                    f"Giải ngân {share_pct}% cho Chuyên gia do người dùng hủy sát giờ "
                    f"(dưới {policy.free_cancel_hours_before} giờ)."
                ),
                now=current,
            )
        if refund_amt > 0:
            EscrowService._refund_escrow_internal(
                db,
                apt,
                pro,
                amount_vnd=refund_amt,
                idempotency_key=f"escrow_refund_partial:{apt.id}",
                note=f"Hoàn phần còn lại ({100 - share_pct}%) sau chính sách hủy sát giờ.",
                now=current,
                update_payment_status=(expert_amt == 0),
            )
        return {
            "refunded": refund_amt > 0,
            "refund_amount_vnd": refund_amt,
            "policy_note": (
                f"Hủy sát giờ hẹn (dưới {policy.free_cancel_hours_before} giờ): đã chốt khoản giữ chỗ "
                f"theo chính sách ({share_pct}% cho chuyên gia, hoàn {100 - share_pct}%). "
                "Bạn vẫn có thể gửi khiếu nại nếu có lý do bất khả kháng để Quản trị viên xem xét."
            ),
        }

    # ------------------------------------------------------------------
    # Detail & Expert Wallet Views
    # ------------------------------------------------------------------
    @staticmethod
    def get_appointment_escrow_detail(
        db: Session,
        actor_user: User,
        appointment_id: str,
        *,
        now: Optional[datetime] = None,
    ) -> Dict[str, Any]:
        current = _utc_now(now)
        apt = db.query(Appointment).filter(Appointment.id == appointment_id).first()
        if not apt:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy lịch hẹn.",
            )
        pro = db.query(Professional).filter(Professional.id == apt.professional_id).first()
        is_client = apt.user_id == actor_user.id
        is_expert = pro is not None and pro.user_id == actor_user.id
        is_admin = (actor_user.role or "").lower() == "admin"
        if not (is_client or is_expert or is_admin):
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy lịch hẹn.",
            )

        # Run lazy settlement on read so status is always fresh
        EscrowService.settle_appointment_no_show_if_due(db, apt, now=current)
        db.refresh(apt)

        policy = EscrowService.get_or_create_policy(db)
        sched_utc = _to_utc(apt.scheduled_at)
        checkin_open_at = (
            sched_utc - timedelta(minutes=int(policy.checkin_open_before_minutes))
            if sched_utc
            else None
        )
        checkin_close_at = (
            sched_utc + timedelta(minutes=int(policy.checkin_grace_after_minutes))
            if sched_utc
            else None
        )
        can_checkin_now = bool(
            checkin_open_at
            and checkin_close_at
            and checkin_open_at <= current <= checkin_close_at
            and apt.status in ("accepted", "confirmed", "in_progress")
            and (apt.session_type == "CHAT_FREE" or apt.payment_status in ("HELD_IN_ESCROW", "RELEASED_TO_EXPERT"))
        )

        txs = (
            db.query(EscrowTransaction)
            .filter(EscrowTransaction.appointment_id == apt.id)
            .order_by(EscrowTransaction.created_at.asc())
            .all()
        )
        disputes = (
            db.query(BookingDispute)
            .filter(BookingDispute.appointment_id == apt.id)
            .order_by(BookingDispute.created_at.desc())
            .all()
        )
        overtime_inv = (
            db.query(OvertimeInvoice)
            .filter(OvertimeInvoice.appointment_id == apt.id)
            .first()
        )

        if not apt.payment_reference_code and int(apt.price_vnd or 0) > 0:
            apt.payment_reference_code = build_payment_reference_code(apt.id, prefix="MT")
            db.commit()
            db.refresh(apt)

        ref_code = apt.payment_reference_code or build_payment_reference_code(apt.id, prefix="MT")

        return {
            "appointment_id": apt.id,
            "professional_id": apt.professional_id,
            "professional_title": pro.title if pro else "Chuyên gia",
            "user_id": apt.user_id,
            "viewer_role": "professional" if is_expert else ("admin" if is_admin else "user"),
            "session_type": apt.session_type,
            "format": apt.format,
            "location_text": apt.location_text,
            "status": apt.status,
            "scheduled_at": _utc_iso(apt.scheduled_at),
            "scheduled_end_at": _utc_iso(apt.scheduled_end_at),
            "duration_minutes_total": int(apt.duration_minutes_total or 30),
            "price_vnd": int(apt.price_vnd or 0),
            "payment_status": apt.payment_status,
            "payment_reference_code": ref_code,
            "escrow_bank": build_escrow_bank_payload(
                policy,
                amount_vnd=int(apt.price_vnd or 0),
                transfer_content=ref_code,
            ),
            "payment_expires_at": _utc_iso(apt.payment_expires_at),
            "user_checked_in_at": _utc_iso(apt.user_checked_in_at),
            "expert_checked_in_at": _utc_iso(apt.expert_checked_in_at),
            "both_checked_in": bool(apt.user_checked_in_at and apt.expert_checked_in_at),
            "no_show_outcome": apt.no_show_outcome,
            "escrow_settled_at": _utc_iso(apt.escrow_settled_at),
            "checkin_window": {
                "opens_at": _utc_iso(checkin_open_at),
                "closes_at": _utc_iso(checkin_close_at),
                "can_checkin_now": can_checkin_now,
                "already_checked_in": bool(
                    (is_expert and apt.expert_checked_in_at)
                    or (is_client and apt.user_checked_in_at)
                ),
            },
            "free_cancel_deadline": _utc_iso(
                sched_utc - timedelta(hours=int(policy.free_cancel_hours_before))
                if sched_utc
                else None
            ),
            "policy": serialize_policy(policy),
            "transactions": [serialize_escrow_tx(t) for t in txs],
            "disputes": [serialize_dispute(d) for d in disputes],
            "overtime_invoice": serialize_overtime_invoice(overtime_inv) if overtime_inv else None,
        }

    @staticmethod
    def get_professional_wallet(db: Session, pro: Professional) -> Dict[str, Any]:
        txs = (
            db.query(EscrowTransaction)
            .filter(EscrowTransaction.professional_id == pro.id)
            .order_by(EscrowTransaction.created_at.desc())
            .limit(50)
            .all()
        )
        return {
            "professional_id": pro.id,
            "wallet_available_vnd": int(pro.wallet_available_vnd or 0),
            "wallet_held_vnd": int(pro.wallet_held_vnd or 0),
            "hourly_rate_vnd": int(pro.hourly_rate_vnd or 0),
            "transactions": [serialize_escrow_tx(t) for t in txs],
        }

    # ------------------------------------------------------------------
    # Overtime Debt Payment (User)
    # ------------------------------------------------------------------
    @staticmethod
    def pay_overtime_invoice(
        db: Session,
        user: User,
        invoice_id: str,
        *,
        payment_method: str = "DEMO_WALLET",
        idempotency_key: Optional[str] = None,
        gateway: PaymentGatewayAdapter = _DEFAULT_GATEWAY,
        trusted_webhook: bool = False,
    ) -> Dict[str, Any]:
        from app.core.config import settings

        method = (payment_method or "DEMO_WALLET").strip().upper()
        if method not in VALID_PAYMENT_METHODS:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Phương thức thanh toán không hợp lệ.",
            )
        if not trusted_webhook and (settings.ENV or "").lower() == "production":
            raise AppException(
                status_code=403,
                code=ErrorCode.AUTH_FORBIDDEN,
                message="Thanh toán mô phỏng trực tiếp không khả dụng trên production; vui lòng hoàn tất qua cổng thanh toán/webhook hợp lệ.",
            )
        inv = (
            db.query(OvertimeInvoice)
            .filter(OvertimeInvoice.id == invoice_id, OvertimeInvoice.user_id == user.id)
            .first()
        )
        if not inv:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy hóa đơn quá giờ.",
            )
        if inv.status in ("PAID", "WAIVED"):
            return serialize_overtime_invoice(inv)

        pay_key = f"overtime_pay:{inv.id}"
        gw_res = gateway.charge(
            amount_vnd=int(inv.final_amount_vnd or 0),
            payment_method=method,
            reference_id=inv.id,
            idempotency_key=idempotency_key or pay_key,
        )
        _, created = EscrowService._record_ledger_once(
            db,
            idempotency_key=pay_key,
            tx_type="OVERTIME_PAYMENT",
            amount_vnd=int(inv.final_amount_vnd or 0),
            appointment_id=inv.appointment_id,
            user_id=inv.user_id,
            professional_id=inv.professional_id,
            payment_method=method,
            note=f"Thanh toán phí quá giờ ({gw_res['gateway_ref']})",
        )
        if created:
            pro = db.query(Professional).filter(Professional.id == inv.professional_id).first()
            if pro is not None:
                pro.wallet_available_vnd = int(pro.wallet_available_vnd or 0) + int(inv.final_amount_vnd or 0)
            inv.status = "PAID"
            inv.paid_at = _utc_now()
            parent_apt = db.query(Appointment).filter(Appointment.id == inv.appointment_id).first()
            if parent_apt is not None:
                parent_apt.overtime_status = "BILLED_PAID"
            create_notification_from_template(db, user_id=inv.user_id, template_key="overtime_invoice_paid")
            db.commit()
            db.refresh(inv)
        return serialize_overtime_invoice(inv)

    # ------------------------------------------------------------------
    # Disputes (User/Expert Open -> Ops Admin Resolve)
    # ------------------------------------------------------------------
    @staticmethod
    def open_dispute(
        db: Session,
        actor_user: User,
        appointment_id: str,
        *,
        dispute_type: str,
        reason: str,
        evidence_urls: Optional[Sequence[str]] = None,
        overtime_invoice_id: Optional[str] = None,
    ) -> Dict[str, Any]:
        dtype = (dispute_type or "").strip().upper()
        if dtype not in VALID_DISPUTE_TYPES:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Loại khiếu nại không hợp lệ.",
            )
        clean_reason = (reason or "").strip()
        if len(clean_reason) < 10:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Vui lòng mô tả lý do khiếu nại tối thiểu 10 ký tự.",
            )

        apt = db.query(Appointment).filter(Appointment.id == appointment_id).first()
        if not apt:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy lịch hẹn.",
            )
        pro = db.query(Professional).filter(Professional.id == apt.professional_id).first()
        is_client = apt.user_id == actor_user.id
        is_expert = pro is not None and pro.user_id == actor_user.id and bool(pro.is_verified)
        if not (is_client or is_expert):
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy lịch hẹn.",
            )

        # Idempotent guard: prevent duplicate OPEN dispute of same type on same appointment
        existing_open = (
            db.query(BookingDispute)
            .filter(
                BookingDispute.appointment_id == apt.id,
                BookingDispute.opened_by_user_id == actor_user.id,
                BookingDispute.status.in_(("OPEN", "UNDER_REVIEW")),
            )
            .first()
        )
        if existing_open is not None:
            return serialize_dispute(existing_open)

        # Anti-IDOR: if overtime_invoice_id is provided, it MUST belong to this exact appointment
        validated_ot_inv_id: Optional[str] = None
        if overtime_invoice_id:
            ot_inv = (
                db.query(OvertimeInvoice)
                .filter(
                    OvertimeInvoice.id == overtime_invoice_id,
                    OvertimeInvoice.appointment_id == apt.id,
                )
                .first()
            )
            if ot_inv is None:
                raise AppException(
                    status_code=404,
                    code=ErrorCode.RESOURCE_NOT_FOUND,
                    message="Hóa đơn quá giờ không tồn tại hoặc không thuộc lịch hẹn này.",
                )
            validated_ot_inv_id = ot_inv.id

        clean_evidence = [str(u).strip() for u in (evidence_urls or []) if str(u).strip()][:5]
        dispute = BookingDispute(
            appointment_id=apt.id,
            overtime_invoice_id=validated_ot_inv_id,
            opened_by_user_id=actor_user.id,
            opened_by_role="professional" if is_expert else "user",
            dispute_type=dtype,
            reason=clean_reason,
            evidence_urls_json=json.dumps(clean_evidence, ensure_ascii=False) if clean_evidence else None,
            status="OPEN",
            created_at=_utc_now(),
        )
        db.add(dispute)

        # Freeze escrow while dispute is under Ops Admin review
        if apt.payment_status == "HELD_IN_ESCROW":
            apt.payment_status = "DISPUTED"

        _notify_ops_admins(db, "booking_dispute_opened")
        db.commit()
        db.refresh(dispute)
        return serialize_dispute(dispute)

    @staticmethod
    def resolve_dispute_by_admin(
        db: Session,
        admin_user: User,
        dispute_id: str,
        *,
        resolution_action: str,
        reason: str,
        refund_amount_vnd: int = 0,
        release_amount_vnd: int = 0,
        adjusted_overtime_vnd: Optional[int] = None,
    ) -> Dict[str, Any]:
        action = (resolution_action or "").strip().upper()
        if action not in VALID_DISPUTE_ACTIONS:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Hành động phân xử không hợp lệ.",
            )
        clean_reason = (reason or "").strip()
        if len(clean_reason) < 10:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Bắt buộc nhập lý do phán quyết tối thiểu 10 ký tự để lưu Audit Log.",
            )

        dispute = db.query(BookingDispute).filter(BookingDispute.id == dispute_id).first()
        if not dispute:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy hồ sơ khiếu nại.",
            )
        # Idempotent replay
        if dispute.status in ("RESOLVED", "REJECTED"):
            return serialize_dispute(dispute)

        apt = db.query(Appointment).filter(Appointment.id == dispute.appointment_id).first()
        pro = (
            db.query(Professional).filter(Professional.id == apt.professional_id).first()
            if apt
            else None
        )
        now = _utc_now()
        before_state = {
            "dispute_status": dispute.status,
            "payment_status": apt.payment_status if apt else None,
            "price_vnd": int(apt.price_vnd or 0) if apt else 0,
        }

        price_vnd = int(apt.price_vnd or 0) if apt else 0
        final_refund = 0
        final_release = 0

        if action in ("FORCE_RELEASE_TO_EXPERT", "FORCE_REFUND_TO_USER", "PARTIAL_SPLIT"):
            allowed_statuses = (
                ("HELD_IN_ESCROW", "DISPUTED")
                if action == "FORCE_RELEASE_TO_EXPERT"
                else ("HELD_IN_ESCROW", "DISPUTED", "RELEASED_TO_EXPERT")
            )
            if not apt or apt.payment_status not in allowed_statuses:
                raise AppException(
                    status_code=409,
                    code=ErrorCode.IDEMPOTENCY_CONFLICT,
                    message=(
                        "Không thể thực hiện phán quyết tài chính cho trạng thái thanh toán hiện tại "
                        "(tránh giải ngân hoặc hoàn tiền 2 lần)."
                    ),
                )

        was_released = bool(apt and apt.payment_status == "RELEASED_TO_EXPERT")

        if action == "FORCE_RELEASE_TO_EXPERT" and apt:
            final_release = price_vnd
            EscrowService._release_escrow_internal(
                db,
                apt,
                pro,
                amount_vnd=final_release,
                idempotency_key=f"admin_dispute_release:{dispute.id}",
                note=f"Admin giải ngân theo phán quyết tranh chấp: {clean_reason}",
                now=now,
            )
        elif action == "FORCE_REFUND_TO_USER" and apt:
            final_refund = price_vnd
            if was_released and pro is not None:
                pro.wallet_available_vnd = max(0, int(pro.wallet_available_vnd or 0) - final_refund)
            EscrowService._refund_escrow_internal(
                db,
                apt,
                None if was_released else pro,
                amount_vnd=final_refund,
                idempotency_key=f"admin_dispute_refund:{dispute.id}",
                note=(
                    f"Admin thu hồi từ ví chuyên gia & hoàn tiền theo phán quyết tranh chấp: {clean_reason}"
                    if was_released
                    else f"Admin hoàn tiền theo phán quyết tranh chấp: {clean_reason}"
                ),
                now=now,
            )
        elif action == "PARTIAL_SPLIT" and apt:
            final_refund = max(0, int(refund_amount_vnd))
            final_release = max(0, int(release_amount_vnd))
            if final_refund + final_release <= 0 or final_refund + final_release > price_vnd:
                raise AppException(
                    status_code=422,
                    code=ErrorCode.VALIDATION_ERROR,
                    message=f"Tổng hoàn + giải ngân ({final_refund + final_release:,}) phải > 0 và không vượt quá {price_vnd:,} VNĐ.",
                )
            if was_released:
                if final_refund > 0 and pro is not None:
                    pro.wallet_available_vnd = max(0, int(pro.wallet_available_vnd or 0) - final_refund)
                    EscrowService._refund_escrow_internal(
                        db,
                        apt,
                        None,
                        amount_vnd=final_refund,
                        idempotency_key=f"admin_dispute_split_rfd:{dispute.id}",
                        note=f"Admin thu hồi một phần & hoàn khách theo phán quyết tranh chấp: {clean_reason}",
                        now=now,
                        update_payment_status=(final_release == 0),
                    )
            else:
                if final_release > 0:
                    EscrowService._release_escrow_internal(
                        db,
                        apt,
                        pro,
                        amount_vnd=final_release,
                        idempotency_key=f"admin_dispute_split_rel:{dispute.id}",
                        note=f"Admin chia tỷ lệ (phần chuyên gia): {clean_reason}",
                        now=now,
                    )
                if final_refund > 0:
                    EscrowService._refund_escrow_internal(
                        db,
                        apt,
                        pro,
                        amount_vnd=final_refund,
                        idempotency_key=f"admin_dispute_split_rfd:{dispute.id}",
                        note=f"Admin chia tỷ lệ (phần hoàn khách): {clean_reason}",
                        now=now,
                        update_payment_status=(final_release == 0),
                    )
        elif action in ("WAIVE_OVERTIME", "ADJUST_OVERTIME"):
            inv = (
                db.query(OvertimeInvoice)
                .filter(
                    (OvertimeInvoice.id == dispute.overtime_invoice_id)
                    if dispute.overtime_invoice_id
                    else (OvertimeInvoice.appointment_id == dispute.appointment_id)
                )
                .first()
            )
            if not inv:
                raise AppException(
                    status_code=404,
                    code=ErrorCode.RESOURCE_NOT_FOUND,
                    message="Không tìm thấy hóa đơn quá giờ gắn với tranh chấp này.",
                )
            if action == "WAIVE_OVERTIME":
                inv.status = "WAIVED"
                inv.final_amount_vnd = 0
                inv.admin_note = clean_reason
                if apt is not None:
                    apt.overtime_status = "COMPLETED_NO_OVERTIME"
            else:
                if adjusted_overtime_vnd is None or int(adjusted_overtime_vnd) < 0:
                    raise AppException(
                        status_code=422,
                        code=ErrorCode.VALIDATION_ERROR,
                        message="Số tiền điều chỉnh không hợp lệ.",
                    )
                inv.final_amount_vnd = int(adjusted_overtime_vnd)
                if inv.final_amount_vnd == 0:
                    inv.status = "WAIVED"
                    if apt is not None:
                        apt.overtime_status = "COMPLETED_NO_OVERTIME"
                inv.admin_note = clean_reason
            create_notification_from_template(db, user_id=inv.user_id, template_key="overtime_invoice_waived")
        elif action == "REJECT_DISPUTE" and apt:
            if apt.payment_status == "DISPUTED":
                apt.payment_status = "HELD_IN_ESCROW"

        dispute.status = "REJECTED" if action == "REJECT_DISPUTE" else "RESOLVED"
        dispute.resolution_action = action
        dispute.refund_amount_vnd = final_refund
        dispute.release_amount_vnd = final_release
        dispute.resolved_by_admin_id = admin_user.id
        dispute.admin_note = clean_reason
        dispute.resolved_at = now

        db.add(
            AdminAuditLog(
                actor_user_id=admin_user.id,
                action="booking_dispute_resolved",
                target_user_id=apt.user_id if apt else dispute.opened_by_user_id,
                role="ops_admin",
                detail={
                    "dispute_id": dispute.id,
                    "appointment_id": dispute.appointment_id,
                    "resolution_action": action,
                    "refund_amount_vnd": final_refund,
                    "release_amount_vnd": final_release,
                    "reason": clean_reason,
                    "before": before_state,
                    "after": {
                        "dispute_status": dispute.status,
                        "payment_status": apt.payment_status if apt else None,
                    },
                },
            )
        )
        if apt:
            create_notification_from_template(db, user_id=apt.user_id, template_key="booking_dispute_resolved")
        if pro:
            create_notification_from_template(db, user_id=pro.user_id, template_key="booking_dispute_resolved")

        db.commit()
        db.refresh(dispute)
        return serialize_dispute(dispute)

    # ------------------------------------------------------------------
    # Ops Admin Overtime Override, Payout & Reconciliation Dashboard
    # ------------------------------------------------------------------
    @staticmethod
    def admin_override_overtime_invoice(
        db: Session,
        admin_user: User,
        invoice_id: str,
        *,
        action: str,  # WAIVE | ADJUST | MARK_PAID | UNLOCK_BOOKING
        reason: str,
        final_amount_vnd: Optional[int] = None,
    ) -> Dict[str, Any]:
        act = (action or "").strip().upper()
        if act not in ("WAIVE", "ADJUST", "MARK_PAID", "UNLOCK_BOOKING"):
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Hành động không hợp lệ (WAIVE, ADJUST, MARK_PAID, UNLOCK_BOOKING).",
            )
        clean_reason = (reason or "").strip()
        if len(clean_reason) < 10:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Bắt buộc nhập lý do tối thiểu 10 ký tự để lưu Audit Log.",
            )

        inv = db.query(OvertimeInvoice).filter(OvertimeInvoice.id == invoice_id).first()
        if not inv:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy hóa đơn quá giờ.",
            )
        before = serialize_overtime_invoice(inv)
        now = _utc_now()

        parent_apt = db.query(Appointment).filter(Appointment.id == inv.appointment_id).first()

        if act == "WAIVE":
            inv.status = "WAIVED"
            inv.final_amount_vnd = 0
            inv.booking_unlock_override = True
            inv.admin_note = clean_reason
            if parent_apt is not None:
                parent_apt.overtime_status = "COMPLETED_NO_OVERTIME"
            create_notification_from_template(db, user_id=inv.user_id, template_key="overtime_invoice_waived")
        elif act == "ADJUST":
            if final_amount_vnd is None or int(final_amount_vnd) < 0:
                raise AppException(
                    status_code=422,
                    code=ErrorCode.VALIDATION_ERROR,
                    message="Số tiền điều chỉnh không hợp lệ.",
                )
            inv.final_amount_vnd = int(final_amount_vnd)
            if inv.final_amount_vnd == 0:
                inv.status = "WAIVED"
                inv.booking_unlock_override = True
                if parent_apt is not None:
                    parent_apt.overtime_status = "COMPLETED_NO_OVERTIME"
            inv.admin_note = clean_reason
        elif act == "MARK_PAID":
            _, created = EscrowService._record_ledger_once(
                db,
                idempotency_key=f"admin_overtime_paid:{inv.id}",
                tx_type="OVERTIME_PAYMENT",
                amount_vnd=int(inv.final_amount_vnd or 0),
                appointment_id=inv.appointment_id,
                user_id=inv.user_id,
                professional_id=inv.professional_id,
                payment_method="ADMIN_MANUAL",
                note=f"Admin xác nhận thu nợ quá giờ thủ công: {clean_reason}",
            )
            if created:
                pro = db.query(Professional).filter(Professional.id == inv.professional_id).first()
                if pro is not None:
                    pro.wallet_available_vnd = int(pro.wallet_available_vnd or 0) + int(inv.final_amount_vnd or 0)
            inv.status = "PAID"
            inv.paid_at = now
            inv.admin_note = clean_reason
            if parent_apt is not None:
                parent_apt.overtime_status = "BILLED_PAID"
            create_notification_from_template(db, user_id=inv.user_id, template_key="overtime_invoice_paid")
        elif act == "UNLOCK_BOOKING":
            inv.booking_unlock_override = True
            inv.admin_note = clean_reason
            create_notification_from_template(db, user_id=inv.user_id, template_key="overtime_invoice_waived")

        db.add(
            AdminAuditLog(
                actor_user_id=admin_user.id,
                action=f"overtime_invoice_{act.lower()}",
                target_user_id=inv.user_id,
                role="ops_admin",
                detail={
                    "invoice_id": inv.id,
                    "reason": clean_reason,
                    "before": before,
                    "after": serialize_overtime_invoice(inv),
                },
            )
        )
        db.commit()
        db.refresh(inv)
        return serialize_overtime_invoice(inv)

    @staticmethod
    def admin_record_expert_payout(
        db: Session,
        admin_user: User,
        professional_id: str,
        *,
        amount_vnd: int,
        reason: str,
        idempotency_key: Optional[str] = None,
    ) -> Dict[str, Any]:
        clean_reason = (reason or "").strip()
        if len(clean_reason) < 10:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Bắt buộc nhập lý do/mã chứng từ chi trả tối thiểu 10 ký tự.",
            )
        amt = int(amount_vnd or 0)
        if amt <= 0:
            raise AppException(
                status_code=422,
                code=ErrorCode.VALIDATION_ERROR,
                message="Số tiền chi trả phải lớn hơn 0.",
            )

        pro = db.query(Professional).filter(Professional.id == professional_id).first()
        if not pro:
            raise AppException(
                status_code=404,
                code=ErrorCode.RESOURCE_NOT_FOUND,
                message="Không tìm thấy chuyên gia.",
            )

        payout_key = (idempotency_key or "").strip() or f"expert_payout:{pro.id}:{uuid.uuid4().hex}"
        existing = (
            db.query(EscrowTransaction)
            .filter(EscrowTransaction.idempotency_key == payout_key)
            .first()
        )
        if existing is not None:
            return {
                "transaction": serialize_escrow_tx(existing),
                "wallet_available_vnd": int(pro.wallet_available_vnd or 0),
                "wallet_held_vnd": int(pro.wallet_held_vnd or 0),
            }

        avail = int(pro.wallet_available_vnd or 0)
        if amt > avail:
            raise AppException(
                status_code=409,
                code=ErrorCode.IDEMPOTENCY_CONFLICT,
                message=f"Số dư khả dụng ({avail:,} VNĐ) không đủ để chi trả {amt:,} VNĐ.",
            )

        tx, created = EscrowService._record_ledger_once(
            db,
            idempotency_key=payout_key,
            tx_type="EXPERT_PAYOUT",
            amount_vnd=amt,
            appointment_id=None,
            user_id=pro.user_id,
            professional_id=pro.id,
            payment_method="BANK_PAYOUT",
            note=clean_reason,
        )
        if created:
            pro.wallet_available_vnd = avail - amt
            db.add(
                AdminAuditLog(
                    actor_user_id=admin_user.id,
                    action="expert_wallet_payout",
                    target_user_id=pro.user_id,
                    role="ops_admin",
                    detail={
                        "professional_id": pro.id,
                        "amount_vnd": amt,
                        "idempotency_key": payout_key,
                        "reason": clean_reason,
                        "remaining_available_vnd": int(pro.wallet_available_vnd or 0),
                    },
                )
            )
            db.commit()
            db.refresh(pro)

        return {
            "transaction": serialize_escrow_tx(tx),
            "wallet_available_vnd": int(pro.wallet_available_vnd or 0),
            "wallet_held_vnd": int(pro.wallet_held_vnd or 0),
        }

    @staticmethod
    def get_admin_billing_overview(db: Session) -> Dict[str, Any]:
        # Settle any due no-show / expired pending payments first for accurate KPIs
        EscrowService.settle_all_due_appointments(db)

        held_total = (
            db.query(func.coalesce(func.sum(Appointment.price_vnd), 0))
            .filter(Appointment.payment_status.in_(("HELD_IN_ESCROW", "DISPUTED")))
            .scalar()
            or 0
        )
        released_total = (
            db.query(func.coalesce(func.sum(EscrowTransaction.amount_vnd), 0))
            .filter(EscrowTransaction.tx_type == "ESCROW_RELEASE")
            .scalar()
            or 0
        )
        refunded_total = (
            db.query(func.coalesce(func.sum(EscrowTransaction.amount_vnd), 0))
            .filter(EscrowTransaction.tx_type == "ESCROW_REFUND")
            .scalar()
            or 0
        )
        payout_total = (
            db.query(func.coalesce(func.sum(EscrowTransaction.amount_vnd), 0))
            .filter(EscrowTransaction.tx_type == "EXPERT_PAYOUT")
            .scalar()
            or 0
        )
        overtime_paid_total = (
            db.query(func.coalesce(func.sum(EscrowTransaction.amount_vnd), 0))
            .filter(EscrowTransaction.tx_type == "OVERTIME_PAYMENT")
            .scalar()
            or 0
        )
        unpaid_overtime_total = (
            db.query(func.coalesce(func.sum(OvertimeInvoice.final_amount_vnd), 0))
            .filter(OvertimeInvoice.status == "UNPAID_OVERTIME")
            .scalar()
            or 0
        )
        open_disputes_count = (
            db.query(BookingDispute)
            .filter(BookingDispute.status.in_(("OPEN", "UNDER_REVIEW")))
            .count()
        )

        # Ledger reconciliation check
        wallet_avail_sum = (
            db.query(func.coalesce(func.sum(Professional.wallet_available_vnd), 0)).scalar() or 0
        )
        wallet_held_sum = (
            db.query(func.coalesce(func.sum(Professional.wallet_held_vnd), 0)).scalar() or 0
        )
        expected_avail = int(released_total) + int(overtime_paid_total) - int(payout_total)
        discrepancy_vnd = (int(wallet_avail_sum) - expected_avail) + (int(wallet_held_sum) - int(held_total))

        # No-show risk alerts (experts with >= 2 EXPERT_NO_SHOW in last 30d)
        cutoff_30d = _utc_now() - timedelta(days=30)
        no_show_rows = (
            db.query(Appointment.professional_id, func.count(Appointment.id))
            .filter(
                Appointment.no_show_outcome == "EXPERT_NO_SHOW",
                Appointment.escrow_settled_at >= cutoff_30d,
            )
            .group_by(Appointment.professional_id)
            .all()
        )
        risk_alerts: List[Dict[str, Any]] = []
        for pro_id, cnt in no_show_rows:
            if int(cnt) >= 2:
                pro = db.query(Professional).filter(Professional.id == pro_id).first()
                risk_alerts.append(
                    {
                        "type": "EXPERT_NO_SHOW_RISK",
                        "professional_id": pro_id,
                        "professional_title": pro.title if pro else "Chuyên gia",
                        "count_30d": int(cnt),
                        "message_vi": f"Chuyên gia đã vắng mặt {cnt} lần trong 30 ngày qua.",
                    }
                )

        # Expert unreasonable/repeated cancellation alerts (AI graded)
        bad_cancel_rows = (
            db.query(Appointment.professional_id, func.count(Appointment.id))
            .filter(
                Appointment.cancelled_by_role == "professional",
                Appointment.cancel_reason_ai_flag.in_(("unreasonable", "questionable")),
                Appointment.created_at >= cutoff_30d,
            )
            .group_by(Appointment.professional_id)
            .all()
        )
        for pro_id, cnt in bad_cancel_rows:
            has_unreasonable = (
                db.query(Appointment.id)
                .filter(
                    Appointment.professional_id == pro_id,
                    Appointment.cancelled_by_role == "professional",
                    Appointment.cancel_reason_ai_flag == "unreasonable",
                    Appointment.created_at >= cutoff_30d,
                )
                .first()
                is not None
            )
            if has_unreasonable or int(cnt) >= 2:
                pro = db.query(Professional).filter(Professional.id == pro_id).first()
                risk_alerts.append(
                    {
                        "type": "EXPERT_CANCEL_REASON_RISK",
                        "professional_id": pro_id,
                        "professional_title": pro.title if pro else "Chuyên gia",
                        "count_30d": int(cnt),
                        "message_vi": (
                            f"AI cảnh báo chuyên gia hủy lịch {cnt} lần trong 30 ngày qua "
                            "với lý do bị đánh giá không hợp lý / thiếu thuyết phục."
                        ),
                    }
                )

        policy = EscrowService.get_or_create_policy(db)
        return {
            "totals": {
                "held_in_escrow_vnd": int(held_total),
                "released_to_experts_vnd": int(released_total),
                "refunded_to_users_vnd": int(refunded_total),
                "expert_payouts_vnd": int(payout_total),
                "overtime_paid_vnd": int(overtime_paid_total),
                "unpaid_overtime_vnd": int(unpaid_overtime_total),
                "wallet_available_sum_vnd": int(wallet_avail_sum),
                "wallet_held_sum_vnd": int(wallet_held_sum),
            },
            "reconciliation": {
                "is_balanced": discrepancy_vnd == 0,
                "discrepancy_vnd": int(discrepancy_vnd),
            },
            "open_disputes_count": open_disputes_count,
            "risk_alerts": risk_alerts,
            "policy": serialize_policy(policy),
        }

    # ------------------------------------------------------------------
    # SePay Bank Transfer Webhook Processor (Idempotent, Production-Ready)
    # ------------------------------------------------------------------
    @staticmethod
    def process_sepay_webhook(db: Session, payload: Dict[str, Any]) -> Dict[str, Any]:
        """Match incoming SePay bank transfer event to pending Appointment Escrow or OvertimeInvoice."""
        import re

        transfer_type = str(payload.get("transferType") or "").strip().lower()
        if transfer_type and transfer_type != "in":
            return {"matched": False, "action": "ignored_outgoing_transfer"}

        policy = EscrowService.get_or_create_policy(db)
        expected_acc = re.sub(r"[^0-9A-Za-z]", "", str(getattr(policy, "escrow_bank_account_number", "") or "")).upper()
        incoming_acc = re.sub(r"[^0-9A-Za-z]", "", str(payload.get("accountNumber") or "")).upper()
        if expected_acc and incoming_acc and incoming_acc != expected_acc:
            return {"matched": False, "action": "account_number_mismatch"}

        amount_vnd = int(round(float(payload.get("transferAmount") or 0)))
        content = str(payload.get("content") or payload.get("description") or "").upper()
        sepay_tx_id = str(payload.get("id") or payload.get("referenceCode") or uuid.uuid4().hex)

        # 1) Check Overtime Invoice match (MTOTxxxxxxxx)
        ot_match = re.search(r"\b(MTOT[A-Z0-9]{8})\b", content)
        if ot_match:
            ot_code = ot_match.group(1)
            unpaid = (
                db.query(OvertimeInvoice)
                .filter(OvertimeInvoice.status == "UNPAID_OVERTIME")
                .all()
            )
            target_inv = next(
                (r for r in unpaid if build_payment_reference_code(r.id, prefix="MTOT") == ot_code),
                None,
            )
            if target_inv is None:
                return {"matched": False, "code": ot_code, "action": "overtime_not_found"}
            expected = int(target_inv.final_amount_vnd or 0)
            if amount_vnd < expected:
                return {
                    "matched": True,
                    "entity": "overtime_invoice",
                    "entity_id": target_inv.id,
                    "action": "underpaid_manual_review",
                    "expected_vnd": expected,
                    "received_vnd": amount_vnd,
                }
            user = db.query(User).filter(User.id == target_inv.user_id).first()
            if user is None:
                return {"matched": False, "action": "user_not_found"}
            EscrowService.pay_overtime_invoice(
                db,
                user,
                target_inv.id,
                payment_method="SEPAY_BANK_QR",
                idempotency_key=f"sepay:ot:{sepay_tx_id}",
                trusted_webhook=True,
            )
            return {
                "matched": True,
                "entity": "overtime_invoice",
                "entity_id": target_inv.id,
                "code": ot_code,
                "amount_vnd": amount_vnd,
                "action": "overtime_paid",
            }

        # 2) Check Appointment Escrow match (MTxxxxxxxx)
        apt_match = re.search(r"\b(MT[A-Z0-9]{8})\b", content)
        if not apt_match:
            return {"matched": False, "action": "no_reference_code_in_content"}

        ref_code = apt_match.group(1)
        apt = (
            db.query(Appointment)
            .filter(Appointment.payment_reference_code == ref_code)
            .first()
        )
        if apt is None:
            # Fallback scan for pending bookings without pre-populated reference code
            pending_rows = (
                db.query(Appointment)
                .filter(Appointment.payment_status == "PENDING_PAYMENT")
                .all()
            )
            apt = next(
                (a for a in pending_rows if build_payment_reference_code(a.id, prefix="MT") == ref_code),
                None,
            )
        if apt is None:
            return {"matched": False, "code": ref_code, "action": "appointment_not_found"}

        if apt.payment_status in ("HELD_IN_ESCROW", "RELEASED_TO_EXPERT"):
            return {
                "matched": True,
                "entity": "appointment",
                "entity_id": apt.id,
                "code": ref_code,
                "action": "already_paid_idempotent",
            }

        expected = int(apt.price_vnd or 0)
        if amount_vnd < expected:
            return {
                "matched": True,
                "entity": "appointment",
                "entity_id": apt.id,
                "code": ref_code,
                "action": "underpaid_manual_review",
                "expected_vnd": expected,
                "received_vnd": amount_vnd,
            }

        user = db.query(User).filter(User.id == apt.user_id).first()
        if user is None:
            return {"matched": False, "action": "user_not_found"}

        EscrowService.pay_appointment_escrow(
            db,
            user,
            apt.id,
            payment_method="SEPAY_BANK_QR",
            idempotency_key=f"sepay:apt:{sepay_tx_id}",
            trusted_webhook=True,
        )
        return {
            "matched": True,
            "entity": "appointment",
            "entity_id": apt.id,
            "code": ref_code,
            "amount_vnd": amount_vnd,
            "action": "escrow_held",
        }

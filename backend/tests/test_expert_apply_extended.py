"""TDD tests for Extended Expert Application: fields, magic-byte evidence upload, cancel/reapply, status, and admin evidence view."""

import json
import uuid

from fastapi.testclient import TestClient

from app.core.config import settings
from app.core.database import Base, SessionLocal, engine
from app.core.security import create_access_token
from app.main import app
from app.models.admin_role import AdminAuditLog
from app.models.professional import Professional, ProfessionalVerification
from app.repositories.user_repository import UserRepository
from app.services.role_service import grant_role

Base.metadata.create_all(bind=engine)
client = TestClient(app)

VALID_PDF_BYTES = b"%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n"


def _make_user(prefix: str):
    email = f"{prefix}_{uuid.uuid4().hex[:8]}@example.com"
    db = SessionLocal()
    try:
        user = UserRepository.create_user(
            db=db,
            email=email,
            hashed_password="hashed_pw_placeholder",
            full_name=f"Name {prefix}",
            is_verified=True,
        )
        db.commit()
        uid = user.id
    finally:
        db.close()
    token = create_access_token(uid)
    return uid, {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def _valid_extended_payload():
    return {
        "title": "ThS. Tâm lý lâm sàng",
        "bio": "Kinh nghiệm tham vấn cá nhân và gia đình.",
        "hourly_rate": "500000",
        "specializations": ["Lo âu", "Căng thẳng"],
        "license_number": f"LIC-EXT-{uuid.uuid4().hex[:6]}",
        "issuing_authority": "Sở Y Tế TP.HCM",
        "specialization_text": "Tâm lý lâm sàng và trị liệu nhận thức hành vi",
        "education": "Thạc sĩ Tâm lý học Lâm sàng - ĐH KHXH&NV",
        "experience_years": 6,
        "workplace": "Phòng khám Tâm lý Minh Tâm",
        "introduction": "Tôi đồng hành cùng thân chủ trong quản lý lo âu, giấc ngủ và căng thẳng công việc.",
    }


def test_unauthenticated_and_missing_required_fields():
    """Chưa đăng nhập: 401; thiếu trường bắt buộc (specialization_text/education/experience_years/introduction): 422."""
    assert client.post("/api/v1/professionals/register", json=_valid_extended_payload()).status_code == 401
    assert client.get("/api/v1/professionals/me/application").status_code == 401
    assert client.post("/api/v1/professionals/me/cancel").status_code == 401
    assert (
        client.post(
            "/api/v1/professionals/me/evidence",
            files={"file": ("doc.pdf", VALID_PDF_BYTES, "application/pdf")},
        ).status_code
        == 401
    )

    _uid, headers = _make_user("ext_missing")
    for field_name in ("specialization_text", "education", "experience_years", "introduction"):
        bad = _valid_extended_payload()
        del bad[field_name]
        r = client.post("/api/v1/professionals/register", headers=headers, json=bad)
        assert r.status_code == 422, f"Expected 422 when missing {field_name}, got {r.status_code}: {r.text}"


def test_evidence_upload_validation_admin_view_audit_and_no_public_leak(tmp_path, monkeypatch):
    """Đăng ký pending không lộ evidence_path; upload file giả 415, >5MB 413, PDF hợp lệ 201;
    approved không upload được 409; user khác xem minh chứng 403/404; admin xem được + 1 audit không chứa path;
    quét route công khai không trả evidence_path."""
    monkeypatch.setattr(settings, "EXPERT_EVIDENCE_DIR", str(tmp_path))

    uid, headers = _make_user("ext_ev_user")
    _other_uid, other_headers = _make_user("ext_ev_other")
    admin_uid, admin_headers = _make_user("ext_ev_admin")
    db = SessionLocal()
    try:
        grant_role(db, None, admin_uid, "expert_reviewer")
    finally:
        db.close()

    r_reg = client.post("/api/v1/professionals/register", headers=headers, json=_valid_extended_payload())
    assert r_reg.status_code == 201, r_reg.text
    reg_data = r_reg.json()["data"]
    assert reg_data["status"] == "pending"
    assert "evidence_path" not in json.dumps(r_reg.json())
    pro_id = reg_data["professional_id"]

    # File giả (text đổi đuôi .pdf) -> 415
    r_fake = client.post(
        "/api/v1/professionals/me/evidence",
        headers=headers,
        files={"file": ("fake.pdf", b"plain text pretending to be pdf", "application/pdf")},
    )
    assert r_fake.status_code == 415, r_fake.text

    # File > 5 MB -> 413
    r_big = client.post(
        "/api/v1/professionals/me/evidence",
        headers=headers,
        files={"file": ("big.pdf", VALID_PDF_BYTES + b"\x00" * (5 * 1024 * 1024 + 10), "application/pdf")},
    )
    assert r_big.status_code == 413, r_big.text

    # PDF hợp lệ -> 201, không lộ evidence_path
    r_ok = client.post(
        "/api/v1/professionals/me/evidence",
        headers=headers,
        files={"file": ("cert.pdf", VALID_PDF_BYTES, "application/pdf")},
    )
    assert r_ok.status_code == 201, r_ok.text
    assert "evidence_path" not in json.dumps(r_ok.json())

    # GET me/application không trả evidence_path
    r_app = client.get("/api/v1/professionals/me/application", headers=headers)
    assert r_app.status_code == 200, r_app.text
    app_data = r_app.json()["data"]
    assert app_data["status"] == "pending"
    assert app_data["education"] == "Thạc sĩ Tâm lý học Lâm sàng - ĐH KHXH&NV"
    assert "evidence_path" not in app_data

    # User khác không xem được minh chứng -> 403 hoặc 404
    r_other = client.get(f"/api/v1/admin/experts/{pro_id}/evidence", headers=other_headers)
    assert r_other.status_code in (403, 404), r_other.text

    # Admin (expert_reviewer) xem được file và tạo đúng 1 audit "expert_evidence_view" không chứa đường dẫn file
    r_adm = client.get(f"/api/v1/admin/experts/{pro_id}/evidence", headers=admin_headers)
    assert r_adm.status_code == 200, r_adm.text
    assert r_adm.content == VALID_PDF_BYTES

    db = SessionLocal()
    try:
        audits = (
            db.query(AdminAuditLog)
            .filter(
                AdminAuditLog.actor_user_id == admin_uid,
                AdminAuditLog.action == "expert_evidence_view",
                AdminAuditLog.target_user_id == uid,
            )
            .all()
        )
        assert len(audits) == 1
        detail_str = json.dumps(audits[0].detail or {})
        assert str(tmp_path) not in detail_str
        assert ".pdf" not in detail_str
    finally:
        db.close()

    # Approve hồ sơ qua route A4 -> không upload được minh chứng nữa (409)
    r_rev = client.post(
        f"/api/v1/admin/experts/{pro_id}/review",
        headers=admin_headers,
        json={"decision": "approved", "reason": ""},
    )
    assert r_rev.status_code == 200, r_rev.text

    r_up_after = client.post(
        "/api/v1/professionals/me/evidence",
        headers=headers,
        files={"file": ("cert2.pdf", VALID_PDF_BYTES, "application/pdf")},
    )
    assert r_up_after.status_code == 409, r_up_after.text

    # Quét các route công khai: không có route nào trả evidence_path
    for pub_url in ("/api/v1/professionals", "/api/v1/experts"):
        r_pub = client.get(pub_url)
        assert r_pub.status_code == 200
        assert "evidence_path" not in json.dumps(r_pub.json())


def test_cancel_and_rejected_reapply_preserves_old_status():
    """Cancel rồi đăng ký lại: thành công, bản cũ giữ trạng thái cancelled;
    Rejected: GET application trả lý do và đăng ký lại được."""
    _uid, headers = _make_user("ext_reapply")
    admin_uid, admin_headers = _make_user("ext_reapply_adm")
    db = SessionLocal()
    try:
        grant_role(db, None, admin_uid, "expert_reviewer")
    finally:
        db.close()

    # 1) Đăng ký lần 1 -> pending
    r1 = client.post("/api/v1/professionals/register", headers=headers, json=_valid_extended_payload())
    assert r1.status_code == 201, r1.text
    pro_id = r1.json()["data"]["professional_id"]

    # Cancel -> cancelled
    r_can = client.post("/api/v1/professionals/me/cancel", headers=headers)
    assert r_can.status_code == 200, r_can.text
    assert r_can.json()["data"]["status"] == "cancelled"

    # Đăng ký lại lần 2 -> 201 pending, bản cũ vẫn giữ trạng thái cancelled
    r2 = client.post("/api/v1/professionals/register", headers=headers, json=_valid_extended_payload())
    assert r2.status_code == 201, r2.text
    assert r2.json()["data"]["status"] == "pending"

    db = SessionLocal()
    try:
        vers = (
            db.query(ProfessionalVerification)
            .filter(ProfessionalVerification.professional_id == pro_id)
            .order_by(ProfessionalVerification.created_at.asc())
            .all()
        )
        assert len(vers) == 2
        assert vers[0].verification_status == "cancelled"
        assert vers[0].cancelled_at is not None
        assert vers[1].verification_status == "pending"
    finally:
        db.close()

    # 2) Admin reject lần 2 -> GET application trả lý do -> đăng ký lại lần 3 thành công
    rej_reason = "Bằng cấp chưa rõ dấu mộc xác nhận."
    r_rej = client.post(
        f"/api/v1/admin/experts/{pro_id}/review",
        headers=admin_headers,
        json={"decision": "rejected", "reason": rej_reason},
    )
    assert r_rej.status_code == 200, r_rej.text

    r_app = client.get("/api/v1/professionals/me/application", headers=headers)
    assert r_app.status_code == 200, r_app.text
    app_data = r_app.json()["data"]
    assert app_data["status"] == "rejected"
    assert app_data["review_reason"] == rej_reason

    r3 = client.post("/api/v1/professionals/register", headers=headers, json=_valid_extended_payload())
    assert r3.status_code == 201, r3.text
    assert r3.json()["data"]["status"] == "pending"

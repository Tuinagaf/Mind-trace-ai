"""Tests for detailed professional profile editing with mandatory Admin approval workflow."""

from __future__ import annotations

import json
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.deps import get_db
from app.core.encryption import encrypt_field
from app.core.security import create_access_token, get_password_hash
from app.main import app
from app.models.admin_role import UserRole
from app.models.base import Base
from app.models.professional import Professional
from app.models.system import Notification
from app.models.user import IdentityVault, User, UserRoleEnum


@pytest.fixture()
def approval_env(tmp_path):
    db_file = tmp_path / "pro_approval.db"
    engine = create_engine(f"sqlite:///{db_file}", connect_args={"check_same_thread": False})
    SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    def _override_db():
        db = SessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_db
    db = SessionLocal()

    expert_user = User(
        email_blind_index="hash_pro_approval_expert",
        hashed_password=get_password_hash("StrongPass@2026"),
        role="professional",
        is_active=True,
    )
    admin_user = User(
        email_blind_index="hash_pro_approval_admin",
        hashed_password=get_password_hash("StrongPass@2026"),
        role="admin",
        is_active=True,
    )
    db.add_all([expert_user, admin_user])
    db.flush()

    db.add(
        IdentityVault(
            user_id=expert_user.id,
            email_encrypted=encrypt_field("pro_approval_expert@example.com"),
            full_name_encrypted=encrypt_field("TS. Lê Minh Anh"),
        )
    )
    db.add(
        IdentityVault(
            user_id=admin_user.id,
            email_encrypted=encrypt_field("pro_approval_admin@example.com"),
            full_name_encrypted=encrypt_field("Quản trị viên"),
        )
    )

    db.add(UserRole(user_id=admin_user.id, role="ops_admin", granted_by=admin_user.id))
    db.add(UserRole(user_id=admin_user.id, role="expert_reviewer", granted_by=admin_user.id))

    pro = Professional(
        user_id=expert_user.id,
        title="ThS. Tâm lý lâm sàng Bản Gốc",
        bio="Tiểu sử gốc đã duyệt",
        introduction="Giới thiệu gốc",
        hourly_rate="500.000 VND",
        specializations_json=json.dumps(["Lo âu", "Giấc ngủ"], ensure_ascii=False),
        specialization_text="Tham vấn cá nhân",
        education="Thạc sĩ Tâm lý học lâm sàng",
        experience_years=5,
        workplace="Phòng tham vấn Gốc",
        languages="Tiếng Việt",
        approach="CBT",
        target_clients="Người trưởng thành",
        is_verified=True,
    )
    db.add(pro)
    db.commit()
    db.refresh(pro)

    expert_token = create_access_token(expert_user.id, role=expert_user.role)
    admin_token = create_access_token(admin_user.id, role=admin_user.role)

    client = TestClient(app)
    yield {
        "client": client,
        "db": db,
        "pro_id": pro.id,
        "expert_user_id": expert_user.id,
        "admin_user_id": admin_user.id,
        "expert_headers": {"Authorization": f"Bearer {expert_token}", "X-Client-Platform": "ios"},
        "admin_headers": {"Authorization": f"Bearer {admin_token}", "X-Client-Platform": "ios"},
    }

    db.close()
    app.dependency_overrides.clear()
    engine.dispose()


def test_pro_profile_update_requires_admin_approval_and_supports_reject_then_approve(approval_env):
    client = approval_env["client"]
    db = approval_env["db"]
    pro_id = approval_env["pro_id"]
    expert_h = approval_env["expert_headers"]
    admin_h = approval_env["admin_headers"]

    # 1. Expert submits detailed profile changes
    put_res = client.put(
        "/api/v1/professionals/me/profile",
        json={
            "title": "TS. Tâm lý lâm sàng Cập Nhật Mới",
            "education": "Tiến sĩ Tâm lý học lâm sàng - ĐHQG",
            "workplace": "Trung tâm Tham vấn Mind Care",
            "experience_years": 9,
            "hourly_rate": "700.000 VND",
            "specializations": ["CBT", "Giấc ngủ", "Căng thẳng nghề nghiệp"],
            "specialization_text": "Chuyên sâu về burnout và rối loạn giấc ngủ",
            "languages": "Tiếng Việt, Tiếng Anh",
            "approach": "CBT, Chánh niệm (MBCT), Trị liệu chấp nhận & cam kết (ACT)",
            "target_clients": "Sinh viên, Người đi làm, Doanh nhân",
            "bio": "Tiểu sử mới chi tiết hơn",
            "introduction": "## Phong cách làm việc\n\n- Lắng nghe không phán xét\n- Đồng hành thực tế",
        },
        headers=expert_h,
    )
    assert put_res.status_code == 200, put_res.text
    put_data = put_res.json()["data"]
    assert put_data["approval_status"] == "pending_approval"
    assert put_data["requires_admin_approval"] is True
    req_id = put_data["change_request"]["id"]

    # 2. Public expert detail MUST STILL show old approved data!
    pub_before = client.get(f"/api/v1/experts/{pro_id}")
    assert pub_before.status_code == 200, pub_before.text
    pub_before_data = pub_before.json()["data"]
    assert pub_before_data["title"] == "ThS. Tâm lý lâm sàng Bản Gốc"
    assert pub_before_data["experience_years"] == 5
    assert pub_before_data["languages"] == "Tiếng Việt"

    # 3. Admin sees the pending change request with accurate diff
    list_res = client.get("/api/v1/admin/experts/profile-changes?status=pending", headers=admin_h)
    assert list_res.status_code == 200, list_res.text
    items = list_res.json()["data"]
    assert len(items) == 1
    assert items[0]["id"] == req_id
    assert "title" in items[0]["changed_fields"]
    assert "languages" in items[0]["changed_fields"]
    assert "approach" in items[0]["changed_fields"]

    # 4. Reject without note -> 422
    bad_reject = client.post(
        f"/api/v1/admin/experts/profile-changes/{req_id}/review",
        json={"decision": "rejected", "note": "   "},
        headers=admin_h,
    )
    assert bad_reject.status_code == 422

    # 5. Reject with note -> public profile stays untouched
    rej_res = client.post(
        f"/api/v1/admin/experts/profile-changes/{req_id}/review",
        json={"decision": "rejected", "note": "Cần bổ sung tên cơ sở đào tạo rõ hơn."},
        headers=admin_h,
    )
    assert rej_res.status_code == 200, rej_res.text
    assert rej_res.json()["data"]["status"] == "rejected"

    # Re-reviewing rejected request -> 409
    dup_res = client.post(
        f"/api/v1/admin/experts/profile-changes/{req_id}/review",
        json={"decision": "approved"},
        headers=admin_h,
    )
    assert dup_res.status_code == 409

    pub_after_reject = client.get(f"/api/v1/experts/{pro_id}").json()["data"]
    assert pub_after_reject["title"] == "ThS. Tâm lý lâm sàng Bản Gốc"

    # 6. Expert resubmits and Admin approves
    resubmit = client.put(
        "/api/v1/professionals/me/profile",
        json={
            "title": "TS. Tâm lý lâm sàng Đã Bổ Sung",
            "languages": "Tiếng Việt, Tiếng Anh",
            "approach": "CBT, Chánh niệm (MBCT)",
            "target_clients": "Sinh viên, Người đi làm",
            "experience_years": 9,
            "introduction": "## Cam kết đồng hành\n\nThực hành khoa học dựa trên bằng chứng.",
        },
        headers=expert_h,
    )
    assert resubmit.status_code == 200
    req_id_2 = resubmit.json()["data"]["change_request"]["id"]
    assert req_id_2 != req_id

    app_res = client.post(
        f"/api/v1/admin/experts/profile-changes/{req_id_2}/review",
        json={"decision": "approved", "note": "Hồ sơ đầy đủ và chính xác."},
        headers=admin_h,
    )
    assert app_res.status_code == 200, app_res.text
    assert app_res.json()["data"]["status"] == "approved"

    # 7. Public expert profile AND /me/profile now reflect the approved changes
    pub_after_approve = client.get(f"/api/v1/experts/{pro_id}").json()["data"]
    assert pub_after_approve["title"] == "TS. Tâm lý lâm sàng Đã Bổ Sung"
    assert pub_after_approve["experience_years"] == 9
    assert pub_after_approve["languages"] == "Tiếng Việt, Tiếng Anh"
    assert pub_after_approve["approach"] == "CBT, Chánh niệm (MBCT)"
    assert pub_after_approve["target_clients"] == "Sinh viên, Người đi làm"
    assert "## Cam kết đồng hành" in pub_after_approve["introduction"]

    me_prof = client.get("/api/v1/professionals/me/profile", headers=expert_h).json()["data"]
    assert me_prof["pending_change_request"] is None
    assert me_prof["latest_change_request"]["status"] == "approved"
    assert me_prof["title"] == "TS. Tâm lý lâm sàng Đã Bổ Sung"

    # Verify notifications were sent to expert & admin
    db.expire_all()
    expert_notifs = db.query(Notification).filter(Notification.user_id == approval_env["expert_user_id"]).all()
    titles = {n.title for n in expert_notifs}
    assert "Hồ sơ chuyên gia đã được duyệt cập nhật" in titles
    assert "Yêu cầu cập nhật hồ sơ chưa được duyệt" in titles

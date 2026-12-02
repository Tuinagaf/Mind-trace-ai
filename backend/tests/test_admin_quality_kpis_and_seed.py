"""TDD tests for Đợt 4 (Mục e + h): Admin Quality KPIs & Idempotent E2E Demo Seed."""

from fastapi.testclient import TestClient

from app.core.database import Base, SessionLocal, engine
from app.main import app

Base.metadata.create_all(bind=engine)
client = TestClient(app)


def _login(email: str, password: str = "DemoPass123!"):
    res = client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": password},
        headers={"X-Client-Platform": "ios"},
    )
    assert res.status_code == 200, res.text
    payload = res.json()
    token = payload.get("access_token") or payload.get("data", {}).get("access_token")
    client.cookies.clear()
    return {"Authorization": f"Bearer {token}", "X-Client-Platform": "ios"}


def test_seed_demo_e2e_is_idempotent_and_powers_admin_quality_kpis():
    from scripts.seed_demo_e2e import DEMO_ADMIN_EMAIL, DEMO_USER_EMAIL, seed_demo_e2e

    db = SessionLocal()
    try:
        summary1 = seed_demo_e2e(db)
        summary2 = seed_demo_e2e(db)
    finally:
        db.close()

    assert summary1["user_id"] == summary2["user_id"]
    assert summary1["expert_user_id"] == summary2["expert_user_id"]
    assert summary1["admin_user_id"] == summary2["admin_user_id"]

    user_headers = _login(DEMO_USER_EMAIL)
    admin_headers = _login(DEMO_ADMIN_EMAIL)

    # Regular user forbidden on /admin/stats/quality
    forbid = client.get("/api/v1/admin/stats/quality", headers=user_headers)
    assert forbid.status_code == 403

    # Ops admin gets real operational quality KPIs
    q_res = client.get("/api/v1/admin/stats/quality", headers=admin_headers)
    assert q_res.status_code == 200
    q = q_res.json()["data"]
    assert q["experts_reviewed_total"] >= 2
    assert 0.0 < q["expert_approval_rate"] <= 1.0
    assert 0.0 <= q["expert_rejection_rate"] < 1.0
    assert q["avg_appeal_resolution_hours"] is not None
    assert q["avg_appeal_resolution_hours"] >= 0.0
    assert q["reports_resolved_total"] >= 1
    assert q["reports_resolved_within_24h_rate"] is not None
    assert q["appointment_completion_rate"] is not None

    # /admin/stats also embeds quality_metrics
    stats_res = client.get("/api/v1/admin/stats", headers=admin_headers)
    assert stats_res.status_code == 200
    assert "quality_metrics" in stats_res.json()["data"]

    # Demo user sees full closed-loop data (wellness signal, completed summary, reminder, knowledge)
    plan_res = client.get("/api/v1/wellness/plan", headers=user_headers)
    assert plan_res.status_code == 200
    assert "signal_decision" in plan_res.json()["data"]

    apts_res = client.get("/api/v1/appointments", headers=user_headers)
    assert apts_res.status_code == 200
    assert any(a.get("summary_shareable") for a in apts_res.json()["data"])

    rem_res = client.get("/api/v1/notifications/upcoming-reminders", headers=user_headers)
    assert rem_res.status_code == 200
    assert len(rem_res.json()["data"]["reminders"]) >= 1

    kb_res = client.get("/api/v1/knowledge")
    assert kb_res.status_code == 200
    assert len(kb_res.json()["data"]) >= 1

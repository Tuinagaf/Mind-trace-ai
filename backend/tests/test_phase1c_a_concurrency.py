"""Concurrency test for POST /api/v1/auth/refresh using threading.Barrier(2) on SQLite file DB."""

from concurrent.futures import ThreadPoolExecutor
import threading

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from app.core.database import Base
from app.core.deps import get_db
from app.core.encryption import compute_blind_index, encrypt_field
from app.core.security import get_password_hash
from app.main import app
from app.models.models import IdentityVault, RefreshToken, User


def test_concurrent_refresh_same_token_returns_200_same_pair_no_500(tmp_path):
    db_file = tmp_path / "refresh_concurrency.db"
    engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False, "timeout": 30},
    )

    @event.listens_for(engine, "connect")
    def _set_wal(dbapi_conn, _record):
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA journal_mode=WAL;")
        cur.execute("PRAGMA busy_timeout=5000;")
        cur.close()

    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    try:
        setup_db = TestingSessionLocal()
        user = User(
            id="conc-auth-user-1",
            email_blind_index=compute_blind_index("concauth@example.com"),
            hashed_password=get_password_hash("ConcAuth@2026"),
            role="USER",
            is_active=True,
            is_verified=True,
        )
        setup_db.add(user)
        setup_db.add(
            IdentityVault(
                user_id=user.id,
                full_name_encrypted=encrypt_field("Conc Auth"),
                email_encrypted=encrypt_field("concauth@example.com"),
            )
        )
        setup_db.commit()
        setup_db.close()

        client = TestClient(app)
        login_res = client.post(
            "/api/v1/auth/login",
            headers={"X-Client-Platform": "ios"},
            json={"email": "concauth@example.com", "password": "ConcAuth@2026"},
        )
        assert login_res.status_code == 200
        rt1 = login_res.json()["data"]["refresh_token"]

        pre_db = TestingSessionLocal()
        orig_row = pre_db.query(RefreshToken).first()
        assert orig_row is not None
        orig_family_id = orig_row.family_id
        pre_db.close()

        barrier = threading.Barrier(2)

        def _worker():
            local_client = TestClient(app)
            barrier.wait(timeout=5)
            return local_client.post(
                "/api/v1/auth/refresh",
                headers={"X-Client-Platform": "ios"},
                json={"refresh_token": rt1},
            )

        with ThreadPoolExecutor(max_workers=2) as pool:
            f1 = pool.submit(_worker)
            f2 = pool.submit(_worker)
            r1 = f1.result(timeout=10)
            r2 = f2.result(timeout=10)

        assert r1.status_code == 200
        assert r2.status_code == 200
        d1 = r1.json()["data"]
        d2 = r2.json()["data"]
        assert d1["access_token"] == d2["access_token"]
        assert d1["refresh_token"] == d2["refresh_token"]
        assert d1["refresh_token"] != rt1

        verify_db = TestingSessionLocal()
        rows = verify_db.query(RefreshToken).filter(RefreshToken.family_id == orig_family_id).all()
        assert len(rows) == 2
        active = [r for r in rows if not r.is_revoked]
        revoked = [r for r in rows if r.is_revoked]
        assert len(active) == 1
        assert len(revoked) == 1
        assert revoked[0].replaced_by_id == active[0].id
        verify_db.close()
    finally:
        app.dependency_overrides.clear()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()

"""Tests for UserRepository.create_user profile attachment and seed_database."""

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.core.database import Base
from app.repositories.user_repository import UserRepository
from app.seed import seed_database


def test_create_user_attaches_profile(tmp_path):
    """create_user phải gắn profile vào user ngay sau khi tạo."""
    db_file = tmp_path / "test_create_user.db"
    engine = create_engine(f"sqlite:///{db_file}", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    Session = sessionmaker(bind=engine)
    db = Session()
    try:
        user = UserRepository.create_user(
            db=db,
            email="seed_unit@example.com",
            hashed_password="hashed_pw_dummy",
            full_name="Test User",
        )
        assert user.profile is not None
        assert user.profile.user_id == user.id
    finally:
        db.close()


def test_seed_database_on_clean_db(tmp_path, monkeypatch):
    """seed_database() chạy trên DB sạch không lỗi và gắn avatar_url cho demo_user.profile."""
    db_file = tmp_path / "test_seed.db"
    engine = create_engine(f"sqlite:///{db_file}", connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    TestSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    import app.seed as seed_mod

    monkeypatch.setattr(seed_mod, "SessionLocal", TestSession)
    seed_database()

    db = TestSession()
    try:
        demo_user = UserRepository.find_by_email(db, "demo@mindtrace.ai")
        assert demo_user is not None
        assert demo_user.profile is not None
        assert demo_user.profile.avatar_url
    finally:
        db.close()

from pathlib import Path


BACKEND_DIR = Path(__file__).resolve().parent.parent


def test_no_dead_async_db_definitions():
    db_src = (BACKEND_DIR / "app" / "core" / "database.py").read_text(encoding="utf-8")
    for symbol in (
        "async_engine",
        "AsyncSessionLocal",
        "get_async_db",
        "_build_async_database_url",
    ):
        assert symbol not in db_src, f"Dead async DB symbol still present in database.py: {symbol}"


def test_requirements_has_no_asyncpg():
    req_src = (BACKEND_DIR / "requirements.txt").read_text(encoding="utf-8")
    assert "asyncpg" not in req_src, "Unused asyncpg dependency still present in requirements.txt"

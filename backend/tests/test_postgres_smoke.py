import os
import pytest
from sqlalchemy import create_engine, inspect

from app.core.database import Base
import app.models  # noqa: F401


def test_postgres_schema_and_core_tables():
    pg_url = os.getenv("DATABASE_URL_PG", "").strip()
    if not pg_url:
        pytest.skip("DATABASE_URL_PG not set; skipping PostgreSQL smoke test")

    engine = create_engine(pg_url)
    try:
        Base.metadata.create_all(bind=engine)
        tables = set(inspect(engine).get_table_names())
    finally:
        engine.dispose()

    expected = {
        "users",
        "identity_vault",
        "journal_entries",
        "screening_scales",
        "support_contacts",
        "expert_consents",
    }
    missing = expected - tables
    assert not missing, f"Missing core tables on PostgreSQL: {missing}"

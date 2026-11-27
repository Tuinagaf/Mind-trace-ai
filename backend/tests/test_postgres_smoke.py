import os
from pathlib import Path
import subprocess
import sys
import pytest
from sqlalchemy import create_engine, inspect


def test_postgres_migrations_and_core_tables():
    pg_url = os.getenv("DATABASE_URL_PG", "").strip()
    if not pg_url:
        pytest.skip("DATABASE_URL_PG not set; skipping PostgreSQL smoke test")

    backend_dir = Path(__file__).resolve().parents[1]
    env = dict(os.environ)
    env["DATABASE_URL"] = pg_url

    proc = subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "head"],
        cwd=str(backend_dir),
        env=env,
        capture_output=True,
        text=True,
    )
    assert proc.returncode == 0, f"alembic upgrade head failed: {proc.stderr}"

    engine = create_engine(pg_url)
    try:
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

"""Tests cho Migration 0009 (analytics_subjects + view small-cell) trên analytics.db riêng."""

from datetime import datetime, timezone
import os
import subprocess
import sys

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.exc import IntegrityError


def _upgrade_analytics_db(db_path: str) -> None:
    backend_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
    env = os.environ.copy()
    env["DATABASE_URL"] = f"sqlite:///{db_path}"
    subprocess.run(
        [sys.executable, "-m", "alembic", "stamp", "0008_ai_gateway_audit"],
        cwd=backend_dir,
        env=env,
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    subprocess.run(
        [sys.executable, "-m", "alembic", "upgrade", "0009_analytics_subjects"],
        cwd=backend_dir,
        env=env,
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )


def test_subject_id_must_be_64_lowercase_hex(tmp_path):
    db_file = tmp_path / "analytics_ck.db"
    _upgrade_analytics_db(str(db_file))
    engine = create_engine(f"sqlite:///{db_file}")

    with engine.begin() as conn:
        for bad_id in ("not-hex", "a" * 63, "A" * 64, "g" * 64):
            with pytest.raises(IntegrityError):
                with conn.begin_nested():
                    conn.execute(
                        text(
                            "INSERT INTO analytics_subjects (subject_id, updated_at) "
                            "VALUES (:sid, :ts)"
                        ),
                        {"sid": bad_id, "ts": datetime.now(timezone.utc).isoformat()},
                    )
    engine.dispose()


def test_analytics_summary_view_suppresses_under_10_subjects(tmp_path):
    db_file = tmp_path / "analytics_view.db"
    _upgrade_analytics_db(str(db_file))
    engine = create_engine(f"sqlite:///{db_file}")

    now_iso = datetime.now(timezone.utc).isoformat()
    with engine.begin() as conn:
        for i in range(9):
            conn.execute(
                text(
                    "INSERT INTO analytics_subjects "
                    "(subject_id, age_band, province, weekly_mood_avg, updated_at) "
                    "VALUES (:sid, '25-29', 'Đà Nẵng', 3.5, :ts)"
                ),
                {"sid": f"{i:064x}", "ts": now_iso},
            )
        for i in range(10, 20):
            conn.execute(
                text(
                    "INSERT INTO analytics_subjects "
                    "(subject_id, age_band, province, weekly_mood_avg, updated_at) "
                    "VALUES (:sid, '25-29', 'Hà Nội', 4.0, :ts)"
                ),
                {"sid": f"{i:064x}", "ts": now_iso},
            )

        rows = conn.execute(
            text("SELECT age_band, province, subject_count FROM analytics_summary_by_band")
        ).fetchall()
        provinces = {r[1]: r[2] for r in rows}
        assert "Đà Nẵng" not in provinces
        assert provinces["Hà Nội"] == 10
    engine.dispose()


def test_subject_id_hex64_boundary_cases(tmp_path):
    db_file = tmp_path / "analytics_ck_bounds.db"
    _upgrade_analytics_db(str(db_file))
    engine = create_engine(f"sqlite:///{db_file}")
    now_iso = datetime.now(timezone.utc).isoformat()

    with engine.begin() as conn:
        # 63 ký tự hex -> từ chối
        with pytest.raises(IntegrityError):
            with conn.begin_nested():
                conn.execute(
                    text("INSERT INTO analytics_subjects (subject_id, updated_at) VALUES (:sid, :ts)"),
                    {"sid": "a" * 63, "ts": now_iso},
                )
        # 65 ký tự hex -> từ chối
        with pytest.raises(IntegrityError):
            with conn.begin_nested():
                conn.execute(
                    text("INSERT INTO analytics_subjects (subject_id, updated_at) VALUES (:sid, :ts)"),
                    {"sid": "a" * 65, "ts": now_iso},
                )
        # 64 ký tự có 'g' (không phải hex) -> từ chối
        with pytest.raises(IntegrityError):
            with conn.begin_nested():
                conn.execute(
                    text("INSERT INTO analytics_subjects (subject_id, updated_at) VALUES (:sid, :ts)"),
                    {"sid": ("a" * 63) + "g", "ts": now_iso},
                )
        # 64 ký tự hex hợp lệ -> chấp nhận
        conn.execute(
            text("INSERT INTO analytics_subjects (subject_id, updated_at) VALUES (:sid, :ts)"),
            {"sid": "0123456789abcdef" * 4, "ts": now_iso},
        )
        cnt = conn.execute(text("SELECT COUNT(*) FROM analytics_subjects")).scalar_one()
        assert cnt == 1
    engine.dispose()

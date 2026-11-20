"""Normalize legacy tz_name aliases (e.g. Asia/Saigon -> Asia/Ho_Chi_Minh) in SQLite emotion_checkins."""

import sqlite3
import sys
from pathlib import Path
from zoneinfo import ZoneInfo

CANONICAL_ALIASES = {
    "Asia/Saigon": "Asia/Ho_Chi_Minh",
}


def normalize_db(db_path: Path) -> tuple[int, int]:
    conn = sqlite3.connect(str(db_path))
    cur = conn.cursor()
    rows = cur.execute(
        "SELECT id, tz_name FROM emotion_checkins WHERE tz_name IS NOT NULL"
    ).fetchall()
    updated = 0
    for row_id, tz_name in rows:
        try:
            key = ZoneInfo(tz_name).key or tz_name
        except Exception:
            continue
        canonical = CANONICAL_ALIASES.get(key, key)
        if canonical != tz_name:
            cur.execute(
                "UPDATE emotion_checkins SET tz_name = ? WHERE id = ?",
                (canonical, row_id),
            )
            updated += 1
    conn.commit()
    conn.close()
    return len(rows), updated


if __name__ == "__main__":
    target = Path(sys.argv[1]) if len(sys.argv) > 1 else Path("mind_trace_0005_test.db")
    scanned, updated = normalize_db(target)
    print(f"DB: {target} | scanned={scanned} | updated={updated}")

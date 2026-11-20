"""Backfill tz_name='Asia/Ho_Chi_Minh', tz_source='backfilled_default', và local_day cho emotion_checkins cũ."""

import argparse
from datetime import datetime, timezone
import os
import sqlite3
from zoneinfo import ZoneInfo

DEFAULT_TZ = "Asia/Ho_Chi_Minh"


def backfill_local_day(db_path: str) -> dict[str, int]:
    if os.path.basename(db_path) == "mind_trace.db":
        raise SystemExit("Từ chối backfill trực tiếp trên mind_trace.db gốc; chỉ chạy trên bản sao.")

    tz = ZoneInfo(DEFAULT_TZ)
    conn = sqlite3.connect(db_path)
    cur = conn.cursor()

    rows = cur.execute(
        "SELECT id, created_at FROM emotion_checkins WHERE tz_source = 'unknown' AND local_day IS NULL"
    ).fetchall()

    updates = []
    for row_id, created_at_raw in rows:
        if isinstance(created_at_raw, str):
            dt = datetime.fromisoformat(created_at_raw)
        else:
            dt = created_at_raw
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        local_day = dt.astimezone(tz).date().isoformat()
        updates.append((DEFAULT_TZ, local_day, "backfilled_default", row_id))

    cur.executemany(
        "UPDATE emotion_checkins SET tz_name = ?, local_day = ?, tz_source = ? WHERE id = ?",
        updates,
    )
    conn.commit()

    counts = dict(
        cur.execute("SELECT tz_source, COUNT(*) FROM emotion_checkins GROUP BY tz_source").fetchall()
    )
    conn.close()
    print(f"BACKFILLED_ROWS: {len(updates)}")
    print(f"COUNTS_BY_TZ_SOURCE: {counts}")
    return counts


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--db", required=True, help="Đường dẫn tới file SQLite bản sao")
    args = parser.parse_args()
    backfill_local_day(args.db)

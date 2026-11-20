"""Benchmark POST /api/v1/ai/chat qua uvicorn + httpx trên bản sao SQLite."""

import argparse
import math
import os
import socket
import subprocess
import sys
import time
from pathlib import Path

import httpx


def _pick_free_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def _percentile(sorted_values: list[float], pct: float) -> float:
    if not sorted_values:
        return 0.0
    if len(sorted_values) == 1:
        return sorted_values[0]
    rank = (pct / 100.0) * (len(sorted_values) - 1)
    lo = math.floor(rank)
    hi = math.ceil(rank)
    if lo == hi:
        return sorted_values[lo]
    return sorted_values[lo] + (sorted_values[hi] - sorted_values[lo]) * (rank - lo)


def _wait_for_server(base_url: str, proc: subprocess.Popen[bytes], timeout_s: float = 15.0) -> None:
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        if proc.poll() is not None:
            raise RuntimeError(f"uvicorn thoát sớm với mã {proc.returncode}")
        try:
            res = httpx.get(f"{base_url}/health", timeout=1.0)
            if res.status_code == 200:
                return
        except httpx.HTTPError:
            pass
        time.sleep(0.15)
    raise TimeoutError("Hết thời gian chờ uvicorn khởi động")


def run_benchmark(db_path: str, rounds: int, message: str, email: str, password: str) -> None:
    resolved_db = Path(db_path).resolve()
    if resolved_db.name == "mind_trace.db":
        raise SystemExit("Từ chối benchmark trực tiếp trên mind_trace.db gốc; chỉ chạy trên bản sao.")
    if not resolved_db.exists():
        raise SystemExit(f"Không tìm thấy file DB: {resolved_db}")
    if rounds < 1:
        raise SystemExit("--rounds phải >= 1")

    backend_dir = Path(__file__).resolve().parent.parent
    port = _pick_free_port()
    base_url = f"http://127.0.0.1:{port}"

    env = os.environ.copy()
    env["DATABASE_URL"] = f"sqlite:///{resolved_db}"

    proc = subprocess.Popen(
        [
            sys.executable,
            "-m",
            "uvicorn",
            "app.main:app",
            "--host",
            "127.0.0.1",
            "--port",
            str(port),
            "--log-level",
            "warning",
        ],
        cwd=str(backend_dir),
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.PIPE,
    )

    try:
        _wait_for_server(base_url, proc)
        common_headers = {
            "X-Client-Platform": "web",
            "X-Client-Version": "1.0.0",
        }
        with httpx.Client(base_url=base_url, timeout=10.0) as client:
            login_res = client.post(
                "/api/v1/auth/login",
                headers=common_headers,
                json={"email": email, "password": password},
            )
            if login_res.status_code != 200:
                raise RuntimeError(f"Đăng nhập thất bại: HTTP {login_res.status_code}")

            login_payload = login_res.json()
            access_token = login_payload["data"]["access_token"]
            auth_headers = {
                **common_headers,
                "Authorization": f"Bearer {access_token}",
            }

            warmup_res = client.post(
                "/api/v1/ai/chat",
                headers=auth_headers,
                json={"message": message},
            )
            if warmup_res.status_code != 200:
                raise RuntimeError(f"Warmup thất bại: HTTP {warmup_res.status_code}")

            conversation_id = warmup_res.json()["data"]["conversation_id"]
            latencies_ms: list[float] = []
            for _ in range(rounds):
                t0 = time.perf_counter()
                res = client.post(
                    "/api/v1/ai/chat",
                    headers=auth_headers,
                    json={"message": message, "conversation_id": conversation_id},
                )
                elapsed_ms = (time.perf_counter() - t0) * 1000.0
                if res.status_code != 200:
                    raise RuntimeError(f"Request thất bại: HTTP {res.status_code}")
                latencies_ms.append(elapsed_ms)

        sorted_ms = sorted(latencies_ms)
        p50 = _percentile(sorted_ms, 50.0)
        p95 = _percentile(sorted_ms, 95.0)
        print(f"DB: {resolved_db.name}")
        print(f"WARMUP: 1 (HTTP 200)")
        print(f"ROUNDS: {rounds} (HTTP 200)")
        print(f"MIN_MS: {sorted_ms[0]:.2f}")
        print(f"P50_MS: {p50:.2f}")
        print(f"P95_MS: {p95:.2f}")
        print(f"MAX_MS: {sorted_ms[-1]:.2f}")
    finally:
        proc.terminate()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait(timeout=5)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Benchmark POST /api/v1/ai/chat qua uvicorn + httpx.")
    parser.add_argument("--db", required=True, help="Đường dẫn tới bản sao SQLite DB")
    parser.add_argument("--rounds", type=int, default=20, help="Số vòng đo sau warmup (mặc định: 20)")
    parser.add_argument("--message", default="Hôm nay tôi thấy hơi mệt", help="Tin nhắn mẫu")
    parser.add_argument("--email", default="demo@mindtrace.ai", help="Email tài khoản test")
    parser.add_argument("--password", default="MindTrace@2026", help="Mật khẩu tài khoản test")
    args = parser.parse_args()
    run_benchmark(args.db, args.rounds, args.message, args.email, args.password)

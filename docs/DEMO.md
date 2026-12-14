# Hướng dẫn chạy cục bộ bằng Docker — Mind Trace AI

> **Lưu ý:** Toàn bộ biến môi trường chạy cục bộ đã được hợp nhất vào **1 file duy nhất `.env`** ở thư mục gốc (không cần file `.env.demo` riêng).

## 1. Yêu cầu hệ thống

- **Docker Desktop** (hỗ trợ `docker compose`).
- **Python 3** hoặc **OpenSSL** (để sinh khóa bí mật ngẫu nhiên).

## 2. Chuẩn bị file môi trường `.env`

Sao chép file mẫu `.env.example` thành `.env` (tuyệt đối **không commit** `.env` lên Git):

```bash
cp .env.example .env
```

Sinh khóa ngẫu nhiên cho từng khóa mật (`POSTGRES_PASSWORD`, `REDIS_PASSWORD`, `SECRET_KEY`, `BLIND_INDEX_KEY`, `CURSOR_SIGNING_KEY`, `ANALYTICS_SECRET`, `AUDIT_HASH_KEY`, `COMMUNITY_HMAC_KEY`) và `FIELD_ENCRYPTION_KEY`:

```bash
openssl rand -hex 32
python3 -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

## 3. Khởi chạy và quản lý bằng Docker Compose

Docker Compose tự động nạp file `.env` ở thư mục gốc:

- **Khởi chạy đầy đủ stack (PostgreSQL + Redis + Backend + Frontend):**
  ```bash
  docker compose up -d --build
  ```
- **Hoặc giữ nguyên volume dữ liệu local cũ (`demo_pg_data`):**
  ```bash
  docker compose -f docker-compose.demo.yml up -d
  ```
- **Kiểm tra trạng thái & logs:**
  ```bash
  docker compose ps
  docker compose logs -f backend
  ```
- **Dừng dịch vụ:**
  ```bash
  docker compose down
  ```

## 4. Kiểm tra dịch vụ

- **Health Backend:** `curl -s http://localhost:8000/health` (kỳ vọng `status: "healthy"`).
- **Web App:** `http://localhost:3000/login`

## 5. Tài khoản Demo tự động seed (`AUTO_SEED_DEMO=true`)

| Vai trò | Email | Mật khẩu |
|---|---|---|
| **Người dùng** | `demo.user@mindtrace.app` | `DemoPass123!` |
| **Chuyên gia** | `demo.expert@mindtrace.app` | `DemoPass123!` |
| **Quản trị viên (`ops_admin`)** | `demo.admin@mindtrace.app` | `DemoPass123!` |

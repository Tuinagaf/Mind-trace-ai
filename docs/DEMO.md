# Hướng dẫn chạy Demo nội bộ — Mind Trace AI

> **Cảnh báo quan trọng:**
> - Bản demo này **chỉ sử dụng dữ liệu tổng hợp (synthetic)**, tuyệt đối **không nhập thông tin cá nhân thật (PII)** hoặc dữ liệu lâm sàng thật.
> - Hệ thống đang chạy ở chế độ `ENV=development`.
> - Trợ lý AI sử dụng **AI mock** (không kết nối mô hình sản xuất).
> - Số hotline hiển thị trong cấu hình chưa được xác minh chính thức (chỉ dùng số khẩn cấp mặc định `115` làm fallback).
> - Các thang điểm sàng lọc chưa được hội đồng chuyên môn phê duyệt cho mục đích chẩn đoán y khoa.

## 1. Yêu cầu hệ thống

- **Docker Desktop** (đã cài đặt và đang chạy, hỗ trợ `docker compose`).
- **Python 3** (để sinh các khóa ngẫu nhiên).

## 2. Chuẩn bị file môi trường `.env.demo`

Sao chép file mẫu `.env.demo.example` thành `.env.demo` (tuyệt đối **không commit** `.env.demo` lên Git):

```bash
cp .env.demo.example .env.demo
```

Sinh khóa ngẫu nhiên cho **từng biến** trong `.env.demo` bằng lệnh:

```bash
python3 -c "import secrets;print(secrets.token_urlsafe(48))"
```

Chạy lệnh trên nhiều lần để lấy giá trị riêng biệt cho từng biến (`DEMO_PG_PASSWORD`, `JWT_SECRET_KEY`, `FIELD_ENCRYPTION_KEY`, `BLIND_INDEX_KEY`, `CURSOR_SIGNING_KEY`, `ANALYTICS_SECRET`, `AUDIT_HASH_KEY`, `IDEMPOTENCY_SECRET`). Không dùng lại cùng một khóa giữa các biến hoặc các môi trường.

## 3. Khởi chạy và quản lý bằng Docker Compose

Luôn truyền cờ `--env-file .env.demo` cho mọi lệnh `docker compose`:

- **Khởi chạy (build & up):**
  ```bash
  docker compose -f docker-compose.demo.yml --env-file .env.demo up -d --build
  ```
- **Kiểm tra trạng thái container:**
  ```bash
  docker compose -f docker-compose.demo.yml --env-file .env.demo ps
  ```
- **Xem logs:**
  ```bash
  docker compose -f docker-compose.demo.yml --env-file .env.demo logs -f backend
  ```
- **Dừng và dọn dẹp:**
  ```bash
  docker compose -f docker-compose.demo.yml --env-file .env.demo down
  ```

## 4. Kiểm tra dịch vụ

- **Kiểm tra health backend:**
  ```bash
  curl -s http://localhost:8000/health
  ```
  Kỳ vọng trả về `status: "healthy"`.

- **Kiểm tra cấu hình ứng dụng:**
  ```bash
  curl -s http://localhost:8000/api/v1/app/config
  ```
  Kỳ vọng `crisis_hotlines` có số `"115"`, `is_fallback: true`, `hotlines_verified: false`.

## 5. Đăng nhập giao diện Demo

- Mở trình duyệt tại: `http://localhost:3000/login`
- Đăng nhập bằng tài khoản demo được seed sẵn: `demo@mindtrace.ai` (sử dụng mật khẩu seed nội bộ).

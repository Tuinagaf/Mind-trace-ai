# 🌿 Mind Trace AI — Nền Tảng Chăm Sóc Sức Khỏe Tinh Thần Toàn Diện (Web & Mobile)

**Mind Trace AI** là nền tảng chăm sóc sức khỏe tinh thần ưu tiên tiếng Việt (*Vietnamese-first AI-powered mental wellness platform*), vận hành đồng bộ trên **Web (Next.js 14)**, **Mobile App (React Native / Expo)** và **Backend API (FastAPI + PostgreSQL 16 + Redis 7)**.

Hệ thống kết nối khép kín từ theo dõi cảm xúc đa nguồn theo thời gian thực, sàng lọc tâm lý chuẩn hóa, trợ lý AI đồng hành có RAG & bộ lọc an toàn khủng hoảng, lộ trình tự chăm sóc thích ứng, cộng đồng chia sẻ có kiểm duyệt AI, cho tới mạng lưới chuyên gia tâm lý với lịch kiểu Google Calendar, thanh toán tạm giữ Escrow và cổng quản trị vận hành RBAC.

---

## 🛡️ Nguyên Tắc An Toàn, Quyền Riêng Tư & Giới Hạn Y Khoa

1. **Không chẩn đoán y khoa (Non-diagnostic):** Các thang đo **DASS-21**, **PHQ-4**, **PHQ-9**, **GAD-7**, **PSS-10** và phân tích AI chỉ mang tính hỗ trợ tự theo dõi, tuyệt đối không thay thế chẩn đoán hay điều trị của bác sĩ chuyên khoa.
2. **Chấm điểm chuẩn tắc cố định:** Toàn bộ điểm sàng lọc được tính bằng thuật toán chuẩn tắc (*Rule-based Scoring*); AI không bao giờ tự ý sửa điểm chuẩn hóa.
3. **Ngắt mạch khủng hoảng (Crisis Circuit Breaker):** Khi phát hiện tín hiệu tự hại/khủng hoảng trong trò chuyện AI hoặc câu hỏi sàng lọc, hệ thống ngắt gọi LLM và trả phản hồi hỗ trợ khẩn cấp cố định kèm đường dây nóng:
   - 📞 **Tổng đài Hỗ trợ Tâm lý / Bảo vệ Trẻ em:** `1900 599 930` / `111`
   - 🚑 **Cấp cứu Y tế:** `115`
4. **Bảo vệ dữ liệu cá nhân (Nghị định 13/2023/NĐ-CP):**
   - Dữ liệu định danh (`IdentityVault`), nhật ký riêng tư (`JournalEntry`), bộ nhớ AI (`UserMemory`) và ghi chú riêng tư chuyên gia được **mã hóa mức trường bằng Fernet (AES-128-CBC + HMAC-SHA256)**.
   - Tra cứu email dùng **Blind Index (HMAC-SHA256)** tách biệt khóa; ẩn danh cộng đồng dùng **HMAC** riêng.
   - Cơ chế đồng thuận tường minh (`UserConsent`) khi chia sẻ dữ liệu cho AI hoặc chia sẻ tóm tắt hồ sơ với chuyên gia.

---

## ✨ Hệ Sinh Thái Tính Năng (3 Không Gian Hoạt Động)

### 1. Không gian Người dùng (`Web` & `Mobile App`)
- **Tổng quan & Biểu đồ Đa nguồn Realtime:**
  - Check-in cảm xúc hằng ngày (tối đa 2 lần/ngày, cách nhau ≥ 8 giờ theo múi giờ người dùng `X-Timezone`).
  - **Biểu đồ Xu hướng & Biểu đồ Tròn Phân bổ Cảm xúc** (7 ngày / 30 ngày) tổng hợp realtime từ **5 nguồn dữ liệu**: *Điểm danh cảm xúc*, *Trò chuyện AI*, *Phân tích cảm xúc AI*, *Nhật ký cảm xúc* và *Bài test tâm lý*. Tự động tính chính xác khi đủ nguồn và ước chừng mượt mà khi mới có một phần dữ liệu.
  - Bảng tóm tắt nguồn gây căng thẳng chủ đạo (tự động hạ mức khi người dùng chia sẻ đã giảm áp lực).
- **Trợ lý AI Đồng hành & Phân tích Cảm xúc Sâu:**
  - Tích hợp **Gemini Key Pool** xoay vòng key tự động + **RAG** truy xuất Kho Kiến thức đã xuất bản + hội thoại multi-turn chuẩn.
  - Hỏi sâu phân tích cảm xúc tương tác theo từng câu trả lời, tự tạo gợi ý lộ trình chăm sóc cá nhân và chia sẻ bài tập phù hợp một cách tự nhiên.
- **Sàng lọc Tâm lý chuẩn hóa:** DASS-21 (đầy đủ 21 câu theo 3 trục Trầm cảm – Lo âu – Căng thẳng), PHQ-4, PHQ-9, GAD-7, PSS-10.
- **Lộ trình Chăm sóc Thích ứng Đa nguồn:**
  - Bộ tổng hợp tín hiệu đa nguồn (`signal_aggregator` + `decide_plan_adjustment`) đọc đồng thời cảm xúc 7 ngày, check-in năng lượng, kết quả sàng lọc gần nhất và lịch sử hoàn thành bài tập.
  - Thư viện bài tập chi tiết kèm video YouTube nhúng, đồng hồ đếm ngược dẫn nhịp, gợi ý theo buổi trong ngày, chế độ `Hôm nay mệt` và `Tạm nghỉ`.
- **Kết nối Chuyên gia, Đặt lịch & Phiên Tham vấn 1-1:**
  - Trang hồ sơ chuyên gia kiểu LinkedIn, bộ lọc tách bạch **Online (0đ / Có phí)** và **Trực tiếp (Offline)**, đặt nhiều khung giờ liên tiếp.
  - **Thanh toán Escrow QR Admin & sẵn sàng SePay Webhook:** Chuyển khoản qua mã QR kho trung gian của Admin → giữ tiền `HELD_IN_ESCROW` → chỉ giải ngân khi cả hai xác nhận tham gia (`user_checked_in_at` & `expert_checked_in_at`).
  - **Phiên Live & Quản lý Quá giờ (Overtime):** Đồng hồ đếm ngược, cảnh báo hết giờ, cơ chế tạm dừng chat giữ nguyên ngữ cảnh (`PAUSED_BETWEEN_SESSIONS`), tính phí quá giờ theo block (3 phút ân hạn + block 5 phút) và khóa đặt lịch mới khi còn dư nợ quá giờ.
  - Hiển thị trực quan trạng thái lịch (sắp tới / đã qua giảm opacity + nhắc đánh giá / bị hủy tô đỏ kèm lý do), hệ thống đánh giá xác thực chống spam/bom review.
- **Cộng đồng Chia sẻ & Nhắn tin Realtime (SSE):**
  - Bảng tin kiểu Reddit hỗ trợ đăng nhiều ảnh, ẩn danh an toàn, thẻ `#KiếnThức` có duyệt & gắn tên chuyên gia/admin, lưu bài viết, bình luận lồng nhau.
  - Trang cá nhân tùy biến quyền riêng tư theo từng trường & từng bạn bè; tìm kiếm & gợi ý kết bạn; báo cáo người dùng kèm minh chứng đoạn chat.
  - Chat 1-1 **realtime qua SSE** (User ↔ User và User ↔ Chuyên gia) hỗ trợ gửi ảnh/video, chia sẻ bài tập & bài viết trực tiếp trong khung chat.
- **Nhật ký & Tự khám phá:** Nhật ký riêng tư mã hóa, rút bài Tarot chiêm nghiệm, Thần số học.

### 2. Không gian Chuyên gia (`Professional Portal`)
- Chuyển đổi tức thì giữa chế độ **Người dùng ↔ Chuyên gia** (đồng bộ chuông thông báo).
- **Lịch làm việc kiểu Google Calendar:** Xem theo Tuần / Ngày / Danh sách, tạo khung giờ lẻ hoặc lặp lại theo 3 chế độ (*đến khi thay đổi*, *theo số tuần 1–12*, *theo khoảng ngày*), phân màu theo loại tham vấn (`CHAT_FREE`, `CALL_PAID`, `OFFLINE_PAID`), quản lý ngày nghỉ.
- **Hủy lịch có kiểm soát:** Bắt buộc hủy trước giờ hẹn tối thiểu 12 giờ + lý do rõ ràng (AI chấm điểm lý do và cảnh báo lên `ops_admin` nếu bất thường).
- **Phân tích Khách hàng đã cấp quyền:** Xem xu hướng cảm xúc, check-in, sàng lọc, lịch sử buổi hẹn, ghi chú chia sẻ & ghi chú riêng tư mã hóa.
- **Quản lý Hồ sơ & Tài khoản nhận tiền:** Cập nhật thông tin chuyên môn & bằng cấp chứng minh (bằng cấp ẩn khỏi công khai, chỉ Admin thẩm định; mọi chỉnh sửa hồ sơ qua quy trình duyệt), cấu hình STK/QR nhận giải ngân, thống kê doanh thu & tỷ lệ khách quay lại.

### 3. Không gian Quản trị (`Admin Portal` — RBAC)
- Phân quyền chi tiết (`ops_admin`, `moderator`, `analyst`) tách trang chức năng độc lập.
- **Thẩm định Chuyên gia & Chỉnh sửa Hồ sơ:** Xem đối chiếu bằng cấp/minh chứng bảo mật, phê duyệt/từ chối, xử lý kháng cáo.
- **Đối soát Tài chính Escrow, Tranh chấp & Chính sách động:** Cấu hình QR trung gian Escrow & SePay, xử lý tranh chấp (hỗ trợ chia tỷ lệ `PARTIAL_SPLIT`), xử lý cảnh báo hủy lịch bất thường, mở khóa công nợ, giám sát phiên treo.
- **Kiểm duyệt Cộng đồng & AI Quét Độc Hại:** Xử lý báo cáo bài viết/người dùng, công tắc bật/tắt AI tự động quét nội dung độc hại.
- **Quản lý Kho Kiến thức, Thống kê Vận hành & Audit Logs:** Xuất bản bài kiến thức (đồng bộ RAG), theo dõi DAU/WAU/MAU, Retention D1/D7/D30, KPI xử lý báo cáo 24h và nhật ký kiểm toán.

---

## 📂 Cấu Trúc Monorepo

```text
mind-trace-ai/
├── backend/                     # Python 3.12, FastAPI, SQLAlchemy 2.0, Alembic (39 migrations)
│   ├── app/
│   │   ├── api/v1/              # 27 router nhóm chức năng + SSE realtime + SePay webhook
│   │   ├── core/                # Config, Security/JWT, Fernet Encryption, Redis Rate Limit, Startup Checks
│   │   ├── models/              # Domain models (User, Clinical, Companion, Wellness, Professional, Social, Admin)
│   │   ├── repositories/        # Tầng truy vấn dữ liệu tách biệt
│   │   └── services/            # AI RAG, Composite Analytics, Adaptive Wellness, Escrow/Timer, AI Cancel Grader
│   ├── alembic/versions/        # Schema migrations (head: 0039_credentials_bank_sepay)
│   ├── scripts/seed_demo_e2e.py # Script seed kịch bản demo end-to-end đầy đủ
│   ├── tests/                   # Bộ kiểm thử pytest (SQLite & PostgreSQL + Golden Snapshots)
│   └── Dockerfile
├── frontend/                    # Next.js 14 (App Router, standalone), TypeScript, Tailwind CSS, React Query, Recharts
│   ├── src/
│   │   ├── app/                 # Public, (auth), (protected) User / Professional / Admin routes
│   │   ├── components/          # Warm Daylight & Dark Mode Calm Wellness UI components
│   │   ├── features/            # AuthContext, SpaceContext, Notifications
│   │   └── lib/                 # Typed API clients & Vitest test suite (84 files / 275 tests)
│   └── Dockerfile
├── mobile/                      # React Native + Expo SDK 58 + Expo Router (iOS & Android)
│   ├── app/                     # (auth), onboarding, (user), (pro), expert/[id], consultation/[id], features/*
│   └── src/                     # Auto-LAN/HTTPS API client, ThemeContext, Toast/Notifications, Motion primitives
├── shared/                      # Dùng chung giữa Web & Mobile (copy tiếng Việt, design tokens)
├── deploy/                      # Hạ tầng production Azure VPS
│   ├── Caddyfile                # Reverse proxy HTTPS Let's Encrypt tự động + SSE (flush_interval -1)
│   └── setup-azure-vps.sh       # Script bootstrap Ubuntu 24.04 (Swap 2GB, UFW, Docker, Cron Backup)
├── .github/workflows/
│   ├── ci.yml                   # 4 job CI bắt buộc: backend, backend-postgres, frontend, forbidden-colors
│   └── deploy.yml               # CD tự động: build GHCR images & SSH deploy lên Azure VPS khi merge main
├── docker-compose.yml           # Chạy full-stack cục bộ (PostgreSQL + Redis + Backend + Frontend)
├── docker-compose.demo.yml      # Chạy local giữ nguyên volume dữ liệu cũ (demo_pg_data)
├── docker-compose.prod.yml      # Stack production (Caddy + Postgres + Redis + GHCR Backend/Frontend)
├── .env.example                 # Mẫu biến môi trường chuẩn duy nhất cho Local & Docker
└── .env.prod.example            # Mẫu biến môi trường chuẩn cho Production (Azure VPS)
```

---

## ⚙️ Cấu Trúc Biến Môi Trường (`.env`) Chuẩn Hóa

Toàn bộ cấu hình được tổ chức gọn theo nguyên tắc **Single Source of Truth** (chỉ commit các file `*.example`, mọi file `.env` thật đều nằm trong `.gitignore`):

| File | Mục đích | Khi nào dùng |
|---|---|---|
| [`.env.example`](.env.example) → `.env` | Cấu hình tập trung duy nhất cho **Local & Docker Compose** (DB, Redis, Encryption, Gemini, Cloudinary, SePay) | Luôn dùng khi chạy `docker compose up -d` |
| [`.env.prod.example`](.env.prod.example) → `/opt/mindtrace/.env.prod` | Cấu hình **Production** (`ENV=production`, `APP_DOMAIN`, đầy đủ khóa đáp ứng `startup_checks.py`) | Dùng trên Azure VPS với `docker-compose.prod.yml` |
| [`backend/.env.example`](backend/.env.example) | Mẫu tối giản chạy `uvicorn` trực tiếp ngoài Docker | Chỉ dùng khi debug Backend standalone |
| [`frontend/.env.example`](frontend/.env.example) | Biến `BACKEND_URL` cho Next.js server rewrite | Chỉ dùng khi chạy `npm run dev` ngoài Docker |
| [`mobile/.env.example`](mobile/.env.example) → `mobile/.env` | Cấu hình `EXPO_PUBLIC_API_BASE_URL` (để trống khi chạy LAN vì app tự dò IP Expo Metro) | Trỏ domain HTTPS thật khi deploy server |

---

## 🚀 Hướng Dẫn Khởi Chạy Cục Bộ (Quick Start)

### Cách 1: Chạy trọn bộ bằng Docker Compose (Khuyên dùng)

```bash
# 1. Tạo file .env từ mẫu và điền khóa bí mật / GEMINI_API_KEYS
cp .env.example .env

# 2. Khởi chạy PostgreSQL 16 + Redis 7 + Backend (tự migrate Alembic) + Frontend
docker compose up -d --build

# 3. Kiểm tra trạng thái & health
docker compose ps
curl -s http://localhost:8000/health
```

- **Web App:** `http://localhost:3000`
- **Backend API & Swagger (dev):** `http://localhost:8000/docs`
- *(Nếu muốn tiếp tục dùng volume dữ liệu demo sẵn có trên máy: `docker compose -f docker-compose.demo.yml up -d`)*

### Cách 2: Chạy Mobile App (Expo Go trên iOS / Android)

```bash
cd mobile
npm install
npx expo start
```

- Khi chạy trên cùng Wi-Fi với máy chạy Docker, Mobile tự động dò IP LAN từ Expo Metro và kết nối tới cổng `8000` (không cần sửa IP khi đổi mạng).
- Khi đã deploy lên server HTTPS, chỉ cần đặt `EXPO_PUBLIC_API_BASE_URL=https://<your-domain>` trong `mobile/.env`.

### Cách 3: Chạy Standalone không dùng Docker

```bash
# Backend
cd backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
alembic upgrade head
uvicorn app.main:app --reload --port 8000

# Frontend (terminal khác)
cd frontend
npm ci
cp .env.example .env.local
npm run dev
```

---

## 🔑 Tài Khoản Demo Mặc Định (`AUTO_SEED_DEMO=true`)

Khi khởi chạy ở môi trường phát triển có bật `AUTO_SEED_DEMO=true`, script `backend/scripts/seed_demo_e2e.py` tự động nạp sẵn bộ dữ liệu kiểm thử end-to-end:

| Vai trò | Email | Mật khẩu |
|---|---|---|
| **Người dùng (USER)** | `demo.user@mindtrace.app` | `DemoPass123!` |
| **Chuyên gia đã xác minh (PRO)** | `demo.expert@mindtrace.app` | `DemoPass123!` |
| **Quản trị viên (`ops_admin`)** | `demo.admin@mindtrace.app` | `DemoPass123!` |

---

## 🧪 Kiểm Thử & CI/CD

### Chạy kiểm thử cục bộ
```bash
# Backend (pytest)
cd backend && COMMUNITY_HMAC_KEY=ci_test_community_hmac_key_only_for_ci pytest -q

# Frontend (Vitest + TypeScript + Build)
cd frontend && npm test -- --run && npx tsc --noEmit && npm run build

# Mobile (TypeScript)
cd mobile && npx tsc --noEmit
```

### Luồng CI/CD Tự Động lên Azure VPS (Gói Azure for Students)
1. **CI (`.github/workflows/ci.yml`):** Mọi Pull Request và push lên `main` đều bắt buộc vượt qua **4/4 job**:
   - `CI/backend` (pytest trên SQLite)
   - `CI/backend-postgres` (Alembic migration + pytest trên PostgreSQL 16 thật)
   - `CI/frontend` (275 Vitest tests + TypeScript + Next.js production build)
   - `CI/forbidden-colors` (kiểm tra vệ sinh hệ thống màu Calm Wellness)
2. **CD (`.github/workflows/deploy.yml`):** Ngay khi `CI` đạt 4/4 xanh trên `main`:
   - Tự động build & push 2 Docker images (`mind-trace-ai-backend`, `mind-trace-ai-frontend`) lên **GitHub Container Registry (GHCR)** — không bao giờ tốn RAM build trên VPS 1–2 GB.
   - Tự động đồng bộ `docker-compose.prod.yml` + `deploy/Caddyfile`, SSH vào Azure VPS kéo image mới, chạy `alembic upgrade head`, kiểm tra `/health` và dọn image cũ.
3. **Cài đặt nhanh Azure VPS Ubuntu 24.04 (1 lệnh):**
   ```bash
   curl -fsSL https://raw.githubusercontent.com/Tuinagaf/Mind-trace-ai/main/deploy/setup-azure-vps.sh | sudo bash -s -- <your-domain>
   ```
   Sau đó cập nhật `GEMINI_API_KEYS` trong `/opt/mindtrace/.env.prod`, dán deploy SSH public key vào `/home/deploy/.ssh/authorized_keys` và cấu hình GitHub Secrets (`VPS_HOST`, `VPS_USER=deploy`, `VPS_SSH_KEY`).

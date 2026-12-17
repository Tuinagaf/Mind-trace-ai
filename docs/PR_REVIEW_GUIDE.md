# Hướng dẫn AI Review PR trước khi Merge lên `main` (CD Product)

Tài liệu này định nghĩa quy trình chuẩn để chủ repo (`@Tuinagaf`) dùng AI (Antigravity) kiểm tra kỹ mọi Pull Request (đặc biệt từ `@thuannehe`) trước khi merge vào `main` — vì merge vào `main` sẽ kích hoạt [deploy.yml](../.github/workflows/deploy.yml) build và deploy thẳng lên Azure VPS.

---

## 1. Cách sử dụng nhanh

Khi có PR mới (ví dụ PR `#12`), mở Antigravity trong workspace `mind-trace-ai` và nhắn:

> **"Dựa theo `docs/PR_REVIEW_GUIDE.md`, hãy review kỹ PR #12 xem có hợp với dự án và an toàn để merge lên `main` không."**

---

## 2. Quy trình AI phải thực hiện khi Review PR

### Bước 1: Thu thập dữ liệu PR & trạng thái CI
Chạy các lệnh sau để lấy đầy đủ ngữ cảnh (không đoán từ tiêu đề PR):
```bash
gh pr view <PR_NUMBER> --json title,body,author,baseRefName,headRefName,files,additions,deletions
gh pr checks <PR_NUMBER>
gh pr diff <PR_NUMBER>
```

### Bước 2: Đối chiếu 6 nhóm tiêu chí bắt buộc

1. **An toàn y tế & Quyền riêng tư ([RULE.md](./RULE.md) mục 1–2 — MỨC ƯU TIÊN CAO NHẤT):**
   - Có làm sai lệch logic tính điểm PHQ-9/GAD-7 hoặc cờ `is_crisis_signal` ở Backend không?
   - Có gửi dữ liệu định danh trực tiếp (DI: họ tên, SĐT, email, CCCD, ngày sinh, địa chỉ) ra AI ngoài không? Mọi lời gọi Gemini phải đi qua `privacy_gateway`.
   - Có log dữ liệu cá nhân, nội dung nhật ký, tin nhắn, điểm sàng lọc, hay lộ secret/API key/file `.env` trong code không?
   - `is_private` của nhật ký và kết quả sàng lọc có luôn bị ép `true` ở Backend không?

2. **Contract-First & Kiến trúc ([RULE.md](./RULE.md) mục 4–6, 8):**
   - Nếu có thêm/sửa endpoint, query param, hoặc response schema: đã cập nhật [API_CONTRACT.md](./API_CONTRACT.md) trong cùng PR chưa?
   - Backend có giữ đúng 4 tầng (`api/v1/` → `services/` → `repositories/` → `models/` & `schemas/`) không? Router có gọi trực tiếp DB/ORM không? Schema input có `extra="forbid"` không?
   - Frontend/Mobile có gọi trực tiếp DB hay dùng `mockData.ts` thay cho API thật không?

3. **Ngôn ngữ & Giao diện ([RULE.md](./RULE.md) mục 3 & 4.4):**
   - Có hardcode chuỗi tiếng Việt trong component thay vì đưa vào [vi.ts](../shared/copy/vi.ts) không?
   - Có dùng màu cấm hoặc phá vỡ palette Warm Daylight trong `shared/tokens/colors.ts` không?

4. **Database & Migration trên Production ([RULE.md](./RULE.md) mục 6.3 & [MIGRATION_RUNBOOK.md](./MIGRATION_RUNBOOK.md)):**
   - Nếu có thay đổi model: đã tạo file Alembic migration chưa? (Cấm dùng `Base.metadata.create_all()`).
   - Migration có hàm `downgrade()` đầy đủ và an toàn cho dữ liệu đang chạy trên Production (không `DROP COLUMN`/`ALTER` phá vỡ dữ liệu cũ mà chưa xử lý)?

5. **Tác động tới CD Production & Mobile:**
   - Thay đổi có ảnh hưởng tới [docker-compose.prod.yml](../docker-compose.prod.yml), [Caddyfile](../deploy/Caddyfile), [startup_checks.py](../backend/app/core/startup_checks.py), hoặc biến môi trường `.env.prod` trên VPS không? Nếu thêm biến môi trường mới, đã có giá trị mặc định an toàn hoặc cập nhật `.env.prod.example` chưa?
   - Nếu PR có sửa `mobile/`: lưu ý CI trong [ci.yml](../.github/workflows/ci.yml) **chưa chạy check cho `mobile/`**, cần kiểm tra kỹ hơn hoặc yêu cầu kết quả test cục bộ từ tác giả.

6. **Chất lượng code & Phạm vi thay đổi:**
   - PR có sửa lan sang file không liên quan (ví dụ sửa `.env`, xóa comment/doc không liên quan, thêm dependency thừa)?
   - Có lỗi logic, race condition, N+1 query, hay lỗ hổng phân quyền (thiếu kiểm tra `resource.user_id == current_user.id` / RBAC) không?

---

## 3. Định dạng báo cáo AI phải trả về

AI kết thúc bằng một báo cáo ngắn gọn gồm 4 phần:

1. **Tóm tắt thay đổi:** PR làm gì, chạm những module nào (`backend/`, `frontend/`, `mobile/`, `docs/`, hạ tầng).
2. **Trạng thái CI & Rủi ro Production:** 4 job CI (`backend`, `backend-postgres`, `frontend`, `forbidden-colors`) đã xanh chưa; có migration hoặc biến môi trường mới ảnh hưởng VPS không.
3. **Danh sách vấn đề (nếu có):** Phân loại rõ `BLOCKER` (vi phạm `RULE.md` / bảo mật / hỏng prod), `WARNING` (thiếu test, thiếu contract, code smell), `NOTE` (gợi ý nhỏ), kèm đường dẫn file và dòng cụ thể.
4. **Khuyến nghị cuối cùng:** Chỉ chọn 1 trong 3 mức:
   - **`SAFE TO MERGE`** — Đạt toàn bộ tiêu chí, có thể bấm Merge.
   - **`REQUEST CHANGES`** — Cần `thuannehe` sửa các điểm `BLOCKER`/`WARNING` trước khi merge.
   - **`HOLD — MANUAL CHECK NEEDED`** — Cần bạn tự kiểm tra thêm (ví dụ migration prod, biến `.env.prod` trên VPS, hoặc test `mobile/`).

# DECISIONS.md — Nhật Ký Quyết Định Kỹ Thuật & Pháp Lý (Mind Trace AI)

> Tài liệu này ghi lại các quyết định chính thức tương ứng với bảng mục 11 trong [docs/RULE.md](./docs/RULE.md).
> **Nguyên tắc:** Không xóa dòng cũ khi thay đổi; ghi thêm quyết định mới kèm ngày và lý do. Không ghi giá trị khóa bí mật thật vào file này.

---

## 1. Quản Lý Khóa Bí Mật (Secrets Management)

| Hạng mục | Vị trí lưu chính | Bản dự phòng | Ngày ghi nhận | Ghi chú |
|---|---|---|---|---|
| `FIELD_ENCRYPTION_KEY (dev)` | 1Password, vault `"MindTrace"`, mục `"FIELD_ENCRYPTION_KEY (dev)"` | Sổ giấy trong két | 2026-11-20 | File cục bộ nằm tại `backend/.env` (đã `.gitignore`, không commit). |

---

## 2. Bảng Quyết Định Kiến Trúc & Pháp Lý (D-01 → D-06)

| Mã | Nội dung | Quyết định hiện tại | Trạng thái | Người chịu trách nhiệm | Ngày |
|---|---|---|---|---|---|
| **D-01** | Framework Mobile | React Native với Expo (managed workflow) và Expo Dev Client | **Đã chốt** | Project Lead | 2026-11-20 |
| **D-02** | Hạ tầng Redis | Redis qua Docker Compose (dev và prod) cho rate limit, cache dashboard (TTL 60s), khóa idempotency tạm (TTL 24h) | **Đã chốt**; chờ triển khai | Project Lead & DevOps | 2026-11-20 |
| **D-03** | Phạm vi Offline | Hỗ trợ offline cho check-in cảm xúc và nhật ký; đồng bộ qua `POST /api/v1/sync/batch` | **Đã chốt**; chờ triển khai | Project Lead | 2026-11-20 |
| **D-04** | Nhà cung cấp AI | Google Gemini qua `privacy_gateway` ở Backend (chỉ dùng gói có DPA, không huấn luyện trên dữ liệu người dùng) | **Đã chọn**; chờ xác nhận gói & DPA | Project Lead & Pháp lý | 2026-11-20 |
| **D-05** | Số đường dây nóng | Giữ tạm `1900 599 930` và `115` | **Giữ tạm, CHƯA xác minh** (chặn phát hành thật nếu chưa đối chiếu) | Project Lead | 2026-11-20 |
| **D-06** | Chính sách lưu trữ & sao lưu | Áp dụng bảng thời hạn tại `RULE.md` mục 12 | **Đề xuất**; chờ Pháp lý xác nhận | Project Lead & Pháp lý | 2026-11-20 |

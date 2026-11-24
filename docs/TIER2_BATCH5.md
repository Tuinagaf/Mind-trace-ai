# Kiểm kê Tầng 2 Đợt 5 — Màn Cài đặt (`/settings`)

## 1. Khối UI trên `frontend/src/app/(protected)/settings/page.tsx`
- **Tiêu đề (`h1`)**: Cài Đặt & Quyền Riêng Tư.
- **Khối Quyền riêng tư (Consent)**: dùng `div.astra-card`, 3 `<input type="checkbox">` tự viết (`analytics`, `ai_journal_analysis`, `clinical_export`).
- **Khối Xuất dữ liệu & Xóa tài khoản**: dùng `div.astra-card`, 2 `<button>` tự viết (nút tải JSON và nút xóa tài khoản).
- **Khối Hồ sơ**: chưa có trên `/settings`.
- **Copy debt**: `19` dòng hardcode theo `measure-copy-debt.mjs`.

## 2. Endpoint Backend hiện có & Khoảng trống
- **Đã có**:
  - `GET /api/v1/me/consents` & `PUT /api/v1/me/consents` (`backend/app/api/v1/consents.py`)
  - `GET /api/v1/auth/me` (`backend/app/api/v1/auth.py`)
- **Khoảng trống backend (cần bổ sung ở Bước 4 trước khi nối UI)**:
  - `DELETE /api/v1/auth/account` (xóa `identity_vault` + nội dung cá nhân trong 1 transaction, giữ `ai_gateway_audit` không chứa nội dung theo retention 365 ngày).
  - `GET /api/v1/me/export` (xuất JSON dữ liệu của chính user, giải mã, không gồm hash mật khẩu và không gồm nội dung audit, trả header `Content-Disposition`).

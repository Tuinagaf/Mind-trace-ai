# RULE.md — Quy Định Vận Hành & Phân Quyền Kỹ Thuật Dự Án Mind Trace AI

> **Vai trò ban hành:** Project Lead
> **Phiên bản:** 1.3
> **Tài liệu liên quan:** [REFACTORING_PLAN.md](./REFACTORING_PLAN.md) | [API_CONTRACT.md](./docs/API_CONTRACT.md) | [DECISIONS.md](./DECISIONS.md)
> **Cấu trúc repo:** `backend/`, `frontend/` (Web Next.js), `mobile/` (React Native + Expo), `shared/` (tokens và copy dùng chung), `docs/` (contract và tài liệu kỹ thuật)

---

## 0. Thứ tự ưu tiên khi tài liệu mâu thuẫn

1. RULE.md mục 1 và mục 2 (An toàn y tế và Quyền riêng tư). Không ai được vượt qua.
2. `API_CONTRACT.md`. Đây là nguồn sự thật cho mọi endpoint và schema.
3. RULE.md các mục còn lại.
4. REFACTORING_PLAN.md. Đây chỉ là lộ trình, không phải luật.

Khi phát hiện mâu thuẫn, người phát hiện mở issue gắn nhãn `doc-conflict` và không tự quyết định.

---

## 1. Quy Định Chung (Bắt buộc với mọi thành viên)

1. **Một nguồn sự thật.** Mọi thay đổi endpoint, tham số, schema phải cập nhật `API_CONTRACT.md` trong cùng Pull Request (PR) với code Backend. Frontend và Mobile chỉ được gọi các endpoint có trong contract.
2. **Không đi đường tắt.**
   - Cấm Web hoặc Mobile kết nối trực tiếp vào SQLite (`mind_trace.db`), PostgreSQL, hoặc Redis.
   - Cấm dùng `mockData.ts` trong luồng chính sau khi endpoint tương ứng đã có trong contract.
3. **Điểm số và phát hiện khủng hoảng do Backend quyết định.**
   - Điểm PHQ-9 và GAD-7 chỉ được tính bằng thuật toán cố định ở Backend. Frontend và Mobile không tự tính điểm, không tự suy ra mức độ.
   - Cờ `is_crisis_signal: true` do Backend trả về. Cờ này được bật khi câu 9 của PHQ-9 có điểm lớn hơn 0, hoặc khi bộ lọc từ khóa tự hại phát hiện tín hiệu trong Chat hoặc phân tích cảm xúc.
4. **Hiển thị khủng hoảng ở mọi màn hình.**
   - Khi nhận `is_crisis_signal: true` từ bất kỳ endpoint nào, Web và Mobile hiển thị ngay hộp thoại cảnh báo có đường dây nóng. Không chờ người dùng chuyển màn hình.
   - Số đường dây nóng lấy từ `GET /api/v1/app/config`. App đóng gói sẵn một bộ số dự phòng trong code để dùng khi không tải được config. Bộ số dự phòng do Project Lead duyệt và phải khớp với giá trị phía server.
   - Số hiện dùng: **`1900 599 930`** (hỗ trợ sức khỏe tâm thần) và **`115`** (cấp cứu). **Hai số này chưa được xác minh từ nguồn chính thức.** Trước khi phát hành, Project Lead phải đối chiếu và ghi kết quả vào `DECISIONS.md` (mã D-05). Nếu D-05 chưa hoàn tất, **cấm phát hành bản chạy thật** (không tính bản nội bộ kiểm thử).
5. **Nhật ký và kết quả sàng lọc luôn riêng tư.** `is_private` luôn là `true`. Backend từ chối giá trị khác `true`.
6. **Không hứa điều không kiểm chứng được.** Giao diện không được ghi "chữa khỏi", "chẩn đoán", hay con số hiệu quả chưa đo lường.
7. **Trợ lý AI luôn được gắn nhãn.** Mọi màn hình trò chuyện và phân tích cảm xúc hiển thị rõ đây là trợ lý AI, không phải chuyên gia y tế.

---

## 2. Quy Định Quyền Riêng Tư & Dữ Liệu Cá Nhân (Bắt buộc với mọi team)

Vi phạm mục này được coi là lỗi nghiêm trọng và phải dừng merge.

1. **Phân loại dữ liệu.**
   - **Định danh trực tiếp (DI):** họ tên, số điện thoại, email, CCCD, ngày sinh, địa chỉ chi tiết. Chỉ lưu ở bảng `identity_vault` đã mã hóa mức trường.
   - **Sức khỏe nhạy cảm (SH):** điểm sàng lọc, nội dung nhật ký, check-in cảm xúc, lịch hẹn, tin nhắn AI.
   - **Giả danh (PS):** `subject_id`, nhóm tuổi, tỉnh thành, số liệu tổng hợp. Dùng cho phân tích.
2. **Không gửi DI sang AI bên ngoài.** Mọi lời gọi Gemini đi qua `privacy_gateway` ở Backend (xem mục 14). Web và Mobile không gọi AI trực tiếp.
3. **Không lưu dữ liệu cá nhân dạng văn bản thuần trên thiết bị.** Cấm file `.md`, `.json`, `.csv` chứa dữ liệu cá nhân trên máy người dùng. Token và khóa mã hóa nằm trong kho bảo mật của hệ điều hành.
4. **Không ghi log dữ liệu cá nhân.** Log chỉ được chứa `request_id`, `user_id` đã băm, và mã lỗi. Cấm log nội dung nhật ký, tin nhắn, họ tên, số điện thoại, ngày sinh, email, điểm sàng lọc.
5. **Thần số học không lưu ngày sinh.** Endpoint `POST /api/v1/numerology/calculate` xử lý ngày sinh trong bộ nhớ, trả kết quả, không ghi vào database và không ghi log.
6. **Thông báo đẩy không chứa dữ liệu cá nhân.** Nội dung push chung chung, ví dụ "Bạn có một nhắc nhở mới".
7. **Tài khoản demo.** Chỉ tồn tại ở môi trường không phải production. Thông tin đăng nhập demo nằm trong biến môi trường hoặc file seed, không ghi vào code hoặc tài liệu.
8. **Đồng ý tách biệt.** Mọi xử lý phân tích và chia sẻ AI phải kiểm tra consent của người dùng. Khi consent bị rút, dừng xử lý mới ngay lập tức.
9. **Bí mật không vào repo.** Khóa mã hóa, `ANALYTICS_SECRET`, API key Gemini không được commit. Dùng biến môi trường hoặc secret manager.
10. **Dữ liệu thật không dùng ở môi trường phát triển.** Dev dùng dữ liệu tổng hợp hoặc dữ liệu giả.

---

## 3. Ngôn Ngữ & Nội Dung

1. Giao diện người dùng, thông báo lỗi, và nội dung cảnh báo đều bằng **tiếng Việt có dấu**.
2. Chuỗi hiển thị lưu trong `shared/copy/vi.ts`. Cấm hardcode chuỗi tiếng Việt trực tiếp trong component.
3. Dùng "bạn" để gọi người dùng. Không dùng thuật ngữ y khoa trong giao diện.
4. Mọi kết quả sàng lọc hiển thị kèm dòng: _"Kết quả này không thay thế chẩn đoán của chuyên gia y tế."_
5. Tên biến, tên file, commit message, comment kỹ thuật dùng tiếng Anh hoặc tiếng Việt theo quy ước của từng module, nhưng phải nhất quán trong cùng file.

---

## 4. Luật Cho Team Frontend Web (`frontend/`)

### 4.1. Phạm vi

- **Được sửa:** `frontend/src/app/**`, `frontend/src/components/**`, `frontend/src/features/**`, `frontend/src/lib/apiClient.ts`, `frontend/src/lib/utils.ts`, `frontend/src/types/**`, `frontend/src/middleware.ts`, `frontend/tailwind.config.ts`, `frontend/package.json`, và phần tokens/copy trong `shared/` (phối hợp với Mobile).
- **Cấm sửa:** `backend/**`, `mobile/**`, file hạ tầng, `docs/API_CONTRACT.md`. Nếu thiếu thông tin trong contract, mở yêu cầu cho Backend Team.

### 4.2. Xác thực trên Web

1. **Refresh token** nằm trong cookie `refresh_token`: HTTP-only, `Secure` (production), `SameSite=Lax`, `Path=/api/v1/auth`. JavaScript không đọc được cookie này.
2. **Cookie gợi ý phiên** `session_hint`: không HTTP-only, giá trị `"1"`, `Path=/`, `SameSite=Lax`, `Secure` (production). Cookie này **không chứa bí mật**, chỉ để middleware của Next.js biết có phiên hay không. Lý do cần cookie này: `refresh_token` có path hẹp nên trình duyệt không gửi nó tới các trang giao diện.
3. **Access token** nhận từ response và giữ trong bộ nhớ (state của `AuthContext`). Không lưu trong `localStorage` hay `sessionStorage`.
4. Khi tải lại trang, `AuthContext` gọi `POST /api/v1/auth/refresh` (không cần body, trình duyệt tự gửi cookie) để lấy access token mới. Nếu thất bại, chuyển về `/login`.
5. Mọi request ghi (POST, PATCH, DELETE), cùng với `/auth/refresh` và `/auth/logout`, phải gửi header `X-CSRF-Token` khớp với cookie `csrf_token` (không HTTP-only).
6. `apiClient.ts` dùng `credentials: "include"` và tự gắn `Authorization: Bearer <access_token>` khi có token.
7. Khi gặp `401`, `apiClient` gọi refresh **một lần** (dùng một promise chung để tránh nhiều lần refresh song song). Nếu refresh thất bại, xóa state và chuyển về `/login`.

### 4.3. Auth Gate

1. Người chưa đăng nhập không bao giờ thấy Dashboard (`/`). `middleware.ts` chỉ kiểm tra cookie `session_hint` và chuyển hướng về `/login`. Đây là kiểm tra giao diện, không phải kiểm tra quyền. Backend luôn là nơi quyết định quyền truy cập.
2. `(protected)/layout.tsx` có AuthGuard để kiểm tra lại state từ `AuthContext`.
3. **Không** gán `DEMO_USER` tự động. Nút "Trải nghiệm nhanh (Demo)" chỉ xuất hiện trên `/login` khi build không phải production, và chỉ chạy khi người dùng bấm.

### 4.4. Thiết kế "Warm Daylight"

- **Cấm:** nền tối neon (`#0B0916`, `#6457E8`, `#FFCB24`, `#49C8DC`), `cosmic-bg-glow`, `backdrop-filter` nặng, viền phát sáng, nút gradient rực rỡ. Chỉ dùng `danger.soft` cho cảnh báo khủng hoảng và lỗi xác thực, không dùng cho cảnh báo thông thường.
- **Bắt buộc:** lấy token từ `shared/tokens/colors.ts`. Nền `#FAF8F5`, thẻ `#FFFFFF` và `#F3EFE9`, primary `#4A6B5D`, accent `#C98A6B` và `#6B8CAE`, chữ `#232925` và `#646D67`, viền `#E6E1D8` 1px.
- Chữ nội dung đạt WCAG AA (tương phản tối thiểu 4.5:1). Báo cáo tỉ lệ thực tế trong PR.
- Dashboard tối đa 3 khối chính.

### 4.5. Dữ liệu

- Dữ liệu lấy qua React Query, dùng `gcTime` ngắn cho dữ liệu sức khỏe.
- Không lưu dữ liệu sức khỏe vào Web Storage.
- Không dùng `mockData.ts` trong luồng chính sau khi endpoint tương ứng đã có trong contract.

---

## 5. Luật Cho Team Mobile App (`mobile/`, React Native + Expo)

### 5.1. Phạm vi và nền tảng (D-01, đã chốt)

- **Được sửa:** toàn bộ `mobile/**`, và phần tokens/copy trong `shared/` (phối hợp với Frontend Web).
- **Cấm sửa:** `backend/**`, `frontend/**`, cấu hình hạ tầng.
- **Nền tảng:** Expo managed workflow, chạy bằng **Expo Dev Client**. Không dùng Expo Go cho bản chạy thật, vì Expo Go không hỗ trợ đầy đủ các module mã hóa và bảo mật.
- **Phiên bản Expo SDK** ghi trong `DECISIONS.md` khi khởi tạo dự án. Cập nhật SDK định kỳ, không để SDK hết hỗ trợ.
- **Native module mới:** phải được đánh giá và ghi vào `DECISIONS.md` trước khi cài. Chỉ chuyển sang React Native CLI thuần khi có native module bắt buộc mà Expo không hỗ trợ, và phải có quyết định mới.

### 5.2. Xác thực và lưu trữ

1. Mọi request cần đăng nhập gắn header `Authorization: Bearer <access_token>`. Không dùng cookie.
2. `access_token` và `refresh_token` lưu bằng `expo-secure-store` (dùng Keychain trên iOS và Keystore trên Android). Cấm `AsyncStorage` và mọi kho không mã hóa.
3. Khi gặp `401`:
   - Gọi `POST /api/v1/auth/refresh` với `refresh_token` trong body, **một lần**. Các request khác xếp hàng chờ kết quả.
   - Refresh thành công: lưu cặp token mới (token rotation).
   - Refresh thất bại, hoặc nhận mã `AUTH_TOKEN_REUSED`: xóa toàn bộ token và cache cục bộ, đưa về màn hình đăng nhập.
4. Khi đăng xuất: gọi `POST /api/v1/auth/logout`, sau đó xóa token và cache cục bộ, dù request thành công hay không. Xem quy tắc cảnh báo dữ liệu chưa đồng bộ ở mục 13.5.
5. **Chặn chụp màn hình và xem trước:** bật `FLAG_SECURE` trên Android (qua config plugin hoặc `expo-screen-capture`) cho màn hình nhật ký và sàng lọc. Trên iOS, che nội dung khi chuyển app (app switcher). Kiểm tra cách làm đúng theo tài liệu của SDK đang dùng.
6. **Cache cục bộ dữ liệu sức khỏe:** mã hóa bằng SQLCipher thông qua cấu hình của `expo-sqlite` (kiểm tra tài liệu của SDK đang dùng). Khóa mã hóa lưu trong `expo-secure-store`, không hardcode.

### 5.3. Tối ưu dữ liệu và băng thông

1. Danh sách dài (cộng đồng, nhật ký, tin nhắn, thông báo) **bắt buộc** dùng `cursor` và `limit`. Cấm `offset`.
2. `GET /api/v1/questionnaires` và `GET /api/v1/professionals` hỗ trợ `ETag`. Gửi `If-None-Match` và xử lý `304 Not Modified`.
3. Gửi `Accept-Encoding: gzip`.
4. Gửi header `X-Client-Platform`, `X-Client-Version`, `Accept-Language: vi`, `X-Timezone` ở mọi request.

### 5.4. Khởi động và thông báo

1. Khi mở app, gọi `GET /api/v1/app/config`:
   - Nếu `X-Client-Version` thấp hơn `min_supported_version`, server trả `426`. App hiển thị màn hình bắt buộc cập nhật.
   - Lưu số đường dây nóng để dùng cho cảnh báo. Nếu không tải được, dùng bộ số dự phòng trong code.
2. Sau khi đăng nhập và người dùng đồng ý nhận thông báo, gọi `POST /api/v1/devices/register`. Thông báo qua `expo-notifications`.
3. Khi đăng xuất, gọi `DELETE /api/v1/devices/{device_id}` để hủy đăng ký thiết bị.

### 5.5. Xử lý response

- Parse mọi response theo Envelope v1.1 trong contract. Có một bộ parser và error handler dùng chung.
- Xử lý mã lỗi theo bảng trong contract mục 1.4.

---

## 6. Luật Cho Team Backend & Database (`backend/`)

### 6.1. Phạm vi

- **Được sửa:** `backend/**` và `docs/API_CONTRACT.md`.
- **Cấm sửa:** `frontend/src/**`, `mobile/**`.

### 6.2. Kiến trúc 4 tầng

1. **`api/v1/` (Router):** chỉ validate input bằng schema, gọi Service, trả Output schema. **Cấm** import model hay gọi `db.query`, `select`.
2. **`services/`:** chứa logic nghiệp vụ: chấm điểm, phát hiện khủng hoảng, kiểm tra quyền sở hữu (`resource.user_id == current_user.id`), RBAC. Không viết SQL thô.
3. **`repositories/`:** nơi duy nhất làm việc với Session và ORM model. Truy vấn có quan hệ bắt buộc dùng `selectinload` hoặc `joinedload`.
4. **`models/` và `schemas/`:** không trả ORM model ra response. Schema input bật `extra="forbid"`.
5. **`privacy_gateway/`:** nơi duy nhất gọi Gemini. Xem mục 14.

### 6.3. Database và Migration

1. Cấm `Base.metadata.create_all()` ở mọi môi trường từ Giai đoạn 1 trở đi. Mọi thay đổi đi qua Alembic.
2. Bảng hoặc truy vấn mới theo `user_id` và thời gian phải có index `(user_id, created_at DESC)`.
3. Mỗi migration phải có hàm `downgrade` và được test trên bản sao database trước khi merge.
4. Cấm chạy migration thử trên database thật của người dùng.
5. Cấm dữ liệu DI trong schema `analytics`.

### 6.4. Xác thực và bảo mật

1. Cấm mọi fallback đăng nhập ngầm, kể cả `demo_user` trong `get_current_user()`. Thiếu token hoặc token sai trả `401`.
2. Access token sống 30 phút. Refresh token sống 30 ngày, lưu dạng băm, có rotation và phát hiện tái sử dụng (contract mục 3.3).
3. Rate limit cho `/auth/*`, `/ai/*`, và các endpoint tạo dữ liệu. Bộ đếm lưu trong Redis (D-02).
4. Khi `ENV=production`: tắt `/docs`, `/redoc`, `/openapi.json`. CORS chỉ cho các origin đã liệt kê.
5. Lỗi chưa xử lý: ghi log chi tiết ở server kèm `request_id`, trả thông báo an toàn cho client. Không lộ SQL hay stack trace.
6. Ghi audit log cho mọi lần đọc dữ liệu nhạy cảm, **đồng bộ trong cùng transaction**. Không đưa vào BackgroundTasks.

### 6.5. Quy trình

1. Không merge nếu chưa cập nhật `API_CONTRACT.md` và chưa pass toàn bộ `pytest`.
2. Thay đổi về auth, mã hóa, consent, analytics, hoặc đồng bộ offline cần **hai reviewer**, trong đó có Project Lead.

---

## 7. Quy Trình Git và Review

1. Không commit trực tiếp lên `main`. Mỗi task làm trên nhánh `feature/<team>-<mô-tả>` hoặc `refactor/<phase>-<mô-tả>`.
2. Mỗi PR có: mục đích, danh sách file thay đổi, kết quả test, và xác nhận đã cập nhật contract (nếu có thay đổi API).
3. PR chạm vào `backend/app/core/`, `backend/alembic/`, `backend/app/privacy_gateway/`, `backend/app/services/sync*`, hoặc `frontend/src/middleware.ts` cần hai approval.
4. Không đưa secret, file `.env` thật, hay database dump vào repo. Hook pre-commit kiểm tra việc này.
5. Mỗi quyết định kỹ thuật lớn được ghi vào `DECISIONS.md` với ngày, người quyết định, và lý do.

---

## 8. Quy Trình Contract-First

```text
[1] Project Lead và Backend cập nhật API_CONTRACT.md (đề xuất -> duyệt)
          │
          ▼
[2] Backend implement: Repository -> Service -> Router + Alembic + pytest
          │
          ├──────────────────────────────┐
          ▼                              ▼
[3a] Frontend Web                  [3b] Mobile
Tích hợp qua apiClient.ts          Tích hợp qua Bearer + Refresh
& React Query                      & Cursor Pagination & Sync
```

**Thay đổi contract:**

- Thêm trường hoặc endpoint mới: bổ sung contract trước. Frontend và Mobile bắt đầu dùng sau khi Backend merge.
- Xóa hoặc đổi tên trường: thông báo trước ít nhất một phiên bản, ghi vào changelog, và Frontend và Mobile xác nhận đã chuyển.
- Thay đổi gây lỗi với client cũ: tăng version API và được Project Lead duyệt.

---

## 9. Tiêu Chuẩn Hoàn Thành (Definition of Done)

**Backend:** đúng 4 tầng và có `privacy_gateway`, có index, không N+1, `pytest` pass 100%, contract đã cập nhật, không log dữ liệu cá nhân, migration có downgrade và đã test trên bản sao.

**Frontend Web:** `tsc --noEmit` không lỗi, qua được Auth Gate, dùng token từ `shared/tokens`, không có chuỗi tiếng Việt hardcode, dùng dữ liệu thật từ API, đạt WCAG AA, có kiểm tra responsive ở 360, 390, 768, 1280 px.

**Mobile:** token trong `expo-secure-store`, xử lý `401 -> refresh` và `AUTH_TOKEN_REUSED`, cursor pagination hoạt động, offline và đồng bộ đúng mục 13, cảnh báo khủng hoảng hiển thị đúng với cả config và bộ số dự phòng, `FLAG_SECURE` bật trên màn hình nhạy cảm, push không chứa dữ liệu cá nhân, chạy được trên Dev Client.

---

## 10. Thay Đổi Quy Định và Leo Thang

1. Chỉ Project Lead được sửa RULE.md. Người khác đề xuất qua issue hoặc PR có nhãn `rule-change`.
2. Mục 1 và mục 2 là bất khả xâm phạm, trừ khi có văn bản pháp lý mới hoặc tư vấn từ luật sư.
3. Khi không thống nhất được, Project Lead quyết định và ghi vào `DECISIONS.md`.

---

## 11. Quyết Định Kỹ Thuật và Pháp Lý

| Mã   | Nội dung                      | Quyết định                                                                                                                    | Trạng thái                                                    | Người chịu trách nhiệm  | Hạn                        |
| ---- | ----------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------- | ----------------------- | -------------------------- |
| D-01 | Framework mobile              | React Native với Expo (managed) và Dev Client                                                                                 | **Đã chốt**                                                   | Project Lead            | —                          |
| D-02 | Hạ tầng Redis                 | Redis qua Docker Compose (dev và prod). Phạm vi: rate limit, cache dashboard, khóa idempotency tạm. Không lưu dữ liệu cá nhân | **Đã chốt**; chờ triển khai                                   | Project Lead và DevOps  | Trước Giai đoạn 1C         |
| D-03 | Phạm vi offline               | Có, cho check-in và nhật ký. Đồng bộ qua `POST /api/v1/sync/batch` (mục 13)                                                   | **Đã chốt**; chi tiết kỹ thuật chờ duyệt khi triển khai       | Project Lead            | Trước Giai đoạn 5          |
| D-04 | Nhà cung cấp AI               | Google Gemini qua API, gọi từ backend. Chỉ dùng gói có DPA và cam kết không dùng dữ liệu để huấn luyện (mục 14)               | **Đã chọn**; chờ xác nhận gói và DPA                          | Project Lead và Pháp lý | Trước Giai đoạn 2          |
| D-05 | Số đường dây nóng             | Giữ `1900 599 930` và `115`                                                                                                   | **Giữ tạm, CHƯA xác minh.** Chặn phát hành nếu chưa đối chiếu | Project Lead            | Trước phát hành (bắt buộc) |
| D-06 | Chính sách lưu trữ và sao lưu | Áp dụng mục 12                                                                                                                | **Đề xuất**; chờ Pháp lý xác nhận                             | Project Lead và Pháp lý | Trước Giai đoạn 3          |

> Khi quyết định thay đổi, không xóa dòng cũ. Ghi quyết định mới vào `DECISIONS.md` (có ngày và lý do), rồi cập nhật cột "Quyết định" ở đây.

---

## 12. Chính Sách Lưu Trữ và Xóa Dữ Liệu (D-06, đề xuất chờ Pháp lý)

Nguyên tắc: chỉ giữ dữ liệu trong thời gian cần thiết cho mục đích đã nêu. Các thời hạn dưới đây là **đề xuất kỹ thuật**, chưa có hiệu lực pháp lý. Pháp lý phải xác nhận trước khi áp dụng trên môi trường thật.

### 12.1. Bảng thời hạn lưu trữ

| Loại dữ liệu                                            | Nơi lưu                                   | Thời hạn giữ                                                                          | Cách xóa                                                         | Ghi chú                                                                                      |
| ------------------------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Tài khoản và hồ sơ (DI)                                 | `identity_vault`                          | Trong suốt thời gian tài khoản hoạt động                                              | Xóa khi người dùng yêu cầu xóa tài khoản, hoàn tất trong 30 ngày | Chỉ auth service được truy cập                                                               |
| Nhật ký, sàng lọc, check-in, tin nhắn AI, lịch hẹn (SH) | DB chính (`app`)                          | Trong suốt thời gian tài khoản hoạt động                                              | Xóa cùng tài khoản                                               | Nhật ký mã hóa mức trường                                                                    |
| Tài khoản không hoạt động                               | DB chính                                  | 24 tháng không đăng nhập: báo qua email trước 30 ngày, sau đó xóa                     | Tự động theo lịch                                                | Đề xuất, cần Pháp lý xác nhận                                                                |
| Bản sao lưu (backup) DB                                 | Kho sao lưu mã hóa, khóa riêng            | Luân chuyển 35 ngày, sau đó tự xóa                                                    | Tự động theo lịch                                                | Bản đã xóa theo yêu cầu có thể còn trong backup tới 35 ngày; ghi rõ trong chính sách bảo mật |
| Dữ liệu phân tích (PS)                                  | Schema `analytics`                        | Trong suốt thời gian có consent analytics                                             | Khi rút consent: xóa bản ghi PS của người dùng trong 30 ngày     | Số liệu tổng hợp không gắn được với cá nhân được giữ theo chính sách                         |
| Nhật ký hệ thống (log)                                  | Hệ thống log                              | 90 ngày                                                                               | Tự động                                                          | Không chứa dữ liệu cá nhân (RULE mục 2.4)                                                    |
| Audit log (ai đọc dữ liệu nhạy cảm)                     | Bảng `audit_logs`                         | 12 tháng                                                                              | Tự động                                                          | Đề xuất, cần Pháp lý xác nhận                                                                |
| Refresh token                                           | DB chính (đã băm)                         | 30 ngày kể từ lần dùng cuối                                                           | Tự động. Token đã thu hồi xóa sau 90 ngày                        | Thu hồi ngay khi logout hoặc đổi thiết bị                                                    |
| Device token (push)                                     | DB chính                                  | Đến khi logout hoặc không hoạt động 90 ngày                                           | Xóa khi logout                                                   | Không chứa dữ liệu cá nhân                                                                   |
| Dữ liệu offline trên thiết bị                           | SQLCipher, khóa trong `expo-secure-store` | Đến khi đồng bộ thành công. Chưa đồng bộ quá 7 ngày: khóa, yêu cầu mở mạng để đồng bộ | Xóa sau đồng bộ thành công; xóa ngay khi logout                  | Mục 13                                                                                       |
| Cache Redis                                             | Redis                                     | Dashboard: tối đa 60 giây. Rate limit: 60 giây. Khóa idempotency: 24 giờ              | Tự hết hạn (TTL)                                                 | Không lưu nội dung cá nhân; khóa dùng `user_id` đã băm                                       |
| Dữ liệu gửi sang Gemini                                 | Không lưu nội dung phía chúng tôi         | Không ghi lại nội dung prompt; chỉ ghi metadata (thời gian, mã yêu cầu, loại tác vụ)  | Theo DPA của nhà cung cấp                                        | Mục 14                                                                                       |

### 12.2. Quy tắc thực thi

1. Mọi job xóa theo lịch phải ghi log kết quả dưới dạng số lượng bản ghi đã xóa, không ghi nội dung.
2. Khi người dùng yêu cầu xóa tài khoản, xóa đồng thời: tài khoản, token, device token, cache Redis liên quan, và dữ liệu PS. Ghi một bản ghi xác nhận xóa không chứa nội dung cá nhân.
3. Yêu cầu xóa phải thực hiện được khi người dùng đang offline: thiết bị xóa dữ liệu cục bộ ngay, server xóa khi nhận yêu cầu.
4. Cấm tạo bản sao dữ liệu cá nhân ở môi trường phát triển.
5. Thay đổi bất kỳ thời hạn nào trong bảng này phải cập nhật `DECISIONS.md` và thông báo cho người dùng qua phiên bản chính sách mới (`policy_version`).

---

## 13. Chế Độ Offline và Đồng Bộ (D-03)

### 13.1. Phạm vi offline

Chỉ hỗ trợ offline cho:

- Check-in cảm xúc.
- Nhật ký (tạo mới và chỉnh sửa).

Không hỗ trợ offline cho: sàng lọc PHQ-9/GAD-7 (cần chấm điểm ở server), đặt lịch chuyên gia, trò chuyện AI, cộng đồng, thần số học, tarot. Các màn hình này hiển thị "Cần kết nối mạng" khi offline.

### 13.2. Lưu trữ cục bộ

1. Dữ liệu offline lưu trong SQLCipher (qua `expo-sqlite`), khóa mã hóa trong `expo-secure-store`.
2. Mỗi bản ghi có: `local_id` (UUID v4 tạo trên thiết bị), `op` (`create`, `update`, `delete`), `resource` (`checkin` hoặc `journal`), `payload` đã mã hóa, `created_at_local`, `sync_status` (`pending`, `synced`, `rejected`).
3. `local_id` dùng làm `Idempotency-Key` khi đồng bộ.

### 13.3. Quy trình đồng bộ

1. Khi có mạng, app đẩy hàng đợi `pending` theo thứ tự `created_at_local`.
2. Gọi `POST /api/v1/sync/batch` theo lô, tối đa 100 mục mỗi lô (contract mục 2.5).
3. Server xử lý từng mục độc lập. Kết quả trả về trạng thái cho từng `local_id`: `created`, `already_processed`, `rejected` (kèm lý do).
4. Mục `synced` bị xóa khỏi thiết bị. Mục `rejected` được giữ lại để người dùng xem và quyết định, không tự động xóa.
5. Lỗi mạng: thử lại theo lũy thừa (backoff), tối đa 5 lần mỗi lượt.

### 13.4. Xung đột

- Check-in: không có xung đột. Mỗi lần là một bản ghi mới.
- Nhật ký: nếu bản trên server đã được sửa từ thiết bị khác sau khi thiết bị ngoại tuyến đọc, app giữ **cả hai** phiên bản và yêu cầu người dùng chọn. Không tự ghi đè.

### 13.5. Quy tắc an toàn

1. Logout phải xóa toàn bộ hàng đợi offline. Nếu còn bản ghi chưa đồng bộ, hiển thị cảnh báo trước khi logout: "Có dữ liệu chưa được lưu lên hệ thống. Bạn có chắc muốn đăng xuất?".
2. Dữ liệu offline không được đưa vào push notification, log, hay crash report.
3. Không dùng dữ liệu offline cho cảnh báo khủng hoảng. Cảnh báo khủng hoảng luôn dựa trên phản hồi từ server.

---

## 14. Nhà Cung Cấp AI và Redis

### 14.1. Gemini (D-04)

1. Chỉ gọi Gemini từ `privacy_gateway` ở Backend. Mobile và Web không gọi Gemini trực tiếp, không giữ API key.
2. Chỉ dùng gói API có thỏa thuận xử lý dữ liệu (DPA) và cam kết không dùng dữ liệu gửi đi để cải thiện sản phẩm hay huấn luyện mô hình. Điều khoản của Google thay đổi theo thời gian: **Project Lead phải kiểm tra điều khoản hiện hành của gói đã chọn và lưu bản chụp vào `DECISIONS.md` trước khi bật tính năng AI.**
3. Không gửi họ tên, số điện thoại, email, CCCD, ngày sinh, địa chỉ. Pipeline ẩn danh ở `privacy_gateway` bắt buộc chạy trước mọi lời gọi (privacy spec mục 3).
4. Mọi lời gọi có timeout và giới hạn số token. Khi Gemini lỗi hoặc quá tải, trả thông báo chung, không thử gửi lại với dữ liệu gốc.
5. Bộ lọc từ khóa khủng hoảng chạy cục bộ ở Backend **trước** khi gọi Gemini.
6. Cấm dùng Gemini để chấm điểm PHQ-9 hay GAD-7. Điểm do thuật toán cố định tính.
7. Mọi câu trả lời của Gemini đi qua bộ lọc an toàn trước khi trả về người dùng.

### 14.2. Redis (D-02)

1. Redis chạy trong Docker Compose ở dev và prod. Bật mật khẩu và không mở cổng ra Internet.
2. Phạm vi dùng: rate limit, cache dashboard (TTL 60 giây), khóa idempotency tạm (TTL 24 giờ).
3. Cấm lưu trong Redis: nội dung nhật ký, tin nhắn, họ tên, email, số điện thoại, điểm sàng lọc chi tiết. Khóa Redis dùng `user_id` đã băm.
4. Redis không phải nơi lưu trữ lâu dài. Nếu Redis mất dữ liệu, hệ thống vẫn phải hoạt động đúng, chỉ chậm hơn.

---

## 15. Thẩm Quyền Quyết Định Kỹ Thuật

### 15.1. Ba tầng quyết định

| Tầng                                                   | Phạm vi                                                                                                                                                                                                       | Ai quyết                           | Điều kiện                                                                                       |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- | ----------------------------------------------------------------------------------------------- |
| **A — AI tự quyết**                                    | Chọn thư viện trong stack đã duyệt; index; tối ưu truy vấn; cấu trúc thư mục trong quy định 4 tầng; thứ tự refactor; tổ chức component UI; viết test                                                          | AI                                 | Ghi bản quyết định (15.2); test pass; không hồi quy hiệu năng đo được; không vi phạm mục 1 và 2 |
| **B — AI đề xuất, Project Lead duyệt trước khi merge** | Thêm dependency mới hoặc native module; đổi cấu hình DB engine; đổi field trong API contract; thay đổi có breaking change; migration chạm dữ liệu đã có; đổi luồng auth chi tiết; cấu hình Redis và TTL cache | AI lập bảng so sánh (15.2)         | Project Lead ghi "Duyệt" hoặc "Từ chối" vào PR                                                  |
| **C — AI không được quyết, dừng và hỏi**               | Mục 1 và 2 của RULE; D-04, D-05, D-06; nội dung đồng ý (consent); thời hạn lưu trữ; dữ liệu gửi sang bên thứ ba; số đường dây nóng; công thức chấm điểm PHQ-9/GAD-7; nội dung y khoa hiển thị cho người dùng  | Project Lead và Pháp lý/Chuyên môn | Không có ngoại lệ                                                                               |

### 15.2. Bản quyết định bắt buộc (Decision Record)

Mọi quyết định tầng A và B phải có một mục trong `DECISIONS.md` theo mẫu:

- **Mã:** D-xxx (tăng liên tục, không tái sử dụng).
- **Vấn đề:** một câu.
- **Phương án:** tối thiểu 2, tối đa 3.
- **Tiêu chí đánh giá:**
  - Xung đột với code/API hiện có: liệt kê file và endpoint bị ảnh hưởng (số lượng, không mô tả chung chung).
  - Độ khó: số file thay đổi và ước lượng số giờ.
  - Hiệu năng: số đo thực tế trước và sau, cùng phương pháp với `BASELINE.md`. Không chấp nhận "nhanh hơn" nếu không có số.
  - Giao diện: đạt hay không đạt checklist Warm Daylight (mục 4.4). "Đẹp" không được đánh giá cảm tính.
  - Khả năng đảo ngược: chi phí để quay lại phương án cũ.
- **Lựa chọn và lý do:** nêu rõ phương án được chọn và vì sao không chọn phương án còn lại.
- **Việc người dùng phải làm:** liệt kê các bước mà người không chuyên không tự làm được (cài đặt, tạo tài khoản dịch vụ, cấp khóa). Viết bằng bước cụ thể, không giả định người đọc biết kỹ thuật.

### 15.3. Nguyên tắc chọn phương án

1. **Không thêm dependency nếu không giải quyết được một vấn đề đã đo.** Ưu tiên thư viện đã có trong dự án hoặc thư viện chuẩn.
2. **Tối ưu hiệu năng chỉ khi có số đo chứng minh vấn đề.** Không tối ưu theo cảm tính.
3. **Chọn phương án ít xung đột hơn khi hiệu năng tương đương.**
4. **Tránh over-engineering.** Dự án chưa có nhiều người dùng; không thêm hạ tầng (queue, microservice, cache nhiều tầng) nếu chưa có số liệu cho thấy cần.
5. **Mọi thay đổi có thể đảo ngược phải có đường lui**, ghi trong Decision Record.

### 15.4. Kiểm tra xung đột trước khi làm

Trước khi bắt đầu một thay đổi, AI phải trả lời bằng văn bản:

- Thay đổi chạm vào những file nào?
- Endpoint nào trong contract bị ảnh hưởng?
- Dữ liệu hiện có có bị ảnh hưởng không? Nếu có, cần backup và migration thử trên bản sao.
- Có cần đổi contract không? Nếu có, đổi contract trước, rồi mới đổi code.

Nếu không trả lời được một trong các câu trên, dừng và báo cáo.

### 15.5. Hướng dẫn cho người dùng không chuyên

Khi một việc cần người dùng tự làm (cài phần mềm, tạo tài khoản dịch vụ, nhập khóa, bật quyền trên thiết bị), AI phải ghi thành danh sách bước đánh số, mỗi bước một hành động cụ thể, kèm cách kiểm tra đã làm xong.

### 15.6. Quy trình nhánh (repo private, Free)

Do repository đang ở chế độ private trên gói GitHub Free (không bật được Branch Protection tự động), mọi thay đổi phải tuân thủ:

- **(a) Không push `main`:** Cấm push trực tiếp hoặc force push lên `main`.
- **(b) PR bắt buộc:** Mọi thay đổi đều phải đi qua nhánh riêng và Pull Request.
- **(c) `gh pr checks` xanh trước khi merge:** Toàn bộ job CI (`backend`, `frontend`, `forbidden-colors`) phải đạt trạng thái xanh trước khi merge.
- **(d) Kiểm cục bộ đủ trước khi push:** Phải chạy đủ kiểm tra cục bộ (`pytest`, `npm test`, `tsc --noEmit`, `npm run build`, kiểm tra màu cấm) và ghi số liệu thật trước khi push.
- **(e) Chủ repo là người merge:** AI assistant không tự merge PR; chủ repo là người duyệt và merge thủ công.

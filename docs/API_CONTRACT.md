# API_CONTRACT.md — Hợp Đồng Giao Tiếp API Backend (Web & Mobile)

> **Đơn vị cập nhật:** Backend Team (duyệt bởi Project Lead)
> **Đối tượng:** Frontend Web (`frontend/`) và Mobile (`mobile/`, Expo)
> **Base URL local:** `http://localhost:8000/api/v1` (trừ `/health`)
> **Phiên bản đang chạy:** `v1.0`. **Phiên bản mục tiêu:** `v1.1` (Envelope, Refresh Token, Consent, Cursor, Sync).
> **Phiên bản contract:** `v1.1-draft-2`

**Ký hiệu trạng thái:**

- `[Đang có]`: đã có trong mã nguồn hiện tại.
- `[v1.1]`: sẽ thêm hoặc sửa trong Giai đoạn 1.
- `[Đề xuất]`: chưa duyệt, chưa implement.

---

## 0. Quy Tắc Phiên Bản

1. Client phát triển theo **v1.1**. Mọi endpoint v1.0 chuyển sang Envelope v1.1 trong **cùng một bản phát hành**, không chuyển từng endpoint riêng lẻ.
2. **Lưu ý Breaking Change (Web & Mobile):** Kể từ `v1.1-draft-3`, toàn bộ `/api/v1/*` đã trả về Envelope v1.1 (`{ success, data, meta }` và `{ success: false, error }`). Client cũ (v1.0) sẽ không parse được trực tiếp nếu chưa qua adapter trong `apiClient`; mọi client phải phát hành đồng bộ cùng bản cập nhật này.
3. Trước bản phát hành v1.1, Frontend và Mobile chỉ được viết một lớp chuyển đổi (adapter) trong `apiClient`. Không để code nghiệp vụ phụ thuộc vào định dạng v1.0.
4. Khi v1.1 phát hành, mọi lớp chuyển đổi tạm phải được xóa trong vòng một sprint.

---

## 1. Quy Ước Chung

### 1.1. Header yêu cầu

| Header                                     | Bắt buộc                 | Dùng khi                                              | Ý nghĩa                                      |
| ------------------------------------------ | ------------------------ | ----------------------------------------------------- | -------------------------------------------- |
| `Authorization: Bearer <access_token>`     | Có với endpoint riêng tư | Mobile và Web                                         | Xác thực                                     |
| `Cookie: refresh_token=...`                | Tự động                  | Web (`/auth/refresh`, `/auth/logout`)                 | Refresh token của Web                        |
| `Cookie: session_hint=1`                   | Tự động                  | Web (middleware)                                      | Cho biết có phiên, không chứa bí mật         |
| `X-CSRF-Token: <csrf_token>`               | Có                       | Web: mọi request ghi, `/auth/refresh`, `/auth/logout` | Chống CSRF, khớp cookie `csrf_token`         |
| `X-Client-Platform: web \| ios \| android` | Có                       | Mọi request                                           | Xác định nơi nhận refresh token              |
| `X-Client-Version: 1.0.0`                  | Có                       | Mọi request                                           | Kiểm tra bắt buộc cập nhật                   |
| `Accept-Language: vi`                      | Có                       | Mọi request                                           | Ngôn ngữ thông báo lỗi                       |
| `X-Timezone: Asia/Ho_Chi_Minh`             | Có                       | Mọi request                                           | Tính thống kê theo múi giờ người dùng        |
| `Idempotency-Key: <uuid v4>`               | Có                       | Mọi POST tạo dữ liệu                                  | Tránh tạo trùng khi mạng rớt và client retry |
| `Accept-Encoding: gzip`                    | Khuyến nghị              | Mobile                                                | Giảm băng thông                              |
| `If-None-Match: <etag>`                    | Khuyến nghị              | Endpoint hỗ trợ ETag                                  | Nhận `304` khi không đổi                     |

### 1.2. Xác thực theo nền tảng

|                        | Web                                                                                           | Mobile                                                                                  |
| ---------------------- | --------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Access token           | Trả trong body, giữ trong bộ nhớ                                                              | Trả trong body, lưu `expo-secure-store`                                                 |
| Refresh token          | Cookie `refresh_token`: HTTP-only, `Path=/api/v1/auth`, `SameSite=Lax`, `Secure` (production) | Trả trong body khi `X-Client-Platform` là `ios` hoặc `android`. Lưu `expo-secure-store` |
| Cookie gợi ý phiên     | `session_hint=1`: không HTTP-only, `Path=/`, không chứa bí mật                                | Không dùng                                                                              |
| Cookie CSRF            | `csrf_token`: không HTTP-only, `Path=/`                                                       | Không dùng                                                                              |
| Gửi refresh            | Không cần body, trình duyệt tự gửi cookie                                                     | Body `{ "refresh_token": "..." }`                                                       |
| Thời hạn access token  | 30 phút                                                                                       | 30 phút                                                                                 |
| Thời hạn refresh token | 30 ngày                                                                                       | 30 ngày                                                                                 |

### 1.3. Cấu trúc Response `[v1.1]`

**Thành công:**

```json
{
  "success": true,
  "data": {},
  "meta": {
    "next_cursor": "eyJjIjoiMjAyNi0xMS0yMFQwNDowMDowMFoiLCJpIjoiMDFKQ1..."
  }
}
```

- `meta` chỉ có ở endpoint danh sách có phân trang. Các endpoint khác không có `meta`.
- `next_cursor` là chuỗi **không trong suốt**. Client không được parse hay tự tạo cursor. Khi hết trang, `next_cursor` là `null`.

**Lỗi:**

```json
{
  "success": false,
  "error": {
    "code": "AUTH_UNAUTHORIZED",
    "message": "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
    "request_id": "req_9f8a7b6c",
    "details": null,
    "is_crisis_signal": false
  }
}
```

- `details` dùng cho `VALIDATION_ERROR`: danh sách `{ "field": "...", "reason": "..." }`.
- `is_crisis_signal` luôn có mặt trong lỗi, mặc định `false`. Client kiểm tra trường này trước mọi thông báo khác.

### 1.4. Mã lỗi chuẩn

| HTTP  | `error.code`             | Cách client xử lý                                                                                     |
| ----- | ------------------------ | ----------------------------------------------------------------------------------------------------- |
| `400` | `BAD_REQUEST`            | Request sai định dạng (JSON hỏng). Hiển thị thông báo chung.                                          |
| `401` | `AUTH_UNAUTHORIZED`      | Thiếu hoặc hết hạn access token. Gọi refresh một lần. Nếu refresh thất bại, về `/login`.              |
| `401` | `AUTH_TOKEN_REUSED`      | Refresh token đã dùng rồi bị tái sử dụng. Xóa toàn bộ phiên, về `/login`, hiển thị thông báo bảo mật. |
| `403` | `AUTH_FORBIDDEN`         | Không có quyền với tài nguyên.                                                                        |
| `404` | `RESOURCE_NOT_FOUND`     | Không tìm thấy, hoặc không thuộc về người dùng. Không tiết lộ là có tồn tại hay không.                |
| `409` | `IDEMPOTENCY_CONFLICT`   | Cùng `Idempotency-Key` nhưng nội dung khác. Tạo key mới.                                              |
| `409` | `APPOINTMENT_SLOT_TAKEN` | Chuyên gia đã có lịch vào thời điểm đó. Chọn giờ khác.                                                |
| `422` | `VALIDATION_ERROR`       | Dữ liệu không hợp lệ. Hiển thị lỗi dưới từng trường theo `details`.                                   |
| `426` | `UPGRADE_REQUIRED`       | `X-Client-Version` thấp hơn `min_supported_version`. Hiển thị màn hình cập nhật bắt buộc.             |
| `429` | `RATE_LIMIT_EXCEEDED`    | Đọc header `Retry-After` (giây). Hiển thị thông báo chờ.                                              |
| `500` | `INTERNAL_ERROR`         | Hiển thị thông báo chung kèm `request_id`.                                                            |

> **Ghi chú:** v1.0 trả `422` cho lỗi validation (mặc định của FastAPI). Contract chốt `422` và không dùng `400` cho validation.

### 1.5. Quy ước dữ liệu

- Thời gian: ISO-8601 UTC, ví dụ `2026-11-20T04:00:00Z`. Client tự đổi sang giờ địa phương.
- ID: UUID v4 dạng chuỗi.
- Enum viết thường với snake_case, ví dụ `calm`, `moderately_severe`. Riêng `X-Client-Platform` viết thường: `web`, `ios`, `android`.
- Điểm cảm xúc: số nguyên (xem mục 5.2).

### 1.6. Giới hạn tốc độ

- `/api/v1/auth/*`: **10 request/phút** cho mỗi IP (kiểm tra trước xác thực).
  - **Xác định IP:** dùng IP socket; chỉ khi IP socket thuộc `TRUSTED_PROXY_IPS` (cấu hình, mặc định rỗng) mới lấy IP đầu tiên từ `X-Forwarded-For`. Không dùng `X-Forwarded-For` từ client không tin cậy.
  - **Chính sách tài khoản:** không khóa tài khoản theo số lần đăng nhập thất bại; chỉ giới hạn tốc độ request (tránh kẻ tấn công khóa tài khoản người dùng khác từ xa).
- `/api/v1/ai/*`: **20 request/phút** cho mỗi người dùng (`user_id` đã xác thực, kiểm tra sau xác thực).
- Vượt giới hạn: trả HTTP `429`, mã lỗi `RATE_LIMIT_EXCEEDED`, kèm header `Retry-After` (số giây cần chờ). Bộ đếm lưu trong Redis ở `production` (bắt buộc `REDIS_URL`; từ chối khởi động nếu thiếu) và cho phép fallback bộ nhớ ở `development`.

---

## 2. Nhóm Hệ Thống và Thiết Bị

### 2.1. Health Check `[Đang có]`

- `GET /health` (không có prefix `/api/v1`), public.

```json
{
  "status": "healthy",
  "service": "Mind Trace AI",
  "version": "1.0.0",
  "ai_provider": "mock"
}
```

> `ai_provider` chỉ dùng cho kiểm tra nội bộ. Không hiển thị cho người dùng cuối.

### 2.2. Cấu hình ứng dụng và đường dây nóng `[v1.1]`

- `GET /api/v1/app/config`, public.

```json
{
  "success": true,
  "data": {
    "min_supported_version": {
      "ios": "1.0.0",
      "android": "1.0.0",
      "web": "1.0.0"
    },
    "crisis_hotlines": [
      { "label_vi": "Hỗ trợ sức khỏe tâm thần", "number": "1900 599 930" },
      { "label_vi": "Cấp cứu", "number": "115" }
    ],
    "config_version": "2026-11-20"
  }
}
```

- Số điện thoại trong response này là **giá trị tạm, chưa xác minh (D-05)**; bắt buộc có cờ `hotlines_verified` (`false` cho tới khi được Project Lead xác nhận):
  - Khi `hotlines_verified=false`: client không hiển thị số đường dây nóng như số đã kiểm chứng; hiển thị nhãn "đang cập nhật" hoặc ẩn.
  - Khi `hotlines_verified=true`: bắt buộc phải kèm `verified_source` (tên nguồn chính thức) và `verified_on` (`YYYY-MM-DD`). Thiếu một trong hai → `ENV=production` từ chối khởi động.
  - Khi `ENV=production`, ứng dụng từ chối khởi động nếu `hotlines_verified=false`, trừ khi có `ALLOW_UNVERIFIED_HOTLINES=true` kèm `ALLOW_UNVERIFIED_HOTLINES_UNTIL=YYYY-MM-DD` (chỉ dùng cho bản thử nội bộ, không bao giờ trên bản phát hành cho người dùng thật; sau ngày hết hạn, production từ chối khởi động dù cờ được đặt).
- Client dùng `config_version` để nhận biết thay đổi.

### 2.3. Đăng ký thiết bị nhận thông báo `[v1.1]`

- `POST /api/v1/devices/register`, cần xác thực (và CSRF đối với Web theo D-31). Idempotent theo `push_token` của user.
- Request:

```json
{
  "platform": "ios",
  "push_token": "ExponentPushToken_hoặc_token_FCM_APNs",
  "app_version": "1.0.0"
}
```

- Response `201`: `{ "success": true, "data": { "device_id": "uuid" } }`.
- Nội dung thông báo và bảng thiết bị không chứa dữ liệu định danh cá nhân.

### 2.4. Hủy thiết bị `[v1.1]`

- `DELETE /api/v1/devices/{device_id}`, cần xác thực (và CSRF đối với Web theo D-31). Trả `204 No Content`.
- Chỉ chủ sở hữu mới được xóa; trả `404` nếu `device_id` không tồn tại hoặc thuộc user khác.

### 2.5. Đồng bộ dữ liệu offline `[v1.1 — D-03]`

- `POST /api/v1/sync/batch`, cần xác thực. Cần `Idempotency-Key` ở header ngoài (dùng cho cả lô).
- Giới hạn: tối đa **100 mục** mỗi lô. Vượt giới hạn trả `422`.
- Request:

```json
{
  "items": [
    {
      "local_id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
      "op": "create",
      "resource": "checkin",
      "created_at_local": "2026-11-20T04:00:00Z",
      "payload": {
        "mood_score": 4,
        "mood_key": "calm",
        "energy_level": 4,
        "note": "Hôm nay ngủ đủ giấc."
      }
    },
    {
      "local_id": "1b4e28ba-2fa1-11d2-883f-0016d3cca427",
      "op": "create",
      "resource": "journal",
      "created_at_local": "2026-11-20T04:05:00Z",
      "payload": {
        "title": "Buổi chiều yên tĩnh",
        "content": "Hôm nay mình đã đi bộ 15 phút...",
        "mood_score": 4,
        "mood_key": "calm",
        "tags": ["đi bộ"],
        "is_private": true
      }
    }
  ]
}
```

- Quy tắc:
  - `op` hiện chỉ nhận `create`. `update` và `delete` cho nhật ký sẽ thêm ở phiên bản sau, khi có quy trình giải quyết xung đột đã duyệt (RULE mục 13.4).
  - `resource`: `checkin` hoặc `journal`.
  - `local_id` là định danh duy nhất trên thiết bị; server dùng làm khóa chống trùng cho từng mục.
  - Server xử lý từng mục độc lập. Một mục lỗi không làm hỏng cả lô.
- Response `200`:

```json
{
  "success": true,
  "data": {
    "results": [
      {
        "local_id": "7c9e6679-7425-40de-944b-e07fc1f90ae7",
        "status": "created",
        "server_id": "uuid"
      },
      {
        "local_id": "1b4e28ba-2fa1-11d2-883f-0016d3cca427",
        "status": "rejected",
        "error": {
          "code": "VALIDATION_ERROR",
          "message": "Nội dung nhật ký vượt quá 10.000 ký tự."
        }
      }
    ]
  }
}
```

- Trạng thái từng mục: `created` (tạo mới), `already_processed` (đã nhận trước đó, không tạo lại), `rejected` (kèm `error`).
- Client xóa mục `created` và `already_processed` khỏi hàng đợi. Mục `rejected` giữ lại để người dùng xem.

---

## 3. Nhóm Xác Thực (`/api/v1/auth`)

### 3.1. Đăng ký `[Đang có — thêm consents ở v1.1]`

- `POST /api/v1/auth/register`, public. Cần `Idempotency-Key`.
- Request:

```json
{
  "email": "user@example.com",
  "full_name": "Nguyễn Văn A",
  "password": "Mật-khẩu-mạnh-tối-thiểu-12-ký-tự",
  "consents": {
    "service": { "accepted": true, "policy_version": "2026-11-01" },
    "analytics": { "accepted": false, "policy_version": "2026-11-01" },
    "ai_sharing": { "accepted": false, "policy_version": "2026-11-01" }
  }
}
```

- Quy tắc:
  - `consents.service.accepted` bắt buộc là `true`. Nếu không, trả `422`.
  - `analytics` và `ai_sharing` là tùy chọn, mặc định `false`. Client không được chọn sẵn ô nào.
  - Mật khẩu tối thiểu 12 ký tự.
- Response `201`:

```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "email": "user@example.com",
    "full_name": "Nguyễn Văn A",
    "role": "USER",
    "is_verified": false,
    "created_at": "2026-11-20T04:00:00Z"
  }
}
```

- Response không chứa token. Người dùng đăng nhập sau khi đăng ký.

### 3.2. Đăng nhập `[Đang có — đổi cấu trúc ở v1.1]`

- `POST /api/v1/auth/login`, public.
- Request:

```json
{
  "email": "user@example.com",
  "password": "mật_khẩu_của_người_dùng"
}
```

- Response `200` (v1.1):

```json
{
  "success": true,
  "data": {
    "access_token": "eyJhbGciOi...",
    "token_type": "bearer",
    "expires_in": 1800,
    "refresh_token": "rt_...",
    "user": {
      "id": "uuid",
      "email": "user@example.com",
      "full_name": "Nguyễn Văn A",
      "role": "USER",
      "is_verified": true,
      "created_at": "2026-11-12T10:00:00Z"
    }
  }
}
```

- Quy tắc theo nền tảng:
  - `X-Client-Platform: web` (mặc định nếu không gửi): `refresh_token` **không** có trong body (`data` không trả `refresh_token`). Server đặt 3 cookie:
    - `refresh_token`: `HttpOnly`, `Path=/api/v1/auth`, `SameSite=Lax`, `Secure=true` khi `ENV=production`, `Max-Age=2592000` (30 ngày).
    - `session_hint=1`: không `HttpOnly`, `Path=/`, `SameSite=Lax`, `Secure=true` khi `ENV=production`, `Max-Age=2592000` (chỉ báo hiệu có phiên, không chứa bí mật).
    - `csrf_token=<chuỗi ngẫu nhiên>`: không `HttpOnly`, `Path=/`, `SameSite=Lax`, `Secure=true` khi `ENV=production`, `Max-Age=2592000`.
  - `X-Client-Platform: ios` hoặc `android`: `refresh_token` trả trong `data.refresh_token`. Server **không** đặt `Set-Cookie`.
  - Lưu trữ DB (`refresh_tokens`): chỉ lưu `token_hash` (SHA-256 hex) kèm `family_id`, `platform`, `expires_at`; tuyệt đối không lưu token gốc.
- Thông tin đăng nhập demo không được ghi trong tài liệu này. Backend cung cấp riêng và chỉ có ở môi trường không phải production.

### 3.3. Làm mới token `[v1.1]`

- `POST /api/v1/auth/refresh`, không cần access token, nhưng cần refresh token hợp lệ.
- Web (`X-Client-Platform: web`): không có body. Cookie `refresh_token` được gửi tự động. Header `X-CSRF-Token` **bắt buộc** và phải khớp cookie `csrf_token`; thiếu hoặc sai trả **`403 AUTH_FORBIDDEN`**.
- Mobile (`X-Client-Platform: ios` hoặc `android`): body `{ "refresh_token": "rt_..." }` (không dùng cookie, không yêu cầu `X-CSRF-Token`).
- Response `200`:

```json
{
  "success": true,
  "data": {
    "access_token": "eyJhbGciOi...",
    "token_type": "bearer",
    "expires_in": 1800,
    "refresh_token": "rt_mới..."
  }
}
```

- Web: `refresh_token` **không** có trong body. Server đặt lại 3 cookie `refresh_token` (`HttpOnly`, `Path=/api/v1/auth`, `SameSite=Lax`, `Secure` khi `production`), `session_hint=1`, và `csrf_token`.
- **Token rotation:** mỗi lần refresh, refresh token cũ bị đánh dấu `is_revoked=true` (`replaced_by_id` trỏ tới bản ghi mới) và cấp refresh token mới cùng `family_id`.
- **Cửa sổ ân hạn 10 giây & Phát hiện tái sử dụng (`AUTH_TOKEN_REUSED`):**
  - **Trong cửa sổ ân hạn (`<= 10 giây` kể từ thời điểm token đó vừa được rotation):** mỗi refresh token cũ chỉ được ân hạn **đúng một lần** trong cửa sổ 10 giây. Ở lần ân hạn duy nhất đó (nếu `family_id` chưa bị thu hồi hoàn toàn), server trả lại **cặp token đã tạo từ lần rotation đầu tiên (idempotent)**, không tạo token mới cho mỗi lần retry và **không** thu hồi family.
  - **Lần ân hạn thứ hai với cùng token cũ** (dù vẫn trong 10 giây), **ngoài cửa sổ ân hạn (`> 10 giây`)**, hoặc `family_id` đã bị thu hồi: server thu hồi toàn bộ refresh token thuộc cùng `family_id` (thiết bị đó) và trả **`401 AUTH_TOKEN_REUSED`**.
- `401 AUTH_UNAUTHORIZED` ở endpoint này nghĩa là thiếu refresh token, token không tồn tại hoặc đã hết hạn. Client về `/login`.

### 3.4. Lấy thông tin người dùng hiện tại `[Đang có]`

- `GET /api/v1/auth/me`, cần xác thực. Thiếu token trả `401`.
- Response: object `UserOut` như mục 3.1.

### 3.5. Đăng xuất `[Đang có — thêm thu hồi refresh ở v1.1]`
- Mọi request ghi (`POST`, `PUT`, `PATCH`, `DELETE`) có `X-Client-Platform` không phải `ios`/`android` (thiếu hoặc giá trị lạ đều coi là `web`, fail-closed) **bắt buộc** phải có cookie phiên (`refresh_token`, `csrf_token` hoặc `session_hint`) và header `X-CSRF-Token` khớp cookie `csrf_token` (thiếu/sai → `403 AUTH_FORBIDDEN`). Mobile (`ios`/`android`) không đổi.

- `POST /api/v1/auth/logout`, cần xác thực.
- Web (`X-Client-Platform: web`): bắt buộc header `X-CSRF-Token` khớp cookie `csrf_token` (thiếu/sai trả **`403 AUTH_FORBIDDEN`**). Thu hồi refresh token của thiết bị hiện tại (từ cookie `refresh_token`) và xóa 3 cookie `refresh_token` (`Path=/api/v1/auth`), `session_hint` (`Path=/`), `csrf_token` (`Path=/`).
- Mobile (`X-Client-Platform: ios` hoặc `android`): bắt buộc gửi body `{ "refresh_token": "rt_..." }` kèm `Authorization: Bearer <access_token>` để thu hồi refresh token của thiết bị hiện tại. Thiếu body hoặc thiếu `refresh_token` trả **`400 BAD_REQUEST`**.
- Ghi chú CSRF cho Web: mọi request ghi (`POST`, `PUT`, `PATCH`, `DELETE`) từ Web (`X-Client-Platform` khác `ios`/`android`) khi có phiên cookie (`refresh_token`, `csrf_token` hoặc `session_hint`) đều bắt buộc header `X-CSRF-Token` khớp cookie `csrf_token` (ngoại trừ `/auth/login`, `/auth/register`; Mobile `ios`/`android` dùng `Authorization: Bearer`, không áp dụng CSRF); thiếu hoặc sai trả **`403 AUTH_FORBIDDEN`**. *(Lưu ý: do cookie `refresh_token` có `Path=/api/v1/auth`, trình duyệt chỉ gửi `csrf_token` và `session_hint` (`Path=/`) tới các endpoint ngoài `/auth/*`, nên điều kiện phiên cookie bao gồm cả `csrf_token` / `session_hint`.)*
- Response `200`: `{ "success": true, "data": { "message": "Đăng xuất thành công." } }`

### 3.6. Xóa tài khoản `[Đang có]`

- `DELETE /api/v1/auth/account`, cần xác thực (và CSRF đối với Web). Body xác nhận `{ "confirm": "XÓA TÀI KHOẢN" }`.
- Trả `204 No Content`. Xóa/vô hiệu hóa tài khoản và thu hồi phiên.

### 3.7. Đăng xuất mọi thiết bị `[Đề xuất]`

- `POST /api/v1/auth/logout-all`, cần xác thực. Thu hồi tất cả refresh token của người dùng.

---

## 4. Nhóm Quyền Riêng Tư và Consent `[Đề xuất]`

### 4.1. Đọc consent hiện tại

- `GET /api/v1/me/consents`, cần xác thực.

```json
{
  "success": true,
  "data": {
    "service": {
      "accepted": true,
      "policy_version": "2026-11-01",
      "updated_at": "2026-11-12T10:00:00Z"
    },
    "analytics": {
      "accepted": false,
      "policy_version": "2026-11-01",
      "updated_at": "2026-11-12T10:00:00Z"
    },
    "ai_sharing": {
      "accepted": true,
      "policy_version": "2026-11-01",
      "updated_at": "2026-11-15T08:00:00Z"
    }
  }
}
```

### 4.2. Cập nhật consent

- `PUT /api/v1/me/consents`, cần xác thực. Cần `Idempotency-Key`.
- Request: `{ "analytics": { "accepted": false }, "ai_sharing": { "accepted": false } }`.
- `service` không thu hồi được qua endpoint này. Muốn xóa tài khoản, dùng mục 4.4.
- Khi rút consent, server dừng xử lý mới ngay. Dữ liệu tổng hợp đã ẩn danh được giữ theo chính sách lưu trữ (RULE mục 12).

### 4.3. Xuất dữ liệu cá nhân `[Đang có]`

- `GET /api/v1/me/export`, cần xác thực. Trả file JSON (`Content-Disposition: attachment; filename="mindtrace-export.json"`) gồm `user` (`id`, `email`, `full_name`, `role`) đã giải mã và `consents` (không chứa hash mật khẩu hay nội dung audit).
- `[Đề xuất]` Luồng bất đồng bộ: `POST /api/v1/me/data-export` (`202 Accepted` kèm `job_id`) và `GET /api/v1/me/data-export/{job_id}` (`pending` | `ready` | `failed`).

### 4.3A. Cấp / Thu hồi quyền chia sẻ cho chuyên gia `[Đang có]`

- `POST /api/v1/me/expert-consents/{professional_id}`, cần xác thực (và CSRF đối với Web). Idempotent; trả `200` `{ "success": true, "data": { "professional_id": "uuid", "granted": true } }`.
- `DELETE /api/v1/me/expert-consents/{professional_id}`, cần xác thực (và CSRF đối với Web). Thu hồi mọi consent đang hiệu lực với chuyên gia đó và gửi thông báo mẫu `consent_revoked` cho chuyên gia; trả `200` `{ "success": true, "data": { "professional_id": "uuid", "revoked": true } }`.

### 4.4. Xóa tài khoản `[Đề xuất]`

- `DELETE /api/v1/me`, cần xác thực. Body `{ "password": "..." }` để xác nhận.
- Trả `202 Accepted`. Dữ liệu bị xóa trong vòng 30 ngày theo RULE mục 12. Các token đang có bị thu hồi ngay.

---

## 5. Nhóm Dashboard và Check-in (`/api/v1/dashboard`)

### 5.1. Tổng quan `[Đang có — cần SQL thật ở v1.1]`

- `GET /api/v1/dashboard/overview`, cần xác thực.

```json
{
  "success": true,
  "data": {
    "weekly_mood_average": 3.8,
    "checkins_count": 14,
    "last_screening": {
      "id": "uuid",
      "questionnaire_code": "PHQ-9",
      "score": 6,
      "max_score": 27,
      "severity_key": "mild",
      "interpretation_vi": "Mức độ nhẹ. Hãy tiếp tục theo dõi cảm xúc của bạn.",
      "is_crisis_signal": false,
      "created_at": "2026-11-20T03:00:00Z"
    },
    "mood_trends": [
      { "date": "2026-11-14", "mood": 3.5, "stress": 2.5 }
    ],
    "emotion_distribution": [
      { "key": "calm", "label_vi": "Bình yên", "percent": 35 }
    ],
    "conversation_stress": {
      "before_avg": 4.0,
      "after_avg": 2.5,
      "delta": -1.5,
      "sessions_count": 2,
      "is_estimate": true
    },
    "timezone_data_incomplete": false
  }
}
```

- Quy tắc (`v1.1-draft-6`):
  - `X-Timezone`: mặc định `Asia/Ho_Chi_Minh` khi thiếu hoặc rỗng; nếu không phải múi giờ IANA hợp lệ thì trả `422 VALIDATION_ERROR`.
  - Dữ liệu tính theo **7 ngày gần nhất** (bao gồm ngày hiện tại) theo múi giờ `X-Timezone`.
  - `checkins_count`: tổng số check-in trong **7 ngày gần nhất** (`0` khi không có).
  - `weekly_mood_average`: trung bình cộng `mood_score` trong 7 ngày gần nhất (làm tròn 1 chữ số thập phân); trả `null` khi không có check-in nào trong 7 ngày.
  - `mood_trends`: luôn trả đúng **7 phần tử** theo thứ tự tăng dần ngày ISO (`YYYY-MM-DD`); `mood` trả `null` nếu ngày đó không có check-in; `stress` là `AVG(stress_level)` tự báo cáo theo ngày (làm tròn 1 chữ số thập phân), trả `null` nếu ngày đó không có check-in có `stress_level`.
  - `emotion_distribution`: không trả màu (màu lấy từ `shared/tokens`); trả `[]` khi không có check-in nào trong 7 ngày; khi có dữ liệu, tổng `percent` bằng đúng `100` (làm tròn Largest Remainder / Hamilton), thứ tự ổn định khi hòa (`count` giảm dần, `key` tăng dần).
  - `severity_key` nhận giá trị: `minimal`, `mild`, `moderate`, `moderately_severe`, `severe`.

### 5.2. Ghi nhận check-in `[Đang có — Idempotency-Key bắt buộc ở v1.1]`

- `POST /api/v1/dashboard/checkin`, cần xác thực. Bắt buộc header `Idempotency-Key` (UUID v4 hoặc chuỗi ASCII có độ dài `1..128` ký tự; thiếu hoặc sai định dạng trả `400 BAD_REQUEST`).
- Idempotency (`idempotency_keys`, TTL 24 giờ):
  - `request_hash` tính bằng **HMAC-SHA256** trên JSON body đã chuẩn hóa sắp xếp khóa (`sort_keys=True`), **không bao gồm HTTP headers** (kể cả `X-Timezone`).
  - Cùng `(user_id, route, key)` và `request_hash` khớp: trả lại nguyên vẹn response cũ, không tạo dòng `emotion_checkins` mới. Nếu gửi lại cùng key & cùng body với `X-Timezone` khác, server vẫn trả lại kết quả cũ (không ghi đè `local_day` đã lưu ở lần đầu).
  - Cùng `(user_id, route, key)` nhưng `request_hash` khác: trả `409 IDEMPOTENCY_CONFLICT`.
- Request:

```json
{
  "mood_score": 4,
  "mood_key": "calm",
  "energy_level": 4,
  "stress_level": 2,
  "note": "Hôm nay ngủ đủ giấc."
}
```

- Quy tắc:
  - `mood_score`: số nguyên từ `1` đến `5`.
  - `energy_level`: số nguyên từ `1` đến `5`.
  - `stress_level`: số nguyên từ `1` đến `5`, cho phép `null` / không gửi (tự báo cáo).
  - `mood_key`: `calm`, `happy`, `neutral`, `anxious`, `sad`, `tired`.
  - `note`: tối đa 500 ký tự.
- Response `201`: `EmotionCheckinOut` gồm `id`, `mood_score`, `mood_key`, `energy_level`, `stress_level`, `note`, `created_at`.

---

## 6. Nhóm Nhật Ký Riêng Tư (`/api/v1/journals`)

| Method và Path                         | Mô tả                                                  | Auth     | Trạng thái                      |
| -------------------------------------- | ------------------------------------------------------ | -------- | ------------------------------- |
| `GET /api/v1/journals`                 | Danh sách, query `cursor`, `limit` (1–50, mặc định 20) | Bắt buộc | `[Đang có]` (cursor ở `[v1.1]`) |
| `POST /api/v1/journals`                | Tạo nhật ký. Cần `Idempotency-Key`                     | Bắt buộc | `[Đang có]`                     |
| `GET /api/v1/journals/{journal_id}`    | Chi tiết (chỉ chủ sở hữu)                              | Bắt buộc | `[Đề xuất]`                     |
| `PATCH /api/v1/journals/{journal_id}`  | Sửa (chỉ chủ sở hữu). Chưa hỗ trợ qua sync             | Bắt buộc | `[Đang có]`                     |
| `DELETE /api/v1/journals/{journal_id}` | Xóa (chỉ chủ sở hữu). Trả `204`                        | Bắt buộc | `[Đang có]`                     |

**Payload `POST /api/v1/journals`:**

```json
{
  "title": "Buổi chiều yên tĩnh",
  "content": "Hôm nay mình đã đi bộ 15 phút...",
  "mood_score": 4,
  "mood_key": "calm",
  "tags": ["đi bộ", "thở sâu"],
  "is_private": true
}
```

- `is_private` chỉ chấp nhận `true`. Giá trị khác trả `422`.
- `title` tối đa 120 ký tự. `content` tối đa 10.000 ký tự. `tags` tối đa 10 mục, mỗi mục tối đa 30 ký tự.
- Nội dung được mã hóa mức trường ở Backend. Client không cần xử lý mã hóa.
- Response `201`: `JournalEntryOut` gồm `id`, `title`, `content`, `mood_score`, `mood_key`, `tags`, `is_private`, `created_at`, `updated_at`.

**Phân trang danh sách:**

```json
{
  "success": true,
  "data": [{ "id": "uuid", "title": "...", "created_at": "..." }],
  "meta": { "next_cursor": "eyJj..." }
}
```

---

## 7. Nhóm Sàng Lọc Tâm Lý (`/api/v1/questionnaires`)

| Method và Path                              | Mô tả                                                                   | Auth     | Trạng thái  |
| ------------------------------------------- | ----------------------------------------------------------------------- | -------- | ----------- |
| `GET /api/v1/questionnaires`                | Danh sách bộ câu hỏi (PHQ-9, GAD-7). Hỗ trợ `ETag`                      | Public   | `[Đang có]` |
| `GET /api/v1/questionnaires/{q_id}`         | Chi tiết câu hỏi theo thứ tự. Hỗ trợ `ETag`                             | Public   | `[Đang có]` |
| `POST /api/v1/questionnaires/{q_id}/submit` | Nộp câu trả lời, chấm điểm, kiểm tra khủng hoảng. Cần `Idempotency-Key` | Bắt buộc | `[Đang có]` |
| `GET /api/v1/questionnaires/user/results`   | Lịch sử kết quả của người dùng                                          | Bắt buộc | `[Đang có]` |

**Request `POST .../submit`:**

```json
{
  "answers": [
    { "question_id": "phq9_q1", "value": 1 },
    { "question_id": "phq9_q9", "value": 0 }
  ]
}
```

- `value`: số nguyên từ 0 đến 3, theo thang điểm của bộ câu hỏi.
- Mọi câu hỏi của PHQ-9 và GAD-7 đều bắt buộc. Thiếu câu trả lời, hoặc gửi `null`, trả `422`.
- Sàng lọc không hỗ trợ offline (RULE mục 13.1).

**Response `ScreeningResultOut`:**

```json
{
  "success": true,
  "data": {
    "id": "uuid",
    "questionnaire_code": "PHQ-9",
    "score": 14,
    "max_score": 27,
    "severity_key": "moderate",
    "interpretation_vi": "Mức độ trung bình. Bạn nên cân nhắc trao đổi với chuyên gia.",
    "is_crisis_signal": false,
    "is_private": true,
    "created_at": "2026-11-20T03:00:00Z"
  }
}
```

- **Quy tắc khủng hoảng:** nếu `is_crisis_signal` là `true`, client hiển thị hộp thoại cảnh báo đường dây nóng ngay, trước khi hiển thị điểm số.
- Điểm số, mức độ, và `interpretation_vi` do Backend tính. Client không tự tính lại.

---

## 8. Nhóm Trí Tuệ Nhân Tạo (`/api/v1/ai`)

> Mọi lời gọi AI đi qua `privacy_gateway` ở Backend. Thứ tự xử lý bắt buộc:
> 1. Kiểm consent `ai_sharing`.
> 2. Kiểm khủng hoảng cục bộ.
> 3. Chọn ngữ cảnh tối thiểu (có thể cấu hình; mặc định: tối đa `5` bản ghi gần nhất trong cửa sổ `14` ngày).
> 4. Ẩn định danh.
> 5. Kiểm lại bằng bộ quét.
> 6. Gọi provider.
> 7. Hậu xử lý (loại định danh bị lặp lại).
> 8. Ghi audit không chứa nội dung (`ai_gateway_audit`).
>
> - **Thiếu consent `ai_sharing`:** không gọi provider, trả phản hồi an toàn không dùng AI (nội dung cố định tiếng Việt).
> - **Phát hiện khủng hoảng:** trả nội dung an toàn cố định và hotlines từ `GET /api/v1/app/config`, không gọi provider.
> - **Quét phát hiện định danh còn sót sau ẩn định danh:** không gọi provider, không trả `422`; trả phản hồi an toàn cố định với HTTP `200`, đồng thời ghi sự kiện vào `ai_gateway_audit` kèm loại phát hiện (không lưu giá trị).
> - **Provider mặc định:** provider giả (`mock`) là mặc định (`AI_PROVIDER=mock`).
> - **Provider Gemini (qua REST `httpx`, chỉ gọi từ `privacy_gateway`):**
>   - Endpoint: `POST https://generativelanguage.googleapis.com/v1beta/models/{GEMINI_MODEL}:generateContent` (`GEMINI_MODEL` lấy từ config, mặc định `gemini-1.5-flash`).
>   - Xác thực: `GEMINI_API_KEY` đi trong header `x-goog-api-key` (không đưa khóa vào URL, body hay log).
>   - Timeout & giới hạn: `connect = 5s`, `read = 20s`; `maxOutputTokens = 512` (cấu hình được).
>   - **Retry: TẮT** — lỗi mạng, timeout, 4xx/5xx đều **không** retry.
>   - Payload gửi đi chỉ chứa chuỗi đã qua bước 4–5 của `privacy_gateway`; không gửi `user_id`, email, tên, SĐT hay trường ngoài nội dung đã ẩn danh. Phản hồi từ Gemini đi qua bước 7 (hậu xử lý) trước khi trả về.
>   - Lỗi HTTP 4xx/5xx và lỗi mạng/timeout: trả phản hồi an toàn cố định tiếng Việt, `ai_gateway_audit.status = provider_error`, không lộ thông báo lỗi của Google. Riêng HTTP `429` (hết hạn mức): trả phản hồi an toàn riêng cố định, `ai_gateway_audit.status = provider_quota`.
>   - Điều kiện bật: `GEMINI_ENABLED=true` **và** `D-04` đã có kết luận `"được phép gửi dữ liệu tổng hợp"` (tài liệu quy định; config không tự kiểm `D-04`). Contract không lộ tên nhà cung cấp cho client.

### 8.1. Phân tích cảm xúc từ văn bản `[Đang có]`

- `POST /api/v1/ai/analyze-emotion`, cần xác thực. Cần `Idempotency-Key`.
- Request:

```json
{ "text": "Dạo này mình thấy mệt và hay lo lắng." }
```

- `text`: tối đa 2.000 ký tự.
- Response `200`:

```json
{
  "success": true,
  "data": {
    "emotions": [{ "key": "anxious", "label_vi": "Lo lắng", "score": 0.72 }],
    "is_crisis_signal": false,
    "ai_disclosure_vi": "Kết quả do trợ lý AI tạo ra, không phải chẩn đoán y tế."
  }
}
```

### 8.2. Trò chuyện thấu cảm `[Đang có — Idempotency-Key bắt buộc ở v1.1]`

- `POST /api/v1/ai/chat`, cần xác thực. Bắt buộc header `Idempotency-Key` (UUID v4 hoặc chuỗi ASCII không khoảng trắng `1..128` ký tự; thiếu/sai trả `400 BAD_REQUEST`).
- Idempotency (`idempotency_keys`, `route = "ai.chat"`, TTL 24 giờ):
  - `request_hash` tính bằng **HMAC-SHA256** trên JSON body đã chuẩn hóa sắp xếp khóa (`sort_keys=True`), không gồm HTTP header.
  - Cùng `(user_id, "ai.chat", key)` và `request_hash` khớp: trả lại phản hồi từ `messages` theo `(conversation_id, message_id)` đã lưu, không tạo cặp `messages` mới.
  - Cùng `(user_id, "ai.chat", key)` nhưng `request_hash` khác: trả `409 IDEMPOTENCY_CONFLICT`.
- Request:

```json
{
  "conversation_id": "uuid hoặc null",
  "message": "Hôm nay mình không muốn đi làm."
}
```

- `message`: tối đa 2.000 ký tự. `conversation_id`: không bắt buộc (`optional`, mặc định `null`). Khi không gửi hoặc `null`, server tự sinh UUID v4 tạo hội thoại mới gắn với `current_user.id`. Khi gửi `conversation_id`, phải thuộc về chính người dùng hiện tại; nếu không tồn tại hoặc thuộc user khác, trả `404 RESOURCE_NOT_FOUND`. Thiếu/sai token trả `401 AUTH_UNAUTHORIZED`. Lỗi lưu DB trả `500 INTERNAL_ERROR` (kèm `request_id`).
- Response `200`:

```json
{
  "success": true,
  "data": {
    "conversation_id": "uuid",
    "reply": "Cảm ơn bạn đã chia sẻ. Điều gì khiến hôm nay khó khăn hơn?",
    "is_crisis_signal": false,
    "ai_disclosure_vi": "Trợ lý AI, không phải chuyên gia y tế.",
    "crisis_hotlines": null
  }
}
```

- Khi `is_crisis_signal` là `true`: `reply` là câu trả lời an toàn do hệ thống chọn sẵn (không do mô hình sinh ra), và `crisis_hotlines` chứa danh sách số đường dây nóng. Client hiển thị hộp thoại khủng hoảng.
- Bộ lọc khủng hoảng chạy **trước** khi gọi Gemini.

### 8.3. Lịch sử phân tích cảm xúc AI của người dùng `[Đang có]`

- `GET /api/v1/ai/user/results`, cần xác thực. Trả danh sách các bản ghi phân tích cảm xúc của chính người dùng hiện tại.

---

## 9. Nhóm Cộng Đồng (`/api/v1/community`)

| Method và Path                                    | Mô tả                                 | Auth     | Trạng thái                      |
| ------------------------------------------------- | ------------------------------------- | -------- | ------------------------------- |
| `GET /api/v1/community/posts`                     | Danh sách bài viết, `cursor`, `limit` | Bắt buộc | `[Đang có]` (cursor ở `[v1.1]`) |
| `POST /api/v1/community/posts`                    | Đăng bài. Cần `Idempotency-Key`       | Bắt buộc | `[Đang có]`                     |
| `POST /api/v1/community/posts/{post_id}/comments` | Bình luận. Cần `Idempotency-Key`      | Bắt buộc | `[Đang có]`                     |
| `POST /api/v1/community/posts/{post_id}/report`   | Báo cáo bài viết                      | Bắt buộc | `[Đang có]`                     |
| `DELETE /api/v1/community/posts/{post_id}`        | Xóa bài viết thuộc về người dùng      | Bắt buộc | `[Đang có]`                     |

**Payload đăng bài:**

```json
{
  "content": "Hôm nay mình đã thử thở sâu và thấy dễ chịu hơn.",
  "tags": ["thở sâu"],
  "is_anonymous": true
}
```

- Khi `is_anonymous` là `true`: response không trả họ tên, avatar, hay `user_id` của tác giả. Trả `author_label: "Ẩn danh"`.
- Không được đăng số điện thoại, email, địa chỉ. Backend kiểm tra và trả `422` nếu phát hiện.

---

## 10. Nhóm Chuyên Gia và Lịch Hẹn (`/api/v1/professionals`)

| Method và Path                                | Mô tả                                         | Auth     | Trạng thái                                 |
| --------------------------------------------- | --------------------------------------------- | -------- | ------------------------------------------ |
| `GET /api/v1/professionals`                   | Danh bạ chuyên gia đã xác minh. Hỗ trợ `ETag` | Public   | `[Đang có]`                                |
| `POST /api/v1/professionals/appointments`     | Đặt lịch. Cần `Idempotency-Key`               | Bắt buộc | `[Đang có — đổi sang scheduled_at ở v1.1]` |
| `GET /api/v1/professionals/user/appointments`                      | Lịch hẹn của người dùng, `cursor`, `limit`                                                    | Bắt buộc                            | `[Đang có]`                                |
| `POST /api/v1/professionals/appointments/{appointment_id}/cancel`  | Người dùng hủy lịch hẹn của chính mình (`404` nếu không thuộc user, `409` nếu đã hoàn tất/hủy) | Bắt buộc (+ CSRF Web)               | `[Đang có]`                                |
| `POST /api/v1/professionals/register`                              | Tự đăng ký hồ sơ chuyên gia (`pending`, `is_verified=false`, `409` nếu trùng)                 | Bắt buộc (+ CSRF Web)               | `[Đang có]`                                |
| `GET /api/v1/professionals/me/profile`                             | Hồ sơ của chính chuyên gia (dùng được khi `pending`, không lộ `license_number`/`issuing_authority`) | `require_role("professional")`      | `[Đang có]`                                |
| `GET /api/v1/professionals/me/appointments`                        | Danh sách lịch hẹn của chuyên gia (chỉ khi `is_verified=true`, ngược lại `403 AUTH_FORBIDDEN`) | `require_role("professional")` + verified | `[Đang có]`                           |
| `PATCH /api/v1/professionals/me/appointments/{appointment_id}`     | Chuyên gia cập nhật trạng thái lịch hẹn (`confirmed` \| `cancelled`)                          | `require_role("professional")` + verified | `[Đang có]`                           |
| `GET /api/v1/professionals/me/clients`                             | Danh sách khách hàng đang cấp `ExpertConsent` cho chuyên gia                                  | `require_role("professional")` + verified | `[Đang có]`                           |
| `GET /api/v1/professionals/me/clients/{user_id}/summary`           | Tóm tắt dữ liệu của khách hàng đã cấp `ExpertConsent` (`require_expert_access`)               | `require_expert_access`             | `[Đang có]`                                |

**Payload đặt lịch `[v1.1]`:**

```json
{
  "professional_id": "uuid",
  "scheduled_at": "2026-11-25T02:00:00Z",
  "note": "Muốn trao đổi về giấc ngủ."
}
```

- `scheduled_at`: ISO-8601 UTC. Trả `422` nếu không đúng định dạng.
- Trùng lịch chuyên gia: trả `409 APPOINTMENT_SLOT_TAKEN`.
- `note`: tối đa 500 ký tự.
- Response `201`: `AppointmentOut` gồm `id`, `professional_id`, `scheduled_at`, `status` (`pending`, `confirmed`, `cancelled`), `created_at`.

---

## 11. Nhóm Góc Chiêm Nghiệm (`/api/v1/tarot`, `/api/v1/numerology`)

### 11.1. Tarot `[Đang có]`

- `POST /api/v1/tarot/reading`, cần xác thực. Kết quả lưu theo người dùng.
- Request: `{ "spread": "three_card", "question": "..." }`. `question` tối đa 300 ký tự.

### 11.2. Thần số học `[Đang có — đổi cách xử lý ở v1.1]`

- `POST /api/v1/numerology/calculate`, cần xác thực.
- Request:

```json
{
  "full_name": "Nguyễn Văn A",
  "birth_date": "1990-05-20"
}
```

- **Quy tắc bắt buộc:**
  - Ngày sinh và họ tên là dữ liệu định danh. Backend xử lý trong bộ nhớ, **không lưu vào database**, **không ghi log**.
  - Client hiển thị thông báo xin đồng ý trước khi gửi, theo consent mục 4.
  - Response chỉ trả kết quả tính toán, không trả lại `full_name` hay `birth_date`.

---

## 11A. Nhóm Thông Báo Trong Ứng Dụng (`/api/v1/notifications`) `[Đang có]`

| Method và Path                                       | Mô tả                                                                   | Auth                  | Trạng thái  |
| ---------------------------------------------------- | ----------------------------------------------------------------------- | --------------------- | ----------- |
| `GET /api/v1/notifications`                          | Danh sách thông báo của người dùng (`limit` 1–100, `offset`), kèm `total`, `unread_count` | Bắt buộc              | `[Đang có]` |
| `PATCH /api/v1/notifications/{notification_id}/read` | Đánh dấu một thông báo là đã đọc (`404` nếu không tồn tại/khác user)    | Bắt buộc              | `[Đang có]` |
| `POST /api/v1/notifications/read-all`                | Đánh dấu tất cả thông báo của người dùng là đã đọc (`{ updated }`)      | Bắt buộc (+ CSRF Web) | `[Đang có]` |
| `DELETE /api/v1/notifications/{notification_id}`     | Xóa một thông báo của người dùng (`404` nếu không tồn tại/khác user)    | Bắt buộc (+ CSRF Web) | `[Đang có]` |

---

## 12. Lộ Trình Endpoint Mới `[Đề xuất]`

| Endpoint                                     | Mục đích                           | Ghi chú                                |
| -------------------------------------------- | ---------------------------------- | -------------------------------------- |
| `GET /api/v1/notifications`                  | Danh sách thông báo, `cursor`      | Dùng bảng `notifications`              |
| `GET /api/v1/notifications/unread-count`     | Số thông báo chưa đọc              | Dùng cho badge                         |
| `POST /api/v1/notifications/{id}/read`       | Đánh dấu đã đọc                    |                                        |
| `GET /api/v1/ai/conversations`               | Danh sách hội thoại                | Thay cho việc tải lịch sử chat         |
| `GET /api/v1/ai/conversations/{id}/messages` | Tin nhắn trong hội thoại, `cursor` |                                        |
| `PATCH` và `DELETE` nhật ký qua sync         | Đồng bộ sửa và xóa nhật ký offline | Chờ quy trình xung đột (RULE mục 13.4) |

Các endpoint trên chỉ được Frontend hoặc Mobile dùng sau khi được thêm vào mục tương ứng và được Project Lead duyệt.

---

## 12A. Analytics sync (nội bộ, không public) `[Phase 3 — Tầng B, chờ duyệt]`

- **Mục tiêu:** Đồng bộ dữ liệu ẩn định danh (pseudonymized) sang schema/bảng `analytics` để phục vụ thống kê tổng hợp nội bộ; **không** expose endpoint public.
- **Schema `analytics`:** Chỉ chứa `subject_id` (`HMAC-SHA256` của `user_id` bằng `ANALYTICS_SECRET`), `age_band` (khoảng `5` năm), `province` (cấp tỉnh), `weekly_mood_avg`, `checkin_count`, `screening_severity_band` (không có điểm thô), `journal_count` (không có nội dung), và `policy_version` (phiên bản chính sách người dùng đã đồng ý khi dữ liệu được đồng bộ). Tuyệt đối **không** có cột DI, không có `user_id` thô, không có nội dung nhật ký/tin nhắn.
- **Điều kiện đồng bộ & rút consent:** Chỉ đồng bộ người dùng có consent `analytics = true` (trạng thái hiện hành). Khi người dùng rút consent (`analytics = false`) → **dừng đồng bộ mới ngay**; **xóa bản ghi PS của user trong vòng `30` ngày** (theo `RULE.md` mục 12); và **trong khoảng 30 ngày chờ xóa đó, báo cáo tổng hợp không được đọc bản ghi của user đã rút consent** (lọc theo trạng thái consent hiện hành khi tổng hợp).
- **Vận hành:** Job đồng bộ chạy **ngoài request path** (script hoặc scheduler độc lập), tuyệt đối **không** gọi từ endpoint người dùng.
- **Small-cell suppression đa chiều (complementary suppression):** Mọi ô tổng hợp (ví dụ `age_band × province`) có `< 10` subject bị ẩn (primary suppression). Nếu một hàng hoặc một cột chỉ còn đúng `1` ô bị ẩn (cho phép suy ngược từ tổng hàng/cột), thuật toán tự động ẩn thêm ít nhất `1` ô khác có số lượng nhỏ nhất trong cùng hàng/cột đó (secondary/complementary suppression) lặp lại cho đến khi không còn hàng/cột nào chỉ có đúng `1` ô bị ẩn.
- **Phân quyền `analyst`:** Sử dụng **kết nối riêng tới file/DB `analytics` tách biệt**; kết nối của `analyst` không có đường dẫn tới `identity_vault` hoặc bất kỳ bảng app nào (kiểm chứng bằng truy vấn `SELECT` vào `identity_vault` / bảng app từ kết nối `analyst` phải thất bại).

---

## 13. Nhật Ký Cập Nhật Contract

> **Quy định:** Mỗi thay đổi endpoint hoặc schema phải có một dòng ở đây trong cùng PR.

| Ngày       | Phiên bản      | Người cập nhật | Nội dung                                                                                                                                                                                                                                                           |
| ---------- | -------------- | -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 2026-11-20 | `v1.0`         | Project Lead   | Khởi tạo contract từ router hiện có trong `backend/app/api/v1/`.                                                                                                                                                                                                   |
| 2026-11-20 | `v1.1-draft`   | Project Lead   | Chuẩn hóa Envelope; Refresh Token theo nền tảng; cookie `session_hint`; `consents` khi đăng ký; `422` cho validation; ETag cho `professionals`; `scheduled_at` cho lịch hẹn; không lưu ngày sinh trong thần số học; bỏ thông tin đăng nhập demo khỏi tài liệu.     |
| 2026-11-20 | `v1.1-draft-2` | Project Lead   | Thêm `POST /api/v1/sync/batch` (D-03); thêm mã `APPOINTMENT_SLOT_TAKEN`; giới hạn tốc độ cho sync (Redis, D-02); ghi chú Gemini không lộ cho client (D-04); đổi ví dụ push token sang định dạng nhà cung cấp; thêm endpoint sửa/xóa nhật ký qua sync vào lộ trình. |
| 2026-11-20 | `v1.1-phase1`  | Backend Team   | Triển khai Phase 1: kích hoạt `GET /api/v1/me/consents` và `PUT /api/v1/me/consents`, xóa fallback `demo_user` (trả `401`), bắt buộc `is_private=true` cho nhật ký (`422` nếu khác), mã hóa mức trường cho `identity_vault` & `journal_entries.content`. |
| 2026-11-20 | `v1.1-draft-3` | Backend Team   | **Envelope v1.1 đã implement cho `/api/v1/*`**: bọc `{ success, data, meta }` và chuẩn hóa lỗi `{ success: false, error: { code, message, request_id, details, is_crisis_signal } }`, gắn `X-Request-ID`, kiểm tra `X-Client-Version` (`426`). Breaking change cho client v1.0. **Lưu ý:** `next_cursor` hiện là placeholder `null`, không dùng để phân trang. Giá trị thật có từ `v1.1-draft-4` (`1B-ii`). |
| 2026-11-20 | `v1.1-draft-4` | Backend Team   | **Cursor Pagination (`1B-ii`)** cho `GET /api/v1/journals`, `GET /api/v1/community/posts`, `GET /api/v1/professionals/user/appointments`: sắp xếp `ORDER BY created_at DESC, id DESC`, `limit` mặc định `20` (tối đa `50`, vượt trả `422`), `cursor` ký HMAC-SHA256 (sai/bị sửa trả `400 BAD_REQUEST`). |
| 2026-11-20 | `v1.1-draft-5` | Backend Team   | **Dashboard Overview (`1B-iii`)** cho `GET /api/v1/dashboard/overview`: `mood_trends` luôn 7 phần tử (`mood: null` khi thiếu), `stress` đánh dấu **deprecated (hạn gỡ bỏ: Phase 2)** trả `null`, `checkins_count` đếm trong 7 ngày, `weekly_mood_average` trả `null` khi rỗng, `X-Timezone` mặc định `Asia/Ho_Chi_Minh` (`422` khi không hợp lệ), `emotion_distribution` trả `[]` khi rỗng / tổng `100` khi có dữ liệu với thứ tự ổn định khi hòa. |
| 2026-11-20 | `v1.1-draft-6` | Backend Team   | **Self-reported Stress (`1B-iii` / D-23):** thêm `stress_level` (`1–5`, nullable) vào `POST /api/v1/dashboard/checkin` và `EmotionCheckinOut`; `mood_trends[].stress` trả `AVG(stress_level)` theo ngày (`null` khi không có). |
| 2026-11-20 | `v1.1-draft-7` | Backend Team   | **Conversation Stress (`1B-iii` / D-24, D-25):** thêm `conversation_stress` (nullable: `before_avg`, `after_avg`, `delta`, `sessions_count`, `is_estimate: true`) vào `GET /api/v1/dashboard/overview` (7 ngày, chỉ phiên có đủ `before` & `after`, không crisis, tách biệt với `mood_trends[].stress`; cờ `AI_STRESS_SCORING_ENABLED` mặc định `false`). |
| 2026-11-20 | `v1.1-draft-8` | Backend Team   | **Local Day & Timezone Source (`1B-iii` / D-26):** `POST /api/v1/dashboard/checkin` ghi `tz_source='recorded'`, `tz_name`, `local_day` khi `X-Timezone` hợp lệ (thiếu/sai ghi `tz_source='unknown'`, `local_day=null`). Thống kê theo ngày trên `GET /api/v1/dashboard/overview` chỉ tính các dòng đã xác định ngày (`tz_source` khác `'recorded'`/`'backfilled_default'`, tức `'unknown'`, không vào thống kê theo ngày). |
| 2026-11-20 | `v1.1-draft-9` | Backend Team   | **Đề xuất Tầng C (Chờ duyệt — `backfilled_default`):** thống kê theo ngày trên `GET /api/v1/dashboard/overview` chỉ dùng `tz_source='recorded'`; thêm trường `timezone_data_incomplete` (`boolean`, `true` khi tồn tại check-in `backfilled_default` trong 7 ngày gần nhất). |
| 2026-11-20 | `v1.1-draft-10` | Backend Team  | **Bảo mật `POST /api/v1/ai/chat` (8.2):** bắt buộc xác thực (`401`), `conversation_id` do server sinh UUID v4 khi không gửi (bỏ `conv_active` dùng chung), trả `404 RESOURCE_NOT_FOUND` nếu `conversation_id` không tồn tại hoặc thuộc user khác, trả `500 INTERNAL_ERROR` khi lỗi DB. |
| 2026-11-20 | `v1.1-draft-11` | Backend Team  | **Idempotency `POST /api/v1/dashboard/checkin` (`1B-iv`):** bắt buộc header `Idempotency-Key` (UUID v4 hoặc ASCII `<= 128` ký tự; thiếu/sai trả `400 BAD_REQUEST`); bảng `idempotency_keys` (TTL 24h); `request_hash` tính HMAC-SHA256 trên JSON body chuẩn hóa sắp xếp khóa (không gồm header, nên đổi `X-Timezone` với cùng key & body vẫn trả kết quả cũ); lệch body trả `409 IDEMPOTENCY_CONFLICT`. |
| 2026-11-20 | `v1.1-draft-12` | Backend Team  | **Idempotency `POST /api/v1/ai/chat` (`1B-v`):** bắt buộc header `Idempotency-Key` (`route = "ai.chat"`, TTL 24h); lưu `conversation_id` và `message_id` của companion trong `idempotency_keys` (không lưu nội dung); khi replay đọc lại từ `messages`; thiếu/sai key trả `400 BAD_REQUEST`, lệch body trả `409 IDEMPOTENCY_CONFLICT`. |
| 2026-11-20 | `v1.1-draft-13` | Backend Team  | **Mã hóa nội dung tin nhắn & nhật ký (`1B-vi`, Migration `0007`):** `messages.content` và `journal_entries.content` được mã hóa mức trường (`enc:v1:`) trong DB; schema và response JSON trả về client **không đổi** (backend giải mã trước khi trả về; nếu giải mã thất bại trả `500 INTERNAL_ERROR`). |
| 2026-11-20 | `v1.1-draft-14` | Backend Team  | **Auth Cookie, Refresh Rotation & CSRF (`1C-a`):** `POST /auth/login` và `POST /auth/refresh` cấp `refresh_token` (`HttpOnly`, `Path=/api/v1/auth`, `SameSite=Lax`, `Secure` khi `production`), `session_hint=1`, `csrf_token` cho Web (không trả `refresh_token` trong body) và trả `refresh_token` trong body cho Mobile (`ios`/`android`). Lưu `token_hash` trong `refresh_tokens`; tái sử dụng token đã thu hồi trả `401 AUTH_TOKEN_REUSED` và thu hồi toàn bộ `family_id`. Thiếu/sai `X-CSRF-Token` ở Web trả `403 AUTH_FORBIDDEN`. `POST /auth/logout` thu hồi token thiết bị hiện tại và xóa cookie. |
| 2026-11-20 | `v1.1-draft-15` | Backend Team  | **Bổ sung `1C-a`:** (a) thêm cửa sổ ân hạn `10 giây` cho refresh token vừa rotation (trong cửa sổ trả cặp token mới cùng family, ngoài cửa sổ trả `401 AUTH_TOKEN_REUSED` và thu hồi family); (b) ghi rõ `Max-Age=2592000` cho `csrf_token` và `session_hint` (`Path=/`, không `HttpOnly`, `SameSite=Lax`, `Secure` khi `production`); (c) Mobile `POST /auth/logout` bắt buộc body `{"refresh_token":"..."}` kèm `Authorization: Bearer`, thiếu trả `400 BAD_REQUEST`. |

| 2026-11-20 | `v1.1-draft-16` | Backend Team  | **Chốt cửa sổ ân hạn `1C-a`:** mỗi refresh token cũ chỉ được ân hạn **đúng một lần** trong 10 giây và trả lại **cùng cặp token của lần rotation đầu tiên** (idempotent); lần ân hạn thứ hai với cùng token cũ trả `401 AUTH_TOKEN_REUSED` và thu hồi family. |

| 2026-11-21 | `v1.1-draft-17` | Backend Team  | **Phạm vi CSRF cho toàn bộ endpoint ghi:** áp dụng kiểm tra `X-CSRF-Token` (khớp cookie `csrf_token`, sai/thiếu trả `403 AUTH_FORBIDDEN`) cho mọi method ghi (`POST`, `PUT`, `PATCH`, `DELETE`) từ Web khi có phiên cookie (`refresh_token`, `csrf_token` hoặc `session_hint`); ngoại trừ `/auth/login`, `/auth/register`; không áp dụng cho Mobile (`ios`/`android`). |
| 2026-11-21 | `v1.1-draft-18` | Backend Team  | **Siết chặt CSRF cho Web (D-31):** mọi request ghi có `X-Client-Platform` không phải `ios`/`android` (thiếu/lạ coi là `web`, fail-closed) bắt buộc phải có cookie phiên và `X-CSRF-Token` khớp `csrf_token`; thiếu cookie phiên → `403 AUTH_FORBIDDEN`. |
| 2026-11-21 | `v1.1-draft-19` | Backend Team  | **Hạ tầng Phase 1C-b:** chốt rate limit `/api/v1/auth/*` (10 req/phút/IP, chỉ tin `X-Forwarded-For` khi IP socket thuộc `TRUSTED_PROXY_IPS`, không khóa tài khoản theo số lần sai) và `/api/v1/ai/*` (20 req/phút/user) với `429 RATE_LIMIT_EXCEEDED` + `Retry-After` (Redis ở prod, memory ở dev); `GET /api/v1/app/config` (`hotlines_verified=false` chặn khởi động production trừ khi `ALLOW_UNVERIFIED_HOTLINES=true`); `POST /api/v1/devices/register` (`201`, idempotent theo `push_token`) & `DELETE /api/v1/devices/{device_id}` (`204`, `404` nếu không phải chủ sở hữu). |
| 2026-11-21 | `v1.1-draft-20` | Backend Team  | **Privacy Gateway (`Phase 2`, Tầng B — chờ duyệt):** mọi lời gọi AI đi qua pipeline 8 bước của `privacy_gateway` (kiểm consent `ai_sharing`, kiểm khủng hoảng cục bộ trước provider, ngữ cảnh tối thiểu mặc định tối đa `5` bản ghi gần nhất trong cửa sổ `14` ngày, ẩn định danh, quét lại định danh còn sót, gọi provider, hậu xử lý loại định danh lặp lại, audit không chứa nội dung); nếu quét còn sót định danh thì trả phản hồi an toàn cố định HTTP `200` (không trả `422`, không gọi provider) và ghi loại phát hiện vào `ai_gateway_audit` (không giá trị); `mock` là provider mặc định, Gemini chưa triển khai. |
| 2026-11-21 | `v1.1-draft-21` | Backend Team  | **Gemini REST Provider (`Phase 2b`, Tầng B — chờ duyệt):** gọi REST trực tiếp bằng `httpx` tới `POST .../models/{GEMINI_MODEL}:generateContent` (mặc định `gemini-1.5-flash`) qua `privacy_gateway`; khóa trong header `x-goog-api-key`; timeout `connect 5s / read 20s`, `maxOutputTokens = 512`, tắt retry; lỗi mạng/4xx/5xx trả phản hồi an toàn cố định (`provider_error`), riêng `429` trả phản hồi an toàn riêng (`provider_quota`); chỉ bật khi `GEMINI_ENABLED=true` và `D-04` cho phép gửi dữ liệu tổng hợp. |
| 2026-11-21 | `v1.1-draft-22` | Backend Team  | **Analytics sync (`Phase 3`, nội bộ — Tầng B, chờ duyệt):** đồng bộ dữ liệu PS (`subject_id` HMAC-SHA256 bằng `ANALYTICS_SECRET`, `age_band` 5 năm, `province`, `weekly_mood_avg`, `checkin_count`, `screening_severity_band`, `journal_count`, `policy_version`) ngoài request path cho user có `analytics=true`; rút consent dừng sync ngay, loại khỏi báo cáo ngay lập tức và xóa PS trong `30` ngày; báo cáo áp dụng small-cell suppression `< 10` subject + complementary suppression đa chiều (ẩn thêm ô nếu hàng/cột chỉ còn 1 ô bị ẩn); `analyst` dùng kết nối tách biệt tới file `analytics` riêng, không có đường dẫn tới `identity_vault`/bảng app. |
| 2026-11-28 | `v1.1-admin-a1` | Backend Team  | **Admin Roles & Audit Foundation (`A1`, chưa có endpoint HTTP):** thêm bảng `user_roles` (`id`, `user_id` FK `users` CASCADE, `role` ∈ `{moderator, content_editor, expert_reviewer, ops_admin}`, `granted_by` nullable, `granted_at`, `revoked_at` nullable; partial unique index `(user_id, role) WHERE revoked_at IS NULL` để giữ lịch sử thu hồi và tạo bản ghi mới khi cấp lại) và `admin_audit_logs` (`id`, `actor_user_id` FK `users` SET NULL, `action`, `target_user_id`, `role`, `detail` JSON ngắn không PII, `created_at` UTC; index `(created_at)` và `(actor_user_id)`), migration `0015_admin_roles_audit`, cùng service thuần `app/services/role_service.py` (`grant_role`, `revoke_role`, `list_roles`, `has_role`). |
| 2026-11-28 | `v1.1-admin-a2` | Backend Team  | **Admin Bootstrap CLI (`A2`, chưa có endpoint HTTP):** thêm `backend/scripts/grant_admin.py` (`--token <tok> grant\|revoke\|list <email> [role]`) kiểm tra `ADMIN_CLI_TOKEN` bằng `hmac.compare_digest`, tìm user qua blind index, ghi audit với `actor_user_id=NULL` và `detail.source="cli"`. Whitelist khóa `detail` trong `role_service` chỉ cho phép `{"source", "role"}` (khóa lạ ném `ValueError`). Mã thoát CLI: `0` (thành công), `2` (thiếu/sai token hoặc vai trò ngoài `ROLES`), `3` (không tìm thấy email). `list` chỉ in `role` và `granted_at`, không in email hay token. |
| 2026-11-28 | `v1.1-admin-a3` | Backend Team  | **Admin Read-Only Routes & `require_role(*roles)` (`A3`):** nâng cấp `require_role(*roles)` kiểm tra vai trò qua `role_service.has_role` (trả `403 AUTH_FORBIDDEN` không lộ tên vai trò/`user_id`, chưa đăng nhập `401`). Thêm `GET /api/v1/admin/me/roles` (mọi user đã đăng nhập, trả `[{role, granted_at}]` đang hiệu lực của chính người gọi) và `GET /api/v1/admin/audit-logs` (chỉ `ops_admin`, `limit` mặc định `50` tối đa `100`, `offset` mặc định `0`, trả `[{id, action, target_user_id, role, created_at, detail}]`, không chứa PII/`email`/`full_name`/`actor_email`, mảng rỗng `[]` khi không có dữ liệu). |
| 2026-11-28 | `v1.1-admin-a4` | Backend Team  | **Admin Expert Review (`A4`):** thêm `POST /api/v1/admin/experts/{expert_id}/review` (yêu cầu `expert_reviewer` hoặc `ops_admin`, body `{decision: "approved"\|"rejected", reason?}`): `rejected` bắt buộc `reason` `1–1000` ký tự (`422`), lưu `review_reason`/`reviewed_by`/`reviewed_at` trên `professional_verifications` (migration `0016_expert_review_fields`), chỉ chuyển từ `pending` (`409` nếu đã duyệt, `404` nếu không tồn tại), ghi `admin_audit_logs` (`action="expert_review"`, `detail={"source","role","decision"}`, không ghi `reason`), response chỉ gồm `{expert_id, status, reviewed_at}` (không PII/giấy tờ). Chuyên gia chưa `is_verified` bị `403 AUTH_FORBIDDEN` trên các route nhận khách (`/me/clients`, `/me/appointments`, `PATCH /me/appointments/{id}`). |
| 2026-11-28 | `v1.1-admin-a5` | Backend Team  | **Knowledge Publish & Community Moderation (`A5`):** migration `0017_knowledge_and_moderation` tạo bảng `knowledge_articles` (`slug` unique, `status` `draft\|published`, `reviewed_by`, `published_at`) và thêm `community_posts.is_hidden`. Thêm `GET /api/v1/knowledge` (công khai, chỉ trả `published`), `POST /api/v1/admin/knowledge/{slug}/publish` (`content_editor`\|`ops_admin`, `404`/`409`, audit `knowledge_publish`), `GET /api/v1/admin/reports` (`moderator`\|`ops_admin`, `limit` `1–100`, không lộ PII/user_id người báo cáo), `POST /api/v1/admin/reports/{report_id}/resolve` (`moderator`\|`ops_admin`, `{action: "hide_post"\|"dismiss"}`, `404`/`409`, ẩn bài khỏi `GET /community/posts`, audit `report_resolve`, gửi thông báo cố định `"Báo cáo của bạn đã được xử lý."`). Seed `scripts/seed_placeholder_knowledge.py` tạo idempotent 10 bài `draft` `[DEMO – CHƯA DUYỆT]`. |
| 2026-11-28 | `v1.1-professional-register` | Backend Team  | **Professional Self-Service Registration:** thêm `POST /api/v1/professionals/register` (yêu cầu đăng nhập; body: `title` `1–255`, `bio` `1–2000`, `hourly_rate` `1–100`, `specializations` `1–10` chuỗi `1–100`, `license_number` `1–100`, `issuing_authority` `1–255`). Tạo `professionals` (`is_verified=false`, `is_demonstration_data=false`) và `professional_verifications` (`verification_status="pending"`), trả `201` `{professional_id, status: "pending"}` (không lộ `license_number`/`issuing_authority`, không tạo `admin_audit_logs`). Đã có hồ sơ → `409`; sai body → `422`; chưa đăng nhập → `401`. **Quyền nhận khách (`/me/clients`, `/me/appointments`) chỉ được kích hoạt sau khi `expert_reviewer`/`ops_admin` duyệt `approved` qua route A4.** |
| 2026-11-28 | `v1.1-professional-role-sync` | Backend Team  | **Professional Role Sync & Pending Profile Access:** `GET /api/v1/professionals/me/profile` giữ nguyên `require_role("professional")` (không gắn `_require_verified_professional`) để chuyên gia `pending` xem hồ sơ của chính mình (`200`, không lộ `license_number`/`issuing_authority`); mọi route `require_role("professional")` còn lại (`/me/clients`, `/me/appointments`, `PATCH /me/appointments/{id}`) đều bắt buộc `_require_verified_professional` (quyền nhận khách chỉ khi `approved`). `users.role` được đồng bộ với `professionals.is_verified` trong cùng transaction qua `professional_service.sync_professional_verification_status`: khi `is_verified=true` nâng lên `"professional"`, khi `is_verified=false` (bao gồm `rejected` từ `review_expert_verification` hoặc khi thu hồi duyệt) hạ về `"user"`. |
| 2026-11-28 | `v1.1-contract-audit` | Backend Team  | **API Contract Audit vs Frontend Calls:** đối chiếu toàn bộ lời gọi API thực tế từ `frontend/src` (29 endpoint duy nhất) với 57 route OpenAPI của backend: **29/29 đã có trên backend (0 thiếu, 0 nợ mới)**. Bổ sung mô tả 14 route backend đã triển khai nhưng chưa ghi đầy đủ `METHOD /api/v1/...` trong contract (`DELETE /auth/account`, `GET /me/export`, `POST/DELETE /me/expert-consents/{professional_id}`, `GET /ai/user/results`, `DELETE /community/posts/{post_id}`, `POST /professionals/appointments/{appointment_id}/cancel`, `GET /professionals/me/appointments`, `PATCH /professionals/me/appointments/{appointment_id}`, `GET /professionals/me/clients`, `GET /professionals/me/clients/{user_id}/summary`, `PATCH /notifications/{notification_id}/read`, `POST /notifications/read-all`, `DELETE /notifications/{notification_id}`). |
| 2026-11-28 | `v1.1-admin-stats` | Backend Team  | **Admin Anonymous Aggregate Stats:** thêm `GET /api/v1/admin/stats` (chỉ `ops_admin`, `401` khi chưa đăng nhập, `403 AUTH_FORBIDDEN` với vai trò khác; chỉ đọc, không ghi `admin_audit_logs`, không lộ `user_id`/`email`/`full_name`/bản ghi cá nhân). Trả các tổng toàn hệ thống (không che): `total_users`, `active_users_30d` (có check-in hoặc nhật ký trong 30 ngày), `checkins_30d`, `community_posts`, `open_reports` (`status` ∈ `{open, pending}`); và các nhóm con áp dụng small-cell `< 10` (`{count: null, suppressed: true}`, ngược lại `{count, suppressed: false}`): `professionals_by_status` (`pending`/`approved`) và `reports_by_reason`. Dữ liệu rỗng trả `0` và `{}`. |
| 2026-11-28 | `v1.1-expert-suspension` | Backend Team  | **Expert Suspension & 7-Day Appeal:** migration `0018_expert_suspension` thêm `suspension_reason` (nội bộ), `suspended_by` (FK `users` SET NULL), `suspended_at`, `appeal_status` (`none\|open\|upheld\|overturned`), `appeal_text` (tối đa `2000`), `appeal_deadline` trên `professional_verifications`. Thêm `POST /api/v1/admin/experts/{expert_id}/suspend` (`ops_admin`, `{reason}` `1–1000`, đặt `is_verified=false` & hạ `users.role="user"` qua `sync_professional_verification_status`, trạng thái `"suspended"`, `appeal_status="open"`, `appeal_deadline = now + 7 ngày`, `404`/`409`, không xóa lịch hẹn/consent, audit `expert_suspend` `detail={source, role}` không chứa `reason`, thông báo cố định `"Hồ sơ chuyên gia của bạn đang tạm ngưng. Bạn có thể gửi kháng nghị trong thời hạn quy định."`), `POST /api/v1/professionals/me/appeal` (`get_current_user`, `{text}` `1–2000`, chỉ khi `suspended` + `appeal_status="open"` + còn hạn, ngược lại `409`), `POST /api/v1/admin/experts/{expert_id}/appeal-decision` (`ops_admin` khác `suspended_by` nếu trùng trả `403`, `{decision: "upheld"\|"overturned"}`, `overturned` khôi phục `is_verified=true` & `users.role="professional"`, audit `expert_appeal_decision` `detail={source, role, decision}`), và `GET /api/v1/admin/experts/suspended` (`ops_admin`, không tự động gỡ khóa khi quá hạn, ghi nhận `is_appeal_overdue`). |
| 2026-11-28 | `v1.1-suspension-visibility` | Backend Team  | **Suspension Reason Visibility:** loại bỏ `suspension_reason` khỏi response của `GET /api/v1/admin/experts/suspended`; thêm `GET /api/v1/admin/experts/{expert_id}/suspension` (chỉ đọc, không ghi audit, `401` khi chưa đăng nhập, `404` khi không tìm thấy/chưa suspended, chỉ trả `suspension_reason` cho đúng `ops_admin` có `current_user.id == suspended_by`; `ops_admin` khác hoặc vai trò khác trả `403 AUTH_FORBIDDEN`). |
| 2026-11-28 | `v1.1-chat-sessions` | Backend Team  | **Chat Sessions (`open`/`closed`, không tự xóa):** migration `0019_chat_sessions` tạo bảng `chat_sessions` (`id`, `user_id` FK `users` CASCADE, `title` tối đa `60` ký tự, `mode` ∈ `{counsel, screening}`, `status` ∈ `{open, closed}`, `started_at`, `closed_at`; index `(user_id, mode, status)` và partial unique index tối đa 1 phiên `open` mỗi `(user_id, mode)`) và thêm cột nullable `messages.session_id` (FK `chat_sessions` CASCADE). Thêm `app/core/topics.py` (`TOPIC_CODES` gồm 8 mã chuẩn). Thêm nhóm `/api/v1/chat/sessions` (yêu cầu đăng nhập `401`, phiên người khác `404`): `POST /api/v1/chat/sessions` (`201`, đóng phiên `open` cùng `mode` trong cùng transaction), `GET /api/v1/chat/sessions` (phân trang `limit` mặc định `50` tối đa `100`, sắp `started_at DESC`), `GET /api/v1/chat/sessions/{session_id}` (kèm tin nhắn đã giải mã), `PATCH /api/v1/chat/sessions/{session_id}` (đổi `title` `1–60` ký tự, sai `422`), `POST /api/v1/chat/sessions/{session_id}/messages` (`201`, tự sinh `title` 60 ký tự đầu nếu rỗng, phiên `closed` trả `409`), `POST /api/v1/chat/sessions/{session_id}/close` (`409` nếu đã `closed`, gọi hook `enqueue_session_analysis(session_id)` đúng một lần), `DELETE /api/v1/chat/sessions/{session_id}` (`204`, xóa phiên và tin nhắn của phiên — chỉ khi người dùng tự xóa). |
| 2026-11-28 | `v1.1-session-insights` | Backend Team  | **Session Insights & Daily Mood:** migration `0020_session_insights_daily_mood` tạo bảng `session_insights` (`id`, `session_id` UNIQUE FK `chat_sessions` CASCADE, `user_id` FK `users` CASCADE, `score` ∈ `[-1.0, +1.0]`, `label` `1–5`, `topics` JSON ≤ 3 mã thuộc `TOPIC_CODES`, `summary` ≤ 300 ký tự không chứa nội dung thô, `created_at`; index `(user_id, created_at)`) và `daily_mood` (PK `(user_id, day)`, `score`, `label`, `session_count`, `topics` ≤ 3; index `(user_id)`). Điểm ngày được tính qua một hàm duy nhất `mood_service.compute_daily_mood(db, user_id, day)` (chỉ tính phiên `closed`; xóa dòng nếu ngày không còn insight). `session_analysis_service.analyze_session(db, session_id)` chạy đồng bộ idempotent qua hook khi `close_session` (dùng bộ quy tắc mock tiếng Việt deterministic, không gọi AI ngoài). Xóa phiên (`DELETE /api/v1/chat/sessions/{session_id}`) xóa insight và tính lại `daily_mood` đúng ngày đó. Thêm `GET /api/v1/chat/mood?from=YYYY-MM-DD&to=YYYY-MM-DD` (chỉ đọc của chính mình, tối đa `366` ngày, sai khoảng trả `422`, ngày không có dữ liệu không trả dòng). |
| 2026-11-28 | `v1.1-user-memory` | Backend Team  | **User-Controlled Encrypted Memory:** migration `0021_user_memory` tạo bảng `user_memory` (`id`, `user_id` FK `users` CASCADE, `content` mã hóa mức trường `1–500` ký tự trước mã hóa, `source_session_id` nullable FK `chat_sessions` SET NULL, `created_at`, `updated_at`; index `(user_id, created_at)`). Giới hạn tối đa `100` mục/người dùng (vượt `409`). Thêm nhóm `/api/v1/chat/memory` (chỉ chính người dùng, chưa đăng nhập `401`, người khác `404`; không ghi `admin_audit_logs`, không expose cho admin/chuyên gia): `GET /api/v1/chat/memory` (phân trang `limit` mặc định `50` tối đa `100`, giải mã `content`), `POST /api/v1/chat/memory` (`201`, `422` khi rỗng/`>500`), `PATCH /api/v1/chat/memory/{memory_id}` (`200`), `DELETE /api/v1/chat/memory/{memory_id}` (`204`), `DELETE /api/v1/chat/memory?confirm=true` (`204`, thiếu `confirm=true` trả `422`). Xóa phiên không xóa bộ nhớ (`source_session_id` đặt `NULL`). Thêm `user_memory_service.get_memory_for_prompt(db, user_id, limit)` cho bước AI sau. |
| 2026-11-28 | `v1.1-screening-session` | Backend Team  | **Guided Screening Sessions (`mode="screening"`):** migration `0022_screening_session` tạo bảng `screening_answers` (`id`, `session_id` FK `chat_sessions` CASCADE, `item_code`, `option_code`, `score` `0–3`, `created_at`, `UNIQUE(session_id, item_code)`) và `screening_session_results` (`id`, `session_id` UNIQUE FK `chat_sessions` CASCADE, `total_score`, `level_code` ∈ `{low, moderate, elevated}`, `referral_recommended`, `items_json`, `scale_note`, `created_at`; tách tên khỏi `screening_results` cũ của `/questionnaires/*`). Dữ liệu 6 mục không tên bệnh nằm trong `app/core/screening_flow.py`, mỗi mục có ≥ 5 lựa chọn cố định. Thêm nhóm `/api/v1/chat/screening` (`401` chưa đăng nhập, `404` phiên người khác): `POST /api/v1/chat/screening/sessions` (`201`, trả câu hỏi đầu), `POST /api/v1/chat/screening/sessions/{session_id}/answer` (`422` option sai, `409` phiên đã đóng, ghi đè nếu trả lời lại cùng mục; hoàn tất khi đủ ≥ 5 mục hoặc 6 vòng, đóng phiên qua `close_session` kích hoạt hook phân tích; dùng ngưỡng `screening_scales` published nếu có, ngược lại dùng mặc định kèm `scale_note="chưa xác nhận thang đo"`; khi `elevated` kèm thông điệp cố định và danh sách chuyên gia đã duyệt chỉ gồm tên hiển thị/title), `GET /api/v1/chat/screening/sessions/{session_id}/result` (`404` nếu chưa hoàn tất). Không tự ghi `user_memory` hay `notifications`. |
| 2026-11-28 | `v1.1-context-ai` | Backend Team  | **Context Builder & Gated AI Provider (`counsel`):** thêm `context_builder.build_context(db, user_id, session_id, token_budget=3000)` tổng hợp dữ liệu của đúng user (`user_memory` ≤ 20 mục đã giải mã, `session_insights` 7 ngày, `daily_mood` 7 ngày, và lượt hội thoại phiên hiện tại), ước lượng `token = ceil(chars / 2)`, cắt theo thứ tự lượt cũ nhất (thêm dòng `"đã lược bớt N lượt cũ"`, luôn giữ lượt cuối) → bộ nhớ cũ nhất (luôn giữ mục mới nhất) → tóm tắt cũ; luôn giữ điểm cảm xúc. Thêm `ai_provider` (`MockProvider` mặc định deterministic; `GeminiProvider` REST `httpx` timeout 20s không retry trên lỗi 5xx/mạng, hỗ trợ xoay vòng danh sách `GEMINI_API_KEYS` với cooldown `GEMINI_KEY_COOLDOWN_SECONDS=60` khi gặp `429`, không log key/nội dung, chỉ kích hoạt khi đủ cả 3 điều kiện `GEMINI_ENABLED=true`, `GEMINI_D04_APPROVED=true`, và có `GEMINI_API_KEY`/`GEMINI_API_KEYS`). Nối `build_context` + `ai_provider` + `COUNSEL_SYSTEM_PROMPT` (không chẩn đoán/tên bệnh/kê đơn, kèm đường dây nóng khi có dấu hiệu nguy hiểm) vào `POST /api/v1/chat/sessions/{session_id}/messages` cho phiên `mode="counsel"`. |
| 2026-11-28 | `v1.1-community-v2` | Backend Team  | **Community v2 (chủ đề, tiêu đề, ảnh magic-byte, phản ứng, lưu bài, bình luận lồng nhau):** migration `0023_community_v2` thêm `topic_code` (`talk\|study_work\|love_family\|healing`), `reply_intent` (`listen\|encourage\|advice\|experiences`, tùy chọn), `image_path`, `updated_at` trên `community_posts`; nâng cấp `community_reactions` theo `kind` (`empathy\|listen\|encourage`, `UNIQUE(post_id, user_id, kind)`); tạo `community_saves` (`UNIQUE(post_id, user_id)`); thêm `parent_id` & `depth` (`0–2`) trên `community_comments`. Bảng chủ đề cộng đồng `app/core/community_topics.py` tách khỏi `TOPIC_CODES` của chat. `POST /api/v1/community/posts` bắt buộc `title` (`1–120`), `topic_code`, `content` (`1–5000`), `is_anonymous` mặc định `true` (giữ nguyên ẩn danh và lọc khủng hoảng). `GET /api/v1/community/posts?topic=&sort=new\|popular&limit=&offset=` (`popular` = tổng phản ứng + số bình luận, loại bài bị ẩn/gắn cờ; `likes_count` là tổng phản ứng, tính động từ bảng `community_reactions`). Thêm `POST /api/v1/community/posts/{post_id}/image` (chỉ tác giả, kiểm magic bytes `jpg/png/webp`, ≤ `2 MB`, `415`/`413`, lưu UUID trong `COMMUNITY_UPLOAD_DIR`), `GET /api/v1/community/posts/{post_id}/image` (chỉ trả bài không bị ẩn/gắn cờ), `POST`/`GET /api/v1/community/posts/{post_id}/reactions` (toggle idempotent; GET chỉ trả số đếm theo loại, không danh sách người), `POST`/`DELETE /api/v1/community/posts/{post_id}/save`, `GET /api/v1/community/saved` (chỉ bài tự lưu). `POST /api/v1/community/posts/{post_id}/comments` hỗ trợ `parent_id` (`depth > 2` trả `422`, bài ẩn/gắn cờ trả `409`), bình luận trực tiếp trên bài người khác tạo thông báo cố định `"Có bình luận mới trên bài viết của bạn."` (không nội dung bình luận/danh tính). |
| 2026-11-28 | `v1.1-expert-slots` | Backend Team  | **Expert 30-Min Slots, Booking, Accept/Decline & In-Appointment Messages:** migration `0024_expert_slots` tạo `expert_slots` (`id`, `professional_id` FK CASCADE, `starts_at` bội số 30 phút UTC, `duration_minutes=30`, `status` ∈ `{open, booked, blocked}`, `appointment_id` FK SET NULL, `UNIQUE(professional_id, starts_at)`), bổ sung cột trên `appointments` (`slot_id`, `price_total`, `location_text`, `decline_reason`, `proposed_alt_time`, `agreed_share`, `confirmed_at`), và tạo `expert_appointment_messages` (`content` mã hóa `encrypt_field`, `1–1000` ký tự trước mã hóa). Chuyển trạng thái hợp lệ: `requested → accepted \| declined \| cancelled`, `accepted → completed \| cancelled` (sai trả `409`). Chuyên gia đã duyệt (`_require_verified_professional`, pending/suspended `403`): `POST/GET /api/v1/professionals/me/slots` (lệch 30 phút/quá khứ `422`, trùng `409`), `DELETE /api/v1/professionals/me/slots/{slot_id}` (chỉ khi `open`, `booked` trả `409`), `POST /api/v1/professionals/me/appointments/{id}/accept` (`offline` bắt buộc `location_text`, thiếu `422`), `/decline` (bắt buộc `reason` `1–500` hoặc `proposed_alt_time`, thiếu `422`, trả slot về `open`), `/complete`, `/cancel`. Người dùng: `GET /api/v1/experts?topic=&format=&sort=fit\|price` (chỉ chuyên gia đã duyệt + slot `open` 14 ngày tới; sắp theo khớp chuyên môn rồi giá, không có trường tài trợ/`featured`, không lộ `user_id`/`email`/chứng chỉ), `POST /api/v1/appointments` (`slot_ids[]` liên tiếp tối đa `8` slot = 4 giờ, công thức giá `price_total = tổng slot × giá theo giờ / 2`), `GET /api/v1/appointments`, `POST /api/v1/appointments/{id}/cancel` (`requested` hoặc `accepted` chưa đến giờ), `POST /api/v1/appointments/{id}/confirm-share` (`{agreed}`, chỉ khi `accepted`), `POST/GET /api/v1/appointments/{id}/messages` (chỉ 2 bên lịch, người khác `404`, chỉ khi `requested\|accepted`). Thông báo cố định không chứa lý do/nội dung: `"Bạn có lịch hẹn mới đang chờ xác nhận."` (đặt lịch), `"Lịch hẹn của bạn đã được chuyên gia xác nhận."` (accept), `"Chuyên gia không thể nhận lịch hẹn này. Bạn có thể chọn khung giờ khác."` (decline). |
| 2026-11-28 | `v1.1-user-profile-password` | Backend Team  | **User Profile Update & Password Change (không cần migration):** thêm `PATCH /api/v1/me/profile` (yêu cầu đăng nhập `401`, CSRF cho Web): cho phép cập nhật `full_name` (`1–120`, lưu mã hóa trong `identity_vault`), `avatar_url` (URL `https://` hợp lệ ≤ `500` ký tự hoặc chuỗi rỗng để xóa; `http://` trả `422`), `birth_date` (`YYYY-MM-DD`, không ở tương lai, lưu mã hóa trong `identity_vault`), `gender` (`male\|female\|non_binary\|other\|prefer_not_say`), `bio` (`0–500`). Không cho đổi `email`, `role`, `is_verified`. Response chỉ trả `id`, `full_name`, `email_masked` (dạng `u***@example.com`, không trả email đầy đủ/hash/`user_id`). Thêm `POST /api/v1/auth/change-password` (`{current_password, new_password, confirm_password}`, yêu cầu đăng nhập `401`, CSRF cho Web): xác minh `current_password` bằng `verify_password` (sai → `401 AUTH_UNAUTHORIZED` envelope), `new_password` `8–128` ký tự gồm cả chữ và số, khác `current_password` và khớp `confirm_password` (sai → `422`); **chính sách phiên:** thu hồi toàn bộ `refresh_tokens` của user và xóa cookie Web (yêu cầu đăng nhập lại trên mọi thiết bị); tạo thông báo cố định `"Mật khẩu của bạn vừa được thay đổi."` (không chứa mật khẩu, không ghi audit/log mật khẩu). |
| 2026-11-29 | `v1.1-expert-apply-extended` | Backend Team  | **Extended Expert Application & Evidence Upload:** migration `0025_expert_apply_extended` mở rộng `professionals` (`specialization_text`, `education`, `workplace`, `introduction`, dùng lại `experience_years`) và `professional_verifications` (`evidence_path`, `evidence_mime`, `submitted_at`, `cancelled_at`; bỏ unique `professional_id` để giữ lịch sử `cancelled`/`rejected` khi đăng ký lại, thêm index `(professional_id, created_at)`). `POST /api/v1/professionals/register` bắt buộc thêm `specialization_text`, `education`, `experience_years`, `introduction` (và `workplace` tùy chọn); cho phép đăng ký lại khi bản cũ `cancelled`/`rejected` (tạo bản verification mới `pending`, giữ bản cũ); response không lộ `evidence_path`/`license_number`. Thêm `POST /api/v1/professionals/me/evidence` (multipart, chỉ khi `pending`, `approved`/`cancelled` trả `409`; kiểm magic bytes `pdf/jpg/png`, ≤ `5 MB`, `415`/`413`, lưu UUID trong `EXPERT_EVIDENCE_DIR` ngoài thư mục công khai), `POST /api/v1/professionals/me/cancel` (`pending → cancelled`, ghi `cancelled_at`), `GET /api/v1/professionals/me/application` (trả trạng thái, `review_reason` khi `rejected`, trường hồ sơ; không trả `evidence_path`), và `GET /api/v1/admin/experts/{expert_id}/evidence` (`expert_reviewer`\|`ops_admin`, trả file, ghi `admin_audit_logs` `action="expert_evidence_view"` với `detail={source, role}` không chứa đường dẫn file, `404` nếu không có). |
| 2026-11-29 | `v1.1-expert-client-detail` | Backend Team  | **Expert Client Detail (Consent Gate), Encrypted Appointment Notes & Stats:** migration `0026_expert_appointment_notes` tạo bảng `expert_appointment_notes` (`id`, `appointment_id` UNIQUE FK `appointments` CASCADE, `professional_id` FK `professionals` CASCADE, `summary_shareable` ≤ `1000`, `private_notes` mã hóa `encrypt_field` ≤ `2000`, `follow_up_plan` ≤ `500`, `created_at`, `updated_at`; index `(professional_id, created_at)`). Tất cả 4 route yêu cầu vai trò `professional` và `_require_verified_professional` (`pending`/`suspended` trả `403`): `GET /api/v1/professionals/me/clients/{user_id}` (chỉ trả `200` khi có lịch giữa chuyên gia & khách và có lịch `agreed_share=true`; ngược lại `404`; chỉ trả `display_name`, `joined_at`, `completed_sessions`, danh sách lịch và `summary_shareable` — không trả `email`, `user_id`, `private_notes`, nhật ký, sàng lọc, bộ nhớ, cảm xúc), `POST`/`GET /api/v1/professionals/me/appointments/{appointment_id}/notes` (chỉ chuyên gia của lịch đó, khác trả `404`; `private_notes` mã hóa trong DB và không đi vào AI/thông báo/API user hay admin), và `GET /api/v1/professionals/me/stats` (`total_clients`, `new_clients_30d`, `appointments_by_status`, `completion_rate = completed / (completed + cancelled)`, không chứa danh tính khách). Không ghi `admin_audit_logs`. |
| 2026-11-29 | `v1.1-admin-activity-retention` | Backend Team  | **Anonymous Activity Events, Traffic, Retention & Appeals List:** migration `0027_activity_events` tạo bảng `activity_events` (`id`, `user_id_hash` String 64 HMAC-SHA256 bằng khóa server, `day` Date, `kind` ∈ `{app_open}`, `created_at`; `UNIQUE(user_id_hash, day, kind)`, index `(day)` — tuyệt đối không có cột `user_id`). Gọi `GET /api/v1/auth/me` ghi 1 sự kiện `app_open` idempotent cho ngày UTC hiện tại (bỏ qua nếu thiếu khóa hash). Thêm 3 route chỉ đọc cho `ops_admin` (`401` chưa đăng nhập, `403` vai trò khác): `GET /api/v1/admin/stats/traffic?from=&to=&granularity=day\|week\|month` (tối đa `366` ngày, sai trả `422`; trả `[{period_start, active_users, app_opens}]`), `GET /api/v1/admin/stats/retention` (30 ngày cohort gần nhất theo `users.created_at`; tính `D1/D7/D30`; cohort `< 10` bị che `suppressed: true`, `cohort_size: null`, `d1/d7/d30_rate: null`; `overall` toàn hệ thống không che), và `GET /api/v1/admin/appeals?status=open\|upheld\|overturned` (danh sách kháng cáo `{expert_id, appeal_status, appeal_deadline, appeal_text, submitted_at}`, không trả `email`/họ tên thô; quyết định vẫn dùng `POST /api/v1/admin/experts/{expert_id}/appeal-decision`). |
| 2026-11-29 | `v1.1-community-read-cloudinary` | Backend Team  | **Community Read Endpoints, Search & Cloudinary Image Storage (không cần migration):** thêm `GET /api/v1/community/posts/{post_id}` (cùng schema danh sách, `likes_count` động từ `community_reactions`, ẩn danh & lọc khủng hoảng: bài crisis chỉ tác giả thấy, bài ẩn/flagged trả `404`), `GET /api/v1/community/posts/{post_id}/comments` (danh sách phẳng có `parent_id`, `depth` `0–2`, sắp theo `created_at`, không lộ `author_id`/tên thật khi ẩn danh, bài ẩn/flagged trả `404`), và tham số `search` trên `GET /api/v1/community/posts?search=` (tìm không phân biệt hoa thường trên `title` và `content`, escape `%`/`_`/`\`, tối đa `100` ký tự — vượt trả `422`, không tìm theo tác giả). Tách lưu trữ ảnh qua `app/services/image_storage.py` (`LocalImageStorage` mặc định dùng `COMMUNITY_UPLOAD_DIR`, `CloudinaryImageStorage` chỉ bật khi `IMAGE_STORAGE=cloudinary` VÀ đủ 3 biến `.env`: `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`; thiếu biến tự fallback local và ghi log cảnh báo không chứa giá trị khóa). DB chỉ lưu `ref` (`cld:<public_id><ext>` hoặc tên file cục bộ), không lưu URL chứa khóa; `GET /api/v1/community/posts/{post_id}/image` tải bytes phía server từ secure URL (không redirect lộ URL Cloudinary cho client). |
| 2026-11-30 | `v1.1-admin-list-experts` | Backend Team  | **Admin List Expert Applications (chỉ đọc, không cần migration):** thêm `GET /api/v1/admin/experts?status=pending\|approved\|rejected\|cancelled&limit=&offset=` (mặc định `status=pending`, `limit=50`, tối đa `100`, `offset=0`; quyền `expert_reviewer` hoặc `ops_admin`, `401` chưa đăng nhập, `403 AUTH_FORBIDDEN` vai trò khác, `422` khi `status` sai hoặc `limit > 100`). Sắp theo `COALESCE(submitted_at, created_at)` tăng dần cho `pending`. Response trả `{expert_id, verification_status, submitted_at, created_at, specialization_text, education, experience_years, workplace, has_evidence}` — tuyệt đối không lộ `email`, `full_name`, `evidence_path`, `license_number`, `issuing_authority`. Không ghi `admin_audit_logs` khi chỉ xem danh sách (xem tệp minh chứng vẫn ghi `expert_evidence_view`). |
| 2026-11-30 | `v1.1-backend-pagination-lists` | Backend Team  | **Offset/Limit Pagination cho 5 endpoint danh sách (không cần migration):** bổ sung tham số `limit` (`1–100`, mặc định `50`) và `offset` (`>= 0`, mặc định `0`) kèm sắp xếp ổn định có khóa phụ `id` cho 5 endpoint: `GET /api/v1/experts`, `GET /api/v1/appointments`, `GET /api/v1/professionals/me/appointments`, `GET /api/v1/professionals/me/clients`, `GET /api/v1/admin/appeals`. Tham số ngoài giới hạn (`limit=0`, `limit=101`, `offset=-1`) trả `422` error envelope. **Thay đổi có chủ đích:** gọi không truyền `limit`/`offset` nay trả tối đa `50` phần tử đầu tiên (trước đây không giới hạn) để bảo vệ hiệu năng; giữ nguyên envelope, schema, quyền truy cập và không lộ PII mới. |


---

## 16. Quyền riêng tư & Đồng ý theo từng mục (Privacy Consent v2)

### 16.1 `GET /api/v1/me/consents`
- Yêu cầu đăng nhập.
- Trả về `data` giữ tương thích ngược (`service`, `analytics`, `ai_sharing`) và bổ sung mảng `items`:
  - `personal_mood_view`: mặc định `false`, tự động bật lần đầu khi người dùng dùng tính năng cảm xúc (trừ khi đã chủ động tắt).
  - `ai_deep_questions`: mặc định `false`, cổng chặn cho `POST /api/v1/ai/deep-questions`.
  - `anonymous_analytics`: mặc định `false`, cổng chặn cho ghi nhận sự kiện ẩn danh `activity_events`.
  - `community_profile_public`: mặc định `false`.
  - `share_with_expert_<professional_id>`: mặc định `false`, đồng bộ trực tiếp với bảng `expert_consents`.

### 16.2 `PUT /api/v1/me/consents/{key}`
- Yêu cầu đăng nhập + CSRF (web).
- Body: `{"granted": true|false, "version"?: "2026-11-29"}`.
- Lưu vào `consent_settings` (`UNIQUE(user_id, key)`) và ghi lịch sử vào `consent_history` (không chứa nội dung, không ghi `admin_audit_logs`).

### 16.3 `POST /api/v1/ai/deep-questions`
- Yêu cầu đăng nhập + CSRF (web).
- Nếu chưa bật `ai_deep_questions`: trả `403` error envelope (`code = "AUTH_FORBIDDEN"`).
- Nếu đã bật: trả `200` gồm danh sách câu hỏi gợi mở và nhãn `"Mô phỏng hỗ trợ, không phải chẩn đoán y khoa."`.

### 16.4 `consented_n` trên thống kê Admin
- `GET /api/v1/admin/stats/traffic` và `GET /api/v1/admin/stats/retention` trả thêm `consented_n` (số người dùng hiện đang đồng ý `anonymous_analytics`).


---

## 17. Hỏi sâu bằng AI có cổng đồng ý (`v1.1-ai-deep-questions`)

### 17.1 Bảo vệ dữ liệu bắt buộc
- Chỉ chạy khi `consent_settings.key = "ai_deep_questions"` có `granted = true`. Thiếu đồng ý trả `403` error envelope (`code = "AUTH_FORBIDDEN"`).
- Trước khi gửi AI provider: loại bỏ email, số điện thoại, địa chỉ, tên (`scrub_pii`).
- Prompt hệ thống cố định cấm chẩn đoán và gọi tên bệnh; đầu ra bị lọc theo danh sách từ cấm và yêu cầu tối thiểu 5 lựa chọn (vi phạm thay bằng câu mặc định an toàn).

### 17.2 Endpoints
- `POST /api/v1/chat/deep-questions/start`: body `{"statement": "..."}` -> `201 Created`, trả `session_id`, `round`, `max_rounds` (`8`), `disclaimer`, `question` (`>= 5` lựa chọn).
- `POST /api/v1/chat/deep-questions/{id}/answer`: body `{"option_code": "..."}` -> trả câu hỏi tiếp theo hoặc `completed: true` + `result` (tối đa 8 vòng; lưu `chat_sessions(mode='screening')`, `screening_session_results`, `session_insights`).
- `GET /api/v1/chat/deep-questions/{id}/result`: trả kết luận gợi ý sàng lọc (không gắn tên bệnh).
## 18. Check-in cảm xúc 2 lần/ngày (`v1.1-checkin-limit`)

### 18.1 `POST /api/v1/dashboard/checkin`
- Trả `201 Created` kèm `slot_label` (`morning` trước 12:00, `evening` từ 17:00, `other` còn lại theo `Asia/Ho_Chi_Minh`).
- Tối đa 2 lần/ngày theo `Asia/Ho_Chi_Minh`; lần 2 cách lần 1 ít nhất 8 giờ; không hỗ trợ check-in bù ngày cũ. Vi phạm trả `409 Conflict` error envelope.

### 18.2 `GET /api/v1/dashboard/checkin/today`
- Yêu cầu đăng nhập.
- Trả `data`:
  - `checkins_today`: danh sách check-in hôm nay (giờ VN) kèm `slot_label`.
  - `next_allowed_at`: chuỗi ISO 8601 (`+07:00`) cho thời điểm được phép tiếp theo, hoặc `null` nếu được check-in ngay.
  - `can_checkin`: `boolean`.


---

## 19. Lộ trình chăm sóc thích ứng (`v1.1-adaptive-wellness`)

### 19.1 Nguyên tắc an toàn & dữ liệu
- Phi chẩn đoán (`non-diagnostic`): mọi response tổng quan và đánh giá an toàn đều đi kèm `disclaimer_vi` tiếng Việt.
- Xác nhận tường minh: đề xuất điều chỉnh hằng ngày/tuần/tháng được lưu ở trạng thái `pending` trong `wellness_plan_adjustments`, tuyệt đối không tự ý ghi đè lộ trình đang chạy cho tới khi người dùng gọi `resolve` (`apply` | `swap` | `keep_current`).
- Lịch sử phiên bản bất biến (`wellness_plan_versions`) và cô lập hoàn toàn theo `user_id` (truy cập chéo trả `404`).
- Bộ kiểm tra an toàn độc lập (`WellnessSafetyEngine`): chạy cục bộ trước khi tạo đề xuất; phát hiện tín hiệu tự hại trả `safety.is_crisis = true`, `safety.level = "crisis"`, `emergency_contacts` và `proposal = null`.

### 19.2 Endpoints (đều yêu cầu Bearer token)
- `GET /api/v1/wellness/plan`: tổng quan lộ trình hiện tại, kế hoạch hôm nay, đề xuất chờ xác nhận và `safety`.
- `GET /api/v1/wellness/library`: danh mục hoạt động tự chăm sóc đã kiểm duyệt.
- `POST /api/v1/wellness/baseline`: tạo/cập nhật mục tiêu nền (`focus_areas`, `daily_time_minutes`, `preferred_pace`, `personal_note`) và lưu snapshot phiên bản mới.
- `POST /api/v1/wellness/daily/checkin`: ghi nhận cảm xúc/năng lượng/thời gian rảnh trong ngày, chạy `WellnessSafetyEngine` và tạo đề xuất `pending` (nếu không phải khủng hoảng).
- `POST /api/v1/wellness/adjustments/{adjustment_id}/resolve`: xác nhận đề xuất (`action`: `apply` | `swap` | `keep_current`).
- `POST /api/v1/wellness/daily/activities/{activity_id}/feedback`: ghi nhận phản hồi hoạt động (`completed` | `swapped` | `skipped` | `paused` + `fit_rating`).
- `POST /api/v1/wellness/daily/low-energy`, `POST /api/v1/wellness/pause`, `POST /api/v1/wellness/resume`: bật chế độ ngày ít năng lượng / tạm dừng / tiếp tục lộ trình.
- `GET /api/v1/wellness/reviews/weekly`, `POST /api/v1/wellness/reviews/weekly/propose`, `GET /api/v1/wellness/reviews/monthly`, `POST /api/v1/wellness/reviews/monthly/propose`: tổng kết tuần/tháng và đề xuất điều chỉnh.
- `GET /api/v1/wellness/versions?limit=20`: danh sách lịch sử phiên bản lộ trình (`limit` 1..50).


---

## 20. Sàng lọc 2 tầng PHQ-4 & DASS-21 Stress (`v1.1-screening-v2`)

### 20.1 `GET /api/v1/questionnaires/registry/scales`
- Công khai (không yêu cầu đăng nhập).
- Trả `data`:
  - `disclaimer_vi`: tuyên bố miễn trừ trách nhiệm phi chẩn đoán.
  - `scales`: định nghĩa chuẩn tiếng Việt cho `PHQ-4` (4 câu PHQ-2/GAD-2 + 1 câu an toàn tách riêng) và `DASS-21-STRESS` (7 câu Stress).

### 20.2 `POST /api/v1/questionnaires/quick/submit`
- Yêu cầu Bearer token.
- Body: `{"answers": {"PHQ2_1": 0..3, "PHQ2_2": 0..3, "GAD2_1": 0..3, "GAD2_2": 0..3}, "safety_item_value": 0..3 | null}`.
- Trả `score` (`0..12`, KHÔNG cộng `safety_item_value`), `phq2_score`, `gad2_score`, `recommended_tier2` (`PHQ-9` khi `phq2_score >= 3`, `GAD-7` khi `gad2_score >= 3`), `reusable_answers` (`phq9_1`, `phq9_2`, `gad7_1`, `gad7_2`), `is_crisis_signal` (`true` khi `safety_item_value > 0`) và lưu vào `screening_results` (`questionnaire_code = "PHQ-4"`).

### 20.3 `POST /api/v1/questionnaires/dass-stress/submit`
- Yêu cầu Bearer token.
- Body: `{"answers": {"DASS_01": 0..3, "DASS_06": 0..3, "DASS_08": 0..3, "DASS_11": 0..3, "DASS_12": 0..3, "DASS_14": 0..3, "DASS_18": 0..3}}`.
- Trả `raw_score` (`0..21`), `score = raw_score * 2` (`0..42`), `severity_level` (`normal` | `mild` | `moderate` | `severe` | `extremely_severe`), `interpretation_vi`, `recommendations_vi`, `disclaimer_vi` và lưu vào `screening_results` (`questionnaire_code = "DASS-21-STRESS"`).


---

## 21. Nhắn tin 1-1 với Chuyên gia (`v1.1-consultation-chat`)

### 21.1 Nguyên tắc bảo mật & phân quyền
- Xây dựng trực tiếp trên bảng `appointments`, `professionals` và `expert_appointment_messages` (mã hóa mức trường qua `encrypt_field`/`decrypt_field`).
- Cô lập hoàn toàn theo hai bên tham gia lịch hẹn (`user_id` hoặc `professional.user_id`); người ngoài nhận `404` và không thấy phòng trong `/rooms`.
- Không lộ PII thô (không trả email/SĐT; hiển thị `pro.title` với người dùng và `"Người dùng"` với chuyên gia).
- Chỉ cho phép gửi/xem tin nhắn khi lịch hẹn ở trạng thái hoạt động (`requested`, `accepted`).

### 21.2 Endpoints (đều yêu cầu Bearer token)
- `GET /api/v1/consultation-chat/rooms?limit=50&offset=0`: danh sách phòng 1-1 sắp xếp ổn định theo thời điểm hoạt động mới nhất giảm dần + `room_id` tăng dần (`room_id`, `appointment_id`, `peer_role`, `peer_display_name`, `peer_is_verified`, `scheduled_time`, `appointment_status`, `can_send`, `message_count`, `last_message`, `last_message_at`).
- `GET /api/v1/consultation-chat/rooms/{room_id}/messages?limit=50&offset=0`: danh sách tin nhắn đã giải mã theo thứ tự thời gian tăng dần.
- `POST /api/v1/consultation-chat/rooms/{room_id}/messages`: body `{"content": "1..1000 ký tự"}` -> `201 Created`, mã hóa nội dung trước khi lưu DB.


---

## 22. Bộ tổng hợp tín hiệu & Quyết định điều chỉnh lộ trình (`v1.2-wellness-signals`)

Trả về trong trường `data.signal_decision` của `GET /api/v1/wellness/plan`.

### 22.1 4 nguồn tín hiệu độc lập (tự suy giảm an toàn nếu thiếu nguồn)
| Nguồn | Bảng / Dữ liệu | Cửa sổ | Ràng buộc Consent |
| --- | --- | --- | --- |
| `daily_mood` | `daily_mood` (điểm cảm xúc ngày 1–5) | 7 ngày gần nhất | Không bắt buộc |
| `today_checkin` | `emotion_checkins` (check-in 2 lần/ngày) | Ngày hiện tại (`Asia/Ho_Chi_Minh`) | Không bắt buộc |
| `screening` | `screening_results` (PHQ-4 / DASS-21 / PHQ-9 / GAD-7 gần nhất) | Kết quả gần nhất | **Bắt buộc `personal_mood_view = true`** (nếu tắt → `status = "consent_skipped"`, không đưa vào quyết định) |
| `feedback` | `wellness_activity_feedback` (`completed` / `skipped` / `paused` / `fit_rating = too_hard`) | 14 ngày gần nhất | Không bắt buộc |

### 22.2 Ngưỡng học thói quen hoạt động (cửa sổ 14 ngày)
- **Nhóm hoạt động phù hợp (`preferred_categories`, tối đa 3 nhóm):** nhóm phải đạt **đồng thời**:
  - `completed_count >= 2` (`PREFERRED_MIN_COMPLETED = 2`)
  - `completed_count / (completed_count + skipped_count) >= 0.60` (`PREFERRED_MIN_RATE = 0.60`)
- **Nhóm hoạt động nên tránh tạm thời (`avoid_categories`, tối đa 3 nhóm):** nhóm phải đạt **đồng thời**:
  - `skipped_count >= 2` (`AVOID_MIN_SKIPPED = 2`)
  - `skipped_count / (completed_count + skipped_count) >= 0.60` (`AVOID_MIN_RATE = 0.60`)

### 22.3 Thứ tự ưu tiên quyết định duy nhất (`decide_plan_adjustment`)
| Ưu tiên | `decision` | Điều kiện kích hoạt | `recommended_pace` | Hành vi & Gợi ý |
| --- | --- | --- | --- | --- |
| **1 (Cao nhất)** | `reduce_and_suggest_expert` | `screening.status == "elevated"` (`moderate` / `moderately_severe` / `severe` / `extremely_severe` / `high` / `crisis` hoặc `is_crisis_signal = true`, khi đã cấp consent) | `ultra_gentle` | **Không bao giờ tăng cường độ**; bật gợi ý chế độ năng lượng thấp và đặt `recommend_expert = true` (liên kết sang `/experts`). |
| **2** | `lower_intensity` | `daily_mood` giảm (`delta <= -0.5` hoặc `>= 2` ngày liên tiếp `<= 2.2` hoặc TB `<= 2.2`) **HOẶC** `today_checkin` năng lượng thấp (`avg_energy <= 2.2` / lần gần nhất `<= 2` / `avg_mood <= 2.0`) | `ultra_gentle` (cả 2 cùng thấp) hoặc `gentle` | Hạ cường độ, ưu tiên hoạt động phục hồi nhẹ nhàng (`recommend_low_energy = true`). |
| **3** | `reduce_activity_count` | `total_feedback >= 3` và `completion_rate < 0.50` (< 50%) | `gentle` | Giảm số lượng hoạt động mỗi ngày, không tăng tải, ưu tiên `preferred_categories`. |
| **4 (Tăng nhẹ)** | `gentle_step_up` | Cả 3 mức trên đều an toàn **VÀ** `completed_count >= 4` **VÀ** `completion_rate >= 0.80` (≥ 80%) | `moderate` | **Đề xuất tăng nhẹ** (tùy chọn, không tự ghi đè kế hoạch đang chạy) thời lượng ở `preferred_categories`. |
| **5 (Mặc định)** | `keep_current` | Các trường hợp còn lại (ổn định hoặc chưa đủ dữ liệu) | `gentle` | Duy trì lộ trình hiện tại, không lỗi ngay cả khi thiếu toàn bộ 4 nguồn. |

### 22.4 Ranh giới phi chẩn đoán
- Mọi quyết định đều trả kèm `reason_vi` (lý do đọc được bằng tiếng Việt), `signals_used` (danh sách nguồn đã dùng), và `non_diagnostic_notice_vi`.
- Chỉ điều chỉnh lộ trình hoạt động tự chăm sóc; **tuyệt đối không** đưa nhãn bệnh, không kê đơn hay thay thế thăm khám y khoa.


---

## 23. Nhắc lịch hẹn tự động 24h / 1h (`v1.2-appointment-reminders`)

### 23.1 Cửa sổ nhắc lịch & Chống trùng lặp (Idempotent)
- Chỉ áp dụng cho lịch hẹn có `status = "accepted"` và `scheduled_at` nằm trong `(now, now + 24h]` (cả người dùng và chuyên gia đã xác minh đều nhận được nhắc lịch).
- Hai cửa sổ cố định:
  - **Cửa sổ 24 giờ (`reminder_24h`):** `60 phút < minutes_until <= 24 giờ` — chống trùng trong 24 giờ (`DEDUPE_LOOKBACK_24H_HOURS = 24`).
  - **Cửa sổ 1 giờ (`reminder_1h`):** `0 < minutes_until <= 60 phút` — chống trùng trong 2 giờ (`DEDUPE_LOOKBACK_1H_HOURS = 2`).
- Thông báo sinh ra dùng **mẫu hệ thống cố định** (`appointment_reminder_24h`, `appointment_reminder_1h`) — tuyệt đối không chứa PII, email hay ghi chú riêng tư.

### 23.2 Endpoints (yêu cầu Bearer token)
- `GET /api/v1/notifications`: tự động đồng bộ nhắc lịch hẹn sắp tới trước khi trả danh sách thông báo.
- `GET /api/v1/notifications/upcoming-reminders`: đồng bộ idempotent và trả `data = {"reminders": [...], "generated_count": int}` để hiển thị banner đếm ngược trên `/appointments` và kích hoạt thông báo trình duyệt (chỉ khi người dùng chủ động cấp quyền `Notification.requestPermission()`).


---

## 24. Báo cáo Chất lượng Vận hành Admin & Script Seed Demo E2E (`v1.2-admin-quality`)

### 24.1 `GET /api/v1/admin/stats/quality`
- Yêu cầu vai trò `ops_admin` (0 PII).
- Trả các chỉ số đánh giá chất lượng vận hành:
  - `expert_approval_rate`, `expert_rejection_rate` (tính trên `experts_approved + experts_rejected`).
  - `avg_appeal_resolution_hours` (thời gian xử lý kháng cáo trung bình tính theo giờ giữa `suspended_at` và `reviewed_at` của các kháng cáo đã quyết định).
  - `reports_resolved_within_24h_rate` (tỷ lệ báo cáo cộng đồng đã xử lý trong vòng 24 giờ kể từ `created_at`).
  - `appointment_completion_rate` (tỷ lệ hoàn thành buổi tư vấn trên tổng `completed + cancelled`).

### 24.2 Script Seed Kịch bản Demo E2E (`backend/scripts/seed_demo_e2e.py`)
- Chạy 1 dòng lệnh (idempotent, chạy lại nhiều lần không lỗi):
  `cd backend && PYTHONPATH=. .venv-mac/bin/python scripts/seed_demo_e2e.py`
- Khởi tạo trọn bộ kịch bản: `demo.user@mindtrace.app`, `demo.expert@mindtrace.app`, `demo.admin@mindtrace.app` (mật khẩu `DemoPass123!`) cùng dữ liệu thật xuyên suốt: `DailyMood` 5 ngày → Check-in 2 lần/ngày → DASS-21 + AI Insight → Adaptive Wellness Plan → Lịch hẹn hoàn tất (có chat 1-1 mã hóa & `summary_shareable`) + Lịch sắp tới (6h tới để hiện nhắc lịch 24h) → Thư viện Kiến thức → Báo cáo cộng đồng xử lý <24h & Hồ sơ chuyên gia/kháng cáo cho Admin KPIs.

---

## 25. Quản lý phiên đăng nhập (`/auth/sessions`) & Hoạt động cộng đồng cá nhân (`/community/me/*`) — Đợt 5

### 25.1. Quản lý phiên đăng nhập theo thiết bị (Auth Sessions)

Access token JWT chứa claim tùy chọn `sid` (`family_id` của phiên refresh token). Khi người dùng đăng nhập từ web (cookie) hoặc ứng dụng di động (`ios` / `android`), server định danh chính xác phiên hiện tại để hiển thị và bảo vệ khỏi thao tác tự thu hồi nhầm.

| Method | Path | Auth | Mô tả |
|---|---|---|---|
| `GET` | `/api/v1/auth/sessions` | Bearer | Liệt kê tất cả phiên đăng nhập đang hoạt động (chưa thu hồi, chưa hết hạn) của người dùng hiện tại, gom theo `family_id`, có cờ `is_current`. |
| `DELETE` | `/api/v1/auth/sessions/{family_id}` | Bearer + CSRF (web) | Thu hồi một phiên đăng nhập cụ thể trên thiết bị khác. |
| `POST` | `/api/v1/auth/sessions/revoke-others` | Bearer + CSRF (web) | Thu hồi đồng loạt mọi phiên đăng nhập đang hoạt động của người dùng hiện tại **ngoại trừ** phiên hiện tại (`current_family_id`). |

**Quy tắc bảo mật bắt buộc cho `DELETE /api/v1/auth/sessions/{family_id}`:**
- **Chặn tự thu hồi phiên hiện tại (`409 Conflict`):** Nếu `family_id == current_family_id`, API trả về `409` với thông điệp rõ ràng (và UI `/profile` không hiển thị nút thu hồi trên phiên mang nhãn `Thiết bị hiện tại`), tránh vô tình đăng xuất đột ngột người dùng đang thao tác.
- **Kiểm tra chủ sở hữu nghiêm ngặt (`404 Not Found`):** Chỉ truy vấn các dòng `RefreshToken` thuộc `user_id == current_user.id`. Mọi `family_id` không tồn tại hoặc thuộc tài khoản khác đều trả về `404` (không tiết lộ sự tồn tại chéo tài khoản).
- **Rate limit riêng:** Nhóm `/api/v1/auth/sessions*` áp dụng bucket riêng `30 req/phút/IP`, tách biệt khỏi bucket chống brute-force `10 req/phút/IP` của `/auth/login`, `/auth/register`.

### 25.2. Hoạt động cộng đồng cá nhân (Personal Community Activity)

| Method | Path | Auth | Mô tả |
|---|---|---|---|
| `GET` | `/api/v1/community/me/posts` | Bearer | Danh sách bài viết do người dùng hiện tại đăng (bao gồm cả bài đang ẩn `is_hidden: true`), kèm `likes_count`, `comments_count`, `topic_code`, `created_at`. |
| `GET` | `/api/v1/community/me/comments` | Bearer | Danh sách bình luận do người dùng hiện tại đã viết, kèm `post_id` và `post_title` để điều hướng lại bài gốc. |
| `PATCH` | `/api/v1/community/posts/{post_id}/hide` | Bearer + CSRF (web) | Bật/tắt trạng thái ẩn (`{"is_hidden": boolean}`) của bài viết thuộc quyền sở hữu tác giả (`author_id == current_user.id`; trả về `404` nếu không phải tác giả). Bài bị ẩn biến mất khỏi bảng tin công khai nhưng vẫn hiển thị trong `/community/me/posts` để tác giả có thể hiện lại bất kỳ lúc nào. |

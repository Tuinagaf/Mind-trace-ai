# Báo cáo sự cố: Hội thoại `conv_active` dùng chung & Tin nhắn lặp (`INCIDENT_CHAT_SHARED`)

- **Thời điểm phát hiện:** `2026-11-20`
- **Mức độ:** Nghiêm trọng (rò rỉ cách ly dữ liệu giữa người dùng trên `POST /api/v1/ai/chat`).

## 1. Nguyên nhân gốc
1. `backend/app/api/v1/ai.py` (`chat_companion`) trước đây gán cứng `conv_id = req.conversation_id or "conv_active"`, không lọc `Conversation.user_id == current_user.id`, dùng `Optional[User]`, và nuốt lỗi DB bằng `except Exception: pass`.
2. **Điều tra tin nhắn lặp tại `2026-11-20 06:05:41 UTC` (`mind_trace.db` & `mind_trace_manual_test.db`):**
   - Trong `mind_trace_manual_test.db` có `148` dòng `messages` (`140` cặp liền kề cùng `sender_type` cách nhau `< 1s`); trong `mind_trace.db` có `44` dòng (`40` cặp liền kề cách nhau `< 1s`).
   - Tại `2026-11-20 06:05:41.047464` → `.159460` UTC có `42` dòng (`21` cặp `user` + `companion` cách nhau `~5.8ms` mỗi cặp).
   - **Kết luận:** Không phải 1 request sinh 2 tin, mà là **nhiều request `POST /api/v1/ai/chat` tuần tự** (từ script seed/benchmark) cùng ghi vào một `conv_active` dùng chung.

## 2. Phạm vi dữ liệu trong `backend/*.db` (không xóa bản sao nào)
- `backend/mind_trace.db`: `1` dòng `conversations` (`id='conv_active'`, `user_id='5b03afc9-5422-4331-b0c8-9a163110652f'`), `44` dòng `messages`.
- `backend/mind_trace_manual_test.db`: `1` dòng `conv_active`, `148` dòng `messages`.
- `backend/mind_trace_synthetic.db`, `backend/mind_trace_bench_1b3.db`, `backend/mind_trace_uitest.db`, `backend/mind_trace_mig_check.db`, và các bản sao bench (`bench_1b2.db`, `bench_http.db`, `bench_p1_http.db`, `bench_p1_tc.db`, `bench_tc.db`, `mind_trace_0005_test.db`, `mind_trace_bench_http.db`, `mind_trace_bench_sql.db`, `mind_trace_check.db`, `mind_trace_downgrade_check.db`, `mind_trace_manual_25.db`, `mind_trace_phase1_test.db`, `mind_trace_rot.db`): mỗi file có `1` dòng `conv_active` (`user_id='5b03afc9-5422-4331-b0c8-9a163110652f'`), `146` dòng `messages`.

## 3. Hành động khắc phục đã thực hiện
1. **Migration `0005b` (`0005b_legacy_shared_conversations.py`):** thêm cột `conversations.legacy_shared BOOLEAN NOT NULL DEFAULT 0`, đặt `legacy_shared = 1` cho `conv_active`, không gán lại `user_id`.
2. **Sửa `POST /api/v1/ai/chat` (`ai.py`):** bắt buộc `Depends(get_current_user)` (`401`), sinh UUID v4 khi không gửi `conversation_id`, lọc `(id, user_id, legacy_shared=False)` (`404 RESOURCE_NOT_FOUND` nếu không khớp), bỏ `except pass` và ghi log `request_id` + `exc_type` (không ghi content) kèm `500 INTERNAL_ERROR`.
3. **Frontend (`/companion`):** hiển thị `"Vui lòng đăng nhập để trò chuyện."` khi nhận `401`, không tự gửi lại.
4. **Chưa làm trong bước này:** chưa mã hóa `messages.content` (chờ Migration `0006` duyệt Tầng B riêng), chưa bật `AI_STRESS_SCORING_ENABLED`.

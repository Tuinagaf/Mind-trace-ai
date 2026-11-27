# Hướng dẫn Triển khai & Quy trình Phát triển (Mind Trace AI)

## Quy trình nhánh (repo private, Free)

Do repository đang ở chế độ private trên gói GitHub Free (không bật được Branch Protection tự động), toàn bộ thành viên và AI assistant phải tuân thủ kỷ luật sau:

1. **Không push trực tiếp lên `main`:** Mọi thay đổi (code, cấu hình, tài liệu) đều phải thực hiện trên nhánh riêng và gửi qua Pull Request (PR).
2. **PR bắt buộc:** Không tự ý bỏ qua PR hoặc force push (`git push --force`) lên `main` hay các nhánh đang mở PR.
3. **`gh pr checks` xanh trước khi merge:** Chỉ được xem xét merge khi toàn bộ các job CI (`backend`, `frontend`, `forbidden-colors`) đạt trạng thái `SUCCESS`.
4. **Kiểm cục bộ đủ trước khi push:** Trước khi `git push` nhánh tính năng, bắt buộc chạy đủ `pytest` (backend), `npm test -- --run`, `tsc --noEmit`, `npm run build` (frontend) và kiểm tra màu cấm, ghi nhận số liệu thật.
5. **Chủ repo là người merge:** AI assistant chỉ mở PR và theo dõi CI, **tuyệt đối không tự merge PR**. Chủ repo kiểm tra và bấm merge thủ công.

## Nợ kỹ thuật & Việc cần làm sau kiểm chứng (Post-Merge Debts)

1. **Hạ tầng Database:** Chuyển từ SQLite sang PostgreSQL và chạy bộ test trên PostgreSQL.
2. **Tài liệu Database:** Tạo `docs/DATABASE.md` sinh tự động từ các SQLAlchemy models.
3. **Giao diện sàng lọc (`/screening`):** Hiển thị trạng thái `"đang chờ xác nhận thang đo"` khi chưa có ngưỡng `published` trong `screening_scales`.
4. **Xác minh chuyên môn & Pháp lý (`D-05`):** Chủ repo xác minh nguồn & ngày cho số `0886173205`, đồng thời duyệt & bật `published` cho ngưỡng **PHQ-9/GAD-7** và **hotline**.
5. **CI/CD:** Nâng cấp GitHub Actions khỏi Node 20 lên phiên bản LTS mới hơn.
6. **Thư viện Kiến thức (`PR #8`):** Bổ sung nội dung bài viết y khoa/tâm lý và bài test upstream sau khi chủ repo duyệt.

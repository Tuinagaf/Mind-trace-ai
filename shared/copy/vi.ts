export const COPY_VI = {
  journal: {
    listRefreshed: "Danh sách đã được làm mới.",
  },
  auth: {
    missingCredentials: "Vui lòng điền đầy đủ email và mật khẩu.",
    loginFailed: "Email hoặc mật khẩu không chính xác. Vui lòng thử lại.",
    registerFailed: "Đăng ký không thành công. Vui lòng thử lại.",
    genericError: "Không thể kết nối máy chủ. Vui lòng thử lại sau.",
  },
  // chờ chuyên môn duyệt wording
  dashboard: {
    noStressData: "Chưa có dữ liệu căng thẳng",
    conversationStressDisclaimer: "Ước tính từ trò chuyện — không phải chẩn đoán",
    conversationStressBefore: "Mức trước trò chuyện",
    conversationStressAfter: "Mức sau trò chuyện",
    conversationStressDelta: "Mức thay đổi",
    conversationStressSessions: "Số phiên ghi nhận",
    timezoneDataIncomplete: "Một số dữ liệu cũ chưa có múi giờ chính xác nên chưa hiển thị trên biểu đồ theo ngày.",
    checkinSuccess: "Đã lưu điểm danh cảm xúc hôm nay.",
    checkinError: "Không thể lưu điểm danh cảm xúc. Vui lòng thử lại.",
  },
  companion: {
    loginRequired: "Vui lòng đăng nhập để trò chuyện.",
  },
} as const;

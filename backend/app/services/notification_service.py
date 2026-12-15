"""Service tạo và quản lý thông báo trong ứng dụng (in-app notifications).

Các mẫu thông báo dưới đây là mẫu hệ thống cố định (system templates),
không chứa nội dung nghiệp vụ nhạy cảm, PII, điểm sàng lọc, mức độ,
nội dung nhật ký, tin nhắn chat hay lý do thu hồi quyền truy cập.
"""

from datetime import datetime, timezone
from sqlalchemy.orm import Session

from app.models.system import Notification
from app.services.realtime_chat import realtime_chat_hub

# Mẫu thông báo hệ thống cố định — tuyệt đối không nội suy dữ liệu nhạy cảm.
NOTIFICATION_TEMPLATES: dict[str, tuple[str, str, str]] = {
    "consent_revoked": (
        "Cập nhật quyền truy cập",
        "Quyền truy cập bản tóm tắt đã kết thúc.",
        "info",
    ),
    "system_update": (
        "Cập nhật hệ thống",
        "Bạn có một cập nhật mới trong ứng dụng.",
        "info",
    ),
    "report_resolved": (
        "Thông báo kiểm duyệt",
        "Báo cáo của bạn đã được xử lý.",
        "info",
    ),
    "expert_suspended": (
        "Thông báo trạng thái hồ sơ",
        "Hồ sơ chuyên gia của bạn đang tạm ngưng. Bạn có thể gửi kháng nghị trong thời hạn quy định.",
        "warning",
    ),
    "post_commented": (
        "Thông báo cộng đồng",
        "Có bình luận mới trên bài viết của bạn.",
        "info",
    ),
    "appointment_requested": (
        "Lịch hẹn mới",
        "Bạn có lịch hẹn mới đang chờ xác nhận.",
        "info",
    ),
    "appointment_accepted": (
        "Xác nhận lịch hẹn",
        "Lịch hẹn của bạn đã được chuyên gia xác nhận.",
        "info",
    ),
    "appointment_declined": (
        "Cập nhật lịch hẹn",
        "Chuyên gia không thể nhận lịch hẹn này. Bạn có thể chọn khung giờ khác.",
        "info",
    ),
    "password_changed": (
        "Bảo mật tài khoản",
        "Mật khẩu của bạn vừa được thay đổi.",
        "info",
    ),
    "appointment_reminder_24h": (
        "Nhắc lịch hẹn ngày mai",
        "Bạn có lịch hẹn tư vấn trong vòng 24 giờ tới. Hãy kiểm tra thời gian và đường dẫn tham gia.",
        "reminder_24h",
    ),
    "appointment_reminder_1h": (
        "Nhắc lịch hẹn sắp diễn ra",
        "Lịch hẹn tư vấn của bạn sẽ bắt đầu trong vòng 1 giờ tới. Hãy chuẩn bị sẵn sàng.",
        "reminder_1h",
    ),
    "role_updated": (
        "Cập nhật phân quyền",
        "Quyền hạn tài khoản của bạn vừa được quản trị viên cập nhật.",
        "info",
    ),
    "expert_application_submitted": (
        "Hồ sơ chuyên gia mới",
        "Có hồ sơ đăng ký chuyên gia mới đang chờ thẩm định.",
        "info",
    ),
    "community_report_created": (
        "Báo cáo cộng đồng mới",
        "Có báo cáo nội dung cộng đồng mới cần kiểm duyệt.",
        "warning",
    ),
    "consultation_message_received": (
        "Tin nhắn tư vấn mới",
        "Bạn vừa nhận được tin nhắn mới trong phòng tư vấn 1-1.",
        "info",
    ),
    "ai_friend_checkin_gentle": (
        "Người bạn AI gửi lời hỏi thăm",
        "Hôm nay lòng bạn thế nào rồi? Nếu rảnh ghé tâm sự vài câu cùng mình nhé.",
        "ai_checkin",
    ),
    "ai_friend_checkin_miss_you": (
        "Lâu rồi không thấy bạn ghé thăm",
        "Mấy ngày qua nhịp sống của bạn ổn chứ? Dành 1 phút điểm danh cảm xúc hoặc trò chuyện nhẹ bất cứ lúc nào bạn muốn nhé.",
        "ai_checkin",
    ),
    "ai_friend_checkin_positive": (
        "Chúc bạn một ngày thật nhẹ nhàng",
        "Nhịp cảm xúc gần đây của bạn đang rất tích cực! Hôm nay có điều gì nhỏ khiến bạn vui không?",
        "ai_checkin",
    ),
    "appointment_completed": (
        "Hoàn tất buổi tư vấn",
        "Buổi tư vấn đã hoàn tất. Bạn có thể xem lại bản tóm tắt trong mục Lịch hẹn.",
        "info",
    ),
    "appointment_cancelled": (
        "Lịch hẹn đã bị hủy",
        "Một lịch hẹn tư vấn của bạn vừa được hủy và khung giờ liên quan đã được giải phóng.",
        "warning",
    ),
    "expert_cancel_reason_alert": (
        "Cảnh báo chuyên gia hủy lịch bất thường",
        "AI phát hiện chuyên gia hủy lịch với lý do không hợp lý hoặc lặp lại nhiều lần. Vui lòng kiểm tra mục Vận hành & Tài chính.",
        "warning",
    ),
    "expert_application_approved": (
        "Hồ sơ chuyên gia đã được duyệt",
        "Chúc mừng! Hồ sơ chuyên gia của bạn đã được phê duyệt. Bạn có thể chuyển sang không gian Chuyên gia để quản lý lịch hẹn.",
        "info",
    ),
    "expert_application_rejected": (
        "Cập nhật hồ sơ chuyên gia",
        "Hồ sơ đăng ký chuyên gia của bạn chưa được phê duyệt. Bạn có thể xem lý do phản hồi và cập nhật nộp lại.",
        "warning",
    ),
    "expert_appeal_submitted": (
        "Đơn kháng nghị chuyên gia mới",
        "Có đơn kháng nghị tạm ngưng chuyên gia mới đang chờ quản trị viên xem xét.",
        "warning",
    ),
    "expert_appeal_overturned": (
        "Kết quả kháng nghị hồ sơ",
        "Đơn kháng nghị của bạn đã được chấp nhận và hồ sơ chuyên gia đã được khôi phục.",
        "info",
    ),
    "escrow_held": (
        "Thanh toán tạm giữ thành công",
        "Khoản thanh toán lịch hẹn đang được hệ thống tạm giữ an toàn (Escrow) cho tới khi cả hai xác nhận tham gia.",
        "info",
    ),
    "escrow_released_expert": (
        "Đã giải ngân học phí tham vấn",
        "Cả hai bên đã xác nhận tham gia. Khoản tiền tạm giữ đã được chuyển vào số dư khả dụng của chuyên gia.",
        "info",
    ),
    "escrow_refunded_user": (
        "Đã hoàn tiền lịch hẹn",
        "Khoản tiền tạm giữ từ lịch hẹn đã được hoàn trả về tài khoản của bạn theo chính sách nền tảng.",
        "info",
    ),
    "booking_dispute_opened": (
        "Có khiếu nại lịch hẹn mới",
        "Một khiếu nại liên quan đến lịch hẹn/Escrow vừa được mở và đang chờ quản trị viên xem xét.",
        "warning",
    ),
    "booking_dispute_resolved": (
        "Kết quả xử lý khiếu nại",
        "Quản trị viên đã hoàn tất xử lý khiếu nại lịch hẹn của bạn. Hãy kiểm tra chi tiết thanh toán.",
        "info",
    ),
    "overtime_invoice_paid": (
        "Đã tất toán phí phát sinh",
        "Khoản phí phát sinh đã được thanh toán hoàn tất. Bạn có thể tiếp tục đặt lịch mới bình thường.",
        "info",
    ),
    "overtime_invoice_waived": (
        "Cập nhật công nợ quá giờ",
        "Quản trị viên đã cập nhật hoặc miễn khoản công nợ quá giờ của bạn. Quyền đặt lịch đã được mở lại.",
        "info",
    ),
    "session_starting_now": (
        "Đã đến giờ tham vấn",
        "Lịch hẹn tham vấn của bạn đã đến giờ bắt đầu. Hãy mở phòng hoặc xác nhận bắt đầu phiên ngay.",
        "reminder_1h",
    ),
    "session_time_up": (
        "Đã hết thời gian đặt lịch",
        "Thời lượng đặt lịch đã kết thúc. Hệ thống bắt đầu ghi nhận thời gian phát sinh nếu phiên vẫn tiếp tục.",
        "warning",
    ),
    "session_chat_paused": (
        "Phiên trò chuyện đã tạm dừng",
        "Phiên tư vấn đã kết thúc. Toàn bộ lịch sử trò chuyện được giữ nguyên cho lần đặt lịch tiếp theo.",
        "info",
    ),
    "overtime_billed_user": (
        "Phát sinh phí quá giờ tham vấn",
        "Chuyên gia đã chốt phí thời gian quá giờ cho phiên vừa qua. Vui lòng thanh toán để tiếp tục đặt lịch mới.",
        "warning",
    ),
    "session_force_ended_admin": (
        "Phiên tham vấn đã được quản trị viên chốt",
        "Phiên tham vấn kéo dài bất thường đã được quản trị viên hỗ trợ đóng an toàn.",
        "info",
    ),
    "expert_appeal_upheld": (
        "Kết quả kháng nghị hồ sơ",
        "Đơn kháng nghị của bạn đã được xem xét và quyết định tạm ngưng vẫn được giữ nguyên.",
        "warning",
    ),
    "vip_order_activated": (
        "Kích hoạt gói thành viên",
        "Đơn hàng gói thành viên Đồng Hành của bạn đã được kích hoạt thành công.",
        "info",
    ),
    "vip_order_cancelled": (
        "Hủy đơn hàng thành viên",
        "Đơn hàng gói thành viên đang chờ xử lý của bạn đã được hủy.",
        "info",
    ),
    "friend_request_received": (
        "Lời mời kết bạn mới",
        "Có thành viên vừa gửi lời mời kết bạn tới bạn trong mục Tin nhắn & Bạn bè.",
        "social",
    ),
    "friend_request_accepted": (
        "Đã chấp nhận kết bạn",
        "Lời mời kết bạn của bạn đã được chấp nhận. Bạn có thể bắt đầu trò chuyện riêng tư ngay.",
        "social",
    ),
    "social_message_received": (
        "Tin nhắn bạn bè mới",
        "Bạn vừa nhận được tin nhắn riêng tư mới từ bạn bè.",
        "message",
    ),
    "knowledge_post_pending": (
        "Bài viết Kiến thức chờ duyệt",
        "Có bài viết chủ đề Kiến thức mới đang chờ quản trị viên thẩm định trước khi hiển thị.",
        "info",
    ),
    "knowledge_post_approved": (
        "Bài viết Kiến thức đã được duyệt",
        "Bài viết Kiến thức của bạn đã được phê duyệt và xuất bản công khai trên Cộng đồng.",
        "info",
    ),
    "knowledge_post_rejected": (
        "Bài viết Kiến thức chưa được duyệt",
        "Bài viết Kiến thức của bạn chưa được phê duyệt. Bạn có thể xem ghi chú từ quản trị viên trong hồ sơ.",
        "warning",
    ),
    "ai_toxic_post_alert": (
        "Cảnh báo AI: Bài viết có dấu hiệu độc hại",
        "Hệ thống AI phát hiện một bài viết cộng đồng có dấu hiệu gây hại cần quản trị viên kiểm tra ngay.",
        "warning",
    ),
    "user_report_created": (
        "Báo cáo người dùng mới",
        "Có báo cáo người dùng mới kèm minh chứng đang chờ quản trị viên xử lý.",
        "warning",
    ),
    "user_report_resolved": (
        "Cập nhật báo cáo người dùng",
        "Báo cáo người dùng của bạn đã được quản trị viên xem xét và xử lý.",
        "info",
    ),
    "pro_profile_change_requested": (
        "Yêu cầu cập nhật hồ sơ chuyên gia",
        "Có chuyên gia vừa gửi yêu cầu chỉnh sửa thông tin hồ sơ công khai đang chờ quản trị viên phê duyệt.",
        "info",
    ),
    "pro_profile_change_approved": (
        "Hồ sơ chuyên gia đã được duyệt cập nhật",
        "Các thay đổi trên hồ sơ chuyên gia của bạn đã được quản trị viên phê duyệt và cập nhật công khai.",
        "info",
    ),
    "pro_profile_change_rejected": (
        "Yêu cầu cập nhật hồ sơ chưa được duyệt",
        "Yêu cầu chỉnh sửa hồ sơ chuyên gia của bạn chưa được phê duyệt. Hãy xem ghi chú phản hồi từ quản trị viên.",
        "warning",
    ),
    "client_shared_summary": (
        "Khách hàng đã chia sẻ tóm tắt hồ sơ",
        "Một khách hàng đã đồng ý chia sẻ bản tóm tắt tâm trạng và sàng lọc để bạn chuẩn bị cho buổi tham vấn.",
        "info",
    ),
    "expert_review_received": (
        "Bạn nhận được đánh giá mới",
        "Một khách hàng đã hoàn tất buổi tham vấn vừa gửi đánh giá cho hồ sơ chuyên gia của bạn.",
        "info",
    ),
    "expert_review_anomaly_alert": (
        "Cảnh báo bất thường đánh giá chuyên gia",
        "Hệ thống chống spam phát hiện cụm đánh giá bất thường cần quản trị viên kiểm tra.",
        "warning",
    ),
}

# Ánh xạ điều hướng chi tiết và mức độ ưu tiên pop-up (theo tiêu đề cố định, không chứa PII).
_TITLE_META_MAP: dict[str, dict[str, str]] = {
    "Lịch hẹn mới": {
        "action_url": "/professional",
        "action_label": "Xem lịch hẹn",
        "category": "appointment",
        "priority": "high",
    },
    "Bài viết Kiến thức chờ duyệt": {
        "action_url": "/admin/knowledge",
        "action_label": "Duyệt bài Kiến thức",
        "category": "admin",
        "priority": "high",
    },
    "Bài viết Kiến thức đã được duyệt": {
        "action_url": "/community",
        "action_label": "Xem bài viết",
        "category": "community",
        "priority": "high",
    },
    "Bài viết Kiến thức chưa được duyệt": {
        "action_url": "/profile",
        "action_label": "Xem ghi chú",
        "category": "community",
        "priority": "normal",
    },
    "Cảnh báo AI: Bài viết có dấu hiệu độc hại": {
        "action_url": "/admin/reports",
        "action_label": "Kiểm tra ngay",
        "category": "admin",
        "priority": "high",
    },
    "Báo cáo người dùng mới": {
        "action_url": "/admin/reports",
        "action_label": "Xử lý báo cáo",
        "category": "admin",
        "priority": "high",
    },
    "Cập nhật báo cáo người dùng": {
        "action_url": "/messages",
        "action_label": "Xem chi tiết",
        "category": "social",
        "priority": "normal",
    },
    "Yêu cầu cập nhật hồ sơ chuyên gia": {
        "action_url": "/admin/experts",
        "action_label": "Duyệt thay đổi hồ sơ",
        "category": "admin",
        "priority": "high",
    },
    "Hồ sơ chuyên gia đã được duyệt cập nhật": {
        "action_url": "/professional/profile",
        "action_label": "Xem hồ sơ",
        "category": "professional",
        "priority": "high",
    },
    "Yêu cầu cập nhật hồ sơ chưa được duyệt": {
        "action_url": "/professional/profile",
        "action_label": "Xem lý do",
        "category": "professional",
        "priority": "high",
    },
    "Khách hàng đã chia sẻ tóm tắt hồ sơ": {
        "action_url": "/professional/clients",
        "action_label": "Xem phân tích khách hàng",
        "category": "professional",
        "priority": "high",
    },
    "Bạn nhận được đánh giá mới": {
        "action_url": "/professional",
        "action_label": "Xem hồ sơ",
        "category": "professional",
        "priority": "normal",
    },
    "Cảnh báo bất thường đánh giá chuyên gia": {
        "action_url": "/admin/experts",
        "action_label": "Kiểm tra ngay",
        "category": "admin",
        "priority": "high",
    },
    "Xác nhận lịch hẹn": {
        "action_url": "/appointments",
        "action_label": "Xem lịch hẹn",
        "category": "appointment",
        "priority": "high",
    },
    "Cập nhật lịch hẹn": {
        "action_url": "/experts",
        "action_label": "Chọn khung giờ khác",
        "category": "appointment",
        "priority": "high",
    },
    "Lịch hẹn đã bị hủy": {
        "action_url": "/appointments",
        "action_label": "Xem lịch hẹn",
        "category": "appointment",
        "priority": "high",
    },
    "Chuyên gia đã hủy lịch hẹn": {
        "action_url": "/appointments",
        "action_label": "Xem lý do & đặt lịch mới",
        "category": "appointment",
        "priority": "high",
    },
    "Cảnh báo chuyên gia hủy lịch bất thường": {
        "action_url": "/admin/operations",
        "action_label": "Kiểm tra cảnh báo",
        "category": "admin",
        "priority": "high",
    },
    "Hoàn tất buổi tư vấn": {
        "action_url": "/appointments",
        "action_label": "Xem tóm tắt",
        "category": "appointment",
        "priority": "high",
    },
    "Nhắc lịch hẹn ngày mai": {
        "action_url": "/appointments",
        "action_label": "Kiểm tra lịch hẹn",
        "category": "reminder",
        "priority": "high",
    },
    "Nhắc lịch hẹn sắp diễn ra": {
        "action_url": "/consultation-chat",
        "action_label": "Vào phòng tư vấn",
        "category": "reminder",
        "priority": "high",
    },
    "Tin nhắn tư vấn mới": {
        "action_url": "/consultation-chat",
        "action_label": "Mở phòng tư vấn",
        "category": "message",
        "priority": "high",
    },
    "Tin nhắn bạn bè mới": {
        "action_url": "/messages",
        "action_label": "Mở tin nhắn",
        "category": "message",
        "priority": "high",
    },
    "Lời mời kết bạn mới": {
        "action_url": "/messages",
        "action_label": "Xem lời mời",
        "category": "social",
        "priority": "high",
    },
    "Đã chấp nhận kết bạn": {
        "action_url": "/messages",
        "action_label": "Nhắn tin ngay",
        "category": "social",
        "priority": "high",
    },
    "Thông báo cộng đồng": {
        "action_url": "/community",
        "action_label": "Xem bài viết",
        "category": "community",
        "priority": "normal",
    },
    "Thông báo kiểm duyệt": {
        "action_url": "/community",
        "action_label": "Mở cộng đồng",
        "category": "community",
        "priority": "normal",
    },
    "Hồ sơ chuyên gia mới": {
        "action_url": "/admin/experts",
        "action_label": "Thẩm định hồ sơ",
        "category": "admin_expert",
        "priority": "high",
    },
    "Đơn kháng nghị chuyên gia mới": {
        "action_url": "/admin/appeals",
        "action_label": "Xử lý kháng nghị",
        "category": "admin_appeal",
        "priority": "high",
    },
    "Báo cáo cộng đồng mới": {
        "action_url": "/admin/reports",
        "action_label": "Kiểm duyệt báo cáo",
        "category": "admin_report",
        "priority": "high",
    },
    "Hồ sơ chuyên gia đã được duyệt": {
        "action_url": "/professional",
        "action_label": "Mở Cổng Chuyên gia",
        "category": "expert",
        "priority": "high",
    },
    "Cập nhật hồ sơ chuyên gia": {
        "action_url": "/professional",
        "action_label": "Xem hồ sơ",
        "category": "expert",
        "priority": "high",
    },
    "Thông báo trạng thái hồ sơ": {
        "action_url": "/professional",
        "action_label": "Xem & kháng nghị",
        "category": "expert",
        "priority": "high",
    },
    "Kết quả kháng nghị hồ sơ": {
        "action_url": "/professional",
        "action_label": "Xem kết quả",
        "category": "expert",
        "priority": "high",
    },
    "Kích hoạt gói thành viên": {
        "action_url": "/vip",
        "action_label": "Xem gói VIP",
        "category": "vip",
        "priority": "normal",
    },
    "Hủy đơn hàng thành viên": {
        "action_url": "/vip",
        "action_label": "Xem đơn hàng",
        "category": "vip",
        "priority": "normal",
    },
    "Cập nhật quyền truy cập": {
        "action_url": "/settings",
        "action_label": "Mở cài đặt",
        "category": "account",
        "priority": "normal",
    },
    "Bảo mật tài khoản": {
        "action_url": "/profile",
        "action_label": "Kiểm tra tài khoản",
        "category": "account",
        "priority": "high",
    },
    "Cập nhật phân quyền": {
        "action_url": "/dashboard",
        "action_label": "Xem không gian",
        "category": "account",
        "priority": "high",
    },
    # PR 1 & PR 2 — Escrow, Khiếu nại, Hẹn giờ & Phí phát sinh (Overtime)
    "Thanh toán tạm giữ thành công": {
        "action_url": "/appointments",
        "action_label": "Xem trạng thái Escrow",
        "category": "billing",
        "priority": "high",
    },
    "Đã giải ngân học phí tham vấn": {
        "action_url": "/professional",
        "action_label": "Xem doanh thu",
        "category": "billing",
        "priority": "high",
    },
    "Đã hoàn tiền lịch hẹn": {
        "action_url": "/appointments",
        "action_label": "Xem lịch hẹn",
        "category": "billing",
        "priority": "high",
    },
    "Có khiếu nại lịch hẹn mới": {
        "action_url": "/admin/operations",
        "action_label": "Xử lý khiếu nại",
        "category": "admin",
        "priority": "high",
    },
    "Kết quả xử lý khiếu nại": {
        "action_url": "/appointments",
        "action_label": "Xem chi tiết thanh toán",
        "category": "billing",
        "priority": "high",
    },
    "Đã tất toán phí phát sinh": {
        "action_url": "/appointments",
        "action_label": "Xem lịch hẹn",
        "category": "billing",
        "priority": "normal",
    },
    "Cập nhật công nợ quá giờ": {
        "action_url": "/appointments",
        "action_label": "Kiểm tra công nợ",
        "category": "billing",
        "priority": "high",
    },
    "Đã đến giờ tham vấn": {
        "action_url": "/appointments",
        "action_label": "Vào phiên ngay",
        "category": "reminder",
        "priority": "high",
    },
    "Đã hết thời gian đặt lịch": {
        "action_url": "/consultation-chat",
        "action_label": "Mở phòng tham vấn",
        "category": "reminder",
        "priority": "high",
    },
    "Phiên trò chuyện đã tạm dừng": {
        "action_url": "/consultation-chat",
        "action_label": "Xem lịch sử trò chuyện",
        "category": "message",
        "priority": "normal",
    },
    "Phát sinh phí quá giờ tham vấn": {
        "action_url": "/appointments",
        "action_label": "Thanh toán phí dư",
        "category": "billing",
        "priority": "high",
    },
    "Phiên tham vấn đã được quản trị viên chốt": {
        "action_url": "/appointments",
        "action_label": "Xem chi tiết phiên",
        "category": "appointment",
        "priority": "high",
    },
}


def resolve_notification_meta(title: str, notification_type: str = "info") -> dict[str, str]:
    """Trả về đường dẫn đích, nhãn nút, phân loại và mức ưu tiên pop-up cho thông báo."""
    matched = _TITLE_META_MAP.get(title or "")
    if matched:
        return dict(matched)
    if notification_type in ("reminder_1h", "reminder_24h"):
        return {
            "action_url": "/consultation-chat" if notification_type == "reminder_1h" else "/appointments",
            "action_label": "Xem lịch hẹn",
            "category": "reminder",
            "priority": "high",
        }
    return {
        "action_url": "/dashboard",
        "action_label": "Xem chi tiết",
        "category": "system",
        "priority": "normal",
    }


def notify_users_with_roles(
    db: Session,
    *,
    roles: tuple[str, ...],
    template_key: str,
    exclude_user_id: str | None = None,
) -> int:
    """Gửi thông báo mẫu tới toàn bộ quản trị viên đang giữ một trong các vai trò chỉ định."""
    from app.models.admin_role import UserRole

    user_ids = {
        row[0]
        for row in db.query(UserRole.user_id)
        .filter(UserRole.role.in_(roles), UserRole.revoked_at.is_(None))
        .all()
        if not exclude_user_id or row[0] != exclude_user_id
    }
    for uid in user_ids:
        create_notification_from_template(db, user_id=uid, template_key=template_key)
    return len(user_ids)


def create_notification_from_template(
    db: Session,
    *,
    user_id: str,
    template_key: str,
) -> Notification:
    """Tạo thông báo từ mẫu hệ thống cố định và đẩy sự kiện SSE thời gian thực."""
    if template_key not in NOTIFICATION_TEMPLATES:
        raise ValueError(f"Unknown notification template: {template_key}")
    title, message, notification_type = NOTIFICATION_TEMPLATES[template_key]
    notif = Notification(
        user_id=user_id,
        title=title,
        message=message,
        notification_type=notification_type,
    )
    db.add(notif)
    db.flush()
    meta = resolve_notification_meta(title, notification_type)
    realtime_chat_hub.publish_to_users(
        [user_id],
        "notification",
        {
            "id": notif.id,
            "title": title,
            "message": message,
            "notification_type": notification_type,
            "action_url": meta["action_url"],
            "action_label": meta["action_label"],
            "category": meta["category"],
            "priority": meta["priority"],
            "created_at": (
                notif.created_at.isoformat()
                if notif.created_at
                else datetime.now(timezone.utc).isoformat()
            ),
        },
    )
    return notif


def list_notifications(
    db: Session,
    *,
    user_id: str,
    limit: int = 20,
    offset: int = 0,
) -> tuple[list[Notification], int, int]:
    """Lấy danh sách thông báo của user hiện tại (kèm tổng số và số chưa đọc)."""
    base_q = db.query(Notification).filter(Notification.user_id == user_id)
    total = base_q.count()
    unread_count = base_q.filter(Notification.is_read.is_(False)).count()
    items = (
        base_q.order_by(Notification.created_at.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    return items, total, unread_count


def mark_notification_read(
    db: Session,
    *,
    user_id: str,
    notification_id: str,
) -> Notification | None:
    """Đánh dấu đã đọc nếu thông báo thuộc về user hiện tại."""
    notif = (
        db.query(Notification)
        .filter(
            Notification.id == notification_id,
            Notification.user_id == user_id,
        )
        .first()
    )
    if not notif:
        return None
    if not notif.is_read:
        notif.is_read = True
        db.commit()
        db.refresh(notif)
    return notif


def mark_all_notifications_read(
    db: Session,
    *,
    user_id: str,
) -> int:
    """Đánh dấu tất cả thông báo chưa đọc của user hiện tại là đã đọc."""
    updated = (
        db.query(Notification)
        .filter(
            Notification.user_id == user_id,
            Notification.is_read.is_(False),
        )
        .update({"is_read": True}, synchronize_session=False)
    )
    db.commit()
    return int(updated)


def delete_notification(
    db: Session,
    *,
    user_id: str,
    notification_id: str,
) -> bool:
    """Xóa một thông báo thuộc về user hiện tại."""
    notif = (
        db.query(Notification)
        .filter(
            Notification.id == notification_id,
            Notification.user_id == user_id,
        )
        .first()
    )
    if not notif:
        return False
    db.delete(notif)
    db.commit()
    return True

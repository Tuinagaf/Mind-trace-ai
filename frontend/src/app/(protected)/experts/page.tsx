"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  UserCheck,
  Star,
  Calendar,
  Clock,
  ShieldCheck,
  Video,
  Phone,
  MessageCircle,
  Filter,
  CheckCircle2,
  X,
  AlertCircle
} from "lucide-react";
import { MOCK_PROFESSIONALS } from "@/lib/mockData";
import { Professional, Appointment } from "@/types";

export default function ExpertsPage() {
  const [professionals] = useState<Professional[]>(MOCK_PROFESSIONALS);
  const [selectedPro, setSelectedPro] = useState<Professional | null>(null);
  const [bookingTime, setBookingTime] = useState("");
  const [bookingFormat, setBookingFormat] = useState<"online_video" | "voice_call" | "chat">("online_video");
  const [notes, setNotes] = useState("");
  const [bookingSuccess, setBookingSuccess] = useState(false);

  const handleOpenBooking = (pro: Professional) => {
    setSelectedPro(pro);
    setBookingTime(pro.availableSlots[0] || "");
    setBookingSuccess(false);
  };

  const handleConfirmBooking = (e: React.FormEvent) => {
    e.preventDefault();
    setBookingSuccess(true);
    setTimeout(() => {
      setBookingSuccess(false);
      setSelectedPro(null);
    }, 2500);
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* Header */}
      <div className="border-b border-[#E6E1D8] pb-4">
        <div className="flex items-center gap-2 text-[#9A5D3F] text-xs font-semibold mb-1">
          <UserCheck className="w-4 h-4" />
          <span>DANH BẠ CHUYÊN GIA TÂM LÝ & SỨC KHỎE TINH THẦN</span>
        </div>
        <h1 className="text-2xl font-extrabold text-[#232925]">Tìm Chuyên gia Tham vấn</h1>
        <p className="text-xs text-[#646D67] mt-1">
          Kết nối cùng đội ngũ thạc sĩ tâm lý, bác sĩ tâm thần và chuyên gia khai vấn đã qua thẩm định hồ sơ năng lực.
        </p>
      </div>

      {/* Demonstration Banner */}
      <div className="p-4 rounded-2xl bg-[#C98A6B]/10 border border-[#C98A6B]/40 flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-[#9A5D3F] flex-shrink-0 mt-0.5" />
        <div className="text-xs text-[#646D67] leading-relaxed">
          <p className="font-semibold text-[#9A5D3F] mb-0.5">LƯU Ý DỮ LIỆU THỬ NGHIỆM (DEMONSTRATION):</p>
          Các hồ sơ chuyên gia hiển thị dưới đây là dữ liệu minh họa kỹ thuật phục vụ giai đoạn phát triển nền tảng. Khi triển khai thực tế, mọi chuyên gia đều phải hoàn tất quy trình xác thực chứng chỉ hành nghề và phê duyệt từ ban quản trị y tế.
        </div>
      </div>

      {/* Directory Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {professionals.map((pro) => (
          <div key={pro.id} className="astra-card p-6 flex flex-col justify-between space-y-4">
            <div>
              {/* Header with Avatar & Rating */}
              <div className="flex items-start gap-3 mb-3">
                <div className="w-14 h-14 rounded-2xl overflow-hidden border-2 border-[#4A6B5D]/50 flex-shrink-0">
                  <img src={pro.avatarUrl} alt={pro.fullName} className="w-full h-full object-cover" />
                </div>
                <div>
                  <div className="flex items-center gap-1.5">
                    <h3 className="text-sm font-bold text-[#232925]">{pro.fullName}</h3>
                    <ShieldCheck className="w-4 h-4 text-[#4A6B5D] flex-shrink-0" />
                  </div>
                  <p className="text-[11px] text-[#646D67] line-clamp-1">{pro.title}</p>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="flex items-center text-xs text-[#9A5D3F] font-bold">
                      <Star className="w-3.5 h-3.5 fill-[#C98A6B] mr-0.5" />
                      {pro.rating}
                    </span>
                    <span className="text-[10px] text-[#646D67]">({pro.reviewsCount} đánh giá)</span>
                    <span className="text-[10px] text-[#4A6B5D]">{pro.experienceYears} năm KN</span>
                  </div>
                </div>
              </div>

              {/* Bio summary */}
              <p className="text-xs text-[#646D67] line-clamp-3 leading-relaxed mb-3">
                {pro.bio}
              </p>

              {/* Specializations */}
              <div className="space-y-1.5 mb-3">
                <span className="text-[10px] text-[#646D67] font-semibold block">Chuyên môn sâu:</span>
                <div className="flex flex-wrap gap-1">
                  {pro.specializations.map((spec, idx) => (
                    <span key={idx} className="text-[10px] px-2 py-0.5 rounded-md bg-[#F3EFE9] text-[#232925] border border-[#E6E1D8]">
                      {spec}
                    </span>
                  ))}
                </div>
              </div>

              {/* Credentials preview */}
              <div className="p-2.5 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] text-[10px] text-[#646D67] space-y-1 mb-2">
                {pro.credentials.slice(0, 2).map((c, idx) => (
                  <p key={idx} className="truncate">• {c}</p>
                ))}
              </div>

              <div className="text-xs font-semibold text-[#9A5D3F]">
                {pro.hourlyRate}
              </div>
            </div>

            <button
              onClick={() => handleOpenBooking(pro)}
              className="w-full py-2.5 rounded-xl gradient-btn-gold text-xs font-semibold flex items-center justify-center gap-2"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>Đặt lịch hẹn tư vấn</span>
            </button>
          </div>
        ))}
      </div>

      {/* Booking Modal */}
      {selectedPro && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="bg-[#FFFFFF] border border-[#4A6B5D]/50 rounded-2xl max-w-md w-full p-6 shadow-2xl relative">
            <button
              onClick={() => setSelectedPro(null)}
              className="absolute top-4 right-4 text-[#646D67] hover:text-[#232925]"
            >
              <X className="w-5 h-5" />
            </button>

            {bookingSuccess ? (
              <div className="text-center py-6 space-y-3">
                <CheckCircle2 className="w-12 h-12 text-[#4A6B5D] mx-auto animate-bounce" />
                <h3 className="text-base font-bold text-[#232925]">Đặt lịch thành công!</h3>
                <p className="text-xs text-[#646D67]">
                  Yêu cầu hẹn phiên tham vấn với <strong className="text-[#9A5D3F]">{selectedPro.fullName}</strong> đã được gửi. Bạn có thể kiểm tra trạng thái tại mục "Lịch tư vấn".
                </p>
                <div className="pt-2">
                  <Link
                    href="/appointments"
                    className="gradient-btn-primary px-4 py-2 rounded-xl text-xs font-semibold inline-block"
                  >
                    Xem lịch hẹn của tôi
                  </Link>
                </div>
              </div>
            ) : (
              <form onSubmit={handleConfirmBooking} className="space-y-4">
                <div className="pb-3 border-b border-[#E6E1D8]">
                  <span className="text-[10px] text-[#9A5D3F] font-semibold uppercase">ĐẶT LỊCH THAM VẤN (DEMO)</span>
                  <h3 className="text-sm font-bold text-[#232925] mt-0.5">{selectedPro.fullName}</h3>
                  <p className="text-xs text-[#646D67]">{selectedPro.title}</p>
                </div>

                {/* Slot Selection */}
                <div>
                  <label className="text-xs text-[#646D67] font-semibold block mb-1.5">
                    Chọn khung giờ còn trống:
                  </label>
                  <select
                    value={bookingTime}
                    onChange={(e) => setBookingTime(e.target.value)}
                    className="w-full bg-[#FAF8F5] border border-[var(--border-strong)] rounded-xl px-3 py-2 text-xs text-[#232925] outline-none"
                  >
                    {selectedPro.availableSlots.map((slot, idx) => (
                      <option key={idx} value={slot}>
                        {slot}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Format Selection */}
                <div>
                  <label className="text-xs text-[#646D67] font-semibold block mb-1.5">
                    Hình thức tham vấn:
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: "online_video", label: "Video Call", icon: Video },
                      { id: "voice_call", label: "Gọi thoại", icon: Phone },
                      { id: "chat", label: "Nhắn tin", icon: MessageCircle },
                    ].map((fmt) => {
                      const Icon = fmt.icon;
                      const isSelected = bookingFormat === fmt.id;
                      return (
                        <button
                          key={fmt.id}
                          type="button"
                          onClick={() => setBookingFormat(fmt.id as any)}
                          className={`p-2 rounded-xl border text-center flex flex-col items-center gap-1 text-[11px] font-medium transition-all ${
                            isSelected
                              ? "bg-[#F3EFE9] border-[#4A6B5D] text-[#232925]"
                              : "bg-[#FAF8F5] border-[#E6E1D8] text-[#646D67]"
                          }`}
                        >
                          <Icon className="w-3.5 h-3.5" />
                          <span>{fmt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Notes */}
                <div>
                  <label className="text-xs text-[#646D67] font-semibold block mb-1">
                    Ghi chú mong muốn (Tùy chọn):
                  </label>
                  <textarea
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Tóm tắt ngắn gọn vấn đề bạn muốn trao đổi cùng chuyên gia..."
                    className="w-full bg-[#FAF8F5] border border-[var(--border-strong)] rounded-xl p-3 text-xs text-[#232925] placeholder-[#646D67] focus:outline-none focus:border-[#4A6B5D] resize-none"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-[#E6E1D8]">
                  <button
                    type="button"
                    onClick={() => setSelectedPro(null)}
                    className="px-4 py-2 rounded-xl text-xs text-[#646D67]"
                  >
                    Hủy
                  </button>
                  <button
                    type="submit"
                    className="gradient-btn-gold px-5 py-2 rounded-xl text-xs font-semibold"
                  >
                    Xác nhận đặt lịch
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}


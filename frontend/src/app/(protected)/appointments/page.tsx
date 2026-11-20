"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Calendar, Video, Clock, CheckCircle, AlertCircle, Phone, MessageSquare, ArrowRight } from "lucide-react";
import { Appointment } from "@/types";

export default function AppointmentsPage() {
  const [appointments, setAppointments] = useState<Appointment[]>([
    {
      id: "apt_01",
      professionalId: "pro_01",
      professionalName: "ThS. Tâm lý học Lê Thanh Hà",
      professionalTitle: "Chuyên gia Tâm lý Lâm sàng & CBT",
      scheduledTime: "Thứ Bảy, 15/11/2026 • 09:30 - 10:20",
      format: "online_video",
      status: "confirmed",
      notes: "Trao đổi về tình trạng mất ngủ và căng thẳng công việc gần đây.",
      createdAt: "2026-11-10T15:00:00Z",
    },
    {
      id: "apt_02",
      professionalId: "pro_03",
      professionalName: "Chuyên gia Khai vấn Nguyễn Phương Uyên",
      professionalTitle: "Chuyên gia Huấn luyện Cảm xúc & MBSR",
      scheduledTime: "Thứ Hai, 24/10/2026 • 15:00 - 15:50",
      format: "voice_call",
      status: "completed",
      notes: "Phiên khai vấn xác định mục tiêu cân bằng công việc.",
      createdAt: "2026-10-20T11:00:00Z",
    },
  ]);

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-[#302848] gap-4">
        <div>
          <div className="flex items-center gap-2 text-[#FFCB24] text-xs font-semibold mb-1">
            <Calendar className="w-4 h-4" />
            <span>LỊCH TRÌNH THAM VẤN CỦA TÔI</span>
          </div>
          <h1 className="text-2xl font-extrabold text-[#F7F5FF]">Lịch Tư Vấn Cá Nhân</h1>
          <p className="text-xs text-[#A6A0BF] mt-1">
            Theo dõi các phiên gặp chuyên gia, liên kết phòng họp trực tuyến và lịch sử tham vấn.
          </p>
        </div>

        <Link
          href="/experts"
          className="gradient-btn-gold px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 self-start sm:self-auto"
        >
          <span>Đặt lịch tư vấn mới</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* Appointments List */}
      <div className="space-y-4">
        {appointments.map((apt) => (
          <div key={apt.id} className="astra-card p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#302848]">
              <div>
                <h3 className="text-sm font-bold text-[#F7F5FF]">{apt.professionalName}</h3>
                <p className="text-xs text-[#A6A0BF]">{apt.professionalTitle}</p>
              </div>

              <span
                className={`px-3 py-1 rounded-full text-[11px] font-semibold w-fit border ${
                  apt.status === "confirmed"
                    ? "bg-[#10B981]/20 text-[#10B981] border-[#10B981]/40"
                    : apt.status === "pending"
                    ? "bg-[#FFCB24]/20 text-[#FFCB24] border-[#FFCB24]/40"
                    : "bg-[#716A8E]/20 text-[#A6A0BF] border-[#716A8E]/40"
                }`}
              >
                {apt.status === "confirmed"
                  ? "✓ Đã xác nhận"
                  : apt.status === "pending"
                  ? "Chờ xác nhận"
                  : "Đã hoàn thành"}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="flex items-center gap-2 text-[#F7F5FF] bg-[#090813] p-3 rounded-xl border border-[#302848]">
                <Clock className="w-4 h-4 text-[#FFCB24] flex-shrink-0" />
                <span>{apt.scheduledTime}</span>
              </div>

              <div className="flex items-center gap-2 text-[#F7F5FF] bg-[#090813] p-3 rounded-xl border border-[#302848]">
                <Video className="w-4 h-4 text-[#49C8DC] flex-shrink-0" />
                <span>
                  Hình thức: {apt.format === "online_video" ? "Phòng họp Video trực tuyến" : "Gọi thoại"}
                </span>
              </div>
            </div>

            {apt.notes && (
              <p className="text-xs text-[#A6A0BF] bg-[#211B38]/60 p-3 rounded-xl border border-[#302848]">
                <strong>Ghi chú:</strong> {apt.notes}
              </p>
            )}

            {apt.status === "confirmed" && (
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  disabled
                  className="px-4 py-2 rounded-xl bg-[#6457E8]/30 border border-[#6457E8]/50 text-xs text-[#F7F5FF] flex items-center gap-2 opacity-80"
                >
                  <Video className="w-3.5 h-3.5 text-[#49C8DC]" />
                  <span>Phòng họp sẽ mở trước giờ hẹn 10 phút</span>
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}


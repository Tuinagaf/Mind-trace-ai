"use client";

import { Card } from "@/components/ui/Card";
import { COPY_VI } from "../../../../../shared/copy/vi";
import React, { useState } from "react";
import Link from "next/link";
import { Calendar, Video, Clock, CheckCircle, AlertCircle, Phone, MessageSquare, ArrowRight } from "lucide-react";
import { Appointment } from "@/types";

export default function AppointmentsPage() {
  const [appointments, setAppointments] = useState<Appointment[]>([
    {
      id: "apt_01",
      professionalId: "pro_01",
      professionalName: COPY_VI.appointments.s1,
      professionalTitle: COPY_VI.appointments.s2,
      scheduledTime: COPY_VI.appointments.s3,
      format: "online_video",
      status: "confirmed",
      notes: COPY_VI.appointments.s4,
      createdAt: "2026-11-10T15:00:00Z",
    },
    {
      id: "apt_02",
      professionalId: "pro_03",
      professionalName: COPY_VI.appointments.s5,
      professionalTitle: COPY_VI.appointments.s6,
      scheduledTime: COPY_VI.appointments.s7,
      format: "voice_call",
      status: "completed",
      notes: COPY_VI.appointments.s8,
      createdAt: "2026-10-20T11:00:00Z",
    },
  ]);

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-[#E6E1D8] gap-4">
        <div>
          <div className="flex items-center gap-2 text-[#9A5D3F] text-xs font-semibold mb-1">
            <Calendar className="w-4 h-4" />
            <span>{COPY_VI.appointments.s9}</span>
          </div>
          <h1 className="text-2xl font-extrabold text-[#232925]">{COPY_VI.appointments.s10}</h1>
          <p className="text-xs text-[#646D67] mt-1">
            
            {COPY_VI.appointments.s11}
          </p>
        </div>

        <Link
          href="/experts"
          className="gradient-btn-gold px-4 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 self-start sm:self-auto"
        >
          <span>{COPY_VI.appointments.s12}</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* Appointments List */}
      <div className="space-y-4">
        {appointments.map((apt) => (
          <div key={apt.id} className="astra-card p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[#E6E1D8]">
              <div>
                <h3 className="text-sm font-bold text-[#232925]">{apt.professionalName}</h3>
                <p className="text-xs text-[#646D67]">{apt.professionalTitle}</p>
              </div>

              <span
                className={`px-3 py-1 rounded-full text-[11px] font-semibold w-fit border ${
                  apt.status === "confirmed"
                    ? "bg-[#10B981]/20 text-[var(--sage-800)] border-[#10B981]/40"
                    : apt.status === "pending"
                    ? "bg-[#C98A6B]/20 text-[#9A5D3F] border-[#C98A6B]/40"
                    : "bg-[#716A8E]/20 text-[var(--sage-800)] border-[#716A8E]/40"
                }`}
              >
                {apt.status === "confirmed"
                  ? COPY_VI.appointments.s13
                  : apt.status === "pending"
                  ? COPY_VI.appointments.s14
                  : COPY_VI.appointments.s15}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="flex items-center gap-2 text-[#232925] bg-[#FAF8F5] p-3 rounded-xl border border-[#E6E1D8]">
                <Clock className="w-4 h-4 text-[#9A5D3F] flex-shrink-0" />
                <span>{apt.scheduledTime}</span>
              </div>

              <div className="flex items-center gap-2 text-[#232925] bg-[#FAF8F5] p-3 rounded-xl border border-[#E6E1D8]">
                <Video className="w-4 h-4 text-[#4A6B5D] flex-shrink-0" />
                <span>
                  
                  {COPY_VI.appointments.s16} {apt.format === "online_video" ? COPY_VI.appointments.s17 : COPY_VI.appointments.s18}
                </span>
              </div>
            </div>

            {apt.notes && (
              <p className="text-xs text-[#646D67] bg-[#F3EFE9] p-3 rounded-xl border border-[#E6E1D8]">
                <strong>{COPY_VI.appointments.s19}</strong> {apt.notes}
              </p>
            )}

            {apt.status === "confirmed" && (
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  disabled
                  className="px-4 py-2 rounded-xl bg-[#4A6B5D]/30 border border-[#4A6B5D]/50 text-xs text-[var(--sage-800)] flex items-center gap-2 opacity-80"
                >
                  <Video className="w-3.5 h-3.5 text-[#4A6B5D]" />
                  <span>{COPY_VI.appointments.s20}</span>
                </button>
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}


"use client";

import { Card } from "@/components/ui/Card";
import { COPY_VI } from "../../../../../shared/copy/vi";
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
import { MOCK_PROFESSIONALS } from "../../../../../shared/fixtures/demo";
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
      <div className="border-b border-[var(--border-strong)] pb-4">
        <div className="flex items-center gap-2 text-[var(--sage-800)] text-xs font-semibold mb-1">
          <UserCheck className="w-4 h-4" />
          <span>{COPY_VI.experts.s1}</span>
        </div>
        <h1 className="text-2xl font-extrabold text-[#232925]">{COPY_VI.experts.s2}</h1>
        <p className="text-xs text-[#646D67] mt-1">
          
          {COPY_VI.experts.s3}
        </p>
      </div>

      {/* Demonstration Banner */}
      <div className="p-4 rounded-2xl bg-[var(--terra-soft)] border border-[#C98A6B]/40 flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-[var(--sage-800)] flex-shrink-0 mt-0.5" />
        <div className="text-xs text-[var(--sage-800)] leading-relaxed">
          <p className="font-semibold text-[var(--sage-800)] mb-0.5">{COPY_VI.experts.s4}</p>
          
          {COPY_VI.experts.s5}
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
                    <span className="flex items-center text-xs text-[var(--sage-800)] font-bold">
                      <Star className="w-3.5 h-3.5 fill-[#C98A6B] mr-0.5" />
                      {pro.rating}
                    </span>
                    <span className="text-[10px] text-[#646D67]">({pro.reviewsCount}  {COPY_VI.experts.s6}</span>
                    <span className="text-[10px] text-[#4A6B5D]">{pro.experienceYears}  {COPY_VI.experts.s7}</span>
                  </div>
                </div>
              </div>

              {/* Bio summary */}
              <p className="text-xs text-[#646D67] line-clamp-3 leading-relaxed mb-3">
                {pro.bio}
              </p>

              {/* Specializations */}
              <div className="space-y-1.5 mb-3">
                <span className="text-[10px] text-[#646D67] font-semibold block">{COPY_VI.experts.s8}</span>
                <div className="flex flex-wrap gap-1">
                  {pro.specializations.map((spec, idx) => (
                    <span key={idx} className="text-[10px] px-2 py-0.5 rounded-md bg-[#F3EFE9] text-[#232925] border border-[var(--border-strong)]">
                      {spec}
                    </span>
                  ))}
                </div>
              </div>

              {/* Credentials preview */}
              <div className="p-2.5 rounded-xl bg-[#FAF8F5] border border-[var(--border-strong)] text-[10px] text-[#646D67] space-y-1 mb-2">
                {pro.credentials.slice(0, 2).map((c, idx) => (
                  <p key={idx} className="truncate">• {c}</p>
                ))}
              </div>

              <div className="text-xs font-semibold text-[var(--sage-800)]">
                {pro.hourlyRate}
              </div>
            </div>

            <button
              onClick={() => handleOpenBooking(pro)}
              className="w-full py-2.5 rounded-xl gradient-btn-gold border-[var(--border-strong)] text-xs font-semibold flex items-center justify-center gap-2"
            >
              <Calendar className="w-3.5 h-3.5" />
              <span>{COPY_VI.experts.s9}</span>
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
                <h3 className="text-base font-bold text-[#232925]">{COPY_VI.experts.s10}</h3>
                <p className="text-xs text-[#646D67]">
                  
                  {COPY_VI.experts.s11} <strong className="text-[var(--sage-800)]">{selectedPro.fullName}</strong>  {COPY_VI.experts.s12}
                </p>
                <div className="pt-2">
                  <Link
                    href="/appointments"
                    className="gradient-btn-primary px-4 py-2 rounded-xl text-xs font-semibold inline-block"
                  >
                    
                    {COPY_VI.experts.s13}
                  </Link>
                </div>
              </div>
            ) : (
              <form onSubmit={handleConfirmBooking} className="space-y-4">
                <div className="pb-3 border-b border-[var(--border-strong)]">
                  <span className="text-[10px] text-[var(--sage-800)] font-semibold uppercase">{COPY_VI.experts.s14}</span>
                  <h3 className="text-sm font-bold text-[#232925] mt-0.5">{selectedPro.fullName}</h3>
                  <p className="text-xs text-[#646D67]">{selectedPro.title}</p>
                </div>

                {/* Slot Selection */}
                <div>
                  <label className="text-xs text-[#646D67] font-semibold block mb-1.5">
                    
                    {COPY_VI.experts.s15}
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
                    
                    {COPY_VI.experts.s16}
                  </label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: "online_video", label: "Video Call", icon: Video },
                      { id: "voice_call", label: COPY_VI.experts.s17, icon: Phone },
                      { id: "chat", label: COPY_VI.experts.s18, icon: MessageCircle },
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
                              : "bg-[#FAF8F5] border-[var(--border-strong)] text-[#646D67]"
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
                    
                    {COPY_VI.experts.s19}
                  </label>
                  <textarea
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder={COPY_VI.experts.s20}
                    className="w-full bg-[#FAF8F5] border border-[var(--border-strong)] rounded-xl p-3 text-xs text-[#232925] placeholder-[#646D67] focus:outline-none focus:border-[#4A6B5D] resize-none"
                  />
                </div>

                <div className="flex justify-end gap-2 pt-2 border-t border-[var(--border-strong)]">
                  <button
                    type="button"
                    onClick={() => setSelectedPro(null)}
                    className="px-4 py-2 rounded-xl text-xs text-[#646D67]"
                  >
                    
                    {COPY_VI.experts.s21}
                  </button>
                  <button
                    type="submit"
                    className="gradient-btn-gold border-[var(--border-strong)] px-5 py-2 rounded-xl text-xs font-semibold"
                  >
                    
                    {COPY_VI.experts.s22}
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


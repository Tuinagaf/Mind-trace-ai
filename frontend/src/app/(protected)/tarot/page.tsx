"use client";

import React, { useState } from "react";
import { Sparkles, Eye, RefreshCw, AlertCircle, Layers, HelpCircle } from "lucide-react";
import { TAROT_DECK } from "@/lib/mockData";
import { TarotCard } from "@/types";

export default function TarotPage() {
  const [mode, setMode] = useState<"daily" | "single" | "three">("daily");
  const [userQuestion, setUserQuestion] = useState("");
  const [drawnCards, setDrawnCards] = useState<{ card: TarotCard; position: string; isFlipped: boolean }[]>([]);
  const [isDrawing, setIsDrawing] = useState(false);

  const drawCards = () => {
    setIsDrawing(true);
    setDrawnCards([]);

    setTimeout(() => {
      // Shuffle cards
      const shuffled = [...TAROT_DECK].sort(() => 0.5 - Math.random());

      if (mode === "daily" || mode === "single") {
        setDrawnCards([
          {
            card: shuffled[0],
            position: mode === "daily" ? "Lá bài ngày hôm nay" : "Góc nhìn phản chiếu",
            isFlipped: true,
          },
        ]);
      } else {
        setDrawnCards([
          { card: shuffled[0], position: "1. Nền tảng / Trạng thái đã qua", isFlipped: true },
          { card: shuffled[1], position: "2. Năng lượng & Thách thức hiện tại", isFlipped: true },
          { card: shuffled[2], position: "3. Lời gợi mở & Xu hướng phát triển", isFlipped: true },
        ]);
      }
      setIsDrawing(false);
    }, 700);
  };

  return (
    <div className="space-y-6 max-w-5xl mx-auto pb-12">
      {/* Header */}
      <div className="border-b border-[#E6E1D8] pb-4">
        <div className="flex items-center gap-2 text-[#9A5D3F] text-xs font-semibold mb-1">
          <Sparkles className="w-4 h-4 text-[#9A5D3F]" />
          <span>CHIÊM NGHIỆM TÂM TRÍ VÀ TRỰC GIÁC NỘI TÂM</span>
        </div>
        <h1 className="text-2xl font-extrabold text-[#232925]">Tarot Tự Khám Phá</h1>
        <p className="text-xs text-[#646D67] mt-1">
          Sử dụng hình tượng biểu trưng của các lá bài Tarot như một chiếc gương phản chiếu để thấu hiểu suy nghĩ và cảm xúc bên trong bạn.
        </p>
      </div>

      {/* Mandatory Framing Disclaimer */}
      <div className="p-4 rounded-2xl bg-[#C98A6B]/10 border border-[#C98A6B]/30 flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-[#9A5D3F] flex-shrink-0 mt-0.5" />
        <div className="text-xs text-[#646D67] leading-relaxed">
          <p className="font-semibold text-[#9A5D3F] mb-0.5">QUY ƯỚC & GIỚI HẠN CHIÊM NGHIỆM:</p>
          Tarot trên Mind Trace AI là trải nghiệm mang tính giải trí và tự vấn tâm lý (Self-Reflection), <strong>tuyệt đối không phải công cụ tiên tri mê tín, không chẩn đoán bệnh lý</strong> và không làm thay đổi các chỉ số sàng lọc y khoa của bạn.
        </div>
      </div>

      {/* Mode Selector */}
      <div className="astra-card p-6 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[
            { id: "daily", label: "Lá bài trong ngày", desc: "1 lá truyền cảm hứng mỗi sáng" },
            { id: "single", label: "Trải bài 1 lá", desc: "Tập trung vào 1 câu hỏi cụ thể" },
            { id: "three", label: "Trải bài 3 lá", desc: "Quá khứ • Hiện tại • Lời gợi mở" },
          ].map((m) => {
            const isSelected = mode === m.id;
            return (
              <button
                key={m.id}
                onClick={() => {
                  setMode(m.id as any);
                  setDrawnCards([]);
                }}
                className={`p-3.5 rounded-xl border text-left transition-all ${
                  isSelected
                    ? "bg-[#F3EFE9] border-[#C98A6B] shadow-[0_0_15px_rgba(255,203,36,0.25)]"
                    : "bg-[#FAF8F5] border-[#E6E1D8] text-[#646D67] hover:bg-[#FFFFFF]"
                }`}
              >
                <p className="text-xs font-bold text-[#232925] mb-0.5">{m.label}</p>
                <p className="text-[10px] text-[#646D67]">{m.desc}</p>
              </button>
            );
          })}
        </div>

        {mode !== "daily" && (
          <div>
            <label className="text-xs text-[#646D67] font-semibold block mb-1">
              Câu hỏi hoặc chủ đề bạn đang muốn suy ngẫm (Tùy chọn):
            </label>
            <input
              type="text"
              value={userQuestion}
              onChange={(e) => setUserQuestion(e.target.value)}
              placeholder="Ví dụ: Tôi nên tiếp cận áp lực công việc hiện tại với tâm thế nào?..."
              className="w-full bg-[#FAF8F5] border border-[var(--border-strong)] rounded-xl px-4 py-2.5 text-xs text-[#232925] placeholder-[#646D67] focus:outline-none focus:border-[#C98A6B]"
            />
          </div>
        )}

        <div className="flex justify-center pt-2">
          <button
            onClick={drawCards}
            disabled={isDrawing}
            className="px-8 py-3 rounded-xl gradient-btn-gold text-xs font-bold flex items-center gap-2 shadow-glow-gold"
          >
            {isDrawing ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin" />
                <span>Đang kết nối năng lượng & trải bài...</span>
              </>
            ) : (
              <>
                <Eye className="w-4 h-4" />
                <span>Bắt đầu rút bài</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Cards Display Grid */}
      {drawnCards.length > 0 && (
        <div className="space-y-6 animate-in fade-in duration-500">
          <div
            className={`grid gap-6 ${
              drawnCards.length === 3 ? "grid-cols-1 md:grid-cols-3" : "grid-cols-1 max-w-md mx-auto"
            }`}
          >
            {drawnCards.map((item, idx) => (
              <div key={idx} className="astra-card p-5 flex flex-col items-center text-center space-y-4">
                <span className="text-[11px] font-bold text-[#9A5D3F] uppercase tracking-wider">
                  {item.position}
                </span>

                {/* Card visual */}
                <div className="w-44 h-64 rounded-2xl overflow-hidden border-2 border-[#C98A6B]/50 shadow-[0_0_25px_rgba(255,203,36,0.25)] relative group">
                  <img
                    src={item.card.imageUrl}
                    alt={item.card.nameVi}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent flex items-end p-3">
                    <span className="text-xs font-bold text-[#232925]">{item.card.nameEn}</span>
                  </div>
                </div>

                <div>
                  <h3 className="text-sm font-bold text-[#232925]">{item.card.nameVi}</h3>
                  <p className="text-[10px] text-[#4A6B5D] mt-0.5">Nguyên tố: {item.card.element}</p>
                </div>

                {/* Keywords */}
                <div className="flex flex-wrap justify-center gap-1">
                  {item.card.keywords.map((kw, i) => (
                    <span key={i} className="text-[9px] px-2 py-0.5 rounded-md bg-[#F3EFE9] text-[#646D67] border border-[#E6E1D8]">
                      {kw}
                    </span>
                  ))}
                </div>

                {/* Interpretation */}
                <div className="text-left w-full space-y-2 bg-[#FAF8F5] p-3.5 rounded-xl border border-[#E6E1D8]">
                  <p className="text-[11px] text-[#232925] leading-relaxed">
                    <strong>Thông điệp:</strong> {item.card.meaningUpright}
                  </p>
                  <div className="pt-2 border-t border-[#E6E1D8] text-[11px] text-[#9A5D3F] leading-relaxed">
                    💡 <strong>Câu hỏi gợi mở:</strong> "{item.card.reflectionPrompt}"
                  </div>
                </div>
              </div>
            ))}
          </div>

          {/* Reflection summary */}
          <div className="p-4 rounded-xl bg-[#F3EFE9] border border-[#4A6B5D]/40 text-xs text-[#646D67] leading-relaxed text-center">
            Bạn có thể dùng thông điệp của lá bài như một lời gợi mở để suy nghĩ về cảm xúc và lựa chọn của mình.
          </div>
        </div>
      )}
    </div>
  );
}


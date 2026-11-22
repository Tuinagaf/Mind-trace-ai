"use client";

import React, { useState } from "react";
import { Compass, Sparkles, Calendar, ArrowRight, AlertCircle, HelpCircle, User } from "lucide-react";
import { NumerologyResult } from "@/types";

export default function NumerologyPage() {
  const [birthDate, setBirthDate] = useState("1996-08-15");
  const [fullName, setFullName] = useState("Nguyễn Minh Khang");
  const [result, setResult] = useState<NumerologyResult | null>(null);

  // Life Path Number Calculation (Pythagorean)
  const calculateLifePath = (dateStr: string) => {
    const digits = dateStr.replace(/-/g, "").split("").map(Number);
    let sum = digits.reduce((acc, curr) => acc + curr, 0);

    const reduceToSingleOrMaster = (n: number): number => {
      if (n === 11 || n === 22 || n === 33) return n;
      if (n < 10) return n;
      const nextSum = String(n)
        .split("")
        .map(Number)
        .reduce((a, b) => a + b, 0);
      return reduceToSingleOrMaster(nextSum);
    };

    const lifePath = reduceToSingleOrMaster(sum);

    const meanings: Record<number, { meaning: string; strengths: string[]; growths: string[]; questions: string[] }> = {
      1: {
        meaning: "Con số của người tiên phong, tính độc lập cao, khả năng lãnh đạo và ý chí kiến tạo.",
        strengths: ["Quyết đoán", "Tự chủ", "Sáng tạo đổi mới"],
        growths: ["Học cách lắng nghe người khác", "Tránh áp đặt ý kiến cá nhân"],
        questions: ["Bạn đang trì hoãn dự án nào mà bản thân muốn tiên phong khởi xướng?"],
      },
      2: {
        meaning: "Con số của sự hòa ái, trực giác nhạy bén, khả năng kết nối và xây dựng quan hệ hợp tác.",
        strengths: ["Lắng nghe thấu cảm", "Ngoại giao khéo léo", "Hài hòa"],
        growths: ["Đặt ranh giới để không bị kiệt sức vì người khác", "Tin vào tiếng nói của mình"],
        questions: ["Bạn có đang hy sinh nhu cầu cá nhân quá mức để làm hài lòng người khác?"],
      },
      3: {
        meaning: "Con số của sự truyền cảm hứng, tính biểu đạt nghệ thuật, lạc quan và năng lượng lan tỏa.",
        strengths: ["Giao tiếp duyên dáng", "Sáng tạo phong phú", "Lạc quan"],
        growths: ["Tập trung năng lượng tránh phân tán", "Quản lý cảm xúc thăng trầm"],
        questions: ["Ý tưởng sáng tạo nào đang thôi thúc bạn chia sẻ với thế giới xung quanh?"],
      },
      4: {
        meaning: "Con số của sự vững vàng, tính kỷ luật, tổ chức logic và xây dựng nền tảng bền vững.",
        strengths: ["Đáng tin cậy", "Thực tế", "Tỉ mỉ và kiên trì"],
        growths: ["Linh hoạt thích ứng với sự thay đổi", "Thả lỏng bản thân khỏi sự cầu toàn"],
        questions: ["Thói quen nào có thể giúp bạn cảm thấy an tâm và vững chãi hơn mỗi ngày?"],
      },
      7: {
        meaning: "Con số của nhà tư tưởng, người tìm kiếm chân lý, chiều sâu nội tâm và tri thức tinh thần.",
        strengths: ["Tư duy phân tích sắc bén", "Chiều sâu tâm thức", "Trực giác"],
        growths: ["Mở lòng chia sẻ cảm xúc", "Tránh cô lập bản thân quá mức"],
        questions: ["Khoảng lặng tĩnh tâm gần nhất đã đem lại cho bạn nhận thức sâu sắc nào về bản thân?"],
      },
    };

    const def = meanings[lifePath] || meanings[7];

    setResult({
      birthDate,
      fullName,
      lifePathNumber: lifePath,
      attitudeNumber: 9,
      soulUrgeNumber: 6,
      lifePathMeaningVi: def.meaning,
      strengthsVi: def.strengths,
      growthAreasVi: def.growths,
      reflectionQuestionsVi: def.questions,
      disclaimer: "Thần số học là công cụ gợi mở phản chiếu và chiêm nghiệm cá nhân, KHÔNG PHẢI là đánh giá tâm lý hay chẩn đoán y học dựa trên bằng chứng.",
    });
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-12">
      {/* Header */}
      <div className="border-b border-[#E6E1D8] pb-4">
        <div className="flex items-center gap-2 text-[#4A6B5D] text-xs font-semibold mb-1">
          <Compass className="w-4 h-4 text-[#4A6B5D]" />
          <span>TỰ KHÁM PHÁ QUA CÁC CON SỐ BIỂU TRƯNG</span>
        </div>
        <h1 className="text-2xl font-extrabold text-[#232925]">Thần Số Học & Con Số Đường Đời</h1>
        <p className="text-xs text-[#646D67] mt-1">
          Khám phá những năng lượng biểu trưng qua ngày sinh của bạn như một nguồn cảm hứng suy ngẫm nội tâm.
        </p>
      </div>

      {/* Mandatory Disclaimer */}
      <div className="p-4 rounded-2xl bg-[#6B8CAE]/10 border border-[#6B8CAE]/30 flex items-start gap-3">
        <AlertCircle className="w-5 h-5 text-[#4A6B5D] flex-shrink-0 mt-0.5" />
        <div className="text-xs text-[#646D67] leading-relaxed">
          <p className="font-semibold text-[#4A6B5D] mb-0.5">LƯU Ý ĐỊNH HƯỚNG TỰ KHÁM PHÁ:</p>
          Thần số học trên hệ thống được định vị nghiêm túc là hoạt động tự khám phá mang tính biểu trưng và giải trí, <strong>hoàn toàn tách biệt khỏi hệ thống sàng lọc y tế</strong> và logic an toàn lâm sàng của nền tảng.
        </div>
      </div>

      {/* Form Input */}
      <div className="astra-card p-6 md:p-8 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="text-xs text-[#646D67] font-semibold block mb-1">
              Họ và tên của bạn:
            </label>
            <div className="relative">
              <User className="w-4 h-4 text-[#646D67] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Nhập họ tên..."
                className="w-full bg-[#FAF8F5] border border-[var(--border-strong)] rounded-xl pl-9 pr-3 py-2.5 text-xs text-[#232925] placeholder-[#646D67] focus:outline-none focus:border-[#6B8CAE]"
              />
            </div>
          </div>

          <div>
            <label className="text-xs text-[#646D67] font-semibold block mb-1">
              Ngày tháng năm sinh (Dương lịch):
            </label>
            <div className="relative">
              <Calendar className="w-4 h-4 text-[#646D67] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="date"
                value={birthDate}
                onChange={(e) => setBirthDate(e.target.value)}
                className="w-full bg-[#FAF8F5] border border-[var(--border-strong)] rounded-xl pl-9 pr-3 py-2 text-xs text-[#232925] placeholder-[#646D67] focus:outline-none focus:border-[#6B8CAE]"
              />
            </div>
          </div>
        </div>

        <div className="pt-2">
          <button
            onClick={() => calculateLifePath(birthDate)}
            className="w-full py-2.5 rounded-xl gradient-btn-primary text-xs font-semibold flex items-center justify-center gap-2"
          >
            <Sparkles className="w-4 h-4 text-[#9A5D3F]" />
            <span>Tính toán Con số Đường đời (Life Path Number)</span>
          </button>
        </div>
      </div>

      {/* Results Display */}
      {result && (
        <div className="astra-card p-6 md:p-8 space-y-6 animate-in fade-in duration-300">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-[#E6E1D8] gap-4">
            <div>
              <span className="text-[10px] text-[#4A6B5D] font-semibold uppercase tracking-wider">
                HỒ SƠ TỰ KHÁM PHÁ • {result.fullName}
              </span>
              <h2 className="text-lg font-bold text-[#232925] mt-0.5">Con Số Đường Đời Của Bạn</h2>
            </div>
            <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-[#4A6B5D] to-[#6B8CAE] p-[1px] shadow-glow">
              <div className="w-full h-full bg-[#FAF8F5] rounded-2xl flex items-center justify-center text-3xl font-black text-[#9A5D3F]">
                {result.lifePathNumber}
              </div>
            </div>
          </div>

          {/* Meaning */}
          <div className="space-y-2">
            <h4 className="text-xs font-bold text-[#646D67] uppercase tracking-wider">Ý nghĩa chủ đạo:</h4>
            <p className="text-xs text-[#232925] leading-relaxed bg-[#F3EFE9] p-4 rounded-xl border border-[#E6E1D8]">
              {result.lifePathMeaningVi}
            </p>
          </div>

          {/* Strengths & Growth Areas */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] space-y-2">
              <h5 className="text-xs font-bold text-[#4A6B5D]">Thế mạnh tiềm năng:</h5>
              <ul className="space-y-1 text-xs text-[#646D67]">
                {result.strengthsVi.map((s, idx) => (
                  <li key={idx}>• {s}</li>
                ))}
              </ul>
            </div>

            <div className="p-4 rounded-xl bg-[#FAF8F5] border border-[#E6E1D8] space-y-2">
              <h5 className="text-xs font-bold text-[#9A5D3F]">Bài học phát triển:</h5>
              <ul className="space-y-1 text-xs text-[#646D67]">
                {result.growthAreasVi.map((g, idx) => (
                  <li key={idx}>• {g}</li>
                ))}
              </ul>
            </div>
          </div>

          {/* Reflection Prompts */}
          <div className="p-4 rounded-xl bg-[#F3EFE9] border border-[#4A6B5D]/40 space-y-2">
            <h5 className="text-xs font-bold text-[#4A6B5D]">Câu hỏi gợi mở suy ngẫm:</h5>
            <p className="text-xs text-[#232925] italic">
              "{result.reflectionQuestionsVi[0]}"
            </p>
          </div>

          <p className="text-[10px] text-[#646D67] text-center italic">
            {result.disclaimer}
          </p>
        </div>
      )}
    </div>
  );
}


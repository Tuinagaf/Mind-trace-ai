"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Sparkles, Send, AlertCircle, RefreshCw, CheckCircle2, ArrowRight } from "lucide-react";
import { AIEmotionAnalysis } from "@/types";

export function AIAnalysisCard() {
  const [text, setText] = useState(
    "Dạo gần đây tôi cảm thấy rất mệt mỏi, áp lực công việc nhiều và không còn muốn gặp gỡ bạn bè."
  );
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<AIEmotionAnalysis | null>(null);

  const handleAnalyze = async () => {
    if (!text.trim()) return;
    setLoading(true);

    try {
      // First try calling backend API
      const res = await fetch("/api/v1/ai/analyze-emotion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });

      if (res.ok) {
        const data = await res.json();
        setResult(data);
      } else {
        // Fallback structured simulation matching prompt specifications
        setTimeout(() => {
          setResult({
            sentiment: "negative",
            emotions: [
              { name: "Mệt mỏi & Buồn bã (Sadness)", confidence: 0.82 },
              { name: "Lo âu & Căng thẳng (Anxiety)", confidence: 0.71 },
              { name: "Quá tải (Overwhelmed)", confidence: 0.65 },
            ],
            topics: ["Áp lực công việc (Work Pressure)", "Thu mình xã hội (Social Withdrawal)"],
            stress_signals: ["Cảm giác áp lực kéo dài", "Kiệt sức thể chất"],
            summary: "Nội dung thể hiện cảm giác mệt mỏi và áp lực công việc rõ rệt, kèm theo xu hướng thu mình lại khỏi các mối quan hệ xã hội.",
            supportive_response: "Thấu hiểu rằng bạn đang trải qua khoảng thời gian nhiều gánh nặng. Đừng cố gắng gồng gánh tất cả một mình; bạn có thể cân nhắc nghỉ ngơi ngắn hạn, giảm bớt kỳ vọng cho bản thân hôm nay và chia sẻ với một người bạn đáng tin cậy.",
            disclaimer: "LƯU Ý: Đây là phân tích xử lý ngôn ngữ tự nhiên (NLP), KHÔNG PHẢI là chẩn đoán y khoa hay kết luận bệnh lý.",
            is_mock: true,
          });
          setLoading(false);
        }, 800);
        return;
      }
    } catch {
      // Offline fallback
      setResult({
        sentiment: "negative",
        emotions: [
          { name: "Buồn bã (Sadness)", confidence: 0.82 },
          { name: "Lo âu (Anxiety)", confidence: 0.71 },
        ],
        topics: ["Áp lực công việc", "Thu mình xã hội"],
        stress_signals: ["Cảm giác áp lực", "Mệt mỏi"],
        summary: "Nội dung thể hiện cảm giác mệt mỏi và áp lực.",
        supportive_response: "Bạn có thể cân nhắc nghỉ ngơi và chia sẻ với người đáng tin cậy.",
        disclaimer: "Đây là phân tích ngôn ngữ, không phải chẩn đoán y khoa.",
        is_mock: true,
      });
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="astra-card p-6 flex flex-col justify-between">
      <div>
        <div className="flex items-center justify-between pb-3 border-b border-[#302848] mb-4">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-lg bg-[#6457E8]/20 text-[#FFCB24]">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-[#F7F5FF]">Phân tích Cảm xúc AI</h3>
              <p className="text-[11px] text-[#A6A0BF]">Nhận diện sắc thái cảm xúc và tín hiệu áp lực qua văn bản</p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/ai-analysis"
              className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[#6457E8]/20 text-[#6457E8] border border-[#6457E8]/40 hover:bg-[#6457E8] hover:text-white transition-colors"
            >
              Mở trang đầy đủ
            </Link>
          </div>
        </div>

        {/* Input box */}
        <div className="space-y-2 mb-4">
          <label className="text-xs text-[#A6A0BF] font-medium block">
            Nhập suy nghĩ hoặc tâm sự của bạn (Tiếng Việt):
          </label>
          <div className="relative">
            <textarea
              rows={3}
              value={text}
              onChange={(e) => setText(e.target.value)}
              placeholder="Ví dụ: Hôm nay tôi cảm thấy..."
              className="w-full bg-[#090813] border border-[#302848] rounded-xl p-3 text-xs text-[#F7F5FF] placeholder-[#716A8E] focus:outline-none focus:border-[#6457E8] resize-none"
            />
            <button
              onClick={handleAnalyze}
              disabled={loading || !text.trim()}
              className="absolute right-3 bottom-3 px-3 py-1.5 rounded-lg gradient-btn-primary text-xs flex items-center gap-1.5 disabled:opacity-50"
            >
              {loading ? (
                <>
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  <span>Đang phân tích...</span>
                </>
              ) : (
                <>
                  <Send className="w-3.5 h-3.5" />
                  <span>Phân tích ngay</span>
                </>
              )}
            </button>
          </div>
        </div>

        {/* Output Visualization */}
        {result && (
          <div className="bg-[#090813] border border-[#302848] rounded-xl p-4 space-y-3 animate-in fade-in duration-300">
            {/* Top row: Sentiment & Mock indicator */}
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-xs text-[#716A8E]">Sắc thái chủ đạo:</span>
                <span className="px-2 py-0.5 rounded-md text-[11px] font-bold bg-[#FF4D8D]/20 text-[#FF4D8D] border border-[#FF4D8D]/40 uppercase">
                  {result.sentiment === "negative" ? "Trầm / Tiêu cực" : result.sentiment}
                </span>
              </div>
              {result.is_mock && (
                <span className="text-[10px] text-[#FFCB24] bg-[#FFCB24]/10 border border-[#FFCB24]/30 px-2 py-0.5 rounded">
                  Chế độ demo / mẫu
                </span>
              )}
            </div>

            {/* Emotions breakdown with confidence bars */}
            <div>
              <p className="text-[11px] text-[#A6A0BF] font-semibold mb-1.5">Phổ cảm xúc phát hiện:</p>
              <div className="space-y-1.5">
                {result.emotions.map((emo, idx) => (
                  <div key={idx} className="space-y-1">
                    <div className="flex justify-between text-[10px]">
                      <span className="text-[#F7F5FF]">{emo.name}</span>
                      <span className="text-[#49C8DC] font-medium">{Math.round(emo.confidence * 100)}%</span>
                    </div>
                    <div className="w-full bg-[#171329] h-1.5 rounded-full overflow-hidden">
                      <div
                        className="bg-gradient-to-r from-[#6457E8] to-[#49C8DC] h-full rounded-full transition-all duration-500"
                        style={{ width: `${emo.confidence * 100}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Topics & Stress signals */}
            <div className="flex flex-wrap gap-1.5 pt-1">
              {result.topics.map((t, idx) => (
                <span key={idx} className="text-[10px] px-2 py-0.5 rounded-md bg-[#211B38] text-[#A6A0BF] border border-[#302848]">
                  #{t}
                </span>
              ))}
              {result.stress_signals.map((s, idx) => (
                <span key={idx} className="text-[10px] px-2 py-0.5 rounded-md bg-[#FF4D8D]/15 text-[#FF4D8D] border border-[#FF4D8D]/30">
                  ⚠️ {s}
                </span>
              ))}
            </div>

            {/* Supportive feedback */}
            <div className="p-2.5 rounded-lg bg-[#211B38]/60 border border-[#6457E8]/30">
              <p className="text-[11px] text-[#F7F5FF] leading-relaxed">
                💡 <span className="text-[#A6A0BF]">{result.supportive_response}</span>
              </p>
            </div>

            {/* Required Disclaimer */}
            <p className="text-[9px] text-[#716A8E] italic flex items-center gap-1 border-t border-[#302848] pt-2">
              <AlertCircle className="w-3 h-3 text-[#FFCB24] flex-shrink-0" />
              <span>{result.disclaimer}</span>
            </p>
          </div>
        )}
      </div>

      {!result && (
        <div className="p-3 rounded-xl bg-[#211B38]/40 border border-[#302848] flex items-center gap-2.5 text-xs text-[#A6A0BF]">
          <CheckCircle2 className="w-4 h-4 text-[#49C8DC] flex-shrink-0" />
          <span>Nhấn nút "Phân tích" để trải nghiệm trích xuất cảm xúc có cấu trúc với AI.</span>
        </div>
      )}
    </div>
  );
}


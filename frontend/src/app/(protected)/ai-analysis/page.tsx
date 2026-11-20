"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  Sparkles,
  Send,
  RefreshCw,
  AlertCircle,
  Tag,
  Activity,
  ThumbsUp,
  FileText,
  AlertTriangle,
  History,
  CheckCircle2,
  Server
} from "lucide-react";
import { AIEmotionAnalysis } from "@/types";
import { apiClient, ApiError } from "@/lib/apiClient";
import { CrisisAlertModal } from "@/components/common/CrisisAlertModal";

export default function AIAnalysisPage() {
  const [inputText, setInputText] = useState(
    "Dạo gần đây tôi cảm thấy rất mệt mỏi, áp lực công việc nhiều và không còn muốn gặp gỡ bạn bè."
  );
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [analysisResult, setAnalysisResult] = useState<AIEmotionAnalysis | null>(null);
  const [isUsingApi, setIsUsingApi] = useState(false);
  const [crisisOpen, setCrisisOpen] = useState(false);
  const [crisisMessage, setCrisisMessage] = useState<string | null>(null);

  const sampleTexts = [
    "Dạo gần đây tôi cảm thấy rất mệt mỏi, áp lực công việc nhiều và không còn muốn gặp gỡ bạn bè.",
    "Hôm nay mình hoàn thành tốt bài thuyết trình và nhận được lời khen từ đồng nghiệp. Thấy nhẹ nhõm và tự tin hơn rất nhiều!",
    "Tôi hay bị hồi hộp, tim đập nhanh mỗi khi mở hòm thư email vào buổi sáng, sợ có việc gì phát sinh ngoài ý muốn.",
  ];

  const handleAnalyze = async () => {
    if (!inputText.trim()) {
      setErrorMsg("Vui lòng nhập suy nghĩ hoặc tâm sự của bạn trước khi phân tích.");
      return;
    }
    if (inputText.trim().length < 5) {
      setErrorMsg("Nội dung quá ngắn. Vui lòng nhập ít nhất 5 ký tự để AI có đủ dữ liệu phân tích.");
      return;
    }

    setErrorMsg(null);
    setIsLoading(true);

    try {
      const data = await apiClient.post<AIEmotionAnalysis>("/ai/analyze-emotion", { text: inputText });
      setAnalysisResult(data);
      setIsUsingApi(true);
      setIsLoading(false);
      return;
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.is_crisis_signal) {
          setCrisisMessage(err.message);
          setCrisisOpen(true);
        } else {
          setErrorMsg(err.message);
        }
      }
    }

    // Local verified NLP simulation fallback
    setIsUsingApi(false);
    setTimeout(() => {
      const textLower = inputText.toLowerCase();
      const isPositive = ["vui", "hạnh phúc", "bình yên", "thư giãn", "tốt", "biết ơn", "tự tin", "nhẹ nhõm"].some((w) =>
        textLower.includes(w)
      );

      if (isPositive) {
        setAnalysisResult({
          sentiment: "positive",
          emotions: [
            { name: "Nhẹ nhõm & An tâm (Relief)", confidence: 0.88 },
            { name: "Tự tin & Lạc quan (Confidence)", confidence: 0.79 },
            { name: "Hài lòng & Vui vẻ (Contentment)", confidence: 0.72 },
          ],
          topics: ["Thành tựu công việc", "Cảm xúc tích cực"],
          stress_signals: [],
          summary:
            "Văn bản thể hiện tâm trạng hân hoan, phấn chấn và sự giải tỏa sau khi đạt kết quả tích cực trong công việc.",
          supportive_response:
            "Thật tuyệt vời khi thấy bạn có những khoảnh khắc trọn vẹn và tự tin như vậy! Hãy ghi nhận sự nỗ lực của chính mình và lưu giữ nguồn năng lượng tích cực này.",
          disclaimer:
            "LƯU Ý: Đây là phân tích xử lý ngôn ngữ tự nhiên (NLP) hỗ trợ nhận thức cảm xúc cá nhân, KHÔNG PHẢI là chẩn đoán y khoa hay kết luận bệnh lý.",
          is_mock: true,
        });
      } else {
        setAnalysisResult({
          sentiment: "negative",
          emotions: [
            { name: "Mệt mỏi & Buồn bã (Sadness/Fatigue)", confidence: 0.82 },
            { name: "Lo âu & Căng thẳng (Anxiety)", confidence: 0.71 },
            { name: "Quá tải (Overwhelmed)", confidence: 0.64 },
          ],
          topics: ["Áp lực công việc / Đời sống", "Thu mình xã hội"],
          stress_signals: ["Cảm giác áp lực kéo dài", "Mệt mỏi suy giảm năng lượng"],
          summary:
            "Nội dung phản ánh cảm giác kiệt sức và căng thẳng rõ rệt kèm xu hướng thu mình lại khỏi các giao tiếp xã hội hàng ngày.",
          supportive_response:
            "Thấu hiểu bạn đang trải qua khoảng thời gian nhiều áp lực. Bạn có thể cân nhắc nghỉ ngơi ngắn hạn, giảm bớt kỳ vọng cho bản thân hôm nay và chia sẻ cùng một người bạn đáng tin cậy.",
          disclaimer:
            "LƯU Ý: Đây là phân tích xử lý ngôn ngữ tự nhiên (NLP) hỗ trợ nhận thức cảm xúc cá nhân, KHÔNG PHẢI là chẩn đoán y khoa hay kết luận bệnh lý.",
          is_mock: true,
        });
      }
      setIsLoading(false);
    }, 600);
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-12">
      {/* Header */}
      <div className="border-b border-[#302848] pb-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-[#6457E8] text-xs font-semibold mb-1">
            <Sparkles className="w-4 h-4 text-[#FFCB24]" />
            <span>PHÂN TÍCH CẢM XÚC & SẮC THÁI NGÔN NGỮ AI</span>
          </div>
          <h1 className="text-2xl font-extrabold text-[#F7F5FF]">Phân tích Cảm xúc Văn bản</h1>
          <p className="text-xs text-[#A6A0BF] mt-1">
            Nhập văn bản chia sẻ tự do tiếng Việt để nhận diện phổ cảm xúc, chủ đề tiềm ẩn, tín hiệu áp lực và tóm tắt nội dung.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span
            className={`text-[10px] px-2.5 py-1 rounded-full border flex items-center gap-1.5 ${
              isUsingApi
                ? "bg-[#10B981]/15 text-[#10B981] border-[#10B981]/30"
                : "bg-[#FFCB24]/10 text-[#FFCB24] border-[#FFCB24]/30"
            }`}
          >
            <Server className="w-3 h-3" />
            <span>{isUsingApi ? "API Backend Đang Hoạt Động" : "Dữ liệu minh họa (Demo NLP)"}</span>
          </span>
        </div>
      </div>

      {/* Input Form */}
      <div className="astra-card p-6 space-y-4">
        <div>
          <label className="text-xs text-[#A6A0BF] font-semibold block mb-2">
            Nhập văn bản hoặc suy nghĩ của bạn (Tiếng Việt tự do):
          </label>
          <textarea
            rows={4}
            value={inputText}
            onChange={(e) => {
              setInputText(e.target.value);
              if (errorMsg) setErrorMsg(null);
            }}
            placeholder="Chia sẻ những gì bạn đang trải qua hoặc cảm thấy hôm nay..."
            className="w-full bg-[#090813] border border-[#302848] rounded-xl p-4 text-xs text-[#F7F5FF] placeholder-[#716A8E] focus:outline-none focus:border-[#6457E8] resize-none"
          />
        </div>

        {/* Error reporting alert */}
        {errorMsg && (
          <div className="p-3.5 rounded-xl bg-[#FF4D8D]/15 border border-[#FF4D8D]/50 flex items-center gap-2.5 text-xs text-[#FF4D8D] animate-in fade-in duration-200">
            <AlertTriangle className="w-4 h-4 flex-shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Sample text chips */}
        <div className="space-y-1.5">
          <span className="text-[10px] text-[#716A8E]">Hoặc chọn nhanh câu mẫu để thử nghiệm:</span>
          <div className="flex flex-wrap gap-2">
            {sampleTexts.map((sample, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setInputText(sample);
                  setErrorMsg(null);
                }}
                className="text-[10px] px-2.5 py-1 rounded-lg bg-[#211B38] text-[#A6A0BF] border border-[#302848] hover:border-[#6457E8] hover:text-[#F7F5FF] transition-colors truncate max-w-md text-left"
              >
                "{sample}"
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-between pt-2 border-t border-[#302848]">
          <span className="text-[11px] text-[#716A8E]">Độ dài: {inputText.length} ký tự</span>
          <button
            type="button"
            onClick={handleAnalyze}
            disabled={isLoading || !inputText.trim()}
            className="px-6 py-2.5 rounded-xl gradient-btn-primary text-xs font-semibold flex items-center gap-2 disabled:opacity-40"
          >
            {isLoading ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Đang phân tích cảm xúc...</span>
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

      {/* Result Section */}
      {analysisResult && (
        <div className="astra-card p-6 md:p-8 space-y-6 animate-in fade-in duration-300">
          <div className="flex items-center justify-between pb-4 border-b border-[#302848]">
            <div className="flex items-center gap-2">
              <span className="text-xs text-[#716A8E]">Sắc thái chủ đạo:</span>
              <span
                className={`px-3 py-1 rounded-full text-xs font-bold uppercase border ${
                  analysisResult.sentiment === "positive"
                    ? "bg-[#10B981]/20 text-[#10B981] border-[#10B981]/40"
                    : "bg-[#FF4D8D]/20 text-[#FF4D8D] border-[#FF4D8D]/40"
                }`}
              >
                {analysisResult.sentiment === "positive" ? "Tích cực / Hân hoan" : "Trầm lắng / Căng thẳng"}
              </span>
            </div>
            {analysisResult.is_mock && (
              <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-[#FFCB24]/10 text-[#FFCB24] border border-[#FFCB24]/30">
                Dữ liệu minh họa
              </span>
            )}
          </div>

          {/* Emotions Spectrum */}
          <div>
            <h4 className="text-xs font-bold text-[#F7F5FF] mb-3 flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#49C8DC]" />
              <span>Phổ cảm xúc phát hiện & Độ tin cậy (Confidence):</span>
            </h4>
            <div className="space-y-3">
              {analysisResult.emotions.map((emo, idx) => (
                <div key={idx} className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-[#F7F5FF]">{emo.name}</span>
                    <span className="text-[#49C8DC] font-semibold">{Math.round(emo.confidence * 100)}%</span>
                  </div>
                  <div className="w-full bg-[#090813] h-2 rounded-full overflow-hidden border border-[#302848]">
                    <div
                      className="bg-gradient-to-r from-[#6457E8] to-[#49C8DC] h-full rounded-full transition-all duration-500"
                      style={{ width: `${emo.confidence * 100}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Summary Box */}
          <div className="p-4 rounded-xl bg-[#090813] border border-[#302848] space-y-2">
            <h4 className="text-xs font-bold text-[#49C8DC] flex items-center gap-2 uppercase tracking-wider">
              <FileText className="w-4 h-4 text-[#49C8DC]" />
              <span>Tóm tắt nội dung phân tích:</span>
            </h4>
            <p className="text-xs text-[#F7F5FF] leading-relaxed">
              {analysisResult.summary}
            </p>
          </div>

          {/* Topics and Stress Signals */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-4 rounded-xl bg-[#090813] border border-[#302848]">
              <span className="text-xs font-semibold text-[#A6A0BF] flex items-center gap-1.5 mb-2">
                <Tag className="w-3.5 h-3.5 text-[#6457E8]" />
                Chủ đề liên quan:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {analysisResult.topics.map((t, idx) => (
                  <span key={idx} className="text-xs px-2.5 py-1 rounded-lg bg-[#211B38] text-[#F7F5FF] border border-[#302848]">
                    #{t}
                  </span>
                ))}
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#090813] border border-[#302848]">
              <span className="text-xs font-semibold text-[#A6A0BF] flex items-center gap-1.5 mb-2">
                <AlertCircle className="w-3.5 h-3.5 text-[#FF4D8D]" />
                Tín hiệu căng thẳng nhận diện:
              </span>
              <div className="flex flex-wrap gap-1.5">
                {analysisResult.stress_signals.length > 0 ? (
                  analysisResult.stress_signals.map((s, idx) => (
                    <span key={idx} className="text-xs px-2.5 py-1 rounded-lg bg-[#FF4D8D]/15 text-[#FF4D8D] border border-[#FF4D8D]/30">
                      ⚠️ {s}
                    </span>
                  ))
                ) : (
                  <span className="text-xs text-[#10B981] flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Không có tín hiệu căng thẳng nguy hiểm.
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Supportive response */}
          <div className="p-4 rounded-xl bg-[#211B38] border border-[#6457E8]/40 space-y-2">
            <h4 className="text-xs font-bold text-[#F7F5FF] flex items-center gap-2">
              <ThumbsUp className="w-4 h-4 text-[#FFCB24]" />
              Phản hồi gợi ý thấu cảm từ AI:
            </h4>
            <p className="text-xs text-[#A6A0BF] leading-relaxed">
              {analysisResult.supportive_response}
            </p>
          </div>

          {/* Actions & History link */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
            <Link
              href="/history"
              className="text-xs text-[#6457E8] hover:text-[#49C8DC] flex items-center gap-1.5 transition-colors"
            >
              <History className="w-3.5 h-3.5" />
              <span>Xem lịch sử phân tích</span>
            </Link>

            <button
              type="button"
              onClick={() => {
                setInputText("");
                setAnalysisResult(null);
              }}
              className="px-4 py-2 rounded-xl text-xs font-medium border border-[#302848] text-[#F7F5FF] hover:bg-[#211B38] flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Phân tích đoạn văn khác</span>
            </button>
          </div>

          {/* Mandatory Safety Disclaimer */}
          <div className="p-3 rounded-xl bg-[#090813] border border-[#302848] text-[10px] text-[#716A8E] flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-[#FFCB24] flex-shrink-0" />
            <span>{analysisResult.disclaimer}</span>
          </div>
        </div>
      )}
      <CrisisAlertModal isOpen={crisisOpen} onClose={() => setCrisisOpen(false)} message={crisisMessage} />
    </div>
  );
}

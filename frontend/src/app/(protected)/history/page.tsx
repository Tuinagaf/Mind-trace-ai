"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import {
  History,
  ClipboardCheck,
  Sparkles,
  Calendar,
  Filter,
  ArrowRight,
  Server,
  Lock,
  Smile,
  ShieldAlert,
  ChevronRight
} from "lucide-react";
import { formatDateVi } from "@/lib/utils";
import { useAuth } from "@/features/auth/AuthContext";
import { apiClient, ApiError } from "@/lib/apiClient";
import { CrisisAlertModal } from "@/components/common/CrisisAlertModal";

interface HistoryEntry {
  id: string;
  type: "screening" | "ai" | "checkin";
  title: string;
  score: string;
  result: string;
  color: string;
  date: string;
  desc: string;
  isMock: boolean;
  questionnaireCode?: string;
  isCrisis?: boolean;
}

export default function HistoryPage() {
  const { user, isAuthenticated, login } = useAuth();
  const [filter, setFilter] = useState<"all" | "screening" | "ai">("all");
  const [historyList, setHistoryList] = useState<HistoryEntry[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isUsingApi, setIsUsingApi] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [crisisOpen, setCrisisOpen] = useState(false);
  const [crisisMessage, setCrisisMessage] = useState<string | null>(null);

  // Default baseline historical records (demonstration)
  const defaultHistory: HistoryEntry[] = [
    {
      id: "h_01",
      type: "screening",
      questionnaireCode: "PHQ-9",
      title: "Sàng lọc Trầm cảm PHQ-9",
      score: "6 / 27",
      result: "Mức độ nhẹ (Mild)",
      color: "text-[#FFCB24]",
      date: "2026-11-10T14:30:00Z",
      desc: "Triệu chứng mệt mỏi nhẹ, chưa cần can thiệp y tế chuyên sâu. Khuyến nghị duy trì vận động và giấc ngủ.",
      isMock: true,
    },
    {
      id: "h_02",
      type: "ai",
      title: "Phân tích cảm xúc văn bản tự do",
      score: "Sadness 82%, Anxiety 71%",
      result: "Sắc thái: Tiêu cực / Trầm lắng",
      color: "text-[#FF4D8D]",
      date: "2026-11-09T20:15:00Z",
      desc: "Nội dung ghi nhận áp lực công việc và sự kiệt sức tạm thời kèm xu hướng thu mình xã hội.",
      isMock: true,
    },
    {
      id: "h_03",
      type: "screening",
      questionnaireCode: "GAD-7",
      title: "Sàng lọc Lo âu GAD-7",
      score: "4 / 21",
      result: "Tối thiểu (Minimal Anxiety)",
      color: "text-[#10B981]",
      date: "2026-11-04T09:00:00Z",
      desc: "Trạng thái thư thái ổn định. Cảm giác bồn chồn chỉ xuất hiện thoáng qua trong công việc.",
      isMock: true,
    },
  ];

  useEffect(() => {
    let isMounted = true;
    async function fetchResults() {
      if (!isAuthenticated) {
        setHistoryList(defaultHistory);
        return;
      }

      setIsLoading(true);
      setErrorMsg(null);
      try {
        const data = await apiClient.get<any[]>("/questionnaires/user/results");
        if (Array.isArray(data) && data.length > 0 && isMounted) {
          const apiItems: HistoryEntry[] = data.map((d: any) => ({
            id: d.id,
            type: "screening",
            questionnaireCode: d.questionnaire_code,
            title: `Sàng lọc ${d.questionnaire_code}`,
            score: `${d.score} / ${d.max_score}`,
            result: d.severity_label_vi || d.severity_level,
            color: d.score >= 15 ? "text-[#FF4D8D]" : d.score >= 10 ? "text-[#FFCB24]" : "text-[#10B981]",
            date: d.created_at,
            desc: d.interpretation_vi || "Đã hoàn thành bài đánh giá lâm sàng.",
            isMock: false,
            isCrisis: d.is_crisis_signal,
          }));
          setHistoryList([...apiItems, ...defaultHistory]);
          setIsUsingApi(true);
          setIsLoading(false);
          return;
        }
      } catch (err) {
        if (err instanceof ApiError && isMounted) {
          if (err.is_crisis_signal) {
            setCrisisMessage(err.message);
            setCrisisOpen(true);
          } else {
            setErrorMsg(err.message);
          }
        }
        // Fallback to default demonstration history
      }

      if (isMounted) {
        setHistoryList(defaultHistory);
        setIsUsingApi(false);
        setIsLoading(false);
      }
    }

    fetchResults();
    return () => {
      isMounted = false;
    };
  }, [isAuthenticated]);

  const filtered = historyList.filter((item) => {
    if (filter === "all") return true;
    return item.type === filter;
  });

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-4 border-b border-[#302848] gap-4">
        <div>
          <div className="flex items-center gap-2 text-[#6457E8] text-xs font-semibold mb-1">
            <History className="w-4 h-4" />
            <span>NHẬT KÝ ĐÁNH GIÁ & TIẾN TRÌNH TÂM TRÍ</span>
          </div>
          <h1 className="text-2xl font-extrabold text-[#F7F5FF]">Lịch sử Sàng lọc & Phân tích</h1>
          <p className="text-xs text-[#A6A0BF] mt-1">
            Theo dõi sự chuyển biến cảm xúc, kết quả trắc nghiệm lâm sàng và lịch sử phân tích AI qua các mốc thời gian.
          </p>
        </div>

        {/* Filter chips */}
        <div className="flex items-center gap-1.5 bg-[#171329] p-1 rounded-xl border border-[#302848] self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setFilter("all")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              filter === "all" ? "bg-[#211B38] text-[#F7F5FF] border border-[#6457E8]/40" : "text-[#716A8E]"
            }`}
          >
            Tất cả
          </button>
          <button
            type="button"
            onClick={() => setFilter("screening")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              filter === "screening" ? "bg-[#211B38] text-[#F7F5FF] border border-[#6457E8]/40" : "text-[#716A8E]"
            }`}
          >
            Sàng lọc
          </button>
          <button
            type="button"
            onClick={() => setFilter("ai")}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
              filter === "ai" ? "bg-[#211B38] text-[#F7F5FF] border border-[#6457E8]/40" : "text-[#716A8E]"
            }`}
          >
            Phân tích AI
          </button>
        </div>
      </div>

      {/* Private Data Banner if not logged in */}
      {!isAuthenticated && (
        <div className="p-4 rounded-xl bg-[#211B38]/90 border border-[#6457E8]/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Lock className="w-5 h-5 text-[#FFCB24] flex-shrink-0" />
            <div className="text-xs text-[#A6A0BF]">
              <span className="font-bold text-[#F7F5FF]">Dữ liệu cá nhân được mã hóa: </span>
              Đăng nhập để xem toàn bộ lịch sử được đồng bộ an toàn từ máy chủ.
            </div>
          </div>
          <button
            type="button"
            onClick={() => login("demo@mindtrace.ai")}
            className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-[#6457E8] text-white hover:bg-[#5244d4] transition-colors whitespace-nowrap"
          >
            Đăng nhập tài khoản Demo
          </button>
        </div>
      )}

      {/* Status indicator bar */}
      <div className="flex items-center justify-between text-xs text-[#716A8E] px-1">
        <span>Hiển thị {filtered.length} kết quả đánh giá</span>
        <div className="flex items-center gap-2">
          <span
            className={`text-[10px] px-2 py-0.5 rounded border flex items-center gap-1 ${
              isUsingApi
                ? "bg-[#10B981]/15 text-[#10B981] border-[#10B981]/30"
                : "bg-[#FFCB24]/10 text-[#FFCB24] border-[#FFCB24]/30"
            }`}
          >
            <Server className="w-3 h-3" />
            <span>{isUsingApi ? "Đã đồng bộ máy chủ" : "Dữ liệu minh họa"}</span>
          </span>
        </div>
      </div>

      {/* History Items List */}
      {filtered.length === 0 ? (
        <div className="astra-card p-12 text-center space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-[#6457E8]/15 border border-[#6457E8]/30 flex items-center justify-center mx-auto text-[#6457E8]">
            <History className="w-8 h-8" />
          </div>
          <div className="space-y-1">
            <h3 className="text-base font-bold text-[#F7F5FF]">Không có dữ liệu trong mục này</h3>
            <p className="text-xs text-[#A6A0BF]">
              Bạn chưa có bản ghi nào phù hợp với bộ lọc hiện tại.
            </p>
          </div>
          <div className="flex justify-center gap-3 pt-2">
            <Link
              href="/screening"
              className="gradient-btn-primary px-4 py-2 rounded-xl text-xs font-semibold"
            >
              Làm bài test sàng lọc
            </Link>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="astra-card p-5 space-y-3 hover:border-[#6457E8]/50 transition-colors"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  {item.type === "screening" ? (
                    <span className="p-2 rounded-xl bg-[#49C8DC]/20 text-[#49C8DC]">
                      <ClipboardCheck className="w-4 h-4" />
                    </span>
                  ) : (
                    <span className="p-2 rounded-xl bg-[#6457E8]/20 text-[#FFCB24]">
                      <Sparkles className="w-4 h-4" />
                    </span>
                  )}
                  <div>
                    <div className="flex items-center gap-2">
                      <h3 className="text-sm font-bold text-[#F7F5FF]">{item.title}</h3>
                      {item.isMock ? (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#FFCB24]/10 text-[#FFCB24] border border-[#FFCB24]/30">
                          Dữ liệu minh họa
                        </span>
                      ) : (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#10B981]/15 text-[#10B981] border border-[#10B981]/30">
                          Dữ liệu thực
                        </span>
                      )}
                      {item.isCrisis && (
                        <span className="text-[9px] px-1.5 py-0.5 rounded bg-[#FF4D8D]/20 text-[#FF4D8D] border border-[#FF4D8D]/40 font-bold flex items-center gap-1">
                          <ShieldAlert className="w-3 h-3" /> Cần hỗ trợ
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] text-[#716A8E] flex items-center gap-1 mt-0.5">
                      <Calendar className="w-3 h-3" />
                      {formatDateVi(item.date)}
                    </span>
                  </div>
                </div>

                <div className="text-left sm:text-right pl-10 sm:pl-0">
                  <span className={`text-xs font-bold ${item.color}`}>{item.score}</span>
                  <p className="text-[11px] font-medium text-[#A6A0BF]">{item.result}</p>
                </div>
              </div>

              <div className="p-3 rounded-xl bg-[#090813] border border-[#302848] text-xs text-[#A6A0BF] leading-relaxed">
                {item.desc}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Quick Navigation Footer */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-5 rounded-2xl bg-gradient-to-r from-[#171329] via-[#211B38] to-[#120E22] border border-[#302848]">
        <div className="space-y-1 text-center sm:text-left">
          <h4 className="text-sm font-bold text-[#F7F5FF]">Sẵn sàng cho bài đánh giá tiếp theo?</h4>
          <p className="text-xs text-[#A6A0BF]">
            Thường xuyên ghi nhận cảm xúc giúp bạn chủ động phát hiện sớm nguy cơ kiệt sức.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Link
            href="/screening"
            className="gradient-btn-primary px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 shadow-md"
          >
            <span>Làm bài test</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
          <Link
            href="/ai-analysis"
            className="px-4 py-2 rounded-xl text-xs font-medium bg-[#090813] text-[#F7F5FF] border border-[#302848] hover:border-[#6457E8] transition-colors"
          >
            Phân tích ngay
          </Link>
        </div>
      </div>
      {errorMsg && <p className="text-xs text-red-400">{errorMsg}</p>}
      <CrisisAlertModal isOpen={crisisOpen} onClose={() => setCrisisOpen(false)} message={crisisMessage} />
    </div>
  );
}

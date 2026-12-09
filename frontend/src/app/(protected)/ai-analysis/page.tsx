"use client";

import React, { useCallback, useEffect, useState } from "react";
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
  Server,
  BotMessageSquare,
  BookOpen,
  HeartHandshake,
  Clock,
} from "lucide-react";
import { AIEmotionAnalysis } from "@/types";
import { apiClient, ApiError } from "@/lib/apiClient";
import { formatDateVi } from "@/lib/utils";
import { CrisisAlertModal } from "@/components/common/CrisisAlertModal";

interface PersistedAIAnalysis extends AIEmotionAnalysis {
  id: string;
  created_at?: string | null;
}

function sentimentMeta(sentiment: string): { label: string; badgeClass: string } {
  switch (sentiment) {
    case "positive":
      return {
        label: "Tích cực / Hân hoan",
        badgeClass: "bg-primary/10 text-primary border-primary/30",
      };
    case "neutral":
      return {
        label: "Bình ổn / Trung tính",
        badgeClass: "bg-surface-muted text-ink border-border",
      };
    case "mixed":
      return {
        label: "Cảm xúc đan xen",
        badgeClass: "bg-surface-muted text-accent border-accent/60",
      };
    default:
      return {
        label: "Trầm lắng / Căng thẳng",
        badgeClass: "bg-surface-muted text-accent border-accent",
      };
  }
}

export default function AIAnalysisPage() {
  const [inputText, setInputText] = useState(
    "Dạo gần đây tôi cảm thấy rất mệt mỏi, áp lực công việc nhiều và không còn muốn gặp gỡ bạn bè."
  );
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [analysisResult, setAnalysisResult] = useState<AIEmotionAnalysis | null>(null);
  const [recentHistory, setRecentHistory] = useState<PersistedAIAnalysis[]>([]);
  const [isUsingApi, setIsUsingApi] = useState(false);
  const [crisisOpen, setCrisisOpen] = useState(false);
  const [crisisMessage, setCrisisMessage] = useState<string | null>(null);

  const sampleTexts = [
    "Dạo gần đây tôi cảm thấy rất mệt mỏi, áp lực công việc nhiều và không còn muốn gặp gỡ bạn bè.",
    "Hôm nay mình hoàn thành tốt bài thuyết trình và nhận được lời khen từ đồng nghiệp. Thấy nhẹ nhõm và tự tin hơn rất nhiều!",
    "Tôi hay bị hồi hộp, tim đập nhanh mỗi khi mở hòm thư email vào buổi sáng, sợ có việc gì phát sinh ngoài ý muốn.",
  ];

  const loadRecentHistory = useCallback(async () => {
    try {
      const rows = await apiClient.get<PersistedAIAnalysis[]>("/ai/user/results?limit=6");
      if (Array.isArray(rows)) {
        setRecentHistory(rows);
        setIsUsingApi(true);
      }
    } catch {
      // Ignore unauthenticated or transient history fetch error
    }
  }, []);

  useEffect(() => {
    void loadRecentHistory();
  }, [loadRecentHistory]);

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
      void loadRecentHistory();
      return;
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.is_crisis_signal) {
          setCrisisMessage(err.message);
          setCrisisOpen(true);
          setIsLoading(false);
          return;
        }
        setErrorMsg(err.message);
      } else {
        setErrorMsg("Không thể kết nối máy chủ phân tích AI lúc này. Vui lòng thử lại sau.");
      }
    } finally {
      setIsLoading(false);
    }
  };

  const activeMeta = analysisResult ? sentimentMeta(analysisResult.sentiment) : null;
  const primaryTopic = analysisResult?.topics?.[0] || "Căng thẳng";

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-12">
      {/* Header */}
      <div className="border-b border-border pb-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-primary text-xs font-semibold">
            <Sparkles className="w-4 h-4 text-accent" />
            <span>PHÂN TÍCH CẢM XÚC & SẮC THÁI NGÔN NGỮ AI</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-ink tracking-tight">
            Phân tích Cảm xúc Văn bản
          </h1>
          <p className="text-sm text-ink-muted leading-relaxed">
            Nhập văn bản chia sẻ tự do tiếng Việt để nhận diện phổ cảm xúc, chủ đề tiềm ẩn, tín hiệu áp lực và gợi ý tự chăm sóc.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start md:self-center">
          <span
            className={`text-xs font-semibold px-3 py-1.5 rounded-full border flex items-center gap-1.5 whitespace-nowrap ${
              analysisResult && !analysisResult.is_mock
                ? "bg-primary/10 text-primary border-primary/30"
                : isUsingApi
                  ? "bg-surface-muted/40 text-primary border-border"
                  : "bg-surface-muted/20 text-accent border-accent/60"
            }`}
          >
            <Server className="w-3.5 h-3.5" />
            <span>
              {analysisResult
                ? analysisResult.is_mock
                  ? "Chế độ phân tích cục bộ"
                  : "Gemini AI Đang Hoạt Động"
                : isUsingApi
                  ? "API Backend Sẵn Sàng"
                  : "Chờ kết nối phân tích"}
            </span>
          </span>
        </div>
      </div>

      {/* Input Form */}
      <div className="astra-card p-6 md:p-7 space-y-5">
        <div className="space-y-2">
          <label className="text-sm text-ink font-semibold block">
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
            className="w-full bg-canvas border border-[var(--border-strong)] rounded-xl p-4 text-sm leading-relaxed text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none resize-none"
          />
        </div>

        {/* Error reporting alert */}
        {errorMsg && (
          <div className="p-4 rounded-xl bg-surface-muted border border-accent flex items-center gap-2.5 text-sm text-accent animate-in fade-in duration-200">
            <AlertTriangle className="w-4 h-4 flex-shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Sample text chips */}
        <div className="space-y-2">
          <span className="text-xs font-medium text-ink-muted block">
            Hoặc chọn nhanh câu mẫu để thử nghiệm:
          </span>
          <div className="flex flex-wrap gap-2">
            {sampleTexts.map((sample, idx) => (
              <button
                key={idx}
                type="button"
                onClick={() => {
                  setInputText(sample);
                  setErrorMsg(null);
                }}
                className="text-xs px-3 py-1.5 rounded-xl bg-surface-muted text-ink-muted border border-border hover:border-primary hover:text-ink transition-colors truncate max-w-md text-left"
              >
                &ldquo;{sample}&rdquo;
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border">
          <span className="text-xs text-ink-muted">Độ dài: {inputText.length} ký tự</span>
          <button
            type="button"
            onClick={handleAnalyze}
            disabled={isLoading || !inputText.trim()}
            className="min-h-[44px] px-6 py-2.5 rounded-xl gradient-btn-primary text-sm font-semibold flex items-center gap-2 disabled:opacity-40 transition-opacity"
          >
            {isLoading ? (
              <>
                <RefreshCw className="w-4 h-4 animate-spin motion-reduce:animate-none" />
                <span>Đang phân tích cảm xúc...</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4" />
                <span>Phân tích ngay</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Result Section */}
      {analysisResult && activeMeta && (
        <div className="astra-card p-6 md:p-8 space-y-6 animate-in fade-in duration-300">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="text-sm font-medium text-ink-muted">Sắc thái chủ đạo:</span>
              <span
                className={`px-3.5 py-1 rounded-full text-xs font-bold border ${activeMeta.badgeClass}`}
              >
                {activeMeta.label}
              </span>
            </div>
            {analysisResult.is_mock ? (
              <span className="text-xs px-3 py-1 rounded-full bg-surface-muted text-accent border border-accent/60 font-medium">
                Phân tích cục bộ (Dự phòng)
              </span>
            ) : (
              <span className="text-xs px-3 py-1 rounded-full bg-primary/10 text-primary border border-primary/30 font-semibold inline-flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Phân tích bởi Gemini AI</span>
              </span>
            )}
          </div>

          {/* Emotions Spectrum */}
          <div className="space-y-3.5">
            <h4 className="text-sm font-bold text-ink flex items-center gap-2">
              <Activity className="w-4 h-4 text-primary" />
              <span>Phổ cảm xúc phát hiện &amp; Độ tin cậy (Confidence):</span>
            </h4>
            <div className="space-y-3">
              {analysisResult.emotions.map((emo, idx) => (
                <div key={idx} className="space-y-1.5">
                  <div className="flex justify-between text-sm">
                    <span className="text-ink font-medium">{emo.name}</span>
                    <span className="text-primary font-bold">
                      {Math.round(emo.confidence * 100)}%
                    </span>
                  </div>
                  <div className="w-full bg-canvas h-2.5 rounded-full overflow-hidden border border-border">
                    <div
                      className="bg-primary h-full rounded-full transition-all duration-500 motion-reduce:transition-none"
                      style={{ width: `${Math.round(emo.confidence * 100)}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Summary Box */}
          <div className="p-5 rounded-2xl bg-canvas border border-border space-y-2">
            <h4 className="text-xs font-bold text-primary flex items-center gap-2 uppercase tracking-wider">
              <FileText className="w-4 h-4 text-primary" />
              <span>Tóm tắt nội dung phân tích:</span>
            </h4>
            <p className="text-sm text-ink leading-relaxed">{analysisResult.summary}</p>
          </div>

          {/* Topics and Stress Signals */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="p-5 rounded-2xl bg-canvas border border-border space-y-3">
              <span className="text-xs font-bold text-ink-muted flex items-center gap-1.5 uppercase tracking-wider">
                <Tag className="w-3.5 h-3.5 text-primary" />
                Chủ đề liên quan:
              </span>
              <div className="flex flex-wrap gap-2">
                {analysisResult.topics.map((t, idx) => (
                  <span
                    key={idx}
                    className="text-xs font-medium px-3 py-1 rounded-lg bg-surface-muted text-ink border border-border"
                  >
                    #{t}
                  </span>
                ))}
              </div>
            </div>

            <div className="p-5 rounded-2xl bg-canvas border border-border space-y-3">
              <span className="text-xs font-bold text-ink-muted flex items-center gap-1.5 uppercase tracking-wider">
                <AlertCircle className="w-3.5 h-3.5 text-accent" />
                Tín hiệu căng thẳng nhận diện:
              </span>
              <div className="flex flex-wrap gap-2">
                {analysisResult.stress_signals.length > 0 ? (
                  analysisResult.stress_signals.map((s, idx) => (
                    <span
                      key={idx}
                      className="text-xs font-medium px-3 py-1 rounded-lg bg-surface-muted text-accent border border-accent"
                    >
                      ⚠️ {s}
                    </span>
                  ))
                ) : (
                  <span className="text-sm text-primary flex items-center gap-1.5 font-medium">
                    <CheckCircle2 className="w-4 h-4" /> Không có tín hiệu căng thẳng nguy hiểm.
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Supportive response */}
          <div className="p-5 rounded-2xl bg-surface-muted border border-primary/35 space-y-2">
            <h4 className="text-sm font-bold text-ink flex items-center gap-2">
              <ThumbsUp className="w-4 h-4 text-accent" />
              <span>Phản hồi gợi ý thấu cảm từ AI:</span>
            </h4>
            <p className="text-sm text-ink-muted leading-relaxed">
              {analysisResult.supportive_response}
            </p>
          </div>

          {/* Next-step seamless actions */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border">
            <div className="flex flex-wrap items-center gap-2.5">
              <Link
                href="/companion"
                className="min-h-[44px] px-4 py-2 rounded-xl bg-surface-muted border border-border hover:border-primary text-xs font-semibold text-ink inline-flex items-center gap-1.5 transition-colors"
              >
                <BotMessageSquare className="w-4 h-4 text-primary" />
                <span>Tâm sự tiếp với AI</span>
              </Link>
              <Link
                href="/journal"
                className="min-h-[44px] px-4 py-2 rounded-xl bg-surface-muted border border-border hover:border-primary text-xs font-semibold text-ink inline-flex items-center gap-1.5 transition-colors"
              >
                <BookOpen className="w-4 h-4 text-primary" />
                <span>Ghi nhật ký cảm xúc</span>
              </Link>
              {analysisResult.stress_signals.length > 0 && (
                <Link
                  href={`/experts?topic=${encodeURIComponent(primaryTopic)}`}
                  className="min-h-[44px] px-4 py-2 rounded-xl gradient-btn-primary text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <HeartHandshake className="w-4 h-4" />
                  <span>Kết nối chuyên gia</span>
                </Link>
              )}
            </div>

            <div className="flex items-center gap-3">
              <Link
                href="/history"
                className="min-h-[44px] text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1.5"
              >
                <History className="w-4 h-4" />
                <span>Xem toàn bộ lịch sử</span>
              </Link>
              <button
                type="button"
                onClick={() => {
                  setInputText("");
                  setAnalysisResult(null);
                }}
                className="min-h-[44px] px-4 py-2 rounded-xl text-xs font-semibold border border-[var(--border-strong)] text-ink hover:bg-surface-muted inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Phân tích đoạn khác</span>
              </button>
            </div>
          </div>

          {/* Mandatory Safety Disclaimer */}
          <div className="p-3.5 rounded-xl bg-canvas border border-border text-xs text-ink-muted flex items-center gap-2.5">
            <AlertCircle className="w-4 h-4 text-accent flex-shrink-0" />
            <span>{analysisResult.disclaimer}</span>
          </div>
        </div>
      )}

      {/* Recent Persisted History Section */}
      {recentHistory.length > 0 && (
        <section className="astra-card p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-base font-bold text-ink flex items-center gap-2">
              <History className="w-4 h-4 text-primary" />
              <span>Các lần phân tích gần đây ({recentHistory.length})</span>
            </h2>
            <Link
              href="/history"
              className="text-xs font-semibold text-primary hover:underline"
            >
              Xem trong Lịch sử →
            </Link>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {recentHistory.map((item) => {
              const meta = sentimentMeta(item.sentiment);
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setAnalysisResult(item)}
                  className="text-left p-4 rounded-2xl bg-canvas border border-border hover:border-primary/50 transition-colors space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${meta.badgeClass}`}>
                      {meta.label}
                    </span>
                    {item.created_at && (
                      <span className="text-[11px] text-ink-muted inline-flex items-center gap-1">
                        <Clock className="w-3 h-3" />
                        {formatDateVi(item.created_at)}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-ink leading-relaxed line-clamp-2">{item.summary}</p>
                  {item.topics.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {item.topics.slice(0, 3).map((t) => (
                        <span
                          key={t}
                          className="text-[11px] px-2 py-0.5 rounded-md bg-surface-muted text-ink-muted border border-border"
                        >
                          #{t}
                        </span>
                      ))}
                    </div>
                  )}
                </button>
              );
            })}
          </div>
        </section>
      )}

      <CrisisAlertModal isOpen={crisisOpen} onClose={() => setCrisisOpen(false)} message={crisisMessage} />
    </div>
  );
}

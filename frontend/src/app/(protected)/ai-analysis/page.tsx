"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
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
  MessageCircleHeart,
  ShieldCheck,
  Lock,
  RotateCcw,
  Gauge,
  ArrowRight,
  Calendar,
  SlidersHorizontal,
  Video,
} from "lucide-react";
import { AIEmotionAnalysis } from "@/types";
import { apiClient, ApiError } from "@/lib/apiClient";
import { scheduleWellnessFromAnalysis } from "@/lib/wellnessApi";
import { formatDateVi, cn } from "@/lib/utils";
import { CrisisAlertModal } from "@/components/common/CrisisAlertModal";
import {
  DeepQuestionItem,
  DeepQuestionResult,
  answerDeepQuestion,
  getDeepQuestionsResult,
  getMyConsents,
  listDeepQuestionsHistory,
  startDeepQuestions,
  updateMyConsent,
} from "@/components/companion/companionApi";

interface PersistedAIAnalysis extends AIEmotionAnalysis {
  id: string;
  source_type?: string;
  created_at?: string | null;
}

interface DialogueEntry {
  id: string;
  sender: "user" | "ai";
  empathy?: string;
  dimensionLabel?: string;
  text: string;
  chosenLabel?: string;
  customNote?: string;
}

const STARTER_PROMPTS = [
  "Dạo gần đây mình thấy rất mệt mỏi, áp lực công việc nhiều và tối về đầu óc cứ quay cuồng khó ngủ.",
  "Mình đang có cảm giác hơi trống rỗng và ngại gặp gỡ bạn bè dù công việc nhìn chung vẫn ổn.",
  "Hôm nay mình hoàn thành tốt một việc quan trọng nhưng vẫn hay bị hồi hộp, lo lắng cho những ngày sắp tới.",
];

function sentimentMeta(sentiment?: string | null): { label: string; badgeClass: string } {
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

function levelBadge(level?: string | null): { label: string; cls: string; barCls: string } {
  if (level === "unmeasured") {
    return {
      label: "Chưa đo",
      cls: "bg-surface-muted text-ink-muted border-border",
      barCls: "bg-border",
    };
  }
  if (level === "elevated") {
    return {
      label: "Mức cao • Cần chú ý",
      cls: "bg-surface-muted text-accent border-accent",
      barCls: "bg-accent",
    };
  }
  if (level === "moderate") {
    return {
      label: "Mức trung bình",
      cls: "bg-surface-muted text-ink border-border",
      barCls: "bg-primary/70",
    };
  }
  return {
    label: "Ổn định",
    cls: "bg-primary/10 text-primary border-primary/30",
    barCls: "bg-primary",
  };
}

export default function AIAnalysisPage() {
  const [mode, setMode] = useState<"deep" | "quick">("deep");

  // Shared consent & history state
  const [checkingConsent, setCheckingConsent] = useState(true);
  const [hasDeepConsent, setHasDeepConsent] = useState(false);
  const [enablingConsent, setEnablingConsent] = useState(false);
  const [deepHistory, setDeepHistory] = useState<DeepQuestionResult[]>([]);
  const [quickHistory, setQuickHistory] = useState<PersistedAIAnalysis[]>([]);
  const [isUsingApi, setIsUsingApi] = useState(false);

  // Conversational Deep-Reflection state
  const [openingStatement, setOpeningStatement] = useState("");
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [round, setRound] = useState(1);
  const [maxRounds, setMaxRounds] = useState(8);
  const [canFinishEarly, setCanFinishEarly] = useState(false);
  const [activeQuestion, setActiveQuestion] = useState<DeepQuestionItem | null>(null);
  const [dialogue, setDialogue] = useState<DialogueEntry[]>([]);
  const [customReply, setCustomReply] = useState("");
  const [deepBusy, setDeepBusy] = useState(false);
  const [deepError, setDeepError] = useState<string | null>(null);
  const [deepResult, setDeepResult] = useState<DeepQuestionResult | null>(null);
  const [schedulingPlan, setSchedulingPlan] = useState(false);
  const [scheduleSuccessMsg, setScheduleSuccessMsg] = useState<string | null>(null);
  const [scheduleErrorMsg, setScheduleErrorMsg] = useState<string | null>(null);

  // Quick single-text analysis state
  const [inputText, setInputText] = useState(STARTER_PROMPTS[0]);
  const [quickLoading, setQuickLoading] = useState(false);
  const [quickError, setQuickError] = useState<string | null>(null);
  const [quickResult, setQuickResult] = useState<AIEmotionAnalysis | null>(null);

  // Crisis modal
  const [crisisOpen, setCrisisOpen] = useState(false);
  const [crisisMessage, setCrisisMessage] = useState<string | null>(null);

  const threadEndRef = useRef<HTMLDivElement>(null);

  const loadAllHistory = useCallback(async () => {
    const [deepRes, quickRes] = await Promise.allSettled([
      listDeepQuestionsHistory(10),
      apiClient.get<PersistedAIAnalysis[]>("/ai/user/results?limit=8"),
    ]);
    if (deepRes.status === "fulfilled" && Array.isArray(deepRes.value)) {
      setDeepHistory(deepRes.value);
      setIsUsingApi(true);
    }
    if (quickRes.status === "fulfilled" && Array.isArray(quickRes.value)) {
      setQuickHistory(quickRes.value);
      setIsUsingApi(true);
    }
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      try {
        const consentRes = await getMyConsents();
        const item = (consentRes?.items || []).find((it) => it.key === "ai_deep_questions");
        if (active) {
          setHasDeepConsent(Boolean(item?.granted));
          setIsUsingApi(true);
        }
      } catch {
        if (active) setHasDeepConsent(false);
      } finally {
        if (active) setCheckingConsent(false);
      }
      if (active) {
        void loadAllHistory();
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [loadAllHistory]);

  useEffect(() => {
    threadEndRef.current?.scrollIntoView?.({ behavior: "smooth" });
  }, [dialogue.length, deepBusy]);

  const handleEnableDeepConsent = async () => {
    setEnablingConsent(true);
    setDeepError(null);
    try {
      await updateMyConsent("ai_deep_questions", true);
      setHasDeepConsent(true);
    } catch (err) {
      setDeepError(
        err instanceof ApiError ? err.message : "Không thể bật quyền hỏi sâu lúc này."
      );
    } finally {
      setEnablingConsent(false);
    }
  };

  const handleScheduleToWellnessPlan = async () => {
    const sched = deepResult?.recommended_schedule;
    if (!sched) return;
    setSchedulingPlan(true);
    setScheduleErrorMsg(null);
    setScheduleSuccessMsg(null);
    try {
      const pace: "ultra_gentle" | "gentle" | "moderate" =
        sched.preferred_pace === "ultra_gentle" ||
        sched.preferred_pace === "gentle" ||
        sched.preferred_pace === "moderate"
          ? sched.preferred_pace
          : "gentle";
      const res = await scheduleWellnessFromAnalysis({
        focus_areas: sched.focus_areas || ["calm_mind", "daily_rhythm"],
        activity_ids: sched.activity_ids || [],
        preferred_pace: pace,
        daily_time_minutes: sched.daily_time_minutes || 15,
        analysis_summary: deepResult?.summary || undefined,
      });
      setScheduleSuccessMsg(
        res.message_vi || "Đã lên lịch bài tập vào Lộ trình chăm sóc hôm nay của bạn!"
      );
    } catch (err) {
      setScheduleErrorMsg(
        err instanceof ApiError
          ? err.message
          : "Không thể lên lịch vào Lộ trình chăm sóc lúc này."
      );
    } finally {
      setSchedulingPlan(false);
    }
  };

  const handleStartDeepSession = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const cleaned = openingStatement.trim();
    if (cleaned.length < 5) {
      setDeepError("Hãy chia sẻ ít nhất một câu ngắn để AI hiểu điều bạn đang trải qua nhé.");
      return;
    }
    setDeepBusy(true);
    setDeepError(null);
    setDeepResult(null);
    setDialogue([
      {
        id: `user-open-${Date.now()}`,
        sender: "user",
        text: cleaned,
      },
    ]);

    try {
      const res = await startDeepQuestions(cleaned);
      setSessionId(res.session_id);
      setRound(res.round || 1);
      setMaxRounds(res.max_rounds || 8);
      setCanFinishEarly(Boolean(res.can_finish_early));
      setActiveQuestion(res.question);
      setDialogue((prev) => [
        ...prev,
        {
          id: `ai-q1-${Date.now()}`,
          sender: "ai",
          empathy: res.question.empathy_vi,
          dimensionLabel: res.question.dimension_label_vi,
          text: res.question.question_vi,
        },
      ]);
      setOpeningStatement("");
      setCustomReply("");
    } catch (err) {
      setDialogue([]);
      if (err instanceof ApiError) {
        if (err.status === 403) {
          setHasDeepConsent(false);
        }
        if (err.is_crisis_signal) {
          setCrisisMessage(err.message);
          setCrisisOpen(true);
        } else {
          setDeepError(err.message);
        }
      } else {
        setDeepError("Không thể khởi tạo phiên tâm sự sâu lúc này. Vui lòng thử lại.");
      }
    } finally {
      setDeepBusy(false);
    }
  };

  const submitDeepTurn = async (params: {
    optionCode?: string;
    optionLabel?: string;
    customText?: string;
    finishEarly?: boolean;
  }) => {
    if (!sessionId || deepBusy) return;
    const trimmedCustom = (params.customText || "").trim();
    if (!params.optionCode && !trimmedCustom && !params.finishEarly) return;

    setDeepBusy(true);
    setDeepError(null);

    if (params.optionLabel || trimmedCustom) {
      setDialogue((prev) => [
        ...prev,
        {
          id: `user-turn-${Date.now()}`,
          sender: "user",
          chosenLabel: params.optionLabel,
          customNote: trimmedCustom || undefined,
          text: trimmedCustom || params.optionLabel || "",
        },
      ]);
    }
    setCustomReply("");

    try {
      const res = await answerDeepQuestion(sessionId, {
        option_code: params.optionCode,
        custom_text: trimmedCustom || undefined,
        finish_early: Boolean(params.finishEarly),
      });
      setRound(res.round || round);
      setCanFinishEarly(Boolean(res.can_finish_early));

      if (res.completed) {
        setActiveQuestion(null);
        let finalRes = res.result ?? null;
        if (!finalRes) {
          try {
            finalRes = await getDeepQuestionsResult(sessionId);
          } catch {
            // fallback already handled
          }
        }
        if (finalRes) {
          setDeepResult(finalRes);
        }
        void loadAllHistory();
      } else if (res.question) {
        setActiveQuestion(res.question);
        setDialogue((prev) => [
          ...prev,
          {
            id: `ai-q-${res.round}-${Date.now()}`,
            sender: "ai",
            empathy: res.question?.empathy_vi,
            dimensionLabel: res.question?.dimension_label_vi,
            text: res.question?.question_vi || "",
          },
        ]);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.is_crisis_signal) {
          setCrisisMessage(err.message);
          setCrisisOpen(true);
        } else {
          setDeepError(err.message);
        }
      } else {
        setDeepError("Không thể gửi câu trả lời lúc này. Vui lòng thử lại.");
      }
    } finally {
      setDeepBusy(false);
    }
  };

  const resetDeepSession = () => {
    setSessionId(null);
    setActiveQuestion(null);
    setDialogue([]);
    setDeepResult(null);
    setCustomReply("");
    setDeepError(null);
    setRound(1);
    setCanFinishEarly(false);
  };

  const handleQuickAnalyze = async () => {
    if (!inputText.trim() || inputText.trim().length < 5) {
      setQuickError("Vui lòng nhập ít nhất 5 ký tự để AI có đủ dữ liệu phân tích.");
      return;
    }
    setQuickError(null);
    setQuickLoading(true);
    try {
      const data = await apiClient.post<AIEmotionAnalysis>("/ai/analyze-emotion", {
        text: inputText,
      });
      setQuickResult(data);
      setIsUsingApi(true);
      void loadAllHistory();
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.is_crisis_signal) {
          setCrisisMessage(err.message);
          setCrisisOpen(true);
        } else {
          setQuickError(err.message);
        }
      } else {
        setQuickError("Không thể kết nối máy chủ phân tích AI lúc này.");
      }
    } finally {
      setQuickLoading(false);
    }
  };

  const activeQuickMeta = quickResult ? sentimentMeta(quickResult.sentiment) : null;
  const activeDeepSentimentMeta = deepResult
    ? sentimentMeta(deepResult.dominant_sentiment)
    : null;
  const activeDeepLevel = deepResult ? levelBadge(deepResult.level_code) : null;

  return (
    <div className="space-y-6 max-w-4xl mx-auto pb-12">
      {/* Unified Header */}
      <header className="border-b border-border pb-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2 text-primary text-xs font-bold uppercase tracking-wider">
              <MessageCircleHeart className="w-4 h-4 text-accent" />
              <span>TÂM SỰ HỎI SÂU &amp; ĐO CHỈ SỐ CẢM XÚC AI</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-ink tracking-tight">
              Phân tích Cảm xúc &amp; Hỏi sâu cùng AI
            </h1>
            <p className="text-sm text-ink-muted leading-relaxed">
              Trò chuyện tự nhiên như cùng một người bạn thấu hiểu — AI lắng nghe, đặt câu hỏi đào sâu tùy biến theo từng câu trả lời để đo chỉ số cảm xúc 5 chiều và lưu lại tiến trình.
            </p>
          </div>

          <span
            className={cn(
              "text-xs font-semibold px-3 py-1.5 rounded-full border inline-flex items-center gap-1.5 whitespace-nowrap self-start",
              isUsingApi
                ? "bg-primary/10 text-primary border-primary/30"
                : "bg-surface-muted text-ink-muted border-border"
            )}
          >
            <Server className="w-3.5 h-3.5" />
            <span>{isUsingApi ? "Gemini AI & Lưu trữ Sẵn sàng" : "Đang kết nối máy chủ"}</span>
          </span>
        </div>

        {/* Mode Switcher */}
        <div className="inline-flex flex-wrap gap-1.5 p-1.5 rounded-2xl bg-surface-muted border border-border">
          <button
            type="button"
            onClick={() => setMode("deep")}
            className={cn(
              "min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center gap-2 transition-opacity",
              mode === "deep"
                ? "bg-primary text-white shadow-sm"
                : "text-ink-muted hover:text-ink"
            )}
          >
            <MessageCircleHeart className="w-4 h-4" />
            <span>Tâm sự hỏi sâu (Đo 5 chỉ số)</span>
          </button>
          <button
            type="button"
            onClick={() => setMode("quick")}
            className={cn(
              "min-h-[44px] px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center gap-2 transition-opacity",
              mode === "quick"
                ? "bg-primary text-white shadow-sm"
                : "text-ink-muted hover:text-ink"
            )}
          >
            <Sparkles className="w-4 h-4" />
            <span>Phân tích nhanh 1 đoạn văn</span>
          </button>
        </div>
      </header>

      {/* ================================================================= */}
      {/* MODE 1: UNIFIED CONVERSATIONAL DEEP-REFLECTION STUDIO             */}
      {/* ================================================================= */}
      {mode === "deep" && (
        <div key="mode-deep" className="space-y-6 animate-in fade-in duration-300">
          {deepError && (
            <div className="p-4 rounded-2xl bg-surface-muted border border-accent flex items-center gap-2.5 text-sm text-accent">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{deepError}</span>
            </div>
          )}

          {/* Consent Gate with 1-Click Enable */}
          {!checkingConsent && !hasDeepConsent && !deepResult && (
            <div className="astra-card p-6 md:p-7 space-y-4 border-primary/30">
              <div className="flex items-start gap-3">
                <div className="w-11 h-11 rounded-2xl bg-primary/10 border border-primary/25 flex items-center justify-center shrink-0">
                  <Lock className="w-5 h-5 text-primary" />
                </div>
                <div className="space-y-1.5">
                  <h2 className="text-base font-bold text-ink">
                    Bật chế độ Tâm sự &amp; Hỏi sâu cùng AI
                  </h2>
                  <p className="text-sm text-ink-muted leading-relaxed">
                    Để bảo vệ quyền riêng tư tuyệt đối, tính năng hỏi sâu AI cần sự đồng ý của bạn. Mọi thông tin định danh (tên, email, số điện thoại, địa chỉ) đều được ẩn hoàn toàn trước khi gửi tới AI, và hệ thống chỉ hỗ trợ đo chỉ số tham khảo — không chẩn đoán y khoa.
                  </p>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  disabled={enablingConsent}
                  onClick={() => void handleEnableDeepConsent()}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl gradient-btn-primary text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50 transition-opacity"
                >
                  <ShieldCheck className="w-4 h-4" />
                  <span>
                    {enablingConsent ? "Đang bật quyền..." : "Đồng ý & Bắt đầu tâm sự ngay"}
                  </span>
                </button>
                <Link
                  href="/settings"
                  className="min-h-[44px] px-4 py-2.5 rounded-xl border border-border bg-surface-muted text-sm font-medium text-ink inline-flex items-center gap-1.5"
                >
                  <span>Quản lý trong Cài đặt</span>
                </Link>
              </div>
            </div>
          )}

          {/* Opening Prompt Form (when consented & no active session or report) */}
          {hasDeepConsent && !sessionId && !deepResult && (
            <form
              onSubmit={handleStartDeepSession}
              className="astra-card p-6 md:p-8 space-y-5 border-primary/25"
            >
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-bold text-ink">
                    Hôm nay trong lòng bạn đang có điều gì muốn kể không?
                  </h2>
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold px-3 py-1 rounded-full bg-surface-muted border border-border text-primary">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Không chẩn đoán • Riêng tư mã hóa</span>
                  </span>
                </div>
                <p className="text-sm text-ink-muted leading-relaxed">
                  Hãy viết thoải mái như đang tâm sự với một người bạn tin cậy. Từ câu chuyện của bạn, AI sẽ lắng nghe, phản hồi thấu cảm và đặt từng câu hỏi sâu tùy biến để giúp bạn nhìn rõ 5 chỉ số cảm xúc của mình.
                </p>
              </div>

              <textarea
                rows={4}
                value={openingStatement}
                onChange={(e) => {
                  setOpeningStatement(e.target.value);
                  if (deepError) setDeepError(null);
                }}
                placeholder="Ví dụ: Mấy hôm nay công việc dồn nhiều khiến mình thấy căng thẳng, tối nằm mãi không ngủ được..."
                className="w-full bg-canvas border border-[var(--border-strong)] rounded-2xl p-4 text-sm leading-relaxed text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary resize-none"
              />

              <div className="space-y-2">
                <span className="text-xs font-medium text-ink-muted block">
                  Hoặc bắt đầu nhanh từ một tình huống gần gũi:
                </span>
                <div className="flex flex-wrap gap-2">
                  {STARTER_PROMPTS.map((sample, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setOpeningStatement(sample);
                        setDeepError(null);
                      }}
                      className="text-xs px-3.5 py-2 rounded-xl bg-surface-muted text-ink-muted border border-border hover:border-primary hover:text-ink text-left truncate max-w-full sm:max-w-md"
                    >
                      &ldquo;{sample}&rdquo;
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border">
                <span className="text-xs text-ink-muted">
                  Tối đa {maxRounds} vòng hỏi sâu (có thể tổng hợp chỉ số sớm từ vòng 2)
                </span>
                <button
                  type="submit"
                  disabled={deepBusy || openingStatement.trim().length < 5}
                  className="min-h-[44px] px-6 py-2.5 rounded-xl gradient-btn-primary text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-40 transition-opacity"
                >
                  {deepBusy ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin motion-reduce:animate-none" />
                      <span>AI đang lắng nghe...</span>
                    </>
                  ) : (
                    <>
                      <Send className="w-4 h-4" />
                      <span>Bắt đầu tâm sự sâu</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )}

          {/* Active Conversational Dialogue Thread */}
          {sessionId && !deepResult && (
            <div className="astra-card p-6 md:p-7 space-y-5 border-primary/30">
              {/* Session Progress Bar */}
              <div className="space-y-2.5 border-b border-border pb-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-bold px-3 py-1 rounded-full bg-primary/10 text-primary border border-primary/25">
                      Vòng {round} / {maxRounds}
                    </span>
                    {activeQuestion?.dimension_label_vi && (
                      <span className="text-xs font-medium px-3 py-1 rounded-full bg-surface-muted text-ink border border-border inline-flex items-center gap-1.5">
                        <SlidersHorizontal className="w-3.5 h-3.5 text-primary" />
                        <span>Đang khám phá: {activeQuestion.dimension_label_vi}</span>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {canFinishEarly && (
                      <button
                        type="button"
                        disabled={deepBusy}
                        onClick={() => void submitDeepTurn({ finishEarly: true })}
                        className="min-h-[40px] px-4 py-1.5 rounded-xl bg-primary/10 text-primary border border-primary/30 hover:bg-primary hover:text-white text-xs font-semibold transition-opacity disabled:opacity-50"
                      >
                        Tổng hợp chỉ số ngay
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={deepBusy}
                      onClick={resetDeepSession}
                      className="min-h-[40px] px-3 py-1.5 rounded-xl border border-border text-xs font-medium text-ink-muted hover:text-ink"
                    >
                      Làm mới
                    </button>
                  </div>
                </div>
                <div className="w-full h-2 rounded-full bg-canvas overflow-hidden border border-border">
                  <div
                    className="h-full bg-primary rounded-full transition-all duration-300"
                    style={{ width: `${Math.min(100, Math.round((round / maxRounds) * 100))}%` }}
                  />
                </div>
              </div>

              {/* Chat Bubbles */}
              <div className="space-y-4 max-h-[50dvh] sm:max-h-[420px] overflow-y-auto pr-1">
                {dialogue.map((turn) =>
                  turn.sender === "user" ? (
                    <div key={turn.id} className="flex justify-end">
                      <div className="max-w-[85%] rounded-2xl rounded-br-md bg-primary text-white px-4 py-3 text-sm leading-relaxed space-y-1 shadow-sm">
                        {turn.chosenLabel && (
                          <p className="font-semibold">{turn.chosenLabel}</p>
                        )}
                        {turn.customNote && (
                          <p className={turn.chosenLabel ? "text-xs opacity-90 pt-1 border-t border-white/20" : ""}>
                            {turn.customNote}
                          </p>
                        )}
                        {!turn.chosenLabel && !turn.customNote && <p>{turn.text}</p>}
                      </div>
                    </div>
                  ) : (
                    <div key={turn.id} className="flex justify-start">
                      <div className="max-w-[90%] rounded-2xl rounded-bl-md bg-surface-muted border border-border px-5 py-4 space-y-2.5 shadow-sm">
                        <div className="flex items-center gap-2 text-xs font-bold text-primary">
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>Người đồng hành Mind Trace AI</span>
                          {turn.dimensionLabel && (
                            <span className="text-[11px] font-medium text-ink-muted">
                              • {turn.dimensionLabel}
                            </span>
                          )}
                        </div>
                        {turn.empathy && (
                          <p className="text-sm text-ink-muted leading-relaxed italic">
                            {turn.empathy}
                          </p>
                        )}
                        <p className="text-sm sm:text-base font-semibold text-ink leading-relaxed">
                          {turn.text}
                        </p>
                      </div>
                    </div>
                  )
                )}

                {deepBusy && (
                  <div className="flex justify-start">
                    <div className="rounded-2xl rounded-bl-md bg-surface-muted border border-border px-4 py-3 text-xs text-ink-muted inline-flex items-center gap-2">
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-primary" />
                      <span>AI đang lắng nghe và suy ngẫm câu hỏi sâu tiếp theo cho bạn...</span>
                    </div>
                  </div>
                )}
                <div ref={threadEndRef} />
              </div>

              {/* Interactive Personalized Choices + Free-Text Elaboration */}
              {activeQuestion && !deepBusy && (
                <div className="space-y-4 pt-4 border-t border-border">
                  {/* Optional free-text elaboration box */}
                  <div className="space-y-2">
                    <label className="text-xs font-semibold text-ink-muted block">
                      Bạn có thể gõ thêm tâm sự thật của mình (tùy chọn — AI sẽ hỏi sâu theo đúng điều bạn kể):
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="text"
                        maxLength={500}
                        value={customReply}
                        onChange={(e) => setCustomReply(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && customReply.trim()) {
                            e.preventDefault();
                            void submitDeepTurn({ customText: customReply });
                          }
                        }}
                        placeholder="Ví dụ: Đêm nào mình cũng thức lúc 2-3 giờ sáng nghĩ về công việc..."
                        className="flex-1 h-11 min-h-[44px] rounded-xl bg-canvas border border-[var(--border-strong)] px-4 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary"
                      />
                      <button
                        type="button"
                        disabled={!customReply.trim() || deepBusy}
                        onClick={() => void submitDeepTurn({ customText: customReply })}
                        className="min-h-[44px] px-4 rounded-xl bg-surface-muted border border-primary/40 text-primary hover:bg-primary hover:text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-40 transition-opacity shrink-0"
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>Gửi lời chia sẻ</span>
                      </button>
                    </div>
                  </div>

                  {/* 5 AI-tailored choices */}
                  <div className="space-y-2">
                    <span className="text-xs font-semibold text-ink block">
                      Hoặc chọn nhanh phương án gần nhất với cảm giác của bạn (kèm lời chia sẻ ở trên nếu có):
                    </span>
                    <div className="grid grid-cols-1 gap-2.5">
                      {(activeQuestion.options || []).map((opt) => (
                        <button
                          key={opt.option_code}
                          type="button"
                          disabled={deepBusy}
                          onClick={() =>
                            void submitDeepTurn({
                              optionCode: opt.option_code,
                              optionLabel: opt.label_vi,
                              customText: customReply,
                            })
                          }
                          className="min-h-[44px] w-full text-left px-4 py-3 rounded-xl border border-border bg-canvas hover:bg-surface-muted hover:border-primary text-sm font-medium text-ink flex items-center justify-between gap-3 transition-opacity disabled:opacity-50"
                        >
                          <span className="leading-snug">{opt.label_vi}</span>
                          <ArrowRight className="w-4 h-4 text-primary shrink-0 opacity-70" />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Completed Detailed 5-Dimension Emotional Measurement Report */}
          {deepResult && activeDeepLevel && activeDeepSentimentMeta && (
            <div className="astra-card p-6 md:p-8 space-y-6 animate-in fade-in duration-300 border-primary/30">
              {/* Top Saved & Engine Banner */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-primary">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Đã lưu kết quả vào Lịch sử &amp; đồng bộ biểu đồ cảm xúc hằng ngày</span>
                  </div>
                  <h2 className="text-xl font-extrabold text-ink">
                    Báo cáo Chỉ số Cảm xúc 5 Chiều
                  </h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className={`px-3 py-1 rounded-full text-xs font-bold border ${activeDeepLevel.cls}`}>
                    {activeDeepLevel.label}
                  </span>
                  <span className="px-3 py-1 rounded-full text-xs font-semibold bg-surface-muted border border-border text-ink-muted">
                    {deepResult.rounds_completed} vòng tâm sự
                  </span>
                  {deepResult.is_mock ? (
                    <span className="px-3 py-1 rounded-full text-xs font-medium bg-surface-muted border border-accent/60 text-accent">
                      Phân tích cục bộ
                    </span>
                  ) : (
                    <span className="px-3 py-1 rounded-full text-xs font-semibold bg-primary/10 border border-primary/30 text-primary inline-flex items-center gap-1">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Gemini AI</span>
                    </span>
                  )}
                </div>
              </div>

              {/* Overall Hero Meters */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-5 rounded-2xl bg-canvas border border-border space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold text-ink-muted">
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <Gauge className="w-4 h-4 text-primary shrink-0" />
                      <span className="truncate">Chỉ số Cân bằng tinh thần</span>
                    </span>
                    <span className="text-lg font-extrabold text-primary shrink-0 whitespace-nowrap">
                      {deepResult.overall_wellbeing_index ?? 50} / 100
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-surface-muted overflow-hidden">
                    <div
                      className="h-full bg-primary rounded-full"
                      style={{ width: `${deepResult.overall_wellbeing_index ?? 50}%` }}
                    />
                  </div>
                </div>

                <div className="p-5 rounded-2xl bg-canvas border border-border space-y-2">
                  <div className="flex items-center justify-between gap-2 text-xs font-semibold text-ink-muted">
                    <span className="inline-flex items-center gap-1.5 min-w-0">
                      <Activity className="w-4 h-4 text-accent shrink-0" />
                      <span className="truncate">Chỉ số Áp lực tổng hợp</span>
                    </span>
                    <span className="text-lg font-extrabold text-accent shrink-0 whitespace-nowrap">
                      {deepResult.overall_stress_index ?? 50} / 100
                    </span>
                  </div>
                  <div className="w-full h-2.5 rounded-full bg-surface-muted overflow-hidden">
                    <div
                      className="h-full bg-accent rounded-full"
                      style={{ width: `${deepResult.overall_stress_index ?? 50}%` }}
                    />
                  </div>
                </div>
              </div>

              {/* 5-Dimension Detailed Breakdown */}
              {deepResult.dimensions && deepResult.dimensions.length > 0 && (
                <div className="space-y-3.5">
                  <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                    <SlidersHorizontal className="w-4 h-4 text-primary" />
                    <span>Chi tiết 5 chiều sức khỏe tinh thần (Mức áp lực theo từng chiều):</span>
                  </h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                    {deepResult.dimensions.map((dim) => {
                      const isUnmeasured =
                        dim.level === "unmeasured" ||
                        dim.score_pct === null ||
                        dim.score_pct === undefined;
                      const badge = levelBadge(dim.level);
                      return (
                        <div
                          key={dim.code}
                          className="p-4 rounded-2xl bg-canvas border border-border space-y-2"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-sm font-bold text-ink">{dim.label_vi}</span>
                            <span
                              className={`text-xs font-bold ${
                                isUnmeasured ? "text-ink-muted" : "text-primary"
                              }`}
                            >
                              {isUnmeasured ? "Chưa đo" : `${dim.score_pct}%`}
                            </span>
                          </div>
                          {!isUnmeasured && (
                            <div className="w-full h-2 rounded-full bg-surface-muted overflow-hidden">
                              <div
                                className={`h-full rounded-full ${badge.barCls}`}
                                style={{ width: `${dim.score_pct}%` }}
                              />
                            </div>
                          )}
                          <p className="text-xs text-ink-muted leading-relaxed">{dim.insight_vi}</p>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Emotions Spectrum */}
              {deepResult.emotions && deepResult.emotions.length > 0 && (
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                      <Activity className="w-4 h-4 text-primary" />
                      <span>Phổ cảm xúc nổi bật:</span>
                    </h3>
                    <span className={`px-3 py-0.5 rounded-full text-xs font-bold border ${activeDeepSentimentMeta.badgeClass}`}>
                      {activeDeepSentimentMeta.label}
                    </span>
                  </div>
                  <div className="space-y-2.5">
                    {deepResult.emotions.map((emo, idx) => (
                      <div key={idx} className="space-y-1">
                        <div className="flex justify-between text-sm">
                          <span className="text-ink font-medium">{emo.name}</span>
                          <span className="text-primary font-bold">
                            {Math.round(emo.confidence * 100)}%
                          </span>
                        </div>
                        <div className="w-full bg-canvas h-2 rounded-full overflow-hidden border border-border">
                          <div
                            className="bg-primary h-full rounded-full"
                            style={{ width: `${Math.round(emo.confidence * 100)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Empathetic Summary & Practical Guidance */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-5 rounded-2xl bg-canvas border border-border space-y-2">
                  <h4 className="text-xs font-bold text-primary uppercase tracking-wider flex items-center gap-1.5">
                    <FileText className="w-4 h-4" />
                    <span>Phản chiếu tổng hợp</span>
                  </h4>
                  <p className="text-sm text-ink leading-relaxed">
                    {deepResult.summary || deepResult.message}
                  </p>
                </div>

                <div className="p-5 rounded-2xl bg-surface-muted border border-primary/30 space-y-2">
                  <h4 className="text-xs font-bold text-ink uppercase tracking-wider flex items-center gap-1.5">
                    <ThumbsUp className="w-4 h-4 text-accent" />
                    <span>Gợi ý đồng hành cho bạn</span>
                  </h4>
                  <p className="text-sm text-ink-muted leading-relaxed">
                    {deepResult.supportive_response || deepResult.message}
                  </p>
                </div>
              </div>

              {/* Recommended Detailed Care Schedule from AI Deep Analysis */}
              {deepResult.recommended_schedule &&
                deepResult.recommended_schedule.items &&
                deepResult.recommended_schedule.items.length > 0 && (
                  <div className="p-5 rounded-2xl bg-primary/5 border border-primary/30 space-y-4">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <h3 className="text-sm font-bold text-ink flex items-center gap-2">
                          <Calendar className="w-4 h-4 text-primary" />
                          <span>Lịch trình chăm sóc chi tiết đề xuất theo kết quả đo</span>
                        </h3>
                        <p className="text-xs text-ink-muted">
                          {deepResult.recommended_schedule.pace_label_vi} • Khoảng{" "}
                          {deepResult.recommended_schedule.daily_time_minutes} phút/ngày
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={schedulingPlan}
                        onClick={() => void handleScheduleToWellnessPlan()}
                        className="min-h-[42px] px-4 py-2 rounded-xl gradient-btn-primary text-xs font-bold inline-flex items-center gap-2 disabled:opacity-60"
                      >
                        <Sparkles className="w-4 h-4" />
                        <span>
                          {schedulingPlan
                            ? "Đang lên lịch..."
                            : "Lên lịch vào Lộ trình chăm sóc"}
                        </span>
                      </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      {deepResult.recommended_schedule.items.map((item) => (
                        <div
                          key={item.activity_id}
                          className="rounded-xl border border-border bg-surface p-3.5 space-y-1.5"
                        >
                          <div className="flex items-center justify-between gap-2 text-[11px]">
                            <span className="font-bold text-primary">{item.time_slot_vi}</span>
                            <span className="text-ink-muted">{item.duration_minutes} phút</span>
                          </div>
                          <p className="text-sm font-bold text-ink leading-snug">{item.title}</p>
                          <p className="text-xs text-ink-muted line-clamp-2">
                            {item.short_description}
                          </p>
                          {item.video_url && (
                            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary">
                              <Video className="w-3 h-3" /> Có video YouTube hướng dẫn
                            </span>
                          )}
                        </div>
                      ))}
                    </div>

                    {scheduleSuccessMsg && (
                      <div className="rounded-xl border border-primary/30 bg-surface p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-ink">
                        <span className="font-semibold text-primary flex items-center gap-1.5">
                          <CheckCircle2 className="w-4 h-4" />
                          {scheduleSuccessMsg}
                        </span>
                        <Link
                          href="/wellness-plan"
                          className="font-bold text-primary hover:underline inline-flex items-center gap-1"
                        >
                          Mở Lộ trình chăm sóc ngay <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    )}
                    {scheduleErrorMsg && (
                      <p className="text-xs font-medium text-accent">{scheduleErrorMsg}</p>
                    )}
                  </div>
                )}

              {/* Expert Referral Callout when elevated */}
              {deepResult.referral_recommended && (
                <div className="p-5 rounded-2xl bg-surface-muted border border-accent space-y-3">
                  <p className="text-sm font-bold text-ink">{deepResult.message}</p>
                  {deepResult.suggested_professionals &&
                    deepResult.suggested_professionals.length > 0 && (
                      <div className="flex flex-wrap gap-2">
                        {deepResult.suggested_professionals.map((pro) => (
                          <span
                            key={pro.id}
                            className="px-3 py-1.5 rounded-xl bg-surface border border-border text-xs font-semibold text-ink"
                          >
                            {pro.display_name}
                          </span>
                        ))}
                      </div>
                    )}
                  <Link
                    href={`/experts?topic=${encodeURIComponent(
                      deepResult.topics?.[0] || "Căng thẳng"
                    )}&reason=${encodeURIComponent(deepResult.summary || deepResult.message)}`}
                    className="min-h-[44px] px-5 py-2.5 rounded-xl gradient-btn-primary text-sm font-semibold inline-flex items-center gap-2"
                  >
                    <HeartHandshake className="w-4 h-4" />
                    <span>Đặt lịch trao đổi với chuyên gia phù hợp</span>
                  </Link>
                </div>
              )}

              {/* Next-step Actions */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border">
                <div className="flex flex-wrap items-center gap-2.5">
                  <Link
                    href="/companion"
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-surface-muted border border-border hover:border-primary text-xs font-semibold text-ink inline-flex items-center gap-1.5"
                  >
                    <BotMessageSquare className="w-4 h-4 text-primary" />
                    <span>Tâm sự tiếp với AI</span>
                  </Link>
                  <Link
                    href="/journal"
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-surface-muted border border-border hover:border-primary text-xs font-semibold text-ink inline-flex items-center gap-1.5"
                  >
                    <BookOpen className="w-4 h-4 text-primary" />
                    <span>Ghi nhật ký cảm xúc</span>
                  </Link>
                  <Link
                    href="/wellness-plan"
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-surface-muted border border-border hover:border-primary text-xs font-semibold text-ink inline-flex items-center gap-1.5"
                  >
                    <Sparkles className="w-4 h-4 text-primary" />
                    <span>Xem lộ trình chăm sóc</span>
                  </Link>
                </div>

                <button
                  type="button"
                  onClick={resetDeepSession}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[var(--border-strong)] text-xs font-semibold text-ink hover:bg-surface-muted inline-flex items-center gap-1.5"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Bắt đầu phiên mới</span>
                </button>
              </div>

              <div className="p-3.5 rounded-xl bg-canvas border border-border text-xs text-ink-muted flex items-center gap-2.5">
                <AlertCircle className="w-4 h-4 text-accent shrink-0" />
                <span>
                  {deepResult.disclaimer} — Đây là công cụ tự chiêm nghiệm và đo chỉ số tham khảo, không thay thế thăm khám y khoa.
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* MODE 2: QUICK SINGLE-TEXT EMOTION ANALYSIS                        */}
      {/* ================================================================= */}
      {mode === "quick" && (
        <div key="mode-quick" className="space-y-6 animate-in fade-in duration-300">
          <div className="astra-card p-6 md:p-7 space-y-5">
            <div className="space-y-2">
              <label className="text-sm text-ink font-semibold block">
                Nhập nhanh đoạn suy nghĩ hoặc nhật ký (Tiếng Việt tự do):
              </label>
              <textarea
                rows={4}
                value={inputText}
                onChange={(e) => {
                  setInputText(e.target.value);
                  if (quickError) setQuickError(null);
                }}
                placeholder="Chia sẻ những gì bạn đang trải qua hoặc cảm thấy hôm nay..."
                className="w-full bg-canvas border border-[var(--border-strong)] rounded-xl p-4 text-sm leading-relaxed text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary resize-none"
              />
            </div>

            {quickError && (
              <div className="p-4 rounded-xl bg-surface-muted border border-accent flex items-center gap-2.5 text-sm text-accent">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{quickError}</span>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-border">
              <span className="text-xs text-ink-muted">Độ dài: {inputText.length} ký tự</span>
              <button
                type="button"
                onClick={handleQuickAnalyze}
                disabled={quickLoading || !inputText.trim()}
                className="min-h-[44px] px-6 py-2.5 rounded-xl gradient-btn-primary text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-40 transition-opacity"
              >
                {quickLoading ? (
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

          {quickResult && activeQuickMeta && (
            <div className="astra-card p-6 md:p-8 space-y-6 animate-in fade-in duration-300">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-border">
                <div className="flex flex-wrap items-center gap-2.5">
                  <span className="text-sm font-medium text-ink-muted">Sắc thái chủ đạo:</span>
                  <span className={`px-3.5 py-1 rounded-full text-xs font-bold border ${activeQuickMeta.badgeClass}`}>
                    {activeQuickMeta.label}
                  </span>
                </div>
                {quickResult.is_mock ? (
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

              <div className="space-y-3">
                <h4 className="text-sm font-bold text-ink flex items-center gap-2">
                  <Activity className="w-4 h-4 text-primary" />
                  <span>Phổ cảm xúc phát hiện:</span>
                </h4>
                {quickResult.emotions.map((emo, idx) => (
                  <div key={idx} className="space-y-1.5">
                    <div className="flex justify-between text-sm">
                      <span className="text-ink font-medium">{emo.name}</span>
                      <span className="text-primary font-bold">
                        {Math.round(emo.confidence * 100)}%
                      </span>
                    </div>
                    <div className="w-full bg-canvas h-2.5 rounded-full overflow-hidden border border-border">
                      <div
                        className="bg-primary h-full rounded-full"
                        style={{ width: `${Math.round(emo.confidence * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="p-5 rounded-2xl bg-canvas border border-border space-y-2">
                <h4 className="text-xs font-bold text-primary uppercase tracking-wider flex items-center gap-1.5">
                  <FileText className="w-4 h-4" />
                  <span>Tóm tắt nội dung</span>
                </h4>
                <p className="text-sm text-ink leading-relaxed">{quickResult.summary}</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-2xl bg-canvas border border-border space-y-2">
                  <span className="text-xs font-bold text-ink-muted flex items-center gap-1.5 uppercase">
                    <Tag className="w-3.5 h-3.5 text-primary" />
                    Chủ đề liên quan
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {quickResult.topics.map((t, idx) => (
                      <span
                        key={idx}
                        className="text-xs font-medium px-2.5 py-1 rounded-lg bg-surface-muted text-ink border border-border"
                      >
                        #{t}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-canvas border border-border space-y-2">
                  <span className="text-xs font-bold text-ink-muted flex items-center gap-1.5 uppercase">
                    <AlertCircle className="w-3.5 h-3.5 text-accent" />
                    Tín hiệu căng thẳng
                  </span>
                  <div className="flex flex-wrap gap-2">
                    {quickResult.stress_signals.length > 0 ? (
                      quickResult.stress_signals.map((s, idx) => (
                        <span
                          key={idx}
                          className="text-xs font-medium px-2.5 py-1 rounded-lg bg-surface-muted text-accent border border-accent"
                        >
                          ⚠️ {s}
                        </span>
                      ))
                    ) : (
                      <span className="text-sm text-primary flex items-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4" /> Không có tín hiệu căng thẳng nguy hiểm.
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="p-5 rounded-2xl bg-surface-muted border border-primary/35 space-y-2">
                <h4 className="text-sm font-bold text-ink flex items-center gap-2">
                  <ThumbsUp className="w-4 h-4 text-accent" />
                  <span>Phản hồi thấu cảm từ AI</span>
                </h4>
                <p className="text-sm text-ink-muted leading-relaxed">
                  {quickResult.supportive_response}
                </p>
              </div>

              {/* Bridge button: go deeper from quick analysis into conversational deep reflection! */}
              <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-border">
                <button
                  type="button"
                  onClick={() => {
                    setOpeningStatement(inputText);
                    setMode("deep");
                    resetDeepSession();
                  }}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl gradient-btn-primary text-xs font-semibold inline-flex items-center gap-2"
                >
                  <MessageCircleHeart className="w-4 h-4" />
                  <span>Đào sâu thêm với AI để đo đủ 5 chỉ số</span>
                </button>
                <Link
                  href="/history"
                  className="text-xs font-semibold text-primary hover:underline inline-flex items-center gap-1.5"
                >
                  <History className="w-4 h-4" />
                  <span>Xem toàn bộ lịch sử</span>
                </Link>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================================================================= */}
      {/* UNIFIED PERSISTED HISTORY (DEEP REFLECTIONS + QUICK ANALYSES)     */}
      {/* ================================================================= */}
      {(deepHistory.length > 0 || quickHistory.length > 0) && (
        <section className="astra-card p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-ink flex items-center gap-2">
              <History className="w-4 h-4 text-primary" />
              <span>Lịch sử Tâm sự Sâu &amp; Phân tích đã lưu</span>
            </h2>
            <Link href="/history" className="text-xs font-semibold text-primary hover:underline">
              Mở trang Lịch sử đầy đủ →
            </Link>
          </div>

          {deepHistory.length > 0 && (
            <div className="space-y-2.5">
              <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                Các phiên tâm sự hỏi sâu 5 chỉ số ({deepHistory.length})
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {deepHistory.map((item) => {
                  const lvl = levelBadge(item.level_code);
                  return (
                    <button
                      key={item.session_id}
                      type="button"
                      onClick={() => {
                        setDeepResult(item);
                        setSessionId(null);
                        setActiveQuestion(null);
                        setMode("deep");
                      }}
                      className="text-left p-4 rounded-2xl bg-canvas border border-border hover:border-primary/50 space-y-2 transition-opacity"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border ${lvl.cls}`}>
                          {lvl.label}
                        </span>
                        {item.created_at && (
                          <span className="text-[11px] text-ink-muted inline-flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            {formatDateVi(item.created_at)}
                          </span>
                        )}
                      </div>
                      <p className="text-sm font-bold text-ink line-clamp-1">
                        {item.title || "Phiên tâm sự hỏi sâu AI"}
                      </p>
                      <p className="text-xs text-ink-muted line-clamp-2 leading-relaxed">
                        {item.summary || item.message}
                      </p>
                      {typeof item.overall_wellbeing_index === "number" && (
                        <div className="flex items-center gap-3 text-[11px] font-semibold pt-1">
                          <span className="text-primary">
                            Cân bằng: {item.overall_wellbeing_index}/100
                          </span>
                          <span className="text-accent">
                            Áp lực: {item.overall_stress_index ?? 100 - item.overall_wellbeing_index}/100
                          </span>
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {quickHistory.length > 0 && (
            <div className="space-y-2.5 pt-2 border-t border-border">
              <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                Phân tích cảm xúc gần đây ({quickHistory.length})
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {quickHistory.slice(0, 4).map((item) => {
                  const meta = sentimentMeta(item.sentiment);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setQuickResult(item);
                        setMode("quick");
                      }}
                      className="text-left p-4 rounded-2xl bg-canvas border border-border hover:border-primary/50 space-y-2 transition-opacity"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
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
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      )}

      <CrisisAlertModal
        isOpen={crisisOpen}
        onClose={() => setCrisisOpen(false)}
        message={crisisMessage}
      />
    </div>
  );
}

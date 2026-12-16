"use client";

import React, { useState, useRef, useEffect, useCallback } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Bell,
  BookOpen,
  BotMessageSquare,
  Compass,
  Send,
  Sparkles,
  ShieldAlert,
  PhoneCall,
  User,
  Users,
  Plus,
  Pencil,
  Trash2,
  Check,
  X,
  Lock,
  Brain,
  LineChart,
  ClipboardCheck,
  MessageSquare,
  StopCircle,
  Video,
  Clock,
  CheckCircle2,
  RotateCcw,
} from "lucide-react";
import { CRISIS_HOTLINE_VI } from "@/lib/utils";
import { apiClient, ApiError } from "@/lib/apiClient";
import { addWellnessActivityToToday, type WellnessActivity } from "@/lib/wellnessApi";
import { ExercisePracticeModal } from "@/components/wellness/ExercisePracticeModal";
import { CrisisAlertModal } from "@/components/common/CrisisAlertModal";
import { EmptyState, LoadingSkeleton } from "@/components/ui/EmptyState";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { MemoryPanel } from "@/components/companion/MemoryPanel";
import { MoodChartPanel } from "@/components/companion/MoodChartPanel";
import { GuidedScreeningPanel } from "@/components/companion/GuidedScreeningPanel";
import {
  ChatSessionItem,
  ChatSessionMessage,
  ProactiveGreetingResponse,
  listCounselSessions,
  createCounselSession,
  getChatSessionDetail,
  renameChatSession,
  closeChatSession,
  deleteChatSession,
  sendChatSessionMessage,
  getProactiveGreeting,
  setProactiveCheckinEnabled,
} from "@/components/companion/companionApi";
import { COPY_VI } from "../../../../../shared/copy/vi";

type ActiveTab = "chat" | "memory" | "mood" | "screening";

const SESSION_PAGE_SIZE = 20;

function formatTime(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" });
}

function makeIdempotencyKey(): string {
  return typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

export default function CompanionPage() {
  const copy = COPY_VI.companion;

  const [activeTab, setActiveTab] = useState<ActiveTab>("chat");

  const [sessions, setSessions] = useState<ChatSessionItem[]>([]);
  const [sessionsTotal, setSessionsTotal] = useState(0);
  const [sessionsLoading, setSessionsLoading] = useState(true);
  const [loadingMoreSessions, setLoadingMoreSessions] = useState(false);
  const [creatingSession, setCreatingSession] = useState(false);

  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatSessionMessage[]>([]);
  const [messagesLoading, setMessagesLoading] = useState(false);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [inputText, setInputText] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const [slowTyping, setSlowTyping] = useState(false);
  const [hasCrisisTrigger, setHasCrisisTrigger] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [crisisOpen, setCrisisOpen] = useState(false);
  const [crisisMessage, setCrisisMessage] = useState<string | null>(null);
  const [previewExercise, setPreviewExercise] = useState<WellnessActivity | null>(null);
  const [addedExerciseIds, setAddedExerciseIds] = useState<Record<string, boolean>>({});
  const [addingExerciseId, setAddingExerciseId] = useState<string | null>(null);
  const [enablingAiSharing, setEnablingAiSharing] = useState(false);
  const [proactiveGreeting, setProactiveGreeting] = useState<ProactiveGreetingResponse | null>(null);
  const [togglingProactive, setTogglingProactive] = useState(false);

  const handleToggleProactive = async () => {
    if (!proactiveGreeting) return;
    const nextVal = !proactiveGreeting.enabled;
    setTogglingProactive(true);
    try {
      await setProactiveCheckinEnabled(nextVal);
      setProactiveGreeting((prev) => (prev ? { ...prev, enabled: nextVal } : prev));
    } catch {
      // ignore quietly
    } finally {
      setTogglingProactive(false);
    }
  };

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inFlightRef = useRef(false);

  const activeSession = sessions.find((s) => s.id === activeSessionId) ?? null;
  const isClosedSession = activeSession?.status === "closed";

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "auto" });
  }, [messages]);

  useEffect(() => {
    if (!isTyping) {
      setSlowTyping(false);
      return;
    }
    const timer = window.setTimeout(() => setSlowTyping(true), 4000);
    return () => window.clearTimeout(timer);
  }, [isTyping]);

  const loadSessionDetail = useCallback(async (sessionId: string) => {
    setMessagesLoading(true);
    setErrorMsg(null);
    try {
      const detail = await getChatSessionDetail(sessionId);
      setMessages(Array.isArray(detail.messages) ? detail.messages : []);
      setSessions((prev) =>
        prev.map((s) =>
          s.id === detail.id
            ? {
                ...s,
                title: detail.title,
                status: detail.status,
                closed_at: detail.closed_at,
              }
            : s
        )
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setErrorMsg(copy.loginRequired);
      } else {
        setErrorMsg(err instanceof ApiError ? err.message : copy.chat.genericError);
      }
    } finally {
      setMessagesLoading(false);
    }
  }, [copy.chat.genericError, copy.loginRequired]);

  const loadSessions = useCallback(
    async (offset = 0, append = false) => {
      if (append) {
        setLoadingMoreSessions(true);
      } else {
        setSessionsLoading(true);
      }
      try {
        const res = await listCounselSessions(SESSION_PAGE_SIZE, offset);
        const counselOnly = (Array.isArray(res.items) ? res.items : []).filter(
          (item) => item.mode === "counsel" || item.mode === "vent"
        );
        setSessionsTotal(typeof res.total === "number" ? res.total : counselOnly.length);
        setSessions((prev) => (append ? [...prev, ...counselOnly] : counselOnly));
        if (!append) {
          void getProactiveGreeting()
            .then((greet) => {
              if (greet && greet.greeting_vi) setProactiveGreeting(greet);
            })
            .catch(() => {});
        }
        if (!append && counselOnly.length > 0) {
          // Ưu tiên mở lại phiên gần nhất CÓ lịch sử tin nhắn (tránh rơi vào phiên trống 0 tin)
          const preferred =
            counselOnly.find((s) => s.status === "open" && (s.message_count ?? 0) > 0) ||
            counselOnly.find((s) => (s.message_count ?? 0) > 0) ||
            counselOnly.find((s) => s.status === "open" && Boolean(s.title?.trim())) ||
            counselOnly[0];
          const firstId = preferred.id;
          setActiveSessionId(firstId);
          void loadSessionDetail(firstId);
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 401) {
          setErrorMsg(copy.loginRequired);
        } else {
          setErrorMsg(err instanceof ApiError ? err.message : copy.chat.genericError);
        }
      } finally {
        setSessionsLoading(false);
        setLoadingMoreSessions(false);
      }
    },
    [copy.chat.genericError, copy.loginRequired, loadSessionDetail]
  );

  useEffect(() => {
    void loadSessions(0, false);
  }, [loadSessions]);

  const handleAddSharedExercise = async (exerciseId: string) => {
    setAddingExerciseId(exerciseId);
    try {
      await addWellnessActivityToToday(exerciseId);
      setAddedExerciseIds((prev) => ({ ...prev, [exerciseId]: true }));
    } catch {
      setErrorMsg("Không thể thêm bài tập vào lộ trình hôm nay lúc này.");
    } finally {
      setAddingExerciseId(null);
    }
  };

  const handleEnableAiSharingConsent = async () => {
    setEnablingAiSharing(true);
    setErrorMsg(null);
    try {
      await apiClient.put("/me/consents", { ai_sharing: { accepted: true } });
      setErrorMsg(null);
    } catch {
      setErrorMsg("Không thể bật quyền chia sẻ AI lúc này. Bạn có thể bật trong Cài đặt.");
    } finally {
      setEnablingAiSharing(false);
    }
  };

  const handleSelectSession = (sessionId: string) => {
    setActiveSessionId(sessionId);
    setActiveTab("chat");
    setConfirmDeleteId(null);
    void loadSessionDetail(sessionId);
  };

  const syncSessionsList = useCallback(
    async (preferredActiveId?: string | null): Promise<ChatSessionItem[]> => {
      const limit = Math.max(SESSION_PAGE_SIZE, sessions.length);
      const res = await listCounselSessions(limit, 0);
      const counselOnly = (Array.isArray(res.items) ? res.items : []).filter(
        (item) => item.mode === "counsel" || item.mode === "vent"
      );
      setSessionsTotal(typeof res.total === "number" ? res.total : counselOnly.length);
      setSessions(counselOnly);
      if (preferredActiveId !== undefined) {
        const matched = preferredActiveId
          ? counselOnly.find((s) => s.id === preferredActiveId)
          : null;
        if (matched) {
          setActiveSessionId(matched.id);
        } else if (counselOnly.length > 0) {
          setActiveSessionId(counselOnly[0].id);
        } else {
          setActiveSessionId(null);
          setMessages([]);
        }
      }
      return counselOnly;
    },
    [sessions.length]
  );

  const handleCreateSession = async (): Promise<ChatSessionItem | null> => {
    if (creatingSession) return null;
    setCreatingSession(true);
    setErrorMsg(null);
    try {
      const created = await createCounselSession("counsel");
      setActiveSessionId(created.id);
      setMessages([]);
      setActiveTab("chat");
      await syncSessionsList(created.id);
      return created;
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setErrorMsg(copy.loginRequired);
      } else {
        setErrorMsg(err instanceof ApiError ? err.message : copy.chat.genericError);
      }
      return null;
    } finally {
      setCreatingSession(false);
    }
  };

  const handleStartRename = (session: ChatSessionItem) => {
    setRenamingId(session.id);
    setRenameValue(session.title || "");
  };

  const handleSaveRename = async (sessionId: string) => {
    const cleaned = renameValue.trim();
    if (!cleaned || cleaned.length > 60) return;
    setErrorMsg(null);
    try {
      await renameChatSession(sessionId, cleaned);
      setRenamingId(null);
      setRenameValue("");
      await syncSessionsList(activeSessionId);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : copy.chat.genericError);
    }
  };

  const handleCloseSession = async (sessionId: string) => {
    setErrorMsg(null);
    try {
      await closeChatSession(sessionId);
      await syncSessionsList(activeSessionId);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : copy.chat.genericError);
    }
  };

  const handleConfirmDeleteSession = async (sessionId: string) => {
    setErrorMsg(null);
    try {
      await deleteChatSession(sessionId);
      setConfirmDeleteId(null);
      const wasActive = activeSessionId === sessionId;
      const synced = await syncSessionsList(wasActive ? null : activeSessionId);
      if (wasActive && synced.length > 0) {
        void loadSessionDetail(synced[0].id);
      }
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : copy.chat.genericError);
    }
  };

  const sendMessageText = async (cleaned: string, clearInput: boolean) => {
    if (!cleaned || isTyping || inFlightRef.current || isClosedSession) return;

    inFlightRef.current = true;
    setIsTyping(true);
    setErrorMsg(null);

    const idemKey = makeIdempotencyKey();
    const tempUserId = `temp_user_${Date.now()}`;
    const optimisticMsg: ChatSessionMessage = {
      id: tempUserId,
      sender_type: "user",
      content: cleaned,
      is_crisis_flag: false,
      created_at: new Date().toISOString(),
    };

    if (clearInput) {
      setInputText("");
    }

    try {
      let targetSessionId = activeSessionId;
      if (!targetSessionId) {
        const created = await createCounselSession("counsel");
        setActiveSessionId(created.id);
        targetSessionId = created.id;
        await syncSessionsList(created.id);
      }

      setMessages((prev) => [...prev, optimisticMsg]);

      const data = await sendChatSessionMessage(targetSessionId, cleaned, idemKey);

      if (data.is_crisis_signal) {
        setHasCrisisTrigger(true);
        setCrisisMessage(data.companion_message.content);
        setCrisisOpen(true);
      }

      setMessages((prev) => [
        ...prev.filter((m) => m.id !== tempUserId),
        data.user_message,
        data.companion_message,
      ]);

      if (data.title) {
        setSessions((prev) =>
          prev.map((s) => (s.id === data.session_id ? { ...s, title: data.title } : s))
        );
      }
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== tempUserId));
      if (err instanceof ApiError) {
        if (err.status === 401) {
          setErrorMsg(copy.loginRequired);
        } else if (err.is_crisis_signal) {
          setHasCrisisTrigger(true);
          setCrisisMessage(err.message);
          setCrisisOpen(true);
        } else {
          setErrorMsg(err.message);
        }
      } else {
        setErrorMsg(copy.chat.genericError);
      }
    } finally {
      inFlightRef.current = false;
      setIsTyping(false);
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendMessageText(inputText.trim(), true);
  };

  return (
    <div className="space-y-4 max-w-6xl mx-auto pb-6 flex flex-col min-h-[calc(100dvh-8rem)]">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-border transition-colors motion-reduce:transition-none">
        <div className="flex items-center gap-2.5">
          <BrandLogo size="sm" showGlow />
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-bold text-ink">{copy.pageTitle}</h2>
              <span className="px-2 py-0.5 rounded-full bg-surface-muted border border-border text-[10px] font-medium text-ink-muted">
                {copy.disclaimerBanner}
              </span>
            </div>
            <p className="text-[11px] text-ink-muted">{copy.pageSubtitle}</p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex flex-wrap items-center gap-1.5" role="tablist" aria-label={copy.pageTitle}>
          {(
            [
              { id: "chat", label: copy.tabs.chat, Icon: MessageSquare },
              { id: "memory", label: copy.tabs.memory, Icon: Brain },
              { id: "mood", label: copy.tabs.mood, Icon: LineChart },
              { id: "screening", label: copy.tabs.screening, Icon: ClipboardCheck },
            ] as const
          ).map(({ id, label, Icon }) => {
            const selected = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="button"
                aria-pressed={selected}
                onClick={() => setActiveTab(id)}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors motion-reduce:transition-none ${
                  selected
                    ? "bg-primary text-white border-primary"
                    : "bg-surface text-ink border-border hover:bg-surface-muted"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Persistent Crisis Help Banner */}
      {hasCrisisTrigger && (
        <div className="p-3 rounded-xl bg-surface-muted border-2 border-accent flex flex-wrap items-center justify-between gap-2 text-xs text-ink">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-accent shrink-0" />
            <span>{copy.chat.crisisBannerText}</span>
          </div>
          <a
            href={`tel:${CRISIS_HOTLINE_VI.phone.replace(/\s+/g, "")}`}
            className="px-3 py-1.5 rounded-lg bg-accent text-white font-bold text-xs flex items-center gap-1"
          >
            <PhoneCall className="w-3.5 h-3.5" />
            <span>{CRISIS_HOTLINE_VI.phone}</span>
          </a>
        </div>
      )}

      {/* Main Content Area with smooth tab transition */}
      <div key={activeTab} className="flex-1 flex flex-col min-h-0 tab-panel-enter">
      {activeTab === "memory" ? (
        <MemoryPanel activeSessionId={activeSessionId} />
      ) : activeTab === "mood" ? (
        <MoodChartPanel />
      ) : activeTab === "screening" ? (
        <GuidedScreeningPanel />
      ) : (
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-0">
          {/* Left Column: Counsel Sessions List */}
          <aside className="lg:col-span-4 astra-card p-3 flex flex-col gap-3 max-h-48 lg:max-h-[calc(100dvh-16rem)]">
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-border">
              <h3 className="text-xs font-bold text-ink">{copy.sessions.heading}</h3>
              <button
                type="button"
                disabled={creatingSession}
                onClick={() => void handleCreateSession()}
                className="min-h-[36px] px-3 py-1.5 rounded-xl bg-primary text-white text-xs font-semibold inline-flex items-center gap-1 disabled:opacity-50"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{creatingSession ? copy.sessions.creating : copy.sessions.newBtn}</span>
              </button>
            </div>

            {/* Unified Adaptive Mode Hint */}
            <div className="rounded-xl bg-surface-muted/70 border border-border px-3 py-2 text-[11px] text-ink-muted leading-relaxed flex items-start gap-2">
              <Sparkles className="w-3.5 h-3.5 text-primary shrink-0 mt-0.5" />
              <span>
                AI tự động chuyển linh hoạt giữa <strong className="text-ink">Lắng nghe xả cảm xúc</strong> và <strong className="text-ink">Đồng hành gợi mở / chỉnh lộ trình</strong> theo điều bạn nhắn.
              </span>
            </div>

            <div className="flex-1 overflow-y-auto space-y-2 pr-0.5">
              {sessionsLoading ? (
                <LoadingSkeleton lines={4} />
              ) : sessions.length === 0 ? (
                <EmptyState
                  title={copy.sessions.emptyTitle}
                  description={copy.sessions.emptyDescription}
                  className="p-4"
                />
              ) : (
                sessions.map((sess) => {
                  const isActive = sess.id === activeSessionId;
                  const isRenaming = renamingId === sess.id;
                  const isConfirmingDelete = confirmDeleteId === sess.id;

                  return (
                    <div
                      key={sess.id}
                      className={`rounded-xl border p-2.5 space-y-2 transition-colors motion-reduce:transition-none ${
                        isActive
                          ? "border-primary bg-surface-muted"
                          : "border-border bg-surface hover:bg-surface-muted/60"
                      }`}
                    >
                      {isRenaming ? (
                        <div className="flex items-center gap-1.5">
                          <input
                            type="text"
                            maxLength={60}
                            value={renameValue}
                            onChange={(e) => setRenameValue(e.target.value)}
                            placeholder={copy.sessions.renamePlaceholder}
                            className="flex-1 min-w-0 rounded-lg border border-border bg-canvas px-2 py-1 text-xs text-ink focus:outline-none focus:border-primary"
                          />
                          <button
                            type="button"
                            onClick={() => void handleSaveRename(sess.id)}
                            aria-label={copy.sessions.saveRenameBtn}
                            className="p-1.5 rounded-lg bg-primary text-white"
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingId(null);
                              setRenameValue("");
                            }}
                            aria-label={copy.sessions.cancelBtn}
                            className="p-1.5 rounded-lg border border-border text-ink-muted"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSelectSession(sess.id)}
                          className="w-full text-left space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5 min-w-0">
                              <span className="text-xs font-semibold text-ink truncate">
                                {sess.title || copy.sessions.untitled}
                              </span>
                              {typeof sess.message_count === "number" && sess.message_count > 0 && (
                                <span className="shrink-0 px-1.5 py-0.5 rounded-md bg-surface border border-border text-[9.5px] font-semibold text-ink-muted">
                                  {sess.message_count} tin
                                </span>
                              )}
                            </div>
                            <span
                              className={`shrink-0 px-2 py-0.5 rounded-full text-[10px] font-medium border ${
                                sess.status === "open"
                                  ? "border-primary/40 text-primary bg-surface"
                                  : "border-border text-ink-muted bg-canvas"
                              }`}
                            >
                              {sess.status === "open"
                                ? copy.sessions.statusOpen
                                : copy.sessions.statusClosed}
                            </span>
                          </div>
                        </button>
                      )}

                      {isConfirmingDelete ? (
                        <div className="rounded-lg border border-accent bg-canvas p-2 space-y-1.5">
                          <p className="text-[11px] font-semibold text-ink">
                            {copy.sessions.deleteConfirmTitle}
                          </p>
                          <p className="text-[10px] text-ink-muted">
                            {copy.sessions.deleteConfirmBody}
                          </p>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleConfirmDeleteSession(sess.id)}
                              className="px-2.5 py-1 rounded-lg bg-accent text-white text-[11px] font-semibold"
                            >
                              {copy.sessions.deleteConfirmBtn}
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="px-2.5 py-1 rounded-lg border border-border text-[11px] text-ink-muted"
                            >
                              {copy.sessions.cancelBtn}
                            </button>
                          </div>
                        </div>
                      ) : (
                        !isRenaming && (
                          <div className="flex items-center justify-end gap-1 pt-0.5">
                            <button
                              type="button"
                              onClick={() => handleStartRename(sess)}
                              aria-label={copy.sessions.renameBtn}
                              title={copy.sessions.renameBtn}
                              className="p-1.5 rounded-lg text-ink-muted hover:text-ink hover:bg-canvas transition-colors motion-reduce:transition-none"
                            >
                              <Pencil className="w-3.5 h-3.5" />
                            </button>
                            {sess.status === "open" && (
                              <button
                                type="button"
                                onClick={() => void handleCloseSession(sess.id)}
                                aria-label={copy.sessions.closeBtn}
                                title={copy.sessions.closeBtn}
                                className="p-1.5 rounded-lg text-ink-muted hover:text-primary hover:bg-canvas transition-colors motion-reduce:transition-none"
                              >
                                <StopCircle className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(sess.id)}
                              aria-label={copy.sessions.deleteBtn}
                              title={copy.sessions.deleteBtn}
                              className="p-1.5 rounded-lg text-ink-muted hover:text-accent hover:bg-canvas transition-colors motion-reduce:transition-none"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {sessions.length < sessionsTotal && (
              <button
                type="button"
                disabled={loadingMoreSessions}
                onClick={() => void loadSessions(sessions.length, true)}
                className="min-h-[36px] w-full rounded-xl border border-border bg-surface text-xs font-medium text-ink hover:bg-surface-muted disabled:opacity-50"
              >
                {loadingMoreSessions ? copy.sessions.loadingMore : copy.sessions.loadMoreBtn}
              </button>
            )}
          </aside>

          {/* Right Column: Chat Frame */}
          <section className="lg:col-span-8 flex flex-col gap-3 min-h-[52dvh] lg:max-h-[calc(100dvh-16rem)]">
            <div className="flex-1 overflow-y-auto space-y-4 p-4 astra-card">
              {messagesLoading ? (
                <LoadingSkeleton lines={5} />
              ) : messages.length === 0 ? (
                <div className="space-y-4 py-4">
                  <EmptyState
                    title={copy.chat.welcomeTitle}
                    description={proactiveGreeting?.greeting_vi || copy.chat.welcomeBody}
                  />
                  {proactiveGreeting && (
                    <div className="max-w-xl mx-auto space-y-3">
                      {Array.isArray(proactiveGreeting.suggested_prompts) &&
                        proactiveGreeting.suggested_prompts.length > 0 && (
                          <div className="flex flex-wrap justify-center gap-2">
                            {proactiveGreeting.suggested_prompts.map((p) => (
                              <button
                                key={p}
                                type="button"
                                onClick={() => setInputText(p)}
                                className="px-3 py-1.5 rounded-full border border-border bg-surface-muted hover:border-primary/50 text-xs font-medium text-ink transition-colors"
                              >
                                {p}
                              </button>
                            ))}
                          </div>
                        )}
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-border bg-surface-muted/70 px-3.5 py-2.5 text-xs">
                        <div className="flex items-center gap-2 text-ink-muted min-w-0">
                          <Bell className="w-3.5 h-3.5 text-primary shrink-0" />
                          <span className="truncate">
                            AI chủ động hỏi thăm như người bạn theo tâm trạng
                          </span>
                        </div>
                        <button
                          type="button"
                          disabled={togglingProactive}
                          onClick={() => void handleToggleProactive()}
                          className={`px-3 py-1 rounded-full text-[11px] font-bold transition-colors shrink-0 ${
                            proactiveGreeting.enabled
                              ? "bg-primary text-[var(--primary-foreground)]"
                              : "bg-surface border border-border text-ink-muted hover:text-ink"
                          }`}
                        >
                          {proactiveGreeting.enabled ? "Đang bật" : "Đang tắt"}
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                messages.map((msg, msgIdx) => {
                  const isUser = msg.sender_type === "user";
                  const prevUserMsg =
                    !isUser && msg.is_fallback
                      ? [...messages.slice(0, msgIdx)]
                          .reverse()
                          .find((m) => m.sender_type === "user" && m.content?.trim())
                      : null;
                  return (
                    <div
                      key={msg.id}
                      className={`flex items-start gap-2.5 ${isUser ? "flex-row-reverse" : "flex-row"}`}
                    >
                      <div
                        className={`w-7 h-7 rounded-full flex items-center justify-center text-xs shrink-0 ${
                          isUser
                            ? "bg-primary text-white"
                            : "bg-surface-muted border border-primary/50 text-accent"
                        }`}
                      >
                        {isUser ? (
                          <User className="w-3.5 h-3.5" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                      </div>

                      <div
                        className={`max-w-[90%] sm:max-w-[80%] rounded-2xl p-3 sm:p-3.5 text-xs leading-relaxed ${
                          msg.is_crisis_flag
                            ? "bg-surface-muted border-2 border-accent text-ink"
                            : isUser
                            ? "bg-primary text-white rounded-tr-none"
                            : "bg-surface border border-border text-ink rounded-tl-none"
                        }`}
                      >
                        {!isUser && msg.detected_tone && (
                          <div className="mb-1.5 flex items-center gap-1.5">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-[var(--sage-soft)] text-primary">
                              <Sparkles className="w-2.5 h-2.5" />
                              {msg.detected_tone === "vent"
                                ? "Đang lắng nghe xả cảm xúc"
                                : "Đang đồng hành gợi mở"}
                            </span>
                          </div>
                        )}
                        <p className="whitespace-pre-line break-words">{msg.content}</p>
                        {!isUser && msg.content.includes("ai_sharing") && (
                          <div className="mt-2.5">
                            <button
                              type="button"
                              disabled={enablingAiSharing}
                              onClick={() => void handleEnableAiSharingConsent()}
                              className="min-h-[36px] px-3.5 py-1.5 rounded-xl bg-primary text-white text-xs font-semibold hover:opacity-90 disabled:opacity-50"
                            >
                              {enablingAiSharing
                                ? "Đang bật quyền AI..."
                                : "Bật quyền Trợ lý AI ngay"}
                            </button>
                          </div>
                        )}
                        {!isUser &&
                          Array.isArray(msg.suggested_exercises) &&
                          msg.suggested_exercises.length > 0 && (
                            <div className="mt-3 pt-3 border-t border-border/70 space-y-2">
                              <p className="text-[11px] font-bold text-primary flex items-center gap-1">
                                <Sparkles className="w-3.5 h-3.5" />
                                <span>Gợi ý nhỏ khi bạn sẵn sàng:</span>
                              </p>
                              <div className="space-y-2">
                                {msg.suggested_exercises.map((ex) => {
                                  const added = Boolean(addedExerciseIds[ex.id]);
                                  return (
                                    <div
                                      key={ex.id}
                                      className="rounded-xl border border-border bg-surface-muted/80 p-3 space-y-2"
                                    >
                                      <div className="flex items-start justify-between gap-2">
                                        <p className="text-xs font-bold text-ink leading-snug">
                                          {ex.title}
                                        </p>
                                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-primary shrink-0">
                                          <Clock className="w-3 h-3" /> {ex.duration_minutes}p
                                        </span>
                                      </div>
                                      <p className="text-[11px] text-ink-muted leading-relaxed">
                                        {ex.short_description}
                                      </p>
                                      <div className="flex flex-wrap items-center gap-2 pt-0.5">
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setPreviewExercise({
                                              id: ex.id,
                                              title: ex.title,
                                              category: ex.category,
                                              duration_minutes: ex.duration_minutes,
                                              effort_level: "low",
                                              description_vi: ex.short_description,
                                              short_description: ex.short_description,
                                              guide_steps: ex.guide_steps || [],
                                              target_audiences: ex.target_audiences || [],
                                              video_url: ex.video_url || null,
                                            })
                                          }
                                          className="min-h-[34px] px-3 py-1 rounded-lg border border-primary/30 bg-surface text-primary text-[11px] font-semibold hover:bg-primary/10 inline-flex items-center gap-1"
                                        >
                                          <Video className="w-3.5 h-3.5" />
                                          <span>Xem video & Tập ngay</span>
                                        </button>
                                        <button
                                          type="button"
                                          disabled={added || addingExerciseId === ex.id}
                                          onClick={() => void handleAddSharedExercise(ex.id)}
                                          className="min-h-[34px] px-3 py-1 rounded-lg bg-primary text-white text-[11px] font-semibold hover:opacity-90 disabled:opacity-60 inline-flex items-center gap-1"
                                        >
                                          {added ? (
                                            <>
                                              <CheckCircle2 className="w-3.5 h-3.5" />
                                              <span>Đã thêm vào lộ trình</span>
                                            </>
                                          ) : addingExerciseId === ex.id ? (
                                            <span>Đang thêm...</span>
                                          ) : (
                                            <>
                                              <Plus className="w-3.5 h-3.5" />
                                              <span>Thêm vào hôm nay</span>
                                            </>
                                          )}
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          )}
                        {!isUser &&
                          Array.isArray(msg.suggested_actions) &&
                          msg.suggested_actions.length > 0 && (
                            <div className="mt-3 pt-3 border-t border-border/70 space-y-2">
                              <p className="text-[11px] font-bold text-primary flex items-center gap-1">
                                <Compass className="w-3.5 h-3.5" />
                                <span>
                                  {msg.roadmap_updated
                                    ? "Lộ trình Sáng · Trưa · Tối vừa được cập nhật:"
                                    : "Hoàn thành thêm bước nhẹ để AI tạo lộ trình chuẩn hơn:"}
                                </span>
                              </p>
                              <div className="space-y-2">
                                {msg.suggested_actions.map((act) => (
                                  <Link
                                    key={act.id}
                                    href={act.web_route}
                                    className="block rounded-xl border border-primary/35 bg-[var(--sage-soft)]/50 hover:border-primary p-3 transition-colors"
                                  >
                                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                      <div className="min-w-0">
                                        <p className="text-xs font-bold text-ink">{act.title}</p>
                                        <p className="text-[11px] text-ink-muted mt-0.5 leading-relaxed">
                                          {act.subtitle}
                                        </p>
                                      </div>
                                      <span className="self-start sm:self-center shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-primary text-[var(--primary-foreground)] text-[11px] font-bold">
                                        <span>{act.cta_label}</span>
                                        <ArrowRight className="w-3 h-3" />
                                      </span>
                                    </div>
                                  </Link>
                                ))}
                              </div>
                            </div>
                          )}
                        {!isUser &&
                          Array.isArray(msg.suggested_references) &&
                          msg.suggested_references.length > 0 && (
                            <div className="mt-3 pt-3 border-t border-border/70 space-y-2">
                              <p className="text-[11px] font-bold text-ink-muted flex items-center gap-1">
                                <BookOpen className="w-3.5 h-3.5 text-primary" />
                                <span>Góc nhìn đồng cảm &amp; Tài liệu tham khảo đã kiểm duyệt:</span>
                              </p>
                              <div className="space-y-1.5">
                                {msg.suggested_references.map((ref) => (
                                  <Link
                                    key={`${ref.ref_type}-${ref.id}`}
                                    href={ref.web_route}
                                    className="block rounded-xl border border-border bg-surface-muted/70 hover:border-primary/45 p-2.5 transition-colors"
                                  >
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-surface border border-border text-[10px] font-bold text-primary">
                                        {ref.ref_type === "community_peer" ? (
                                          <Users className="w-3 h-3" />
                                        ) : (
                                          <BookOpen className="w-3 h-3" />
                                        )}
                                        <span>{ref.badge}</span>
                                      </span>
                                      <span className="text-[10.5px] font-bold text-primary inline-flex items-center gap-0.5">
                                        Đọc bài <ArrowRight className="w-3 h-3" />
                                      </span>
                                    </div>
                                    <p className="text-xs font-bold text-ink mt-1.5 leading-snug">
                                      {ref.title}
                                    </p>
                                    {ref.excerpt && (
                                      <p className="text-[11px] text-ink-muted line-clamp-2 mt-0.5">
                                        {ref.excerpt}
                                      </p>
                                    )}
                                  </Link>
                                ))}
                              </div>
                            </div>
                          )}
                        {!isUser && msg.is_fallback && !isClosedSession && (
                          <div className="mt-2.5 pt-2 border-t border-border/60 flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
                            <span>Kết nối AI vừa bị gián đoạn tạm thời.</span>
                            {prevUserMsg && (
                              <button
                                type="button"
                                disabled={isTyping}
                                onClick={() => void sendMessageText(prevUserMsg.content.trim(), false)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface border border-primary/40 text-primary font-semibold hover:bg-primary/10 disabled:opacity-50 transition-colors"
                              >
                                <RotateCcw className="w-3 h-3" />
                                <span>Thử gửi lại cho AI</span>
                              </button>
                            )}
                          </div>
                        )}
                        {msg.created_at && (
                          <span className="text-[9px] opacity-60 mt-1 block text-right">
                            {formatTime(msg.created_at)}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}

              {isTyping && (
                <div className="flex items-center gap-2 text-xs text-ink-muted pl-2">
                  <Sparkles className="w-3.5 h-3.5 motion-safe:animate-spin text-primary" />
                  <span>
                    {slowTyping ? "AI đang suy nghĩ phản hồi sâu cho bạn..." : copy.chat.typing}
                  </span>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {isClosedSession && (
              <div className="rounded-2xl border border-border bg-surface-muted p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-ink-muted">
                  <Lock className="w-4 h-4 shrink-0 text-ink-muted" />
                  <span>{copy.chat.closedNotice}</span>
                </div>
                <button
                  type="button"
                  disabled={creatingSession}
                  onClick={() => void handleCreateSession()}
                  className="min-h-[38px] px-4 py-1.5 rounded-xl bg-primary text-white text-xs font-semibold shrink-0 disabled:opacity-50"
                >
                  {copy.chat.newSessionToContinue}
                </button>
              </div>
            )}

            <form onSubmit={handleSendMessage} className="relative">
              <input
                type="text"
                value={inputText}
                disabled={isClosedSession}
                onChange={(e) => setInputText(e.target.value)}
                placeholder={copy.chat.inputPlaceholder}
                className="w-full min-h-[54px] bg-surface border border-border rounded-2xl pl-4 pr-14 py-3 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary disabled:opacity-50 disabled:cursor-not-allowed"
              />
              <button
                type="submit"
                aria-label={copy.chat.sendAria}
                disabled={!inputText.trim() || isTyping || isClosedSession}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 min-h-[44px] min-w-[44px] flex items-center justify-center p-2 rounded-xl bg-primary text-white disabled:opacity-40"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </section>
        </div>
      )}
      </div>

      {errorMsg && (
        <p role="alert" className="text-xs text-accent text-center">
          {errorMsg}
        </p>
      )}

      <p className="text-[10px] text-ink-muted text-center">{copy.disclaimerFooter}</p>

      <CrisisAlertModal
        isOpen={crisisOpen}
        onClose={() => setCrisisOpen(false)}
        message={crisisMessage}
      />

      <ExercisePracticeModal
        activity={previewExercise}
        onClose={() => setPreviewExercise(null)}
        onAddToToday={(id) => handleAddSharedExercise(id)}
      />
    </div>
  );
}

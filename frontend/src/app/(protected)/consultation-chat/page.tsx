"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  Calendar,
  CheckCircle2,
  Clock,
  Info,
  Lock,
  MessageSquare,
  Paperclip,
  PauseCircle,
  RefreshCw,
  Send,
  Share2,
  UserCheck,
} from "lucide-react";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";
import { EmptyState, LoadingSkeleton } from "@/components/ui/EmptyState";
import {
  ChatRichMessageContent,
  type ChatAttachment,
} from "@/components/chat/ChatRichMessageContent";
import { ChatSharePickerModal } from "@/components/chat/ChatSharePickerModal";
import { useRealtimeChat } from "@/hooks/useRealtimeChat";
import {
  finishConsultationSession,
  listConsultationMessages,
  listConsultationRooms,
  sendConsultationMediaMessage,
  sendConsultationMessage,
  type ConsultationMessage,
  type ConsultationRoom,
} from "@/lib/consultationChatApi";
import { formatMmSs } from "@/lib/billingApi";
import { cn, formatDateVi } from "@/lib/utils";
import { COPY_VI } from "../../../../../shared/copy/vi";

const ROOMS_PAGE_SIZE = 20;

export default function ConsultationChatPage() {
  const c = COPY_VI.consultationChat;

  const [rooms, setRooms] = useState<ConsultationRoom[]>([]);
  const [hasMoreRooms, setHasMoreRooms] = useState(false);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [loadingMoreRooms, setLoadingMoreRooms] = useState(false);

  const [selectedRoomId, setSelectedRoomId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ConsultationMessage[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [finishingSession, setFinishingSession] = useState(false);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [sharePickerOpen, setSharePickerOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());

  const bottomRef = useRef<HTMLDivElement>(null);
  const selectedRoomIdRef = useRef<string | null>(null);
  selectedRoomIdRef.current = selectedRoomId;
  const requestedRoomAppliedRef = useRef(false);

  const loadRooms = useCallback(async () => {
    setLoadingRooms(true);
    setErrorMsg(null);
    try {
      const data = await listConsultationRooms(ROOMS_PAGE_SIZE, 0);
      const list = Array.isArray(data) ? data : [];
      setRooms(list);
      setHasMoreRooms(list.length === ROOMS_PAGE_SIZE);
      const requestedRoomParam =
        typeof window !== "undefined" && !requestedRoomAppliedRef.current
          ? new URLSearchParams(window.location.search).get("room")
          : null;
      setSelectedRoomId((prev) => {
        if (requestedRoomParam) {
          const matched = list.find(
            (r) =>
              r.room_id === requestedRoomParam ||
              r.appointment_id === requestedRoomParam ||
              r.active_appointment_id === requestedRoomParam ||
              Boolean(r.appointment_ids?.includes(requestedRoomParam))
          );
          if (matched) {
            requestedRoomAppliedRef.current = true;
            return matched.room_id;
          }
        }
        if (prev && list.some((r) => r.room_id === prev)) return prev;
        return list.length > 0 ? list[0].room_id : null;
      });
    } catch {
      setErrorMsg(c.loadError);
    } finally {
      setLoadingRooms(false);
    }
  }, [c.loadError]);

  const loadMoreRooms = async () => {
    if (loadingMoreRooms || !hasMoreRooms) return;
    setLoadingMoreRooms(true);
    try {
      const next = await listConsultationRooms(ROOMS_PAGE_SIZE, rooms.length);
      const list = Array.isArray(next) ? next : [];
      setRooms((prev) => [...prev, ...list]);
      setHasMoreRooms(list.length === ROOMS_PAGE_SIZE);
    } catch {
      setErrorMsg(c.loadError);
    } finally {
      setLoadingMoreRooms(false);
    }
  };

  const loadMessages = useCallback(
    async (roomId: string, silent = false) => {
      if (!silent) setLoadingMessages(true);
      if (!silent) setErrorMsg(null);
      try {
        const data = await listConsultationMessages(roomId, 50, 0);
        setMessages(Array.isArray(data) ? data : []);
      } catch {
        if (!silent) setErrorMsg(c.loadError);
      } finally {
        if (!silent) setLoadingMessages(false);
      }
    },
    [c.loadError]
  );

  const { isConnected: isRealtimeConnected } = useRealtimeChat({
    onConsultationMessage: (ev) => {
      if (selectedRoomIdRef.current === ev.room_id) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === ev.id)) return prev;
          return [
            ...prev,
            {
              id: ev.id,
              appointment_id: ev.appointment_id,
              sender_role: ev.sender_role,
              sender_display_name: ev.sender_display_name,
              content: ev.content,
              message_type: ev.message_type || "text",
              attachment: (ev.attachment as ChatAttachment | null | undefined) ?? null,
              media_url: ev.media_url ?? null,
              created_at: ev.created_at,
            },
          ];
        });
      }

      setRooms((prev) => {
        const idx = prev.findIndex((r) => r.room_id === ev.room_id);
        if (idx === -1) {
          void loadRooms();
          return prev;
        }
        const target = prev[idx];
        const nextThreadStatus = ev.thread_status || target.thread_status;
        const updated: ConsultationRoom = {
          ...target,
          thread_status: nextThreadStatus,
          can_send: nextThreadStatus === "PAUSED_BETWEEN_SESSIONS" ? false : target.can_send,
          last_message: ev.content,
          last_message_at: ev.created_at,
          message_count: target.message_count + 1,
        };
        return [updated, ...prev.filter((_, i) => i !== idx)];
      });
    },
  });

  useEffect(() => {
    void loadRooms();
  }, [loadRooms]);

  useEffect(() => {
    if (selectedRoomId) {
      void loadMessages(selectedRoomId);
    } else {
      setMessages([]);
    }
  }, [selectedRoomId, loadMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView?.({ behavior: "smooth" });
  }, [messages.length]);

  useEffect(() => {
    const id = setInterval(() => setNowTickMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  // Fallback silent refresh when SSE is temporarily disconnected
  useEffect(() => {
    if (isRealtimeConnected || !selectedRoomId) return;
    const roomId = selectedRoomId;
    const timer = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      void loadMessages(roomId, true);
    }, 4000);
    return () => clearInterval(timer);
  }, [isRealtimeConnected, selectedRoomId, loadMessages]);

  const activeRoom = rooms.find((r) => r.room_id === selectedRoomId) ?? null;

  const activeTimerDisplay = (() => {
    const t = activeRoom?.session_timer;
    if (!t || t.is_ended) return null;
    if (!t.is_started && t.session_type !== "CHAT_FREE") return null;
    const snapTs = t.server_now_utc ? new Date(t.server_now_utc).getTime() : nowTickMs;
    const deltaSec = Math.max(0, Math.floor((nowTickMs - snapTs) / 1000));
    const elapsed = t.elapsed_seconds + (t.is_started || t.is_time_up ? deltaSec : 0);
    const remaining = Math.max(0, t.duration_seconds - elapsed);
    const overtime = Math.max(t.overtime_seconds, Math.max(0, elapsed - t.duration_seconds));
    return {
      isTimeUp: remaining === 0 && (t.is_started || t.is_time_up),
      remaining,
      overtime,
    };
  })();

  const handleFinishChatSession = async () => {
    if (!activeRoom || finishingSession) return;
    setFinishingSession(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const res = await finishConsultationSession(activeRoom.room_id);
      setNoticeMsg(res.banner_message);
      await loadRooms();
      await loadMessages(activeRoom.room_id, true);
    } catch {
      setErrorMsg("Không thể tạm dừng phiên nhắn tin lúc này. Vui lòng thử lại.");
    } finally {
      setFinishingSession(false);
    }
  };

  const handleSendMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !selectedRoomId || uploadingMedia) return;
    setUploadingMedia(true);
    setErrorMsg(null);
    try {
      const created = await sendConsultationMediaMessage(selectedRoomId, file, draft.trim());
      setMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]));
      setRooms((prev) => {
        const target = prev.find((r) => r.room_id === selectedRoomId);
        if (!target) return prev;
        const bumped: ConsultationRoom = {
          ...target,
          last_message: created.content,
          last_message_at: created.created_at,
          message_count: target.message_count + 1,
        };
        return [bumped, ...prev.filter((r) => r.room_id !== selectedRoomId)];
      });
      setDraft("");
    } catch {
      setErrorMsg("Không thể gửi tệp (hỗ trợ ảnh ≤ 10MB, video MP4/MOV/WEBM ≤ 50MB).");
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleShareItem = async (
    messageType: "share_exercise" | "share_post",
    attachment: ChatAttachment
  ) => {
    if (!selectedRoomId) return;
    setErrorMsg(null);
    const created = await sendConsultationMessage(
      selectedRoomId,
      messageType === "share_exercise"
        ? `Chia sẻ bài tập: ${attachment.title || ""}`
        : `Chia sẻ bài viết: ${attachment.title || ""}`,
      { message_type: messageType, attachment }
    );
    setMessages((prev) => (prev.some((m) => m.id === created.id) ? prev : [...prev, created]));
    setRooms((prev) => {
      const target = prev.find((r) => r.room_id === selectedRoomId);
      if (!target) return prev;
      const bumped: ConsultationRoom = {
        ...target,
        last_message: created.content,
        last_message_at: created.created_at,
        message_count: target.message_count + 1,
      };
      return [bumped, ...prev.filter((r) => r.room_id !== selectedRoomId)];
    });
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const content = draft.trim();
    if (!selectedRoomId || !content || sending) return;

    setSending(true);
    setErrorMsg(null);
    try {
      const created = await sendConsultationMessage(selectedRoomId, content);
      setMessages((prev) =>
        prev.some((m) => m.id === created.id) ? prev : [...prev, created]
      );
      setRooms((prev) => {
        const target = prev.find((r) => r.room_id === selectedRoomId);
        if (!target) return prev;
        const bumped: ConsultationRoom = {
          ...target,
          last_message: created.content,
          last_message_at: created.created_at,
          message_count: target.message_count + 1,
        };
        return [bumped, ...prev.filter((r) => r.room_id !== selectedRoomId)];
      });
      setDraft("");
    } catch {
      setErrorMsg(c.sendError);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 py-2 sm:py-4 pb-12">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-5">
        <div className="flex items-center gap-3.5">
          <BrandLogo size="sm" showGlow />
          <div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-ink tracking-tight">
              {c.pageTitle}
            </h1>
            <p className="text-sm text-ink-muted mt-1">{c.pageSubtitle}</p>
          </div>
        </div>
        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <span
            className={cn(
              "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border",
              isRealtimeConnected
                ? "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/25"
                : "bg-surface-muted text-ink-muted border-border"
            )}
          >
            <span
              className={cn(
                "w-2 h-2 rounded-full",
                isRealtimeConnected ? "bg-emerald-500 animate-pulse" : "bg-ink-muted/50"
              )}
            />
            <span>{isRealtimeConnected ? "Trực tiếp" : "Đang kết nối..."}</span>
          </span>
          <Button
            type="button"
            variant="secondary"
            disabled={loadingRooms}
            onClick={() => void loadRooms()}
            className="min-h-[44px] flex items-center gap-2 motion-reduce:transition-none"
          >
            <RefreshCw className="w-4 h-4" />
            <span>{c.refreshBtn}</span>
          </Button>
        </div>
      </header>

      {errorMsg && <Alert variant="warning">{errorMsg}</Alert>}
      {noticeMsg && <Alert variant="info">{noticeMsg}</Alert>}

      {loadingRooms ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-4">
            <LoadingSkeleton lines={5} />
          </div>
          <div className="lg:col-span-8">
            <LoadingSkeleton lines={6} />
          </div>
        </div>
      ) : rooms.length === 0 ? (
        <Card className="p-8 text-center space-y-5">
          <EmptyState title={c.emptyRoomsTitle} description={c.emptyRoomsDesc} />
          <div>
            <Link
              href="/experts"
              className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl gradient-btn-primary text-sm font-semibold"
            >
              <UserCheck className="w-4 h-4" />
              <span>{c.bookExpertBtn}</span>
            </Link>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Rooms Inbox */}
          <Card className="lg:col-span-4 p-5 space-y-4 flex flex-col">
            <h2 className="text-xs font-bold text-ink-muted uppercase tracking-wider px-1">
              {c.roomsTitle} ({rooms.length})
            </h2>

            <div className="space-y-2.5 flex-1">
              {rooms.map((room) => {
                const isSelected = room.room_id === selectedRoomId;
                return (
                  <button
                    key={room.room_id}
                    type="button"
                    onClick={() => setSelectedRoomId(room.room_id)}
                    className={`w-full min-h-[44px] text-left p-4 rounded-2xl border transition-all motion-reduce:transition-none space-y-2 ${
                      isSelected
                        ? "bg-primary/10 border-primary text-ink shadow-sm"
                        : "bg-surface-muted border-border text-ink-muted hover:text-ink hover:border-primary/40"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2.5">
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <span
                          className={cn(
                            "w-2.5 h-2.5 rounded-full shrink-0",
                            room.peer_is_online ? "bg-emerald-500" : "bg-slate-400/50"
                          )}
                          title={room.peer_is_online ? "Đang hoạt động" : "Ngoại tuyến"}
                        />
                        <span className="text-sm font-bold text-ink leading-snug line-clamp-1">
                          {room.peer_display_name}
                        </span>
                      </span>
                      <span
                        className={cn(
                          "text-xs font-semibold px-2.5 py-0.5 rounded-full border shrink-0 whitespace-nowrap",
                          room.can_send
                            ? "bg-primary/10 border-primary/25 text-primary"
                            : "bg-surface border-border text-ink-muted"
                        )}
                      >
                        {room.can_send ? c.statusActive : c.statusClosed}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5 text-xs text-ink-muted">
                      <span className="inline-flex items-center gap-1.5 min-w-0">
                        <Calendar className="w-3.5 h-3.5 shrink-0 text-primary/80" />
                        <span className="truncate">
                          {room.scheduled_time ? formatDateVi(room.scheduled_time) : "—"}
                        </span>
                      </span>
                      <span
                        className={cn(
                          "text-[11px] font-bold px-2 py-0.5 rounded-full border shrink-0 whitespace-nowrap",
                          room.session_type === "CHAT_FREE"
                            ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                            : room.payment_status === "PENDING_PAYMENT"
                              ? "bg-amber-500/15 border-amber-500/35 text-amber-800 dark:text-amber-300"
                              : "bg-sky-500/10 border-sky-500/30 text-sky-800 dark:text-sky-300"
                        )}
                      >
                        {room.session_type === "CHAT_FREE"
                          ? "Miễn phí 0đ"
                          : room.payment_status === "PENDING_PAYMENT"
                            ? "Chờ thanh toán"
                            : room.appointment_status === "in_progress"
                              ? "Đang diễn ra"
                              : room.format === "offline"
                                ? "Offline • Có phí"
                                : "Online • Có phí"}
                      </span>
                    </div>
                    {room.last_message && (
                      <p className="text-xs text-ink-muted line-clamp-2 leading-relaxed pt-0.5">
                        {room.last_message}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>

            {hasMoreRooms && (
              <Button
                type="button"
                variant="secondary"
                disabled={loadingMoreRooms}
                onClick={loadMoreRooms}
                className="w-full min-h-[44px] motion-reduce:transition-none"
              >
                {loadingMoreRooms ? c.loadingMoreBtn : c.loadMoreRoomsBtn}
              </Button>
            )}
          </Card>

          {/* Right Column: Active Encrypted Thread */}
          <Card className="lg:col-span-8 p-4 sm:p-6 flex flex-col min-h-[540px] min-w-0 space-y-5">
            {activeRoom && (
              <>
                <div className="flex flex-col gap-3 border-b border-border pb-4">
                  <div className="flex items-start sm:items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="w-11 h-11 rounded-2xl bg-primary/10 border border-primary/25 flex items-center justify-center shrink-0">
                        <MessageSquare className="w-5 h-5 text-primary" />
                      </div>
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <h2 className="text-base font-bold text-ink truncate max-w-full">
                            {activeRoom.peer_display_name}
                          </h2>
                          {activeRoom.peer_is_verified && (
                            <span className="inline-flex items-center gap-1 text-xs font-semibold text-primary whitespace-nowrap shrink-0">
                              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                              <span>{c.verifiedBadge}</span>
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-ink-muted">
                          {activeRoom.scheduled_time
                            ? formatDateVi(activeRoom.scheduled_time)
                            : "—"}
                        </p>
                      </div>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 min-w-0">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-full border whitespace-nowrap",
                        activeRoom.session_type === "CHAT_FREE"
                          ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                          : activeRoom.format === "offline"
                            ? "bg-amber-500/12 border-amber-500/35 text-amber-800 dark:text-amber-300"
                            : "bg-sky-500/12 border-sky-500/35 text-sky-800 dark:text-sky-300"
                      )}
                    >
                      <span>
                        {activeRoom.session_type === "CHAT_FREE"
                          ? "Nhắn tin hỗ trợ • Miễn phí 0đ"
                          : activeRoom.format === "offline"
                            ? "Tham vấn trực tiếp (Offline)"
                            : "Tham vấn trực tuyến (Online)"}
                      </span>
                    </span>
                    {activeTimerDisplay && (
                      <span
                        className={cn(
                          "inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-full border whitespace-nowrap",
                          activeTimerDisplay.isTimeUp
                            ? "bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-300"
                            : "bg-primary/10 border-primary/30 text-primary"
                        )}
                      >
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {activeTimerDisplay.isTimeUp
                            ? `Hết giờ • +${formatMmSs(activeTimerDisplay.overtime)}`
                            : `Còn ${formatMmSs(activeTimerDisplay.remaining)}`}
                        </span>
                      </span>
                    )}
                    {activeRoom.peer_role === "user" &&
                      activeRoom.session_type === "CHAT_FREE" &&
                      activeRoom.can_send &&
                      activeRoom.thread_status !== "PAUSED_BETWEEN_SESSIONS" && (
                        <Button
                          type="button"
                          variant="secondary"
                          disabled={finishingSession}
                          onClick={() => void handleFinishChatSession()}
                          className="min-h-[38px] text-xs px-3 py-1.5 inline-flex items-center gap-1.5 whitespace-nowrap"
                        >
                          <PauseCircle className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {finishingSession ? "Đang chốt..." : "Đã nhắn tin xong lịch này"}
                          </span>
                        </Button>
                      )}
                    {activeRoom.session_type && activeRoom.session_type !== "CHAT_FREE" && (
                      <Link
                        href={`/appointments/${activeRoom.appointment_id}/checkout`}
                        className={cn(
                          "min-h-[38px] inline-flex items-center gap-1.5 text-xs font-bold px-3.5 py-1.5 rounded-full border transition-colors whitespace-nowrap",
                          activeRoom.payment_status === "PENDING_PAYMENT"
                            ? "bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-300 hover:bg-amber-500/25"
                            : "text-white bg-primary border-primary hover:opacity-95"
                        )}
                      >
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span>
                          {activeRoom.payment_status === "PENDING_PAYMENT"
                            ? activeRoom.peer_role === "professional"
                              ? "Thanh toán Escrow ngay →"
                              : "Xem trạng thái Escrow →"
                            : activeRoom.appointment_status === "in_progress"
                              ? "Phiên đang diễn ra • Xem đồng hồ →"
                              : "Vào phiên & Đồng hồ →"}
                        </span>
                      </Link>
                    )}
                    <span className="inline-flex items-center gap-1.5 text-xs text-ink-muted bg-surface-muted px-3 py-1.5 rounded-full border border-border max-w-full">
                      <Lock className="w-3.5 h-3.5 text-primary shrink-0" />
                      <span className="truncate sm:whitespace-normal">{c.encryptedNotice}</span>
                    </span>
                  </div>
                </div>

                {/* Contextual Escrow Guidance Banner for Paid Pending Appointments */}
                {activeRoom.session_type &&
                  activeRoom.session_type !== "CHAT_FREE" &&
                  activeRoom.payment_status === "PENDING_PAYMENT" && (
                    <div className="rounded-2xl border border-amber-500/35 bg-amber-500/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <p className="text-xs text-ink leading-relaxed">
                        {activeRoom.peer_role === "professional"
                          ? "Lịch tham vấn có phí này đang chờ thanh toán tạm giữ (Escrow). Hoàn tất thanh toán để xác nhận khung giờ và mở đồng hồ phiên."
                          : "Khách hàng chưa hoàn tất thanh toán tạm giữ (Escrow) cho lịch hẹn này."}
                      </p>
                      <Link
                        href={`/appointments/${activeRoom.appointment_id}/checkout`}
                        className="min-h-[40px] inline-flex items-center justify-center px-3.5 py-2 rounded-xl bg-primary text-white text-xs font-bold shrink-0 hover:opacity-95 transition-opacity"
                      >
                        {activeRoom.peer_role === "professional"
                          ? "Thanh toán ngay →"
                          : "Chi tiết Escrow →"}
                      </Link>
                    </div>
                  )}

                {/* Messages List */}
                <div className="flex-1 overflow-y-auto space-y-4 p-4 rounded-2xl bg-surface-muted/45 border border-border/60 min-h-[260px] max-h-[420px]">
                  {loadingMessages ? (
                    <LoadingSkeleton lines={4} />
                  ) : messages.length === 0 ? (
                    <div className="py-8">
                      <EmptyState
                        title={c.emptyMessagesTitle}
                        description={c.emptyMessagesDesc}
                      />
                    </div>
                  ) : (
                    messages.map((msg, idx) => {
                      const prev = idx > 0 ? messages[idx - 1] : null;
                      const dayKey = msg.created_at ? new Date(msg.created_at).toDateString() : "";
                      const prevDayKey = prev?.created_at ? new Date(prev.created_at).toDateString() : "";
                      const showDay = Boolean(dayKey && dayKey !== prevDayKey);
                      const dayLabel = msg.created_at
                        ? dayKey === new Date().toDateString()
                          ? "Hôm nay"
                          : new Date(msg.created_at).toLocaleDateString("vi-VN", {
                              day: "2-digit",
                              month: "2-digit",
                              year: "numeric",
                            })
                        : "";
                      const isSystem =
                        msg.sender_role === "system" || msg.message_type === "system_notice";
                      const isPeer = msg.sender_role === activeRoom.peer_role;
                      return (
                        <React.Fragment key={msg.id}>
                          {showDay && (
                            <div className="flex justify-center my-1.5">
                              <span className="px-3 py-0.5 rounded-full bg-surface border border-border text-[11px] font-semibold text-ink-muted">
                                {dayLabel}
                              </span>
                            </div>
                          )}
                          {isSystem ? (
                            <div className="flex justify-center my-2">
                              <div className="max-w-[90%] inline-flex items-start gap-2 px-4 py-2.5 rounded-2xl bg-surface border border-primary/25 text-xs text-ink-muted leading-relaxed shadow-xs">
                                <Info className="w-4 h-4 text-primary shrink-0 mt-0.5" />
                                <span>{msg.content}</span>
                              </div>
                            </div>
                          ) : (
                            <div
                              className={`flex flex-col ${isPeer ? "items-start" : "items-end"}`}
                            >
                              <div
                                className={`max-w-[80%] px-4 py-3 text-sm leading-relaxed border ${
                                  isPeer
                                    ? "bg-surface border-border text-ink rounded-2xl rounded-bl-md shadow-xs"
                                    : "bg-gradient-to-br from-primary to-primary/85 text-white border-primary/80 rounded-2xl rounded-br-md shadow-md shadow-primary/15"
                                }`}
                              >
                                <p className="text-[11px] font-semibold opacity-80 mb-1">
                                  {msg.sender_display_name}
                                </p>
                                <ChatRichMessageContent
                                  content={msg.content}
                                  messageType={msg.message_type}
                                  attachment={msg.attachment}
                                  mediaUrl={msg.media_url}
                                  isMine={!isPeer}
                                />
                              </div>
                              {msg.created_at && (
                                <span className="text-[11px] text-ink-muted mt-1 px-1">
                                  {formatDateVi(msg.created_at)}
                                  {!isPeer ? " ✓✓" : ""}
                                </span>
                              )}
                            </div>
                          )}
                        </React.Fragment>
                      );
                    })
                  )}
                  <div ref={bottomRef} />
                </div>

                {/* Consultation Summary when available */}
                {(activeRoom.summary_shareable || activeRoom.follow_up_plan) && (
                  <div className="space-y-2 rounded-2xl border border-primary/25 bg-primary/5 p-4 text-sm">
                    <p className="font-bold text-primary">
                      {COPY_VI.appointmentsFlow.expertSummaryTitle}
                    </p>
                    {activeRoom.summary_shareable && (
                      <p className="text-ink leading-relaxed">{activeRoom.summary_shareable}</p>
                    )}
                    {activeRoom.follow_up_plan && (
                      <p className="text-ink-muted leading-relaxed">
                        <strong className="text-ink">
                          {COPY_VI.appointmentsFlow.followUpPlanLabel}
                        </strong>{" "}
                        {activeRoom.follow_up_plan}
                      </p>
                    )}
                  </div>
                )}

                {/* Composer (Text + Image/Video + Share Exercise/Post) */}
                {activeRoom.can_send ? (
                  <form
                    onSubmit={handleSend}
                    className="flex items-center gap-2 pt-4 border-t border-border"
                  >
                    <label
                      title="Gửi ảnh (≤10MB) hoặc video (≤50MB)"
                      className={cn(
                        "w-11 h-11 rounded-xl border border-[var(--border-strong)] bg-surface-muted hover:border-primary hover:text-primary text-ink-muted flex items-center justify-center cursor-pointer shrink-0 transition-colors",
                        uploadingMedia && "opacity-50 pointer-events-none"
                      )}
                    >
                      <Paperclip className="w-4 h-4" />
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,video/quicktime"
                        onChange={handleSendMedia}
                        className="hidden"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() => setSharePickerOpen(true)}
                      title="Chia sẻ bài tập hoặc bài viết"
                      className="w-11 h-11 rounded-xl border border-[var(--border-strong)] bg-surface-muted hover:border-primary hover:text-primary text-ink-muted flex items-center justify-center shrink-0 transition-colors"
                    >
                      <Share2 className="w-4 h-4" />
                    </button>
                    <input
                      type="text"
                      maxLength={1000}
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      placeholder={
                        uploadingMedia ? "Đang tải tệp phương tiện lên..." : c.inputPlaceholder
                      }
                      className="flex-1 min-w-0 min-h-[44px] bg-surface-raised border border-[var(--border-strong)] rounded-xl px-3 sm:px-4 py-2.5 text-sm text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
                    />
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={sending || uploadingMedia || !draft.trim()}
                      className="min-h-[44px] px-3 sm:px-5 flex items-center gap-1.5 sm:gap-2 shrink-0 motion-reduce:transition-none"
                    >
                      <Send className="w-4 h-4 shrink-0" />
                      <span className="hidden sm:inline">{sending ? c.sendingBtn : c.sendBtn}</span>
                    </Button>
                  </form>
                ) : (
                  <div className="rounded-2xl border border-primary/25 bg-primary/5 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-sm font-bold text-ink">
                        {activeRoom.thread_status === "PAUSED_BETWEEN_SESSIONS"
                          ? "Phiên tư vấn đã tạm dừng — lịch sử vẫn được giữ nguyên"
                          : c.readonlyNotice}
                      </p>
                      <p className="text-xs text-ink-muted leading-relaxed">
                        {activeRoom.paused_banner ||
                          "Toàn bộ lịch sử trò chuyện được lưu an toàn và sẽ tự động mở khóa trở lại khi bạn đặt lịch tiếp theo với chuyên gia này."}
                      </p>
                    </div>
                    {activeRoom.peer_role === "professional" && (
                      <Link
                        href={
                          activeRoom.professional_id
                            ? `/experts/${activeRoom.professional_id}`
                            : "/experts"
                        }
                        className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-white text-xs font-bold shrink-0 hover:opacity-95 transition-opacity"
                      >
                        <Calendar className="w-3.5 h-3.5" />
                        <span>Đặt lịch mới với chuyên gia</span>
                      </Link>
                    )}
                  </div>
                )}
              </>
            )}
          </Card>
        </div>
      )}

      <ChatSharePickerModal
        open={sharePickerOpen}
        onClose={() => setSharePickerOpen(false)}
        onShare={handleShareItem}
      />
    </div>
  );
}

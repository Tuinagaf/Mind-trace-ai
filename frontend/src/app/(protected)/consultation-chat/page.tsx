"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Clock,
  Info,
  Lock,
  MapPin,
  MessageSquare,
  Paperclip,
  PauseCircle,
  PlayCircle,
  RefreshCw,
  Send,
  Share2,
  ShieldCheck,
  StopCircle,
  Timer,
  UserCheck,
  Video,
  Wallet,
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
import { ApiError } from "@/lib/apiClient";
import {
  acceptProfessionalAppointment,
  declineProfessionalAppointment,
  formatDateTimeVi,
} from "@/lib/appointmentsApi";
import {
  decideAppointmentOvertime,
  endAppointmentSession,
  formatMmSs,
  formatMoneyVnd,
  getAppointmentSession,
  openAppointmentDispute,
  payAppointmentEscrow,
  payOvertimeInvoice,
  sendSessionHeartbeat,
  startAppointmentSession,
  type SessionTimerSnapshot,
} from "@/lib/billingApi";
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
  const [mobileShowThread, setMobileShowThread] = useState(false);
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

  // In-chat Session Controls State
  const [sessionSnap, setSessionSnap] = useState<SessionTimerSnapshot | null>(null);
  const [snapReceivedAtMs, setSnapReceivedAtMs] = useState(() => Date.now());
  const [sessionBusy, setSessionBusy] = useState(false);
  const [acceptLocInput, setAcceptLocInput] = useState("");
  const [confirmEndOpen, setConfirmEndOpen] = useState(false);
  const [chatDisputeOpen, setChatDisputeOpen] = useState(false);
  const [chatDisputeReason, setChatDisputeReason] = useState("");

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
        const data = await listConsultationMessages(roomId, 100, 0);
        setMessages(Array.isArray(data) ? data : []);
      } catch {
        if (!silent) setErrorMsg(c.loadError);
      } finally {
        if (!silent) setLoadingMessages(false);
      }
    },
    [c.loadError]
  );

  const roomsRef = useRef<ConsultationRoom[]>([]);
  roomsRef.current = rooms;

  const { isConnected: isRealtimeConnected } = useRealtimeChat({
    onConsultationMessage: (ev) => {
      const activeRoom = roomsRef.current.find((r) => r.room_id === selectedRoomIdRef.current);
      const matchesSelected =
        Boolean(selectedRoomIdRef.current) &&
        (selectedRoomIdRef.current === ev.room_id ||
          (activeRoom?.thread_id && ev.thread_id && activeRoom.thread_id === ev.thread_id) ||
          Boolean(activeRoom?.appointment_ids?.includes(ev.appointment_id)));
      if (matchesSelected) {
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
        const idx = prev.findIndex(
          (r) =>
            r.room_id === ev.room_id ||
            (r.thread_id && ev.thread_id && r.thread_id === ev.thread_id) ||
            Boolean(r.appointment_ids?.includes(ev.appointment_id))
        );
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
    onSessionStateUpdated: (ev) => {
      const active = roomsRef.current.find((r) => r.room_id === selectedRoomIdRef.current);
      if (
        active &&
        (active.appointment_id === ev.appointment_id ||
          active.active_appointment_id === ev.appointment_id)
      ) {
        void getAppointmentSession(ev.appointment_id)
          .then((snap) => {
            setSessionSnap(snap);
            setSnapReceivedAtMs(Date.now());
          })
          .catch(() => {});
      }
      void loadRooms();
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

  const refreshSessionSnap = useCallback(async (appointmentId: string) => {
    try {
      const snap = await getAppointmentSession(appointmentId);
      setSessionSnap(snap);
      setSnapReceivedAtMs(Date.now());
    } catch {
      setSessionSnap(null);
    }
  }, []);

  useEffect(() => {
    setConfirmEndOpen(false);
    setChatDisputeOpen(false);
    if (activeRoom?.appointment_id) {
      setAcceptLocInput(activeRoom.location_text || "");
      void refreshSessionSnap(activeRoom.appointment_id);
    } else {
      setSessionSnap(null);
    }
  }, [activeRoom?.appointment_id, activeRoom?.location_text, refreshSessionSnap]);

  // 8s lightweight session sync while appointment is open (covers WAITING_PEER & start window opening)
  useEffect(() => {
    if (!activeRoom?.appointment_id || sessionSnap?.is_ended) return;
    const aptId = activeRoom.appointment_id;
    const id = setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
      void refreshSessionSnap(aptId);
    }, 8000);
    return () => clearInterval(id);
  }, [activeRoom?.appointment_id, sessionSnap?.is_ended, refreshSessionSnap]);

  // 20s heartbeat ONLY for live ONLINE sessions while chatting (never for Offline in-person meetings)
  useEffect(() => {
    if (
      !activeRoom?.appointment_id ||
      !sessionSnap ||
      !sessionSnap.is_started ||
      sessionSnap.is_ended ||
      sessionSnap.delivery_mode === "offline"
    ) {
      return;
    }
    const aptId = activeRoom.appointment_id;
    const id = setInterval(() => {
      void sendSessionHeartbeat(aptId)
        .then((next) => {
          setSessionSnap(next);
          setSnapReceivedAtMs(Date.now());
        })
        .catch(() => {});
    }, 20000);
    return () => clearInterval(id);
  }, [activeRoom?.appointment_id, sessionSnap?.is_started, sessionSnap?.is_ended, sessionSnap?.delivery_mode]);

  const effectiveTimer = sessionSnap || activeRoom?.session_timer || null;

  const activeTimerDisplay = (() => {
    const t = effectiveTimer;
    if (!t || t.is_ended) return null;
    if (!t.is_started && t.session_type !== "CHAT_FREE") return null;
    const deltaSec = Math.max(0, Math.floor((nowTickMs - snapReceivedAtMs) / 1000));
    const elapsed = t.elapsed_seconds + (t.is_started || t.is_time_up ? deltaSec : 0);
    const remaining = Math.max(0, t.duration_seconds - elapsed);
    const overtime = Math.max(t.overtime_seconds, Math.max(0, elapsed - t.duration_seconds));
    return {
      isTimeUp: remaining === 0 && (t.is_started || t.is_time_up),
      elapsed,
      remaining,
      overtime,
    };
  })();

  const handleInChatAccept = async () => {
    if (!activeRoom || sessionBusy) return;
    const isOffline = activeRoom.delivery_mode === "offline" || activeRoom.format === "offline";
    if (isOffline && !acceptLocInput.trim()) {
      setErrorMsg("Lịch trực tiếp (Offline) bắt buộc nhập địa điểm gặp mặt trước khi chấp nhận.");
      return;
    }
    setSessionBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await acceptProfessionalAppointment(activeRoom.appointment_id, {
        location_text: acceptLocInput.trim() || "Phòng tham vấn trực tuyến Mind Trace",
      });
      setNoticeMsg("Đã chấp nhận lịch hẹn ngay trong phòng chat!");
      await Promise.all([loadRooms(), refreshSessionSnap(activeRoom.appointment_id)]);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Không thể chấp nhận lịch hẹn lúc này.");
    } finally {
      setSessionBusy(false);
    }
  };

  const handleInChatDecline = async () => {
    if (!activeRoom || sessionBusy) return;
    setSessionBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await declineProfessionalAppointment(activeRoom.appointment_id, {
        reason: "Khung giờ này hiện không phù hợp, vui lòng chọn khung giờ khác.",
      });
      setNoticeMsg("Đã từ chối lịch hẹn và hoàn trả khung giờ.");
      await loadRooms();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Không thể từ chối lịch hẹn lúc này.");
    } finally {
      setSessionBusy(false);
    }
  };

  const handleInChatPayEscrow = async () => {
    if (!activeRoom || sessionBusy) return;
    setSessionBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await payAppointmentEscrow(activeRoom.appointment_id, "BANK_QR_ADMIN");
      setNoticeMsg(
        "Đã thanh toán tạm giữ Escrow (HELD_IN_ESCROW) thành công! Khi đến giờ hẹn, cả hai bấm 'Xác nhận tham gia & Bắt đầu phiên' ngay tại đây."
      );
      await Promise.all([loadRooms(), refreshSessionSnap(activeRoom.appointment_id)]);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Không thể thanh toán Escrow lúc này.");
    } finally {
      setSessionBusy(false);
    }
  };

  const handleInChatStartSession = async () => {
    if (!activeRoom || sessionBusy) return;
    setSessionBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const next = await startAppointmentSession(activeRoom.appointment_id);
      setSessionSnap(next);
      setSnapReceivedAtMs(Date.now());
      setNoticeMsg(
        next.both_joined
          ? "Cả hai bên đã xác nhận tham gia! Đồng hồ phiên đang chạy và Escrow đã giải ngân an toàn."
          : "Đã ghi nhận xác nhận tham gia của bạn — đang chờ bên còn lại bấm để bắt đầu tính giờ."
      );
      await Promise.all([loadRooms(), loadMessages(activeRoom.room_id, true)]);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Chưa đến giờ mở phiên tham vấn.");
    } finally {
      setSessionBusy(false);
    }
  };

  const handleInChatEndSession = async () => {
    if (!activeRoom || sessionBusy) return;
    setSessionBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const next = await endAppointmentSession(activeRoom.appointment_id);
      setSessionSnap(next);
      setConfirmEndOpen(false);
      setNoticeMsg(
        next.ended_early
          ? "Phiên đã kết thúc sớm hơn thời lượng đặt. Chi tiết đã lưu tại mục Tổng quan phiên."
          : "Đã kết thúc phiên tham vấn và chốt thời lượng thực tế."
      );
      await Promise.all([loadRooms(), loadMessages(activeRoom.room_id, true)]);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Không thể kết thúc phiên lúc này.");
    } finally {
      setSessionBusy(false);
    }
  };

  const handleInChatDecideOvertime = async (action: "CHARGE" | "WAIVE") => {
    if (!activeRoom || sessionBusy) return;
    setSessionBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const next = await decideAppointmentOvertime(activeRoom.appointment_id, { action });
      setSessionSnap(next);
      setNoticeMsg(
        action === "CHARGE"
          ? "Đã xuất hóa đơn phí quá giờ theo mức chuẩn cho người dùng."
          : "Đã miễn phí thời gian phát sinh cho buổi tham vấn này."
      );
      await loadRooms();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Không thể chốt phí quá giờ.");
    } finally {
      setSessionBusy(false);
    }
  };

  const handleInChatPayOvertime = async (invoiceId: string) => {
    if (!activeRoom || sessionBusy) return;
    setSessionBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await payOvertimeInvoice(invoiceId, "DEMO_WALLET");
      setNoticeMsg("Đã thanh toán hóa đơn quá giờ! Tài khoản đặt lịch đã được mở khóa.");
      await Promise.all([loadRooms(), refreshSessionSnap(activeRoom.appointment_id)]);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Không thể thanh toán hóa đơn quá giờ.");
    } finally {
      setSessionBusy(false);
    }
  };

  const handleInChatDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRoom || sessionBusy || chatDisputeReason.trim().length < 10) return;
    setSessionBusy(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      await openAppointmentDispute(activeRoom.appointment_id, {
        dispute_type: "SESSION_QUALITY",
        reason: chatDisputeReason.trim(),
      });
      setChatDisputeOpen(false);
      setChatDisputeReason("");
      setNoticeMsg(
        "Đã gửi khiếu nại đến Quản trị viên (Ops Admin). Hồ sơ tranh chấp đã được ghi nhận để bảo vệ quyền lợi của bạn."
      );
      await loadRooms();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : "Không thể gửi khiếu nại lúc này.");
    } finally {
      setSessionBusy(false);
    }
  };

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
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError && err.message
          ? err.message
          : "Không thể tạm dừng phiên nhắn tin lúc này. Vui lòng thử lại."
      );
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
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError && err.message
          ? err.message
          : "Không thể gửi tệp (hỗ trợ ảnh ≤ 10MB, video MP4/MOV/WEBM ≤ 50MB)."
      );
    } finally {
      setUploadingMedia(false);
    }
  };

  const handleShareItem = async (
    messageType: "share_exercise" | "share_post" | "share_expert",
    attachment: ChatAttachment
  ) => {
    if (!selectedRoomId) return;
    setErrorMsg(null);
    const shareText =
      messageType === "share_exercise"
        ? `Chia sẻ bài tập: ${attachment.title || ""}`
        : messageType === "share_expert"
        ? `Giới thiệu chuyên gia: ${attachment.full_name || attachment.title || ""}`
        : `Chia sẻ bài viết: ${attachment.title || ""}`;
    const created = await sendConsultationMessage(
      selectedRoomId,
      shareText,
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
    } catch (err) {
      setErrorMsg(err instanceof ApiError && err.message ? err.message : c.sendError);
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
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-6 items-start">
          {/* Left Column: Rooms Inbox */}
          <Card
            className={cn(
              "lg:col-span-5 xl:col-span-4 p-4 sm:p-5 space-y-4 flex-col",
              mobileShowThread && activeRoom ? "hidden lg:flex" : "flex"
            )}
          >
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
                    onClick={() => {
                      setSelectedRoomId(room.room_id);
                      setMobileShowThread(true);
                    }}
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
          <Card
            className={cn(
              "lg:col-span-7 xl:col-span-8 p-4 sm:p-6 flex-col min-h-[420px] lg:min-h-[540px] min-w-0 space-y-4 sm:space-y-5",
              mobileShowThread && activeRoom ? "flex" : "hidden lg:flex"
            )}
          >
            {activeRoom && (
              <>
                <div className="flex flex-col gap-3 border-b border-border pb-4">
                  <div className="flex items-start sm:items-center justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2.5 sm:gap-3 min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => setMobileShowThread(false)}
                        aria-label="Quay lại danh sách phòng chat"
                        className="lg:hidden min-h-[38px] min-w-[38px] rounded-xl border border-border bg-surface-muted flex items-center justify-center text-ink hover:border-primary shrink-0"
                      >
                        <ArrowLeft className="w-4 h-4" />
                      </button>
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
                        <p className="text-xs text-ink-muted flex items-center gap-1.5">
                          <Lock className="w-3 h-3 text-primary shrink-0" />
                          <span>
                            {activeRoom.scheduled_time
                              ? formatDateVi(activeRoom.scheduled_time)
                              : "—"}{" "}
                            • {c.encryptedNotice}
                          </span>
                        </p>
                      </div>
                    </div>
                  </div>
                  {/* Embedded In-Chat Session Control Dock */}
                  {(() => {
                    const isExpertViewer = activeRoom.peer_role === "user";
                    const isFreeChat = activeRoom.session_type === "CHAT_FREE";
                    const isOffline =
                      effectiveTimer?.delivery_mode === "offline" ||
                      activeRoom.delivery_mode === "offline" ||
                      activeRoom.format === "offline";
                    const isPendingPayment =
                      !isFreeChat && activeRoom.payment_status === "PENDING_PAYMENT";
                    const canStartNow = effectiveTimer?.can_start_now ?? activeRoom.can_start_now ?? false;
                    const canFinishChatNow =
                      effectiveTimer?.can_finish_chat_now ?? activeRoom.can_finish_chat_now ?? canStartNow;
                    const startBlockCode = effectiveTimer?.start_block_code ?? activeRoom.start_block_code ?? null;
                    const startBlockedReason =
                      effectiveTimer?.start_blocked_reason ?? activeRoom.start_blocked_reason ?? null;
                    const opensAt = effectiveTimer?.start_window_opens_at ?? activeRoom.start_window_opens_at;
                    const alreadyJoinedByMe = isExpertViewer
                      ? Boolean(effectiveTimer?.expert_joined_session_at)
                      : Boolean(effectiveTimer?.user_joined_session_at);
                    const isLiveStarted = Boolean(effectiveTimer?.is_started && !effectiveTimer?.is_ended);
                    const isTerminalNoShow =
                      activeRoom.appointment_status === "expired_no_show" ||
                      activeRoom.appointment_status === "user_no_show" ||
                      activeRoom.appointment_status === "expert_no_show";
                    const isEnded = Boolean(
                      effectiveTimer?.is_ended ||
                        activeRoom.appointment_status === "completed" ||
                        isTerminalNoShow
                    );
                    const endedEarly = Boolean(effectiveTimer?.ended_early || activeRoom.ended_early);

                    return (
                      <div className="rounded-2xl border border-primary/25 bg-surface-muted/50 p-3.5 space-y-3">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className={cn(
                                "inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full border whitespace-normal sm:whitespace-nowrap text-left max-w-full",
                                isFreeChat
                                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-700 dark:text-emerald-300"
                                  : isOffline
                                    ? "bg-amber-500/12 border-amber-500/35 text-amber-800 dark:text-amber-300"
                                    : "bg-sky-500/12 border-sky-500/35 text-sky-800 dark:text-sky-300"
                              )}
                            >
                              {isOffline && !isFreeChat ? (
                                <MapPin className="w-3.5 h-3.5 shrink-0" />
                              ) : (
                                <Video className="w-3.5 h-3.5 shrink-0" />
                              )}
                              <span>
                                {isFreeChat
                                  ? "Nhắn tin hỗ trợ • Miễn phí 0đ"
                                  : isOffline
                                    ? "Offline • Gặp trực tiếp (Tính giờ trực tiếp)"
                                    : "Online • Tham vấn trực tuyến"}
                              </span>
                            </span>

                            {activeTimerDisplay && (
                              <span
                                className={cn(
                                  "inline-flex items-center gap-1.5 text-xs font-bold px-3 py-1 rounded-full border whitespace-nowrap tabular-nums",
                                  activeTimerDisplay.isTimeUp
                                    ? "bg-amber-500/15 border-amber-500/40 text-amber-800 dark:text-amber-300"
                                    : "bg-primary/15 border-primary/35 text-primary"
                                )}
                              >
                                <Timer className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  {activeTimerDisplay.isTimeUp
                                    ? `Quá giờ +${formatMmSs(activeTimerDisplay.overtime)}`
                                    : `Còn ${formatMmSs(activeTimerDisplay.remaining)}`}
                                </span>
                              </span>
                            )}
                          </div>

                          <Link
                            href="/sessions"
                            className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline whitespace-nowrap"
                          >
                            <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                            <span>Tổng quan phiên →</span>
                          </Link>
                        </div>

                        {activeRoom.location_text && (
                          <p className="text-xs text-ink-muted flex items-center gap-1.5">
                            {isOffline ? (
                              <MapPin className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                            ) : (
                              <Video className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                            )}
                            <span className="truncate">
                              <strong>{isOffline ? "Địa điểm gặp:" : "Phòng / Link:"}</strong>{" "}
                              {activeRoom.location_text}
                            </span>
                          </p>
                        )}

                        {/* 1. Expert inline Accept / Decline when requested */}
                        {isExpertViewer && activeRoom.appointment_status === "requested" && (
                          <div className="space-y-2.5 pt-1">
                            {isOffline && (
                              <input
                                type="text"
                                value={acceptLocInput}
                                onChange={(e) => setAcceptLocInput(e.target.value)}
                                placeholder="Nhập địa điểm gặp mặt (bắt buộc cho lịch Offline)..."
                                className="w-full min-h-[40px] rounded-xl border border-border bg-surface px-3 text-xs text-ink"
                              />
                            )}
                            <div className="flex flex-wrap items-center gap-2">
                              <Button
                                type="button"
                                variant="primary"
                                disabled={sessionBusy}
                                onClick={() => void handleInChatAccept()}
                                className="min-h-[40px] text-xs"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5 mr-1.5" />
                                Chấp nhận lịch hẹn này
                              </Button>
                              <Button
                                type="button"
                                variant="secondary"
                                disabled={sessionBusy}
                                onClick={() => void handleInChatDecline()}
                                className="min-h-[40px] text-xs border border-strong"
                              >
                                Từ chối lịch
                              </Button>
                            </div>
                          </div>
                        )}

                        {/* 2. Paid Pending Payment -> Inline Escrow Pay Button */}
                        {isPendingPayment && activeRoom.appointment_status !== "cancelled" && activeRoom.appointment_status !== "declined" && (
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 p-3">
                            <p className="text-xs text-ink leading-relaxed">
                              {isExpertViewer
                                ? `Khách hàng chưa hoàn tất thanh toán tạm giữ Escrow (${formatMoneyVnd(activeRoom.price_vnd || 0)}).`
                                : `Cần thanh toán tạm giữ an toàn ${formatMoneyVnd(activeRoom.price_vnd || 0)} vào Ví Escrow để xác nhận lịch và mở phiên.`}
                            </p>
                            {!isExpertViewer ? (
                              <div className="flex flex-wrap items-center gap-2 shrink-0">
                                <Button
                                  type="button"
                                  variant="primary"
                                  disabled={sessionBusy}
                                  onClick={() => void handleInChatPayEscrow()}
                                  className="min-h-[40px] text-xs"
                                >
                                  <Wallet className="w-3.5 h-3.5 mr-1.5" />
                                  {sessionBusy ? "Đang xử lý..." : "Thanh toán Escrow ngay"}
                                </Button>
                                <Link
                                  href={`/appointments/${activeRoom.appointment_id}/checkout`}
                                  className="min-h-[40px] inline-flex items-center px-3 rounded-xl border border-border bg-surface text-xs font-semibold text-ink hover:border-primary"
                                >
                                  Chi tiết
                                </Link>
                              </div>
                            ) : (
                              <Link
                                href={`/appointments/${activeRoom.appointment_id}/checkout`}
                                className="min-h-[38px] inline-flex items-center px-3 rounded-xl border border-border bg-surface text-xs font-bold text-ink shrink-0"
                              >
                                Xem Escrow →
                              </Link>
                            )}
                          </div>
                        )}

                        {startBlockedReason &&
                          (startBlockCode === "WINDOW_EXPIRED" || startBlockCode === "NO_SHOW") && (
                            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs font-semibold text-amber-800 dark:text-amber-200 flex items-start gap-2">
                              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                              <span>{startBlockedReason}</span>
                            </div>
                          )}

                        {/* 3. Paid Active Session: 2-Way Start (Time-Window Guarded) & End Directly Inside Chat */}
                        {!isFreeChat && !isPendingPayment && !isEnded && activeRoom.appointment_status !== "cancelled" && activeRoom.appointment_status !== "declined" && (
                          <div className="space-y-2.5">
                            <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold">
                              <span
                                className={cn(
                                  "px-2.5 py-1 rounded-lg border",
                                  effectiveTimer?.user_joined_session_at
                                    ? "bg-primary/10 border-primary/30 text-primary"
                                    : "bg-surface border-border text-ink-muted"
                                )}
                              >
                                Người dùng: {effectiveTimer?.user_joined_session_at ? "✓ Đã sẵn sàng" : "Chưa bấm"}
                              </span>
                              <span
                                className={cn(
                                  "px-2.5 py-1 rounded-lg border",
                                  effectiveTimer?.expert_joined_session_at
                                    ? "bg-primary/10 border-primary/30 text-primary"
                                    : "bg-surface border-border text-ink-muted"
                                )}
                              >
                                Chuyên gia: {effectiveTimer?.expert_joined_session_at ? "✓ Đã sẵn sàng" : "Chưa bấm"}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              {!isLiveStarted ? (
                                startBlockCode === "WINDOW_EXPIRED" || startBlockCode === "NO_SHOW" ? null : (
                                  <Button
                                    type="button"
                                    variant="primary"
                                    disabled={sessionBusy || alreadyJoinedByMe || !canStartNow}
                                    onClick={() => void handleInChatStartSession()}
                                    className="min-h-[40px] text-xs"
                                  >
                                    <PlayCircle className="w-4 h-4 mr-1.5 shrink-0" />
                                    <span>
                                      {alreadyJoinedByMe
                                        ? "Đã xác nhận — Chờ bên còn lại"
                                        : !canStartNow
                                          ? startBlockCode === "TOO_EARLY" && opensAt
                                            ? `Chưa đến giờ (Mở lúc ${formatDateTimeVi(opensAt)})`
                                            : startBlockedReason || "Chưa thể mở phiên lúc này"
                                          : "Xác nhận tham gia & Bắt đầu phiên"}
                                    </span>
                                  </Button>
                                )
                              ) : !confirmEndOpen ? (
                                <Button
                                  type="button"
                                  variant="secondary"
                                  disabled={sessionBusy}
                                  onClick={() => setConfirmEndOpen(true)}
                                  className="min-h-[40px] text-xs border border-strong"
                                >
                                  <StopCircle className="w-4 h-4 mr-1.5 shrink-0" />
                                  <span>Kết thúc phiên &amp; Chốt giờ</span>
                                </Button>
                              ) : (
                                <div className="w-full rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 space-y-2">
                                  <p className="text-xs text-ink font-semibold">
                                    {activeTimerDisplay && !activeTimerDisplay.isTimeUp
                                      ? `Phiên vẫn còn ${formatMmSs(activeTimerDisplay.remaining)} trong gói đã đặt. Bạn có chắc muốn kết thúc sớm? (Hệ thống sẽ ghi nhận 'Kết thúc sớm' và cho phép người dùng phản hồi/khiếu nại).`
                                      : "Xác nhận kết thúc phiên tham vấn và chốt thời lượng thực tế?"}
                                  </p>
                                  <div className="flex flex-wrap gap-2">
                                    <Button
                                      type="button"
                                      variant="primary"
                                      disabled={sessionBusy}
                                      onClick={() => void handleInChatEndSession()}
                                      className="min-h-[38px] text-xs"
                                    >
                                      Xác nhận kết thúc
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="secondary"
                                      onClick={() => setConfirmEndOpen(false)}
                                      className="min-h-[38px] text-xs"
                                    >
                                      Tiếp tục phiên
                                    </Button>
                                  </div>
                                </div>
                              )}

                              <Link
                                href={`/appointments/${activeRoom.appointment_id}/checkout`}
                                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 rounded-xl border border-border bg-surface text-xs font-semibold text-ink hover:border-primary"
                              >
                                <Clock className="w-3.5 h-3.5 text-primary" />
                                <span>Escrow &amp; Đồng hồ lớn</span>
                              </Link>
                            </div>
                          </div>
                        )}

                        {/* 4. Free Chat Expert 1-click Finish (Time-Window Guarded ONLY against TOO_EARLY) */}
                        {isExpertViewer &&
                          isFreeChat &&
                          activeRoom.can_send &&
                          activeRoom.thread_status !== "PAUSED_BETWEEN_SESSIONS" && (
                            <div className="flex flex-wrap items-center gap-2">
                              <Button
                                type="button"
                                variant="secondary"
                                disabled={finishingSession || !canFinishChatNow}
                                onClick={() => void handleFinishChatSession()}
                                className="min-h-[40px] text-xs px-3 py-1.5 inline-flex items-center gap-1.5 whitespace-normal sm:whitespace-nowrap text-left max-w-full border border-strong"
                              >
                                <PauseCircle className="w-3.5 h-3.5 shrink-0" />
                                <span>
                                  {finishingSession
                                    ? "Đang chốt..."
                                    : !canFinishChatNow
                                      ? "Chưa đến giờ lịch (chưa thể chốt)"
                                      : "Đã nhắn tin xong lịch này"}
                                </span>
                              </Button>
                            </div>
                          )}

                        {/* 5. Post-End Inline Overtime Decision (Expert) / Pay Overtime (User) / Early-End Recourse */}
                        {!isFreeChat && isEnded && effectiveTimer?.overtime_status === "PENDING_EXPERT_DECISION" && isExpertViewer && (
                          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 flex flex-wrap items-center justify-between gap-2">
                            <p className="text-xs font-semibold text-ink">
                              Phát sinh quá giờ ({formatMmSs(effectiveTimer.overtime_seconds)}) • Gợi ý:{" "}
                              <strong>{formatMoneyVnd(effectiveTimer.overtime_quote.suggested_amount_vnd)}</strong>
                            </p>
                            <div className="flex flex-wrap gap-2">
                              <Button
                                type="button"
                                variant="primary"
                                disabled={sessionBusy}
                                onClick={() => void handleInChatDecideOvertime("CHARGE")}
                                className="min-h-[36px] text-xs"
                              >
                                Tính thêm tiền
                              </Button>
                              <Button
                                type="button"
                                variant="secondary"
                                disabled={sessionBusy}
                                onClick={() => void handleInChatDecideOvertime("WAIVE")}
                                className="min-h-[36px] text-xs"
                              >
                                Miễn phí dư
                              </Button>
                            </div>
                          </div>
                        )}

                        {!isFreeChat &&
                          !isExpertViewer &&
                          effectiveTimer?.overtime_invoice?.status === "UNPAID_OVERTIME" && (
                            <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 p-3 flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs font-semibold text-ink">
                                Có hóa đơn phí quá giờ chưa thanh toán:{" "}
                                <strong>{formatMoneyVnd(effectiveTimer.overtime_invoice.final_amount_vnd)}</strong>
                              </p>
                              <Button
                                type="button"
                                variant="primary"
                                disabled={sessionBusy}
                                onClick={() =>
                                  void handleInChatPayOvertime(effectiveTimer.overtime_invoice!.id)
                                }
                                className="min-h-[36px] text-xs"
                              >
                                Thanh toán ngay
                              </Button>
                            </div>
                          )}

                        {!isFreeChat && !isExpertViewer && isEnded && (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                            <span className="text-xs text-ink-muted">
                              {endedEarly
                                ? "Phiên đã kết thúc sớm — bạn có thể gửi khiếu nại hoàn tiền hoặc xem chi tiết & đánh giá."
                                : "Phiên tham vấn đã hoàn tất — bạn có thể xem chi tiết và gửi đánh giá."}
                            </span>
                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                href="/sessions"
                                className="min-h-[36px] inline-flex items-center px-3 rounded-xl bg-primary text-[var(--primary-foreground)] text-xs font-bold"
                              >
                                Chi tiết &amp; Đánh giá
                              </Link>
                              {!activeRoom.has_open_dispute && (
                                <Button
                                  type="button"
                                  variant="secondary"
                                  onClick={() => setChatDisputeOpen((v) => !v)}
                                  className="min-h-[36px] text-xs border border-strong"
                                >
                                  <AlertTriangle className="w-3.5 h-3.5 mr-1" />
                                  Khiếu nại kết thúc sớm
                                </Button>
                              )}
                            </div>
                          </div>
                        )}

                        {chatDisputeOpen && (
                          <form onSubmit={handleInChatDispute} className="space-y-2 pt-2 border-t border-border">
                            <textarea
                              rows={2}
                              required
                              minLength={10}
                              value={chatDisputeReason}
                              onChange={(e) => setChatDisputeReason(e.target.value)}
                              placeholder="Mô tả sự cố (ví dụ: chuyên gia tự ý ngắt phiên khi chưa hết giờ) — tối thiểu 10 ký tự..."
                              className="w-full rounded-xl border border-border bg-surface p-2.5 text-xs text-ink"
                            />
                            <div className="flex justify-end gap-2">
                              <Button
                                type="button"
                                variant="secondary"
                                onClick={() => setChatDisputeOpen(false)}
                                className="min-h-[36px] text-xs"
                              >
                                Hủy
                              </Button>
                              <Button
                                type="submit"
                                variant="primary"
                                disabled={sessionBusy || chatDisputeReason.trim().length < 10}
                                className="min-h-[36px] text-xs"
                              >
                                Gửi khiếu nại
                              </Button>
                            </div>
                          </form>
                        )}
                      </div>
                    );
                  })()}
                </div>

                {/* Messages List */}
                <div className="flex-1 overflow-y-auto space-y-4 p-2.5 sm:p-4 rounded-2xl bg-surface-muted/45 border border-border/60 min-h-[240px] max-h-[50dvh] lg:max-h-[420px]">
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
                                className={`max-w-[90%] sm:max-w-[80%] px-3.5 sm:px-4 py-2.5 sm:py-3 text-sm leading-relaxed border ${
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
                    className="flex items-center gap-1.5 sm:gap-2 pt-3 sm:pt-4 border-t border-border"
                  >
                    <label
                      title="Gửi ảnh (≤10MB) hoặc video (≤50MB)"
                      className={cn(
                        "w-9 h-9 sm:w-11 sm:h-11 rounded-xl border border-[var(--border-strong)] bg-surface-muted hover:border-primary hover:text-primary text-ink-muted flex items-center justify-center cursor-pointer shrink-0 transition-colors",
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
                      className="w-9 h-9 sm:w-11 sm:h-11 rounded-xl border border-[var(--border-strong)] bg-surface-muted hover:border-primary hover:text-primary text-ink-muted flex items-center justify-center shrink-0 transition-colors"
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
                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <Link
                          href="/sessions"
                          className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl border border-strong bg-surface text-ink text-xs font-bold hover:border-primary"
                        >
                          <ShieldCheck className="w-3.5 h-3.5 text-primary" />
                          <span>Tổng quan &amp; Đánh giá</span>
                        </Link>
                        <Link
                          href={
                            activeRoom.professional_id
                              ? `/experts/${activeRoom.professional_id}`
                              : "/experts"
                          }
                          className="min-h-[42px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-[var(--primary-foreground)] text-xs font-bold hover:opacity-95 transition-opacity"
                        >
                          <Calendar className="w-3.5 h-3.5" />
                          <span>Đặt lịch mới</span>
                        </Link>
                      </div>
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

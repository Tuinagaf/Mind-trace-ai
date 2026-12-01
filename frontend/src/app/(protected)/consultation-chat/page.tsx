"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Calendar,
  CheckCircle2,
  Lock,
  MessageSquare,
  RefreshCw,
  Send,
  UserCheck,
} from "lucide-react";
import { BrandLogo } from "@/components/ui/BrandLogo";
import { Card } from "@/components/ui/Card";
import { Button } from "@/components/ui/Button";
import { Alert } from "@/components/ui/Alert";
import { EmptyState, LoadingSkeleton } from "@/components/ui/EmptyState";
import {
  listConsultationMessages,
  listConsultationRooms,
  sendConsultationMessage,
  type ConsultationMessage,
  type ConsultationRoom,
} from "@/lib/consultationChatApi";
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
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadRooms = useCallback(async () => {
    setLoadingRooms(true);
    setErrorMsg(null);
    try {
      const data = await listConsultationRooms(ROOMS_PAGE_SIZE, 0);
      const list = Array.isArray(data) ? data : [];
      setRooms(list);
      setHasMoreRooms(list.length === ROOMS_PAGE_SIZE);
      setSelectedRoomId((prev) => {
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
    async (roomId: string) => {
      setLoadingMessages(true);
      setErrorMsg(null);
      try {
        const data = await listConsultationMessages(roomId, 50, 0);
        setMessages(Array.isArray(data) ? data : []);
      } catch {
        setErrorMsg(c.loadError);
      } finally {
        setLoadingMessages(false);
      }
    },
    [c.loadError]
  );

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

  const activeRoom = rooms.find((r) => r.room_id === selectedRoomId) ?? null;

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const content = draft.trim();
    if (!selectedRoomId || !content || sending) return;

    setSending(true);
    setErrorMsg(null);
    try {
      const created = await sendConsultationMessage(selectedRoomId, content);
      setMessages((prev) => [...prev, created]);
      setRooms((prev) =>
        prev.map((r) =>
          r.room_id === selectedRoomId
            ? {
                ...r,
                last_message: created.content,
                last_message_at: created.created_at,
                message_count: r.message_count + 1,
              }
            : r
        )
      );
      setDraft("");
    } catch {
      setErrorMsg(c.sendError);
    } finally {
      setSending(false);
    }
  };

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 pb-12">
      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border pb-4">
        <div className="flex items-center gap-3">
          <BrandLogo size="sm" showGlow />
          <div>
            <h1 className="text-2xl font-bold text-ink">{c.pageTitle}</h1>
            <p className="text-xs text-ink-muted mt-0.5">{c.pageSubtitle}</p>
          </div>
        </div>
        <Button
          type="button"
          variant="secondary"
          disabled={loadingRooms}
          onClick={() => void loadRooms()}
          className="min-h-[44px] flex items-center gap-1.5 motion-reduce:transition-none"
        >
          <RefreshCw className="w-4 h-4" />
          <span>{c.refreshBtn}</span>
        </Button>
      </header>

      {errorMsg && <Alert variant="warning">{errorMsg}</Alert>}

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
        <Card className="p-8 text-center space-y-4">
          <EmptyState title={c.emptyRoomsTitle} description={c.emptyRoomsDesc} />
          <div>
            <Link
              href="/experts"
              className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 rounded-xl gradient-btn-primary text-xs font-semibold"
            >
              <UserCheck className="w-4 h-4" />
              <span>{c.bookExpertBtn}</span>
            </Link>
          </div>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Left Column: Rooms Inbox */}
          <Card className="lg:col-span-4 p-4 space-y-3 flex flex-col">
            <h2 className="text-xs font-bold text-ink-muted uppercase tracking-wider px-1">
              {c.roomsTitle} ({rooms.length})
            </h2>

            <div className="space-y-2 flex-1">
              {rooms.map((room) => {
                const isSelected = room.room_id === selectedRoomId;
                return (
                  <button
                    key={room.room_id}
                    type="button"
                    onClick={() => setSelectedRoomId(room.room_id)}
                    className={`w-full text-left p-3.5 rounded-xl border transition-colors motion-reduce:transition-none space-y-1.5 ${
                      isSelected
                        ? "bg-primary/10 border-primary text-ink"
                        : "bg-surface-muted border-border text-ink-muted hover:text-ink hover:border-primary/40"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-ink truncate">
                        {room.peer_display_name}
                      </span>
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-surface border border-border text-primary shrink-0">
                        {room.can_send ? c.statusActive : c.statusClosed}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-[11px] text-ink-muted">
                      <Calendar className="w-3 h-3 shrink-0" />
                      <span className="truncate">{room.scheduled_time}</span>
                    </div>
                    {room.last_message && (
                      <p className="text-[11px] text-ink-muted truncate">{room.last_message}</p>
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
          <Card className="lg:col-span-8 p-5 flex flex-col min-h-[460px] space-y-4">
            {activeRoom && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-primary/10 border border-primary/25 flex items-center justify-center shrink-0">
                      <MessageSquare className="w-4 h-4 text-primary" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h2 className="text-sm font-bold text-ink truncate">
                          {activeRoom.peer_display_name}
                        </h2>
                        {activeRoom.peer_is_verified && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-primary">
                            <CheckCircle2 className="w-3 h-3" />
                            {c.verifiedBadge}
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-ink-muted">{activeRoom.scheduled_time}</p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-1.5 text-[11px] text-ink-muted bg-surface-muted px-2.5 py-1 rounded-full border border-border">
                    <Lock className="w-3 h-3 text-primary" />
                    <span>{c.encryptedNotice}</span>
                  </span>
                </div>

                {/* Messages List */}
                <div className="flex-1 overflow-y-auto space-y-3 py-2 max-h-[380px]">
                  {loadingMessages ? (
                    <LoadingSkeleton lines={4} />
                  ) : messages.length === 0 ? (
                    <EmptyState
                      title={c.emptyMessagesTitle}
                      description={c.emptyMessagesDesc}
                    />
                  ) : (
                    messages.map((msg) => {
                      const isPeer = msg.sender_role === activeRoom.peer_role;
                      return (
                        <div
                          key={msg.id}
                          className={`flex flex-col ${isPeer ? "items-start" : "items-end"}`}
                        >
                          <div
                            className={`max-w-[82%] rounded-2xl px-4 py-2.5 text-xs leading-relaxed border ${
                              isPeer
                                ? "bg-surface-muted border-border text-ink"
                                : "bg-primary text-white border-primary"
                            }`}
                          >
                            <p className="text-[10px] font-semibold opacity-80 mb-0.5">
                              {msg.sender_display_name}
                            </p>
                            <p className="whitespace-pre-wrap break-words">{msg.content}</p>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Consultation Summary when available */}
                {(activeRoom.summary_shareable || activeRoom.follow_up_plan) && (
                  <div className="space-y-1.5 rounded-xl border border-primary/30 bg-primary/5 p-3.5 text-xs">
                    <p className="font-bold text-primary">
                      {COPY_VI.appointmentsFlow.expertSummaryTitle}
                    </p>
                    {activeRoom.summary_shareable && (
                      <p className="text-ink leading-relaxed">{activeRoom.summary_shareable}</p>
                    )}
                    {activeRoom.follow_up_plan && (
                      <p className="text-ink-muted leading-relaxed">
                        <strong>{COPY_VI.appointmentsFlow.followUpPlanLabel}</strong>{" "}
                        {activeRoom.follow_up_plan}
                      </p>
                    )}
                  </div>
                )}

                {/* Composer */}
                {activeRoom.can_send ? (
                  <form onSubmit={handleSend} className="flex items-center gap-2 pt-3 border-t border-border">
                    <input
                      type="text"
                      maxLength={1000}
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      placeholder={c.inputPlaceholder}
                      className="flex-1 min-h-[44px] bg-surface-raised border border-[var(--border-strong)] rounded-xl px-3.5 py-2 text-xs text-ink placeholder:text-ink-muted focus:outline-none focus:border-primary transition-colors motion-reduce:transition-none"
                    />
                    <Button
                      type="submit"
                      variant="primary"
                      disabled={sending || !draft.trim()}
                      className="min-h-[44px] px-4 flex items-center gap-1.5 motion-reduce:transition-none"
                    >
                      <Send className="w-4 h-4" />
                      <span>{sending ? c.sendingBtn : c.sendBtn}</span>
                    </Button>
                  </form>
                ) : (
                  <Alert variant="info" className="text-xs">
                    {c.readonlyNotice}
                  </Alert>
                )}
              </>
            )}
          </Card>
        </div>
      )}
    </main>
  );
}
